"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { deletePaper, updateDisplayName } from "@/app/actions";
import { confirmPaperDeletion } from "@/components/DangerZone";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";
import { useAdmin } from "@/lib/supabase/use-admin";

type Row = { slug: string; title: string; category: string; updated_at: string; versions: { n: number }[]; hidden_at: string | null; hidden_reason: string };

export function MyPage() {
  const admin = useAdmin();
  const [uid, setUid] = useState<string | null | undefined>(supabaseConfigured ? undefined : null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [listMsg, setListMsg] = useState<{ text: string; error: boolean } | null>(null);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const supabase = getBrowserClient();
    supabase.auth.getUser().then(async ({ data }) => {
      const u = data.user;
      setUid(u?.id ?? null);
      if (!u) return;
      setEmail(u.email ?? "");
      const [{ data: prof }, { data: papers }] = await Promise.all([
        supabase.from("profiles").select("display_name").eq("id", u.id).maybeSingle(),
        supabase.from("papers").select("slug, title, category, updated_at, versions(n), hidden_at, hidden_reason").eq("owner", u.id).order("updated_at", { ascending: false }),
      ]);
      setName(prof?.display_name ?? "");
      setRows((papers as Row[]) ?? []);
    });
  }, []);

  if (uid === undefined) return <p className="muted">読み込み中…</p>;
  if (uid === null)
    return (
      <p>
        <Link href="/login?next=/me">ログイン</Link> すると, 自分の原稿の一覧と改訂の入口がここに出る.
      </p>
    );

  return (
    <>
      <h2>表示名</h2>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await updateDisplayName(name);
          setMsg(r.ok ? "更新した." : (r.error ?? "失敗した."));
        }}
      >
        <div className="field">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="hint">投稿履歴に出る名前. 変えると, 自分の原稿の著者欄にある古い名前も置き換わる. ログイン中のアカウント: {email} (公開されない)</div>
        </div>
        <button className="button secondary" type="submit">
          保存
        </button>{" "}
        {msg && <span className="ok">{msg}</span>}
      </form>

      <h2>自分の原稿</h2>
      <p>
        <Link className="button" href="/submit">
          新しく投稿する
        </Link>
        {admin && (
          <>
            {" "}
            <Link className="button secondary" href="/admin">
              通報と非表示 (管理者)
            </Link>
          </>
        )}
      </p>
      {listMsg && <p className={listMsg.error ? "err" : "ok"}>{listMsg.text}</p>}
      {rows.length === 0 ? (
        <p className="empty">まだ原稿はない.</p>
      ) : (
        <ul className="mine">
          {rows.map((r) => (
            <li key={r.slug}>
              <span className="id">{r.slug}</span>
              {r.hidden_at ? <span>{r.title}</span> : <Link href={`/abs/${r.slug}`}>{r.title}</Link>}
              <span className="muted">
                {r.category} · v{Math.max(0, ...r.versions.map((v) => v.n))}
              </span>
              {r.hidden_at ? (
                <span className="badge withdrawn">管理者が非表示にした{r.hidden_reason && `: ${r.hidden_reason}`}</span>
              ) : (
                <Link href={`/abs/${r.slug}/revise`}>改訂</Link>
              )}
              <button
                className="linklike danger"
                disabled={deleting !== null}
                onClick={async () => {
                  if (!confirmPaperDeletion(r.slug)) return;
                  setDeleting(r.slug);
                  setListMsg(null);
                  const res = await deletePaper(r.slug);
                  setDeleting(null);
                  if (!res.ok) return setListMsg({ text: res.error, error: true });
                  setRows((xs) => xs.filter((x) => x.slug !== r.slug));
                  setListMsg({ text: res.warning ?? `${r.slug} を削除した.`, error: !!res.warning });
                }}
              >
                {deleting === r.slug ? "削除中…" : "削除"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
