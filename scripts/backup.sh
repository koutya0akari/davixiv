#!/usr/bin/env bash
# データベースの中身と原稿のファイルを, 非公開の R2 バケットに写す (.github/workflows/backup.yml から週 1 回動く).
#
#   db/<日時>/data.sql.gz   public の表と, ログインのアカウント
#   db/<日時>/files.txt     その時点で使っていたファイルの一覧
#   files/<Storage のパス>  PDF とソース
#
# 要る変数: SUPABASE_DB_URL, SUPABASE_URL, BACKUP_BUCKET, AWS_ENDPOINT_URL, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
# 戻し方は README の「バックアップから戻す」.
set -euo pipefail

KEEP=${KEEP:-12} # 残す世代の数 (週 1 回なら約 3 か月)
for v in SUPABASE_DB_URL SUPABASE_URL BACKUP_BUCKET AWS_ENDPOINT_URL AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY; do
  [ -n "${!v:-}" ] || { echo "error: $v がない (README の「バックアップ」を参照)" >&2; exit 1; }
done
bucket="s3://$BACKUP_BUCKET"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# pg_dump はサーバーより古いと動かないので, サーバーと同じ版を使う.
pg() { docker run --rm -i -e SUPABASE_DB_URL -v "$work:/work" "postgres:$1-alpine" sh -c "$2"; }
major=$(pg 17 'psql "$SUPABASE_DB_URL" -XAtc "show server_version_num"')
major=$((major / 10000))

echo "データベース (Postgres $major) を写す"
# 中身とファイルの一覧を同じ時点 (スナップショット) から作る. 間に原稿が消されても食い違わない.
pg "$major" 'psql "$SUPABASE_DB_URL" -XAtq -v ON_ERROR_STOP=1 >/dev/null' <<'SQL'
begin isolation level repeatable read read only;
select pg_export_snapshot() as snapshot \gset
\setenv SNAPSHOT :snapshot
\! pg_dump "$SUPABASE_DB_URL" --snapshot="$SNAPSHOT" --data-only --no-owner --no-privileges -t "public.*" -t auth.users -t auth.identities > /work/data.sql
\o /work/files.txt
select distinct f from public.versions v, unnest(v.source_paths || v.pdf_path) f where v.withdrawn_at is null order by f;
\o
commit;
SQL
grep -q '^COPY public.papers ' "$work/data.sql" && grep -q '^-- PostgreSQL database dump complete' "$work/data.sql" ||
  { echo "error: データベースを最後まで写せていない" >&2; exit 1; }
gzip "$work/data.sql"

echo "ファイルを写す ($(wc -l < "$work/files.txt") 個)"
aws s3 ls --recursive "$bucket/files/" > "$work/ls.txt" || [ ! -s "$work/ls.txt" ] # 空のバケットでは 1 を返す
sed -E 's/^[^ ]+ +[^ ]+ +[0-9]+ files\///' "$work/ls.txt" | sort > "$work/have.txt"
failed=0
while IFS= read -r f; do
  # 置き場所の名前は upload のとき英数字と記号に限っているが, 念のため URL の形にする.
  url="$SUPABASE_URL/storage/v1/object/public/papers/$(jq -rn --arg p "$f" '$p | split("/") | map(@uri) | join("/")')"
  if curl -fsSL --retry 3 -o "$work/file" "$url"; then
    aws s3 cp --only-show-errors "$work/file" "$bucket/files/$f"
  else
    echo "warning: 読めない: $f" >&2
    failed=$((failed + 1))
  fi
done < <(LC_ALL=C comm -23 <(LC_ALL=C sort "$work/files.txt") <(LC_ALL=C sort "$work/have.txt"))

stamp=$(date -u +%Y-%m-%dT%H%M%SZ)
aws s3 cp --only-show-errors "$work/files.txt" "$bucket/db/$stamp/files.txt"
aws s3 cp --only-show-errors "$work/data.sql.gz" "$bucket/db/$stamp/data.sql.gz"

echo "$stamp を置いた"
# 欠けたファイルがあるときは, そろっている古い世代を消さずに失敗させる.
[ "$failed" = 0 ] || { echo "error: 読めないファイルが $failed 個あった. 古い世代は消していない" >&2; exit 1; }

echo "古い世代を消す"
aws s3 ls "$bucket/db/" | awk '$1 == "PRE" { sub("/$", "", $2); print $2 }' | sort -r > "$work/gens.txt"
tail -n "+$((KEEP + 1))" "$work/gens.txt" | while IFS= read -r g; do aws s3 rm --only-show-errors --recursive "$bucket/db/$g/"; done
# 残した世代のどれも使っていないファイル (消された原稿など) を消す.
: > "$work/used.txt"
head -n "$KEEP" "$work/gens.txt" | while IFS= read -r g; do aws s3 cp --only-show-errors "$bucket/db/$g/files.txt" - >> "$work/used.txt"; done
LC_ALL=C comm -13 <(LC_ALL=C sort -u "$work/used.txt") <(LC_ALL=C sort "$work/have.txt") | while IFS= read -r f; do
  aws s3 rm --only-show-errors "$bucket/files/$f"
done
