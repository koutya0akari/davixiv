"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  deleteComment,
  editComment,
  postComment,
  setLike,
  setResolved,
  type ActionResult,
} from "@/app/discussion-actions";
import { setCommentHidden } from "@/app/moderation-actions";
import { askAndReport } from "@/components/Moderation";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";
import { markRead } from "@/lib/supabase/notifications";
import { useAdmin } from "@/lib/supabase/use-admin";

/** サーバーで用意する 1 件のコメント (本文の HTML は KaTeX で描画済み). */
export type CommentView = {
  id: string;
  parentId: string | null;
  authorId: string;
  authorName: string;
  kind: "comment" | "suggestion";
  version: number | null;
  location: string | null;
  body: string;
  html: string;
  resolved: boolean;
  deleted: boolean;
  hidden: boolean;
  likeCount: number;
  created: string;
  edited: boolean;
};

type Props = {
  paperId: string;
  slug: string;
  ownerId: string;
  versions: number[];
  macros: Record<string, string>;
  comments: CommentView[];
};

type Filter = "all" | "suggestion" | "open";

export function Discussion({ paperId, slug, ownerId, versions, macros, comments }: Props) {
  const router = useRouter();
  const [user, setUser] = useState<string | null | undefined>(supabaseConfigured ? undefined : null);
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const admin = useAdmin();
  const [pending, startTransition] = useTransition();

  const idsKey = comments.map((c) => c.id).join(",");
  useEffect(() => {
    if (!supabaseConfigured) return;
    const supabase = getBrowserClient();
    supabase.auth.getUser().then(async ({ data }) => {
      const uid = data.user?.id ?? null;
      setUser(uid);
      const ids = idsKey ? idsKey.split(",") : [];
      if (!uid || !ids.length) return;
      markRead(ids); // このページで読めるコメントの通知は既読にする
      const { data: rows } = await supabase.from("comment_likes").select("comment_id").eq("user_id", uid).in("comment_id", ids);
      setLiked(new Set((rows ?? []).map((r) => r.comment_id as string)));
    });
  }, [idsKey]);

  /** 書き込みを送り, 通ったらページを読み直す. */
  function run(action: () => Promise<ActionResult>, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const r = await action();
      if (!r.ok) {
        setError(r.error);
        return;
      }
      after?.();
      router.refresh();
    });
  }

  async function toggleLike(c: CommentView) {
    const next = !liked.has(c.id);
    const before = likeCounts[c.id] ?? c.likeCount;
    const apply = (on: boolean, count: number) => {
      setLiked((s) => {
        const t = new Set(s);
        if (on) t.add(c.id);
        else t.delete(c.id);
        return t;
      });
      setLikeCounts((m) => ({ ...m, [c.id]: count }));
    };
    apply(next, before + (next ? 1 : -1));
    const r = await setLike("comment", c.id, next);
    if (!r.ok) {
      apply(!next, before);
      setError(r.error);
    }
  }

  const tops = comments.filter((c) => !c.parentId);
  const repliesOf = (id: string) => comments.filter((c) => c.parentId === id);
  const gone = (c: CommentView) => c.deleted || c.hidden;
  const isOpen = (c: CommentView) => c.kind === "suggestion" && !c.resolved && !gone(c);
  const shown = tops.filter((c) => {
    if (gone(c) && !repliesOf(c.id).some((r) => !gone(r))) return false;
    if (filter === "suggestion") return c.kind === "suggestion" && !gone(c);
    if (filter === "open") return isOpen(c);
    return true;
  });
  const nSuggest = tops.filter((c) => c.kind === "suggestion" && !gone(c)).length;
  const nOpen = tops.filter(isOpen).length;
  const loginHref = `/login?next=${encodeURIComponent(`/abs/${slug}`)}`;

  function item(c: CommentView, isReply: boolean) {
    const mine = user === c.authorId;
    const canModerate = mine || user === ownerId;
    if (gone(c))
      return (
        <article className="comment deleted" id={`c-${c.id}`} key={c.id}>
          <p className="muted">{c.deleted ? "このコメントは削除された." : "このコメントは管理者が非表示にした."}</p>
        </article>
      );
    return (
      <article className={`comment ${c.kind}`} id={`c-${c.id}`} key={c.id}>
        <header>
          <span className="who">{c.authorName}</span>
          {c.authorId === ownerId && <span className="badge owner">投稿者</span>}
          <a className="when" href={`#c-${c.id}`}>
            {c.created}
          </a>
          {c.edited && <span className="muted">(編集済み)</span>}
          {c.kind === "suggestion" && <span className="badge suggestion">改善提案</span>}
          {c.version && <span className="badge">v{c.version}</span>}
          {c.location && <span className="badge loc">{c.location}</span>}
          {c.kind === "suggestion" && (
            <span className={`badge ${c.resolved ? "done" : "open"}`}>{c.resolved ? "対応済み" : "未対応"}</span>
          )}
        </header>
        {editing === c.id ? (
          <Composer
            mode="edit"
            initialBody={c.body}
            versions={versions}
            macros={macros}
            busy={pending}
            onCancel={() => setEditing(null)}
            onSubmit={(v) => run(() => editComment(c.id, v.body), () => setEditing(null))}
          />
        ) : (
          <div className="comment-body abstract" dangerouslySetInnerHTML={{ __html: c.html }} />
        )}
        <footer>
          {user ? (
            <button className={`like small ${liked.has(c.id) ? "on" : ""}`} onClick={() => toggleLike(c)} aria-pressed={liked.has(c.id)}>
              {liked.has(c.id) ? "♥" : "♡"} {likeCounts[c.id] ?? c.likeCount}
            </button>
          ) : (
            <span className="like small">♡ {c.likeCount}</span>
          )}
          {user && !isReply && (
            <button className="linklike" onClick={() => setReplyTo(replyTo === c.id ? null : c.id)}>
              返信
            </button>
          )}
          {mine && editing !== c.id && (
            <button className="linklike" onClick={() => setEditing(c.id)}>
              編集
            </button>
          )}
          {c.kind === "suggestion" && canModerate && (
            <button className="linklike" disabled={pending} onClick={() => run(() => setResolved(c.id, !c.resolved))}>
              {c.resolved ? "未対応に戻す" : "対応済みにする"}
            </button>
          )}
          {canModerate && (
            <button
              className="linklike danger"
              disabled={pending}
              onClick={() => {
                if (window.confirm("このコメントを削除する. 元には戻せない.")) run(() => deleteComment(c.id));
              }}
            >
              削除
            </button>
          )}
          {user && !mine && (
            <button
              className="linklike"
              disabled={pending}
              onClick={async () => {
                const r = await askAndReport({ paperId, commentId: c.id });
                setError(r?.error ? r.text : null);
                setNotice(r && !r.error ? r.text : null);
              }}
            >
              通報
            </button>
          )}
          {admin && (
            <button className="linklike danger" disabled={pending} onClick={() => run(() => setCommentHidden(c.id, true))}>
              非表示 (管理者)
            </button>
          )}
        </footer>
      </article>
    );
  }

  return (
    <section className="discussion" id="discussion">
      <h2>議論</h2>
      <div className="filters" role="tablist">
        {(
          [
            ["all", `すべて (${tops.filter((c) => !gone(c)).length})`],
            ["suggestion", `改善提案 (${nSuggest})`],
            ["open", `未対応 (${nOpen})`],
          ] as [Filter, string][]
        ).map(([f, label]) => (
          <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
            {label}
          </button>
        ))}
      </div>

      {error && <p className="err">{error}</p>}
      {notice && <p className="ok">{notice}</p>}

      {user === undefined ? null : user === null ? (
        <p className="muted">
          <Link href={loginHref}>ログイン</Link> するとコメントや改善提案を書ける.
        </p>
      ) : (
        <Composer
          mode="new"
          versions={versions}
          macros={macros}
          busy={pending}
          onSubmit={(v, reset) => run(() => postComment({ paperId, parentId: null, ...v }), reset)}
        />
      )}

      {shown.length === 0 ? (
        <p className="empty">{filter === "all" ? "まだコメントはない." : "該当するものはない."}</p>
      ) : (
        <ol className="threads">
          {shown.map((c) => (
            <li key={c.id} className="thread">
              {item(c, false)}
              {(repliesOf(c.id).length > 0 || replyTo === c.id) && (
                <div className="replies">
                  {repliesOf(c.id).map((r) => item(r, true))}
                  {replyTo === c.id && (
                    <Composer
                      mode="reply"
                      versions={versions}
                      macros={macros}
                      busy={pending}
                      onCancel={() => setReplyTo(null)}
                      onSubmit={(v, reset) =>
                        run(
                          () => postComment({ paperId, parentId: c.id, ...v, kind: "comment", location: "" }),
                          () => {
                            reset();
                            setReplyTo(null);
                          },
                        )
                      }
                    />
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

type Draft = { kind: "comment" | "suggestion"; version: number | null; location: string; body: string };

function Composer({
  mode,
  initialBody = "",
  versions,
  macros,
  busy,
  onSubmit,
  onCancel,
}: {
  mode: "new" | "reply" | "edit";
  initialBody?: string;
  versions: number[];
  macros: Record<string, string>;
  busy: boolean;
  onSubmit: (d: Draft, reset: () => void) => void;
  onCancel?: () => void;
}) {
  const latest = versions.at(-1) ?? null;
  const [kind, setKind] = useState<Draft["kind"]>("comment");
  const [version, setVersion] = useState<number | null>(latest);
  const [location, setLocation] = useState("");
  const [body, setBody] = useState(initialBody);
  const [preview, setPreview] = useState<string | null>(null);

  const reset = () => {
    setKind("comment");
    setLocation("");
    setBody("");
    setPreview(null);
  };

  async function togglePreview() {
    if (preview !== null) return setPreview(null);
    const { markdownMath } = await import("@/lib/render");
    setPreview(markdownMath(body, macros));
  }

  return (
    <form
      className={`composer ${mode}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim()) return;
        onSubmit({ kind, version, location, body }, reset);
      }}
    >
      {mode === "new" && (
        <div className="composer-opts">
          <label>
            <input type="radio" name="kind" checked={kind === "comment"} onChange={() => setKind("comment")} /> コメント
          </label>
          <label>
            <input type="radio" name="kind" checked={kind === "suggestion"} onChange={() => setKind("suggestion")} /> 改善提案
          </label>
          {versions.length > 0 && (
            <label>
              対象の版{" "}
              <select value={version ?? ""} onChange={(e) => setVersion(e.target.value ? Number(e.target.value) : null)}>
                {[...versions].reverse().map((n) => (
                  <option key={n} value={n}>
                    v{n}
                  </option>
                ))}
                <option value="">指定しない</option>
              </select>
            </label>
          )}
          {kind === "suggestion" && (
            <input
              type="text"
              className="loc-input"
              value={location}
              maxLength={200}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="箇所 (例: 定理 3.5 の証明, p.12)"
            />
          )}
        </div>
      )}
      <textarea
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          if (preview !== null) setPreview(null);
        }}
        maxLength={10000}
        placeholder={
          mode === "reply" ? "返信 (Markdown と $数式$)" : kind === "suggestion" ? "どこをどう直すとよいか (Markdown と $数式$)" : "コメント (Markdown と $数式$. 原稿のマクロも使える)"
        }
        rows={mode === "new" ? 5 : 3}
      />
      {preview !== null && <div className="preview abstract" dangerouslySetInnerHTML={{ __html: preview }} />}
      <div className="composer-actions">
        <button className="button" type="submit" disabled={busy || !body.trim()}>
          {mode === "edit" ? "保存" : mode === "reply" ? "返信する" : kind === "suggestion" ? "改善提案を送る" : "コメントする"}
        </button>
        <button type="button" className="linklike" onClick={togglePreview} disabled={!body.trim()}>
          {preview !== null ? "プレビューを閉じる" : "プレビュー"}
        </button>
        {onCancel && (
          <button type="button" className="linklike" onClick={onCancel}>
            やめる
          </button>
        )}
      </div>
    </form>
  );
}
