import type { Metadata } from "next";
import Link from "next/link";
import { getCategories, getPapers } from "@/lib/data";

export const metadata: Metadata = { title: "分野" };

// ビルド時に作ったページには, ビルドから公開までの間の投稿や削除が入らない. 1 分たてば最初の閲覧をきっかけに作り直す.
// ふだんの投稿や削除は updateTag("papers") ですぐに反映される.
export const revalidate = 60;

export default async function Catalog() {
  const [cats, papers] = await Promise.all([getCategories(), getPapers()]);
  const count = new Map<string, number>();
  for (const p of papers) for (const c of [p.category, ...p.cross_lists]) count.set(c, (count.get(c) ?? 0) + 1);
  const groups = [...new Set(cats.map((c) => c.grp))];
  return (
    <>
      <h1>分野</h1>
      <p className="lead-desc">分類は arXiv の数学 (math.*) と数理物理 (math-ph) に合わせている.</p>
      {groups.map((g) => (
        <section key={g}>
          <h2>{g}</h2>
          <table className="cats">
            <tbody>
              {cats
                .filter((c) => c.grp === g)
                .map((c) => (
                  <tr key={c.code} className={count.get(c.code) ? "has" : "none"}>
                    <td className="code">
                      <Link href={`/list/${c.code}`}>{c.code}</Link>
                    </td>
                    <td>
                      <Link href={`/list/${c.code}`}>{c.ja}</Link>
                      <div className="en">{c.name}</div>
                    </td>
                    <td className="desc">{c.description}</td>
                    <td className="count">{count.get(c.code) ?? 0}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}
