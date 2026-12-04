"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { setLike } from "@/app/discussion-actions";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";

/** 原稿へのいいね. 押したかどうかは本人にしか見えない (件数だけが公開). */
export function PaperLike({ paperId, slug, count }: { paperId: string; slug: string; count: number }) {
  const [user, setUser] = useState<string | null | undefined>(supabaseConfigured ? undefined : null);
  const [liked, setLiked] = useState(false);
  const [shown, setShown] = useState(count);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const supabase = getBrowserClient();
    supabase.auth.getUser().then(async ({ data }) => {
      const uid = data.user?.id ?? null;
      setUser(uid);
      if (!uid) return;
      const { data: row } = await supabase.from("paper_likes").select("paper_id").eq("paper_id", paperId).eq("user_id", uid).maybeSingle();
      setLiked(!!row);
    });
  }, [paperId]);

  if (user === null)
    return (
      <Link className="like" href={`/login?next=${encodeURIComponent(`/abs/${slug}`)}`} title="ログインするといいねできる">
        ♡ {shown}
      </Link>
    );

  return (
    <>
      <button
        className={`like ${liked ? "on" : ""}`}
        disabled={busy || user === undefined}
        aria-pressed={liked}
        title={liked ? "いいねを取り消す" : "いいね"}
        onClick={async () => {
          const next = !liked;
          setBusy(true);
          setError(null);
          setLiked(next);
          setShown((c) => c + (next ? 1 : -1));
          const r = await setLike("paper", paperId, next);
          if (!r.ok) {
            setLiked(!next);
            setShown((c) => c - (next ? 1 : -1));
            setError(r.error);
          }
          setBusy(false);
        }}
      >
        {liked ? "♥" : "♡"} {shown}
      </button>
      {error && <div className="err">{error}</div>}
    </>
  );
}
