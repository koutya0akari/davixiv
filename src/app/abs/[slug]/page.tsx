import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Discussion, type CommentView } from "@/components/Discussion";
import { MathMarkdown, MathText } from "@/components/Math";
import { OwnerActions } from "@/components/OwnerActions";
import { PaperModeration } from "@/components/Moderation";
import { PaperLike } from "@/components/PaperLike";
import { ReviewBadge } from "@/components/ReviewBadge";
import { fmtDate, getCategories, getPaper, latest } from "@/lib/data";
import { publicFileUrl } from "@/lib/env";
import { markdownMath } from "@/lib/render";
import { AI_USES, LICENSES } from "@/lib/trust";

export async function generateMetadata({ params }: PageProps<"/abs/[slug]">): Promise<Metadata> {
  const p = await getPaper((await params).slug);
  return { title: p ? p.title.replace(/\$/g, "") : "見つからない" };
}

async function AbsBody({ params }: Pick<PageProps<"/abs/[slug]">, "params">) {
  const { slug } = await params;
  const [p, cats] = await Promise.all([getPaper(slug), getCategories()]);
  if (!p) notFound();
  const v = latest(p);
  const license = p.license && LICENSES[p.license];
  const cat = cats.find((c) => c.code === p.category);
  const comments: CommentView[] = (p.comments ?? []).map((c) => ({
    id: c.id,
    parentId: c.parent_id,
    authorId: c.author,
    authorName: c.author_profile?.display_name ?? "?",
    kind: c.kind,
    version: c.version,
    location: c.location,
    body: c.deleted ? "" : c.body,
    html: c.deleted ? "" : markdownMath(c.body, p.macros),
    resolved: c.resolved,
    deleted: c.deleted,
    hidden: c.hidden,
    likeCount: c.like_count,
    created: fmtDate(c.created_at, true),
    edited: new Date(c.updated_at).getTime() - new Date(c.created_at).getTime() > 1000,
  }));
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
          {/* 狭い画面では右の欄が目次の下に回るので, PDF のボタンだけをここに出す. */}
          {v && (
            <a className="button pdf-narrow" href={`/pdf/${p.slug}`}>
              PDF を開く (v{v.n})
            </a>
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
            <a className="button pdf-wide" href={`/pdf/${p.slug}`}>
              PDF を開く (v{v.n})
            </a>
          )}
          <div className="side-row">
            <PaperLike paperId={p.id} slug={p.slug} count={p.like_count} />
            <a href="#discussion" className="muted">
              議論 {p.comment_count}
              {p.open_suggestion_count > 0 && ` (未対応の提案 ${p.open_suggestion_count})`}
            </a>
          </div>
          <OwnerActions owner={p.owner} slug={p.slug} />
          <h3>確かさと利用条件</h3>
          <dl className="trust">
            <dt>確認の度合い</dt>
            <dd>
              <ReviewBadge level={p.review_level} />
            </dd>
            <dt>AI の利用</dt>
            <dd>{p.ai_use ? AI_USES[p.ai_use].label : "未記入"}</dd>
            <dt>ライセンス</dt>
            <dd>{license ? license.url ? <a href={license.url}>{license.label}</a> : <span title={license.hint}>{license.label}</span> : "未記入"}</dd>
          </dl>
          <p className="hint">
            投稿者の申告による (<Link href="/rules">説明</Link>).
          </p>
          <h3>投稿履歴</h3>
          <ol className="history">
            {[...p.versions].reverse().map((ver) => (
              <li key={ver.n} id={`v${ver.n}`} className={ver.withdrawn_at ? "withdrawn" : undefined}>
                <b>v{ver.n}</b> {fmtDate(ver.created_at)}{" "}
                <span className="muted">
                  ({ver.uploader?.display_name}
                  {ver.pages ? `, ${ver.pages} ページ` : ""})
                </span>{" "}
                {ver.withdrawn_at ? (
                  <span className="badge withdrawn">{fmtDate(ver.withdrawn_at)} 取り下げ</span>
                ) : (
                  <>
                    [<a href={`/pdf/${p.slug}/v${ver.n}`}>pdf</a>]
                  </>
                )}
                {ver.withdrawn_at && ver.withdrawn_reason && <div className="note">理由: {ver.withdrawn_reason}</div>}
                {ver.note && <div className="note">{ver.note}</div>}
                {!ver.withdrawn_at && ver.source_paths.length > 0 && (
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
          <PaperModeration paperId={p.id} owner={p.owner} />
        </aside>
      </div>
      <Discussion
        paperId={p.id}
        slug={p.slug}
        ownerId={p.owner}
        versions={p.versions.filter((x) => !x.withdrawn_at).map((x) => x.n)}
        macros={p.macros}
        comments={comments}
      />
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
