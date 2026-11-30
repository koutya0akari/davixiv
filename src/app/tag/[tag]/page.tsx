import type { Metadata } from "next";
import { Suspense } from "react";
import { PaperList } from "@/components/PaperEntry";
import { getPapers } from "@/lib/data";
import { safeDecode } from "@/lib/env";

export async function generateMetadata({ params }: PageProps<"/tag/[tag]">): Promise<Metadata> {
  return { title: `タグ: ${safeDecode((await params).tag)}` };
}

async function TagBody({ params }: Pick<PageProps<"/tag/[tag]">, "params">) {
  const tag = safeDecode((await params).tag);
  const papers = (await getPapers()).filter((p) => p.tags.includes(tag));
  return (
    <>
      <h1>タグ: {tag}</h1>
      <PaperList items={papers.map((paper) => ({ paper }))} />
    </>
  );
}

export default function TagPage(props: PageProps<"/tag/[tag]">) {
  return (
    <Suspense fallback={<p className="muted">読み込み中…</p>}>
      <TagBody params={props.params} />
    </Suspense>
  );
}
