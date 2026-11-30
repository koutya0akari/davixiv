import Link from "next/link";
import { Filter } from "@/components/Filter";
import { PaperList } from "@/components/PaperEntry";
import { getCategories, getPapers } from "@/lib/data";

export default async function Home() {
  const [cats, papers] = await Promise.all([getCategories(), getPapers()]);
  const count = new Map<string, number>();
  for (const p of papers) for (const c of [p.category, ...p.cross_lists]) count.set(c, (count.get(c) ?? 0) + 1);
  const groups = [...new Set(cats.map((c) => c.grp))];
  return (
    <>
      <section className="intro">
        <p>
          {papers.length} 本の原稿 · {cats.length} 分野. 原稿ごとに PDF と概要のページがある.
        </p>
        <Filter target="#recent" />
      </section>
      <div className="cols">
        <section id="recent">
          <h2>最近の更新</h2>
          <PaperList items={papers.map((paper) => ({ paper }))} />
        </section>
        <aside className="catalog">
          <h2>分野</h2>
          {groups.map((g) => (
            <section className="group" key={g}>
              <h3>{g}</h3>
              <ul>
                {cats
                  .filter((c) => c.grp === g)
                  .map((c) => (
                    <li key={c.code} className={count.get(c.code) ? "has" : "none"}>
                      <Link href={`/list/${c.code}`}>
                        <span className="code">{c.code}</span> {c.ja}
                      </Link>
                      <span className="count">{count.get(c.code) ?? ""}</span>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </aside>
      </div>
    </>
  );
}
