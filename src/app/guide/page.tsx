import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "使い方" };

export default function Guide() {
  return (
    <div className="prose">
      <h1>使い方</h1>
      <h2>読む</h2>
      <p>
        閲覧にログインは要らない. 原稿ごとに概要のページ <code>/abs/スラッグ</code> と PDF の URL{" "}
        <code>/pdf/スラッグ</code> (最新版), <code>/pdf/スラッグ/v2</code> (版を指定) がある.
      </p>
      <h2>投稿する</h2>
      <ol>
        <li>
          <Link href="/login">Google でログイン</Link> する.
        </li>
        <li>
          <Link href="/submit">投稿する</Link> で TeX の主ファイルと PDF を選ぶ. TeX からタイトル・概要 (abstract 環境)・目次・数式マクロを読み取ってフォームに入れるので,
          足りないところを直す.
        </li>
        <li>主分野 (arXiv の分類) を選び, 必要なら副分野 (cross-list) とタグを付けて送る.</li>
      </ol>
      <p>PDF の 1 ページ目の左余白には「davixiv:スラッグv版番号 [分野] 日付」が印字される. 手元の PDF がどの版かがわかる.</p>
      <h2>改訂する</h2>
      <p>
        原稿のページか <Link href="/me">管理画面</Link> の「改訂」から, 新しい PDF と TeX を送る. 版番号 (v2, v3, …) は自動で付き,
        古い版も残る. ファイルを選ばずに送るとタイトルや概要などの情報だけを直せる.
      </p>
      <h2>削除する</h2>
      <p>
        誤って上げた原稿やテストの投稿は, <Link href="/me">管理画面</Link> の「削除」か, 改訂のページの下の「削除」の欄で消せる.
        原稿を消すと, すべての版の PDF と TeX, コメント, いいねも消える. 誤って上げた版だけを取り消すときは「最新の版を削除」を使う.
        消した版の番号は, 次に投稿する版にもう一度使われる. どちらも元には戻せない.
      </p>
      <h2>議論する</h2>
      <p>
        原稿のページの下に議論の欄がある. ログインすると, 「コメント」か「改善提案」を書ける. 改善提案には対象の版と箇所 (例: 定理 3.5 の証明)
        を付けられ, 原稿の投稿者か書いた人が「対応済み」にできる. 「未対応」の絞り込みで, まだ片付いていない提案だけを見られる.
      </p>
      <p>
        返信は 1 段まで. 自分のコメントは編集・削除でき, 原稿の投稿者は自分の原稿についたコメントを削除できる. 本文は Markdown
        と数式で書け, 原稿のマクロも使える.
      </p>
      <h2>いいね</h2>
      <p>原稿とコメントにいいねを付けられる. 公開されるのは件数だけで, 誰が付けたかは本人にしか見えない.</p>
      <h2>概要の書き方</h2>
      <p>
        Markdown で書き, 数式は <code>$...$</code> と <code>$$...$$</code> で囲む. TeX のプリアンブルにある{" "}
        <code>\newcommand</code> と <code>\DeclareMathOperator</code> はそのまま使える.
      </p>
    </div>
  );
}
