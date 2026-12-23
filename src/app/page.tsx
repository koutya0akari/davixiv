import Link from "next/link";
import { Filter } from "@/components/Filter";
import { PaperList } from "@/components/PaperEntry";
import { getCategories, getPapers } from "@/lib/data";

// ビルド時に作ったページには, ビルドから公開までの間の投稿や削除が入らない. 1 分たてば最初の閲覧をきっかけに作り直す.
// ふだんの投稿や削除は updateTag("papers") ですぐに反映される.
export const revalidate = 60;

export default async function Home() {
  const [cats, papers] = await Promise.all([getCategories(), getPapers()]);
  const count = new Map<string, number>();
  for (const p of papers) for (const c of [p.category, ...p.cross_lists]) count.set(c, (count.get(c) ?? 0) + 1);
  const groups = [...new Set(cats.map((c) => c.grp))];
  return (
    <>
      <section className="intro">
        <p>
          生成 AI によって数学の解説 pdf が作りやすくなり, それを用いて勉強したり, 分野の解説を気軽に作らせたりすることがあると思います. 
          そのような pdf を全てパソコンに眠らせておくのは些か勿体無いと思います. 
          このサイトはそのような pdf 達を共有する場です. 流石にむやみやたらに生成させた pdf を上げると収拾がつかなくなると思うので, 
          自分が勉強したりする中である程度目を通したものや, ネットに解説が少ないなど, 多少の質を保証しながら投稿してもらえると助かります.
          Google アカウントでログインすれば投稿できるはずです. <br></br>
          現在は {papers.length} 本の pdf が公開されています.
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
