import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DangerZone } from "@/components/DangerZone";
import { SubmitForm } from "@/components/SubmitForm";
import { getCategories, getPaper } from "@/lib/data";

export const metadata: Metadata = { title: "改訂" };

async function ReviseBody({ params }: Pick<PageProps<"/abs/[slug]/revise">, "params">) {
  const { slug } = await params;
  const [paper, categories] = await Promise.all([getPaper(slug), getCategories()]);
  if (!paper) notFound();
  return (
    <>
      <nav className="crumbs">
        <Link href={`/abs/${slug}`}>davixiv:{slug}</Link> › 改訂
      </nav>
      <h1>新しい版を投稿 / 情報を編集</h1>
      <SubmitForm mode="revise" categories={categories} paper={paper} />
      <DangerZone owner={paper.owner} slug={slug} versions={paper.versions.map((v) => ({ n: v.n, withdrawn: !!v.withdrawn_at }))} />
    </>
  );
}

export default function RevisePage(props: PageProps<"/abs/[slug]/revise">) {
  return (
    <Suspense fallback={<p className="muted">読み込み中…</p>}>
      <ReviseBody params={props.params} />
    </Suspense>
  );
}
