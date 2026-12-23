import type { Metadata } from "next";
import Link from "next/link";
import { AI_USES, LICENSES, REVIEW_LEVELS } from "@/lib/trust";

export const metadata: Metadata = { title: "投稿の決まりと個人情報" };

export default function Rules() {
  return (
    <div className="prose">
      <h1>投稿の決まりと個人情報</h1>
      <h2>投稿の決まり</h2>
      <ul>
        <li>公開する権利のあるものだけを投稿する. ほかの人の文章や図は, 許された範囲で, 出典を示して使う.</li>
        <li>生成 AI を使って書いたものも投稿できる. 使った程度と, 自分でどこまで確かめたかを正直に書く.</li>
        <li>ほかの人の個人情報, 嫌がらせ, 宣伝, 数学と関係のないものは投稿しない.</li>
      </ul>
      <p>決まりに反する原稿やコメントは, 管理者が非表示にすることがある. 原稿を非表示にした理由は, 投稿者の管理画面に出る.</p>
      <h2>確認の度合いと AI の利用</h2>
      <p>どちらも投稿者の申告で, サイトが内容の正しさを保証するものではない. 確認の度合いは次の 3 つから選ぶ.</p>
      <ul>
        {Object.values(REVIEW_LEVELS).map((r) => (
          <li key={r.label}>
            <b>{r.label}</b>: {r.hint}.
          </li>
        ))}
      </ul>
      <p>
        AI の利用は「{Object.values(AI_USES).map((a) => a.label).join("」「")}」から選ぶ. この欄ができる前の原稿は「未記入」と出る.
      </p>
      <h2>ライセンス</h2>
      <p>ほかの人が原稿をどう使えるかを, 投稿者が選ぶ. 「未記入」の原稿は, 転載や改変の前に投稿者の許可を得る.</p>
      <ul>
        {Object.values(LICENSES).map((l) => (
          <li key={l.label}>
            <b>{l.url ? <a href={l.url}>{l.label}</a> : l.label}</b>: {l.hint}.
          </li>
        ))}
      </ul>
      <h2 id="report">通報</h2>
      <p>
        問題のある原稿やコメントは, <Link href="/login">ログイン</Link>して, 原稿のページの「この原稿を通報する」かコメントの「通報」から知らせる.
        通報の中身と通報した人は管理者だけに見え, 投稿者には伝えない.
      </p>
      <p>
        ログインしない場合は <a href="https://github.com/koutya0akari/davixiv/issues">GitHub の Issue</a> に書く. Issue は誰でも読めるので,
        個人情報は書かない.
      </p>
      <h2>個人情報の扱い</h2>
      <ul>
        <li>ログインすると, Google アカウントの名前とメールアドレスなどの基本の情報を受け取って保存する. メールアドレスは公開しない.</li>
        <li>表示名は, はじめは Google アカウントの名前で, 投稿履歴とコメントに出る. <Link href="/me">管理画面</Link> で変えられる.</li>
        <li>投稿した原稿, ソース, コメントは公開される. いいねは件数だけが公開される.</li>
        <li>データは Supabase と Cloudflare に置く. 両社は, 運用のために接続元の IP アドレスなどを記録することがある.</li>
        <li>週に 1 回, 公開していない場所にバックアップをとる. 消したデータも, 約 3 か月はバックアップに残る.</li>
      </ul>
    </div>
  );
}
