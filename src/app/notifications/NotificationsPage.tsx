"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";
import { markRead } from "@/lib/supabase/notifications";

const LIMIT = 100;

type Row = {
  comment_id: string;
  created_at: string;
  read_at: string | null;
  comment: {
    parent_id: string | null;
    kind: "comment" | "suggestion";
    body: string;
    author_profile: { display_name: string } | null;
    paper: { slug: string; title: string };
  };
};

const date = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Tokyo", dateStyle: "short", timeStyle: "short" });
const excerpt = (s: string) => (s.length > 200 ? `${s.slice(0, 200)}…` : s);

export function NotificationsPage() {
  const [rows, setRows] = useState<Row[] | null | undefined>(supabaseConfigured ? undefined : null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const supabase = getBrowserClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return setRows(null);
      const { data: found, error } = await supabase
        .from("notifications")
        .select(
          "comment_id, created_at, read_at, comment:comments(parent_id, kind, body, author_profile:profiles!comments_author_fkey(display_name), paper:papers(slug, title))",
        )
        .order("created_at", { ascending: false })
        .limit(LIMIT);
      if (error) return setError(`読めない: ${error.message}`);
      setRows(found as unknown as Row[]);
    });
  }, []);

  if (error && !rows) return <p className="err">{error}</p>;
  if (rows === undefined) return <p className="muted">読み込み中…</p>;
  if (rows === null)
    return (
      <p>
        <Link href="/login?next=/notifications">ログイン</Link> すると, 自分の原稿へのコメントと返信の通知がここに出る.
      </p>
    );
  if (rows.length === 0) return <p className="empty">通知はない. 自分の原稿へのコメントと, 自分が加わった議論への返信がここに出る.</p>;

  return (
    <>
      {error && <p className="err">{error}</p>}
      {/* 一覧に出しきれない古い未読もあり得るので, 上限まであるときはいつも出す. */}
      {(rows.length === LIMIT || rows.some((r) => !r.read_at)) && (
        <p>
          <button
            className="button secondary"
            onClick={async () => {
              const failed = await markRead();
              setError(failed && `既読にできない: ${failed}`);
              if (!failed) setRows(rows.map((r) => ({ ...r, read_at: r.read_at ?? new Date().toISOString() })));
            }}
          >
            すべて既読にする
          </button>
        </p>
      )}
      <ul className="mine">
        {rows.map(({ comment: c, ...r }) => (
          <li key={r.comment_id}>
            {!r.read_at && <span className="badge open">未読</span>}
            <span className="muted">{date(r.created_at)}</span>
            <Link href={`/abs/${c.paper.slug}#c-${r.comment_id}`}>{c.paper.title}</Link>
            <span>
              {c.author_profile?.display_name ?? "?"} さんの{c.parent_id ? "返信" : c.kind === "suggestion" ? "改善提案" : "コメント"}
            </span>
            <p className="quote muted">{excerpt(c.body)}</p>
          </li>
        ))}
      </ul>
      {rows.length === LIMIT && <p className="hint">新しいものから {LIMIT} 件までを出している.</p>}
    </>
  );
}
