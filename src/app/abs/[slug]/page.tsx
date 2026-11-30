import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MathMarkdown, MathText } from "@/components/Math";
import { OwnerActions } from "@/components/OwnerActions";
import { fmtDate, getCategories, getPaper, latest } from "@/lib/data";
import { publicFileUrl } from "@/lib/env";

export async function generateMetadata({ params }: PageProps<"/abs/[slug]">): Promise<Metadata> {
  const p = await getPaper((await params).slug);
  return { title: p ? p.title.replace(/\$/g, "") : "見つからない" };
}

async function AbsBody({ params }: Pick<PageProps<"/abs/[slug]">, "params">) {
  const { slug } = await params;
  const [p, cats] = await Promise.all([getPaper(slug), getCategories()]);
  if (!p) notFound();
  const v = latest(p);
  const cat = cats.find((c) => c.code === p.category);
  return (
    <>
      <nav className="crumbs">
        <Link href="/list">分野</Link> ›{" "}
        <Link href={`/list/${p.category}`}>
          {p.category} {cat?.ja}
        </Link>
      </nav>
      <div className="abs">
        <div className="abs-main">
          <div className="ident">
            davixiv:{p.slug}
            {v ? `v${v.n}` : ""}
          </div>
          <h1 className="title">
            <MathText text={p.title} macros={p.macros} />
          </h1>
          {p.subtitle && (
            <p className="subtitle">
              <MathText text={p.subtitle} macros={p.macros} />
            </p>
          )}
          <p className="authors">{p.authors.join(", ") || p.owner_profile?.display_name}</p>
          <p className="cats-line">
            <Link className="cat" href={`/list/${p.category}`}>
              {p.category}
            </Link>
            <span>{cat?.ja}</span>
            {p.cross_lists.map((c) => (
              <Link key={c} className="cat" href={`/list/${c}`}>
                {c}
              </Link>
            ))}
          </p>
          {p.tags.length > 0 && (
            <p className="tags">
              {p.tags.map((t) => (
                <Link key={t} className="tag" href={`/tag/${encodeURIComponent(t)}`}>
                  {t}
                </Link>
              ))}
            </p>
          )}
          {p.abstract && (
            <>
              <h2>概要</h2>
              <MathMarkdown className="abstract" text={p.abstract} macros={p.macros} />
            </>
          )}
          {p.sections.length > 0 && (
            <>
              <h2>目次</h2>
              <ol className="toc">
                {p.sections.map((s, i) => (
                  <li key={i}>
                    <MathText text={s} macros={p.macros} />
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
        <aside className="abs-side">
          {v && (
            <a className="button" href={`/pdf/${p.slug}`}>
              PDF を開く (v{v.n})
            </a>
          )}
          <OwnerActions owner={p.owner} slug={p.slug} />
          <h3>投稿履歴</h3>
          <ol className="history">
            {[...p.versions].reverse().map((ver) => (
              <li key={ver.n}>
                <b>v{ver.n}</b> {fmtDate(ver.created_at)}{" "}
                <span className="muted">
                  ({ver.uploader?.display_name}
                  {ver.pages ? `, ${ver.pages} ページ` : ""})
                </span>{" "}
                [<a href={`/pdf/${p.slug}/v${ver.n}`}>pdf</a>]
                {ver.note && <div className="note">{ver.note}</div>}
                {ver.source_paths.length > 0 && (
                  <div className="src">
                    ソース:{" "}
                    {ver.source_paths.map((s, i) => (
                      <span key={s}>
                        {i > 0 && " · "}
                        <a href={publicFileUrl(s)}>{s.split("/").at(-1)}</a>
                      </span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>
          <h3>この原稿の URL</h3>
          <ul>
            <li>
              概要: <code>/abs/{p.slug}</code>
            </li>
            <li>
              PDF (最新版): <code>/pdf/{p.slug}</code>
            </li>
            <li>
              PDF (版を指定): <code>/pdf/{p.slug}/v1</code>
            </li>
          </ul>
        </aside>
      </div>
    </>
  );
}

export default function AbsPage(props: PageProps<"/abs/[slug]">) {
  return (
    <Suspense fallback={<p className="muted">読み込み中…</p>}>
      <AbsBody params={props.params} />
    </Suspense>
  );
}
