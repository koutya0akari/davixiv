"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { deleteLatestVersion, deletePaper, type DeleteResult } from "@/app/actions";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";

/** 原稿全体の削除の確認. スラッグを打ち込ませて, 取り違えて消すのを防ぐ. */
export function confirmPaperDeletion(slug: string): boolean {
  const typed = window.prompt(
    `原稿 ${slug} を, すべての版・PDF・TeX・コメント・いいねごと削除する. 元には戻せない.\n確認のため, スラッグ ${slug} を入力する.`,
  );
  if (typed === null) return false;
  if (typed.trim() !== slug) {
    window.alert("スラッグが一致しないので, 削除しなかった.");
    return false;
  }
  return true;
}

/** 改訂のページの下に置く, 投稿者だけに見える削除の操作. 権限の確認はサーバーとデータベースで別に行う. */
export function DangerZone({ owner, slug, versions }: { owner: string; slug: string; versions: number[] }) {
  const router = useRouter();
  const [isOwner, setIsOwner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!supabaseConfigured) return;
    getBrowserClient()
      .auth.getUser()
      .then(({ data }) => setIsOwner(data.user?.id === owner));
  }, [owner]);
  if (!isOwner) return null;

  const latest = versions.length ? Math.max(...versions) : null;

  function run(action: () => Promise<DeleteResult>, after: (r: DeleteResult & { ok: true }) => void) {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const r = await action();
      if (!r.ok) return setError(r.error);
      after(r);
    });
  }

  return (
    <section className="danger-zone">
      <h2>削除</h2>
      {latest !== null && versions.length > 1 && (
        <div className="danger-row">
          <div>
            <strong>最新の版 v{latest} を削除</strong>
            <p className="hint">
              誤って上げた版を取り消す. v{latest} の PDF と TeX が消え, 次に投稿する版がもう一度 v{latest} になる.
            </p>
          </div>
          <button
            className="button danger"
            disabled={pending}
            onClick={() => {
              if (!window.confirm(`v${latest} を削除する. 元には戻せない.`)) return;
              run(
                () => deleteLatestVersion(slug),
                (r) => {
                  setNotice(r.warning ?? `v${latest} を削除した.`);
                  router.refresh();
                },
              );
            }}
          >
            v{latest} を削除
          </button>
        </div>
      )}
      <div className="danger-row">
        <div>
          <strong>原稿を削除</strong>
          <p className="hint">すべての版の PDF と TeX, コメント, いいねが消える. スラッグ {slug} はまた使えるようになる.</p>
        </div>
        <button
          className="button danger"
          disabled={pending}
          onClick={() => {
            if (!confirmPaperDeletion(slug)) return;
            run(
              () => deletePaper(slug),
              (r) => {
                if (r.warning) window.alert(r.warning);
                router.push("/me");
              },
            );
          }}
        >
          原稿を削除
        </button>
      </div>
      {pending && <p className="muted">削除しています…</p>}
      {notice && <p className="ok">{notice}</p>}
      {error && <p className="err">{error}</p>}
    </section>
  );
}
