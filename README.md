# davixiv

数学の原稿 (PDF と, TeX か Typst のソース) を置いて読むためのサイト. Next.js (Cloudflare Workers) + Supabase.

- 閲覧はログイン不要. 投稿は Google でログインした人なら誰でもできる.
- 原稿ごとに概要のページ `/abs/<スラッグ>` と PDF の URL `/pdf/<スラッグ>` (最新版), `/pdf/<スラッグ>/v2` (版を指定) がある.
- 分野は arXiv の math.* と math-ph (最初のマイグレーションの末尾).
- 投稿時に TeX からタイトル・概要 (abstract 環境か `\section*{概要}`)・目次・数式マクロを読み取る. 概要と見出しの数式は KaTeX で描画し, 原稿の `\newcommand` が使える.
- Typst の原稿 (`.typ`) からも同じ項目を読み取る. 数式 (`#let` の定義も含む) は投稿するときに TeX に変換するので, データベースと表示は TeX の原稿と同じである. PDF は手元で書き出したものを置く.
- PDF の 1 ページ目の左余白に `davixiv:<スラッグ>v<版> [分野] 日付` を印字してから保存する.

## 構成

| 場所 | 役割 |
|---|---|
| `supabase/migrations/` | 表 (categories, profiles, papers, versions, comments, paper_likes, comment_likes, admins, reports, hidden_comments), 権限 (RLS), Storage のバケット, 分野の初期データ |
| `src/lib/data.ts` | 公開データの読み取り (`unstable_cache`, タグ `papers`) |
| `wrangler.jsonc`, `open-next.config.ts` | Cloudflare Workers の設定 (OpenNext) |
| `src/app/actions.ts` | 投稿・改訂の登録 (サーバーアクション. ログインと所有者を確かめる) |
| `src/app/discussion-actions.ts`, `src/components/Discussion.tsx` | 議論 (コメントと改善提案) といいね |
| `src/app/notifications/`, `src/lib/supabase/notifications.ts` | コメントの通知と未読の件数 |
| `src/lib/trust.ts` | 確認の度合い・AI の利用・ライセンスの選択肢 |
| `src/app/moderation-actions.ts`, `src/app/admin/` | 通報と, 管理者による非表示 |
| `src/components/SubmitForm.tsx` | 投稿フォーム. PDF とソースはブラウザから Supabase Storage へ直接送る |
| `src/lib/source.ts` | 拡張子で TeX と Typst を見分けて読む. 置けるファイルの種類もここで決める |
| `src/lib/tex.ts` | TeX からの情報の読み取り |
| `src/lib/typst.ts` | Typst からの情報の読み取り |
| `src/lib/typst-math.ts`, `src/lib/typst-symbols.ts` | Typst の数式から TeX への変換と, 記号の対応表 (Typst 0.14) |
| `tests/` | Typst の読み取りと, データベースの権限のテスト (`npm test`) |
| `.github/workflows/` | PR ごとの検査 (`ci.yml`) と, 週 1 回のバックアップ (`backup.yml`) |
| `src/lib/stamp.ts` | PDF への版の印字 |
| `scripts/upload.ts` | 手元の原稿をコマンドで登録する |

ファイルは Storage の公開バケット `papers` の `<利用者 ID>/<スラッグ>-v<版>-<乱数>/` に置く. 書き込めるのは自分の ID のフォルダだけである.

## 初めの設定

### 1. Supabase

1. https://supabase.com でプロジェクトを作る.
2. 下の「データベースを変える」のとおりに `supabase/migrations/` を適用する.
3. Project Settings > API (API Keys) から Project URL と publishable key を `.env.local` に書く (`.env.example` を写す).

### 2. Google ログイン

1. Google Cloud Console > API とサービス > 認証情報 で「OAuth クライアント ID」(種類: ウェブ アプリケーション) を作る.
   - 承認済みのリダイレクト URI: `https://<プロジェクト>.supabase.co/auth/v1/callback`
2. Supabase の Authentication > Sign In / Providers > Google を有効にし, クライアント ID とシークレットを貼る.
3. Supabase の Authentication > URL Configuration で
   - Site URL: 本番の URL (例 `https://davixiv.<アカウント>.workers.dev`)
   - Redirect URLs: `http://localhost:3000/auth/callback`, `https://<本番のドメイン>/auth/callback`

### 3. 手元で動かす

```sh
npm install
npm run dev        # http://localhost:3000
```

### 4. Cloudflare Workers に置く

[OpenNext](https://opennext.js.org/cloudflare) で Next.js を Workers 用に変換して置く. Worker 名は `davixiv` (`wrangler.jsonc` の `name`).

#### 4-1. キャッシュ用の資源を一度だけ作る

```sh
npx wrangler login
npx wrangler r2 bucket create davixiv-opennext-cache   # ページとデータのキャッシュ (R2 を有効にしておく)
npx wrangler d1 create davixiv-tag-cache               # updateTag の記録
```

`d1 create` が出す `database_id` を `wrangler.jsonc` の `REPLACE_WITH_D1_DATABASE_ID` に貼って commit する. D1 の表は deploy のときに自動で作られる. Durable Object (`DOQueueHandler`) は deploy で自動で作られる.

#### 4-2. 秘密と変数

- 実行時の秘密: `npx wrangler secret put REVALIDATE_SECRET` (ダッシュボードの Settings > Variables and Secrets でもよい).
- ビルド時の変数: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. ビルドのときにページへ埋め込まれ, ビルド中に Supabase から一覧を読むので, ビルドする場所に必要.
  - 手元から deploy する場合は `.env.local` に書いておく.
  - GitHub から自動で deploy する場合 (Workers Builds) は, ダッシュボードの Settings > Build > Variables and secrets に入れる.

#### 4-3. deploy

手元から:

```sh
npm run preview    # 手元の workerd で本番と同じ形を試す (http://localhost:8787)
npm run deploy     # ビルドして Cloudflare に置く
```

GitHub から自動で (Workers Builds): ダッシュボードの Worker `davixiv` > Settings > Build でこのリポジトリをつなぎ,

- Build command: `npx opennextjs-cloudflare build`
- Deploy command: `npx opennextjs-cloudflare deploy`

にする. 以後は main に push するたびに更新される (原稿の追加にデプロイは要らない).

#### 4-4. deploy の後

- Supabase の Authentication > URL Configuration の Site URL と Redirect URLs に Workers の URL (`https://davixiv.<アカウント>.workers.dev/auth/callback` など) を足す.
- `scripts/upload.ts` を使うなら `.env.local` の `SITE_URL` を Workers の URL にする.

#### Workers で気をつけること

- トップと `/list` はビルド時にも作る. ビルドから公開までの間に投稿や削除があると, 公開の直後だけ古い一覧が出る. 1 分たった後の閲覧をきっかけに作り直す.
- `cacheComponents` (`'use cache'`) は使っていない. OpenNext の Workers 版ではまだ正式に動かず, 手元の workerd でも `updateTag` の直後にトップと一覧が 500 になった ([opennextjs-cloudflare#1318](https://github.com/opennextjs/opennextjs-cloudflare/pull/1318), [#1464](https://github.com/opennextjs/opennextjs-cloudflare/issues/1464)). 正式に対応したら戻せる.
- `src/proxy.ts` (Node.js の proxy) は OpenNext では「試験的」扱い. ビルドと手元の確認では動いた.

## データベースを変える

表や権限の変更は `supabase/migrations/` に `<年月日時分秒>_<名前>.sql` という名前の新しいファイルで足す. main にあるファイルは書き換えない (一度適用したファイルは二度と流れない. CI でも確かめている).

適用するには, Supabase の画面上部の Connect から **Session pooler** の接続文字列を写し, `[YOUR-PASSWORD]` をデータベースのパスワードに置き換えて:

```sh
export SUPABASE_DB_URL='postgresql://postgres.<プロジェクト>:<パスワード>@<ホスト>:5432/postgres'
npx supabase@3 db push --remote="$SUPABASE_DB_URL" --dry-run   # 何が適用されるかを見る
npx supabase@3 db push --remote="$SUPABASE_DB_URL"
```

どこまで適用したかはデータベースに記録される. SQL Editor に貼って実行すると記録が残らないので, 使わない.

サイトのコードは main に入ると自動で公開されるが, データベースは自動では変わらない. 新しい列や表を使うコードは, マイグレーションを適用してから main に入れる.

## 管理者

管理者は, 通報を読み, 原稿とコメントを隠したり戻したりできる (`/admin`). 足すには, 一度サイトにログインしてから, Supabase の SQL Editor で実行する:

```sql
insert into public.admins (user_id) select id from auth.users where email = '<ログインに使うメールアドレス>';
```

隠した原稿は一覧, 概要のページ, `/pdf/` の URL, API から消え, 投稿者の管理画面には理由が出る. ファイルは公開バケットに残るので, Storage の URL を直接知っている人は開ける. 完全に消すには, Supabase の Storage からも消す.

## バックアップ

`.github/workflows/backup.yml` が毎週月曜の未明に, データベースの中身 (ログインのアカウントを含む) と原稿のファイルを, 非公開の R2 バケット `davixiv-backup` に写す. 12 世代 (約 3 か月) 残し, どの世代も使っていないファイルは消す. 消された原稿も, それまではバックアップに残る.

### 初めの設定

1. `npx wrangler r2 bucket create davixiv-backup` (公開の設定はしない. 利用者のメールアドレスが入る).
2. Cloudflare の R2 > API トークンの管理 で, `davixiv-backup` だけを読み書きできるトークンを作る.
3. GitHub の Settings > Secrets and variables > Actions に入れる.
   - Secrets: `SUPABASE_DB_URL` (上の Session pooler の接続文字列), `R2_BACKUP_ACCESS_KEY_ID`, `R2_BACKUP_SECRET_ACCESS_KEY`
   - Variables: `SUPABASE_URL` (Project URL), `CLOUDFLARE_ACCOUNT_ID`
4. Actions > バックアップ > Run workflow で一度動かして, 成功するか確かめる.

失敗すると GitHub からメールが届く. 公開リポジトリでは, 60 日間コミットなどの動きがないと定期実行が止まる. そのときは Actions の画面で有効に戻す.

### バックアップから戻す

新しい Supabase プロジェクトに戻す. 使っているプロジェクトには流さない (中身を消してから入れる). `psql` と `aws` (AWS CLI) が要る.

```sh
export AWS_ENDPOINT_URL=https://<アカウント ID>.r2.cloudflarestorage.com AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... AWS_DEFAULT_REGION=auto
aws s3 ls s3://davixiv-backup/db/                                  # 世代の一覧
aws s3 cp s3://davixiv-backup/db/<日時>/data.sql.gz backup/ && gunzip backup/data.sql.gz
aws s3 cp s3://davixiv-backup/db/<日時>/files.txt backup/
aws s3 cp --recursive s3://davixiv-backup/files/ backup/files/

export NEW_DB_URL='<新しいプロジェクトの Session pooler の接続文字列>'
npx supabase@3 db push --remote="$NEW_DB_URL"                      # 表と権限を作る
psql "$NEW_DB_URL" -v data=backup/data.sql -f scripts/restore.sql  # 中身を戻す
node --env-file=.env.local scripts/restore-files.ts backup/files.txt backup/files   # .env.local は新しいプロジェクトのもの
```

そのあと「Google ログイン」の設定を新しいプロジェクトでも行い, Cloudflare のビルド時の変数を新しい接続先に変えて deploy する. 済んだら手元の `backup/` を消す.

## 手元の原稿をコマンドで登録する

一度サイトにログインしてアカウントを作ってから:

```sh
node --env-file=.env.local scripts/upload.ts --owner you@gmail.com --category math.AG \
     --cross math.AT,math.CT --review read --ai mostly --license cc-by-4.0 "../Algebraic Geometry/animated_flat_cotangent.tex"
```

`--review` (確認の度合い), `--ai` (AI の利用), `--license` は新しい原稿では必須で, 選べる値は `src/lib/trust.ts` にある. 同じスラッグの原稿がすでにあれば次の版 (v2, v3, ...) として登録する. そのとき指定しなかった著者・タグ・分野・副分野などは今のまま残る (空にするなら `--tags ""` のように書く). `.typ` も同じように渡せる. PDF はソースと同じ名前のものを使う (別なら 2 番目の引数で渡す).

## 制限

- Supabase の無料枠: Storage 1GB, 1 ファイル 50MB. 7 日間アクセスがないとプロジェクトが一時停止する.
- 1 人が置けるファイルは合計 200MB まで (マイグレーションの `papers_storage_quota` で決めている).
- 大きさの上限 (著者 100 人, タグ 50 個, 副分野 10 個, 目次 500 項目, ソース 50 個など) はマイグレーションの check 制約と `src/app/actions.ts` の `LIMITS` の両方にある. 変えるときは両方を直す.
- 原稿のソースとして置けるのは `.tex .typ .bib .bbl .sty .cls .bst .yml .yaml .csl .txt`. 画像は置けない.
- コメントの通知はサイトの中だけで, メールは送らない. 改善提案が対応済みになったことや, コメントの書き直しは通知しない.
