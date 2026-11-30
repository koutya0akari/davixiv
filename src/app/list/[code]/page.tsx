import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PaperList } from "@/components/PaperEntry";
import { getCategories, getPapers } from "@/lib/data";
import { safeDecode } from "@/lib/env";

export async function generateMetadata({ params }: PageProps<"/list/[code]">): Promise<Metadata> {
  const code = safeDecode((await params).code);
  const cat = (await getCategories()).find((c) => c.code === code);
  return { title: cat ? `${cat.code} ${cat.ja}` : code };
}

async function CategoryBody({ params }: Pick<PageProps<"/list/[code]">, "params">) {
  const code = safeDecode((await params).code);
  const [cats, papers] = await Promise.all([getCategories(), getPapers()]);
  const cat = cats.find((c) => c.code === code);
  if (!cat) notFound();
  const primary = papers.filter((p) => p.category === code).map((paper) => ({ paper }));
  const cross = papers.filter((p) => p.cross_lists.includes(code)).map((paper) => ({ paper, crossList: true }));
  return (
    <>
      <nav className="crumbs">
        <Link href="/list">分野</Link> › {cat.grp}
      </nav>
      <h1>
        <span className="code">{cat.code}</span> {cat.ja}
      </h1>
      <p className="lead-en">{cat.name}</p>
      <p className="lead-desc">{cat.description}</p>
      <PaperList items={[...primary, ...cross]} />
    </>
  );
}

export default function CategoryPage(props: PageProps<"/list/[code]">) {
  return (
    <Suspense fallback={<p className="muted">読み込み中…</p>}>
      <CategoryBody params={props.params} />
    </Suspense>
  );
}
