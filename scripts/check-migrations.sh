#!/usr/bin/env bash
# すでに main にあるマイグレーションを書き換えたり消したりしていないかを確かめる.
# 一度適用したファイルは二度と流れないので, 書き換えても本番には届かない. 直すときは新しいファイルを足す.
set -euo pipefail
base=${1:-origin/main}
changed=$(git diff --name-only --no-renames --diff-filter=MD "$base"...HEAD -- supabase/migrations)
if [ -n "$changed" ]; then
  echo "main にあるマイグレーションが変わっている. 元に戻して, 新しいファイルを supabase/migrations/ に足す:" >&2
  echo "$changed" >&2
  exit 1
fi
