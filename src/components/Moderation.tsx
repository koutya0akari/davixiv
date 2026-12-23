"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { report, setPaperHidden } from "@/app/moderation-actions";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";
import { useAdmin } from "@/lib/supabase/use-admin";

/** 理由を聞いて通報する. 送ったかやめたかを文で返す. */
export async function askAndReport(target: { paperId: string; commentId: string | null }): Promise<{ text: string; error: boolean } | null> {
  const reason = window.prompt("通報の理由を書く (著作権, 個人情報, 嫌がらせなど). 管理者だけが読む.");
  if (!reason?.trim()) return null;
  const r = await report(target, reason);
  return r.ok ? { text: "通報を送った. 管理者が確かめる.", error: false } : { text: r.error, error: true };
}

/** 原稿のページに置く通報の入口と, 管理者だけに見える非表示の操作. */
export function PaperModeration({ paperId, owner }: { paperId: string; owner: string }) {
  const router = useRouter();
  const admin = useAdmin();
  const [user, setUser] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    if (!supabaseConfigured) return;
    getBrowserClient()
      .auth.getUser()
      .then(({ data }) => setUser(data.user?.id ?? null));
  }, []);

  return (
    <div className="moderation">
      {user === null ? (
        <Link href="/rules#report">この原稿を通報する</Link>
      ) : (
        user !== owner && (
          <button
            className="linklike"
            disabled={pending}
            onClick={() => startTransition(async () => setMsg(await askAndReport({ paperId, commentId: null })))}
          >
            この原稿を通報する
          </button>
        )
      )}
      {admin && (
        <button
          className="linklike danger"
          disabled={pending}
          onClick={() => {
            const reason = window.prompt("この原稿を非表示にする. 理由は投稿者にも見える.");
            if (reason === null) return;
            startTransition(async () => {
              const r = await setPaperHidden(paperId, true, reason);
              if (r.ok) router.push("/admin");
              else setMsg({ text: r.error, error: true });
            });
          }}
        >
          非表示にする (管理者)
        </button>
      )}
      {msg && <p className={msg.error ? "err" : "ok"}>{msg.text}</p>}
    </div>
  );
}
