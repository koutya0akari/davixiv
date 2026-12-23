"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { deleteLatestVersion, deletePaper, withdrawVersion, type DeleteResult } from "@/app/actions";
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

type VersionInfo = { n: number; withdrawn: boolean };

/** 改訂のページの下に置く, 投稿者だけに見える削除と取り下げの操作. 権限の確認はサーバーとデータベースで別に行う. */
export function DangerZone({ owner, slug, versions }: { owner: string; slug: string; versions: VersionInfo[] }) {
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

  const active = versions.filter((v) => !v.withdrawn);
  const last = versions.reduce<VersionInfo | null>((a, v) => (!a || v.n > a.n ? v : a), null);
  // 最新の版の削除は, 最新の版が読める状態で, 消した後にも読める版が残るときだけ.
  const latest = last && !last.withdrawn && active.length > 1 ? last.n : null;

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
      {active.length > 1 && (
        <div className="danger-row">
          <div>
            <strong>過去の版を取り下げる</strong>
            <p className="hint">
              PDF と TeX を消し, 投稿履歴には「取り下げ」として番号を残す. 番号は詰めないので, 印字した版番号やリンクとずれない.
              読める版が 1 つは残るようにする.
            </p>
            <ul className="withdraw-list">
              {[...active].reverse().map((v) => (
                <li key={v.n}>
                  <button
                    className="linklike danger"
                    disabled={pending}
                    onClick={() => {
                      const reason = window.prompt(
                        `v${v.n} を取り下げる. PDF と TeX が消え, 元には戻せない.\n取り下げの理由 (履歴に表示される. 空でもよい):`,
                        "",
                      );
                      if (reason === null) return;
                      run(
                        () => withdrawVersion(slug, v.n, reason),
                        (r) => {
                          setNotice(r.warning ?? `v${v.n} を取り下げた.`);
                          router.refresh();
                        },
                      );
                    }}
                  >
                    v{v.n} を取り下げる
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {latest !== null && (
        <div className="danger-row">
          <div>
            <strong>最新の版 v{latest} を削除</strong>
            <p className="hint">
              上げた直後の誤りを取り消す. 履歴からも消え, 次に投稿する版がもう一度 v{latest} になる.
              すでに読まれたかもしれない版は, 削除ではなく取り下げにする.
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
