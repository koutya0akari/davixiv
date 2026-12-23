"use client";
import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import type { ActionResult } from "@/app/discussion-actions";
import { handleReport, setCommentHidden, setPaperHidden } from "@/app/moderation-actions";
import { publicFileUrl } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";
import { useAdmin } from "@/lib/supabase/use-admin";

type PaperRef = { id: string; slug: string; title: string; hidden_at: string | null };
type Report = {
  id: string;
  reason: string;
  created_at: string;
  paper: PaperRef;
  comment: { id: string; body: string; hidden: boolean; deleted: boolean } | null;
  reporter: { display_name: string } | null;
};
type HiddenPaper = PaperRef & { hidden_reason: string; versions: { n: number; pdf_path: string; withdrawn_at: string | null }[] };
type HiddenComment = { comment_id: string; body: string; comment: { paper: { slug: string } } };
type Data = { reports: Report[]; papers: HiddenPaper[]; comments: HiddenComment[] };

async function load(): Promise<Data> {
  const sb = getBrowserClient();
  const [reports, papers, comments] = await Promise.all([
    sb
      .from("reports")
      .select(
        "id, reason, created_at, paper:papers!reports_paper_id_fkey(id, slug, title, hidden_at), comment:comments!reports_comment_id_fkey(id, body, hidden, deleted), reporter:profiles(display_name)",
      )
      .is("handled_at", null)
      .order("created_at"),
    sb
      .from("papers")
      .select("id, slug, title, hidden_at, hidden_reason, versions(n, pdf_path, withdrawn_at)")
      .not("hidden_at", "is", null)
      .order("hidden_at", { ascending: false }),
    sb.from("hidden_comments").select("comment_id, body, comment:comments(paper:papers(slug))").order("created_at", { ascending: false }),
  ]);
  const failed = reports.error ?? papers.error ?? comments.error;
  if (failed) throw new Error(failed.message);
  return {
    reports: reports.data as unknown as Report[],
    papers: papers.data as HiddenPaper[],
    comments: comments.data as unknown as HiddenComment[],
  };
}

const date = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Tokyo", dateStyle: "short", timeStyle: "short" });

/** 管理者だけの画面. 管理者でない人には, データベースが何も返さない. */
export function AdminPage() {
  const admin = useAdmin();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const reload = useCallback(
    () =>
      load().then(setData, (e: unknown) => setError(`読めない: ${e instanceof Error ? e.message : String(e)}`)),
    [],
  );
  useEffect(() => {
    if (admin) reload();
  }, [admin, reload]);

  function run(action: () => Promise<ActionResult>) {
    setError(null);
    startTransition(async () => {
      const r = await action();
      if (!r.ok) setError(r.error);
      await reload();
    });
  }

  if (admin === false)
    return (
      <p>
        このページを使えるのは管理者だけである. 管理者なら <Link href="/login?next=/admin">ログイン</Link> する.
      </p>
    );
  if (!data) return error ? <p className="err">{error}</p> : <p className="muted">読み込み中…</p>;

  return (
    <>
      {error && <p className="err">{error}</p>}
      <h2>未対応の通報 ({data.reports.length})</h2>
      {data.reports.length === 0 && <p className="empty">未対応の通報はない.</p>}
      <ul className="mine">
        {data.reports.map((r) => (
          <li key={r.id}>
            <span className="muted">{date(r.created_at)}</span>
            {r.paper.hidden_at ? <span>{r.paper.title}</span> : <Link href={`/abs/${r.paper.slug}`}>{r.paper.title}</Link>}
            <span className="muted">
              {r.comment ? "コメント" : "原稿"} · 通報者 {r.reporter?.display_name ?? "?"}
            </span>
            {r.comment && !r.comment.deleted && !r.comment.hidden && (
              <button className="linklike danger" disabled={pending} onClick={() => run(() => setCommentHidden(r.comment!.id, true))}>
                コメントを非表示
              </button>
            )}
            {!r.comment && !r.paper.hidden_at && (
              <button
                className="linklike danger"
                disabled={pending}
                onClick={() => {
                  const reason = window.prompt("この原稿を非表示にする. 理由は投稿者にも見える.");
                  if (reason !== null) run(() => setPaperHidden(r.paper.id, true, reason));
                }}
              >
                原稿を非表示
              </button>
            )}
            <button className="linklike" disabled={pending} onClick={() => run(() => handleReport(r.id))}>
              対応済みにする
            </button>
            <p className="quote">理由: {r.reason}</p>
            {r.comment && (
              <p className="quote muted">
                {r.comment.deleted ? "(削除されたコメント)" : r.comment.hidden ? "(非表示にしたコメント)" : `コメント: ${r.comment.body}`}
              </p>
            )}
          </li>
        ))}
      </ul>

      <h2>非表示の原稿 ({data.papers.length})</h2>
      {data.papers.length === 0 && <p className="empty">非表示の原稿はない.</p>}
      <ul className="mine">
        {data.papers.map((p) => {
          const v = p.versions.filter((x) => !x.withdrawn_at).sort((a, b) => b.n - a.n)[0];
          return (
            <li key={p.id}>
              <span className="id">{p.slug}</span>
              <span>{p.title}</span>
              {v && <a href={publicFileUrl(v.pdf_path)}>PDF</a>}
              <button className="linklike" disabled={pending} onClick={() => run(() => setPaperHidden(p.id, false))}>
                公開に戻す
              </button>
              {p.hidden_reason && <p className="quote">理由: {p.hidden_reason}</p>}
            </li>
          );
        })}
      </ul>

      <h2>非表示のコメント ({data.comments.length})</h2>
      {data.comments.length === 0 && <p className="empty">非表示のコメントはない.</p>}
      <ul className="mine">
        {data.comments.map((c) => (
          <li key={c.comment_id}>
            <Link href={`/abs/${c.comment.paper.slug}#c-${c.comment_id}`}>{c.comment.paper.slug}</Link>
            <button className="linklike" disabled={pending} onClick={() => run(() => setCommentHidden(c.comment_id, false))}>
              公開に戻す
            </button>
            <p className="quote">{c.body}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
