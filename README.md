# davixiv

数学の原稿 (PDF と TeX) を置いて読むためのサイト. Next.js (Vercel) + Supabase.

- 閲覧はログイン不要. 投稿は Google でログインした人なら誰でもできる.
- 原稿ごとに概要のページ `/abs/<スラッグ>` と PDF の URL `/pdf/<スラッグ>` (最新版), `/pdf/<スラッグ>/v2` (版を指定) がある.
- 分野は arXiv の math.* と math-ph (`supabase/schema.sql` の末尾).
- 投稿時に TeX からタイトル・概要 (abstract 環境か `\section*{概要}`)・目次・数式マクロを読み取る. 概要と見出しの数式は KaTeX で描画し, 原稿の `\newcommand` が使える.
- PDF の 1 ページ目の左余白に `davixiv:<スラッグ>v<版> [分野] 日付` を印字してから保存する.

## 構成

| 場所 | 役割 |
|---|---|
| `supabase/schema.sql` | 表 (categories, profiles, papers, versions), 権限 (RLS), Storage のバケット, 分野の初期データ |
| `src/lib/data.ts` | 公開データの読み取り (`use cache`, タグ `papers`) |
| `src/app/actions.ts` | 投稿・改訂の登録 (サーバーアクション. ログインと所有者を確かめる) |
| `src/components/SubmitForm.tsx` | 投稿フォーム. PDF と TeX はブラウザから Supabase Storage へ直接送る |
| `src/lib/tex.ts` | TeX からの情報の読み取り |
| `src/lib/stamp.ts` | PDF への版の印字 |
| `scripts/upload.ts` | 手元の原稿をコマンドで登録する |

ファイルは Storage の公開バケット `papers` の `<利用者 ID>/<スラッグ>-v<版>-<乱数>/` に置く. 書き込めるのは自分の ID のフォルダだけである.

## 初めの設定

### 1. Supabase

1. https://supabase.com でプロジェクトを作る.
2. SQL Editor に `supabase/schema.sql` の全文を貼って実行する (何度実行してもよい. `schema.sql` を更新したら, 既存のプロジェクトでももう一度実行する).
3. Project Settings > API (API Keys) から Project URL と publishable key を `.env.local` に書く (`.env.example` を写す).

### 2. Google ログイン

1. Google Cloud Console > API とサービス > 認証情報 で「OAuth クライアント ID」(種類: ウェブ アプリケーション) を作る.
   - 承認済みのリダイレクト URI: `https://<プロジェクト>.supabase.co/auth/v1/callback`
2. Supabase の Authentication > Sign In / Providers > Google を有効にし, クライアント ID とシークレットを貼る.
3. Supabase の Authentication > URL Configuration で
   - Site URL: 本番の URL (例 `https://davixiv.vercel.app`)
   - Redirect URLs: `http://localhost:3000/auth/callback`, `https://<本番のドメイン>/auth/callback`

### 3. 手元で動かす

```sh
npm install
npm run dev        # http://localhost:3000
```

### 4. Vercel に置く

1. このリポジトリを GitHub に push し, Vercel で Import する.
2. Environment Variables に `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `REVALIDATE_SECRET` を入れる.
3. 以後は main に push するたびに Vercel が更新する (原稿の追加にデプロイは要らない).

## 手元の原稿をコマンドで登録する

一度サイトにログインしてアカウントを作ってから:

```sh
node --env-file=.env.local scripts/upload.ts --owner you@gmail.com --category math.AG \
     --cross math.AT,math.CT "../Algebraic Geometry/animated_flat_cotangent.tex"
```

同じスラッグの原稿がすでにあれば次の版 (v2, v3, ...) として登録する. PDF は TeX と同じ名前のものを使う (別なら 2 番目の引数で渡す).

## 制限

- Supabase の無料枠: Storage 1GB, 1 ファイル 50MB. 7 日間アクセスがないとプロジェクトが一時停止する.
- 1 人が置けるファイルは合計 200MB まで (`supabase/schema.sql` の `papers_storage_quota` で変える).
- 大きさの上限 (著者 100 人, タグ 50 個, 副分野 10 個, 目次 500 項目, ソース 50 個など) は `schema.sql` の check 制約と `src/app/actions.ts` の `LIMITS` の両方にある. 変えるときは両方を直す.
- 原稿のソースとして置けるのは `.tex .bib .bbl .sty .cls .bst .txt`. 画像は置けない.
- コメント (議論) 機能はまだない. 原稿ごとの ID (`papers.id`, `slug`) は安定しているので, 後から表を足して付けられる.
