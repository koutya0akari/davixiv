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
      <h2>概要の書き方</h2>
      <p>
        Markdown で書き, 数式は <code>$...$</code> と <code>$$...$$</code> で囲む. TeX のプリアンブルにある{" "}
        <code>\newcommand</code> と <code>\DeclareMathOperator</code> はそのまま使える.
      </p>
    </div>
  );
}
