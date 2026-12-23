import Link from "next/link";
import { MathText } from "@/components/Math";
import { ReviewBadge } from "@/components/ReviewBadge";
import { fmtDate, latest, type Paper } from "@/lib/data";

export function PaperEntry({ paper: p, crossList = false }: { paper: Paper; crossList?: boolean }) {
  const v = latest(p);
  const search = [p.title, p.subtitle ?? "", ...p.authors, ...p.tags, p.category, ...p.cross_lists, p.slug]
    .join(" ")
    .toLowerCase();
  return (
    <li className="entry" data-search={search}>
      <div className="entry-head">
        <Link className="id" href={`/abs/${p.slug}`}>
          {p.slug}
        </Link>
        {crossList && <span className="xl">cross-list</span>}
        <span className="links">
          [<a href={`/pdf/${p.slug}`}>pdf</a>]
        </span>
      </div>
      <div className="entry-title">
        <Link href={`/abs/${p.slug}`}>
          <MathText text={p.title} macros={p.macros} />
        </Link>
      </div>
      {p.subtitle && (
        <div className="entry-sub">
          <MathText text={p.subtitle} macros={p.macros} />
        </div>
      )}
      <div className="entry-meta">
        {p.authors.join(", ") || p.owner_profile?.display_name}
        {v && (
          <>
            {" "}
            · v{v.n} {fmtDate(v.created_at)}
            {v.pages ? ` · ${v.pages} ページ` : ""}
          </>
        )}
        {p.like_count > 0 && <> · ♡ {p.like_count}</>}
        {p.comment_count > 0 && (
          <>
            {" "}
            · <Link href={`/abs/${p.slug}#discussion`}>議論 {p.comment_count}</Link>
            {p.open_suggestion_count > 0 && ` (未対応の提案 ${p.open_suggestion_count})`}
          </>
        )}
      </div>
      <div className="entry-cats">
        <ReviewBadge level={p.review_level} inList />
        {[p.category, ...p.cross_lists].map((c) => (
          <Link key={c} className="cat" href={`/list/${c}`}>
            {c}
          </Link>
        ))}
      </div>
    </li>
  );
}

export function PaperList({ items }: { items: { paper: Paper; crossList?: boolean }[] }) {
  if (!items.length) return <p className="empty">まだ原稿はない.</p>;
  return (
    <ol className="entries">
      {items.map(({ paper, crossList }) => (
        <PaperEntry key={paper.id} paper={paper} crossList={crossList} />
      ))}
    </ol>
  );
}
