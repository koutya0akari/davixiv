"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";
import { countUnread, onNotificationsChanged } from "@/lib/supabase/notifications";

export type Account = { status: "loading" } | { status: "out" } | { status: "in"; name: string };

/** ログイン中の利用者と, 未読の通知の件数. */
export function useAccount(): { account: Account; unread: number } {
  const [account, setAccount] = useState<Account>(supabaseConfigured ? { status: "loading" } : { status: "out" });
  const [unread, setUnread] = useState(0);
  const pathname = usePathname();
  const loggedIn = account.status === "in";

  useEffect(() => {
    if (!supabaseConfigured) return;
    const supabase = getBrowserClient();
    const load = async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return setAccount({ status: "out" });
      const { data: prof } = await supabase.from("profiles").select("display_name").eq("id", data.user.id).maybeSingle();
      setAccount({ status: "in", name: prof?.display_name ?? data.user.email ?? "?" });
    };
    load();
    const { data: sub } = supabase.auth.onAuthStateChange(() => load());
    return () => sub.subscription.unsubscribe();
  }, []);

  // 未読の件数は, ページを移ったときと既読にしたときに数え直す.
  useEffect(() => {
    if (!loggedIn) return;
    const refresh = () => countUnread().then(setUnread);
    refresh();
    return onNotificationsChanged(refresh);
  }, [loggedIn, pathname]);

  return { account, unread: loggedIn ? unread : 0 };
}

export function UserMenu({ account, unread }: { account: Account; unread: number }) {
  if (account.status === "loading") return <span className="user-menu muted">…</span>;
  if (account.status === "out")
    return (
      <span className="user-menu">
        <Link href="/login">ログイン</Link>
      </span>
    );
  return (
    <span className="user-menu">
      <Link href="/submit">投稿する</Link>
      <Link href="/notifications">
        通知{unread > 0 && <span className="badge open unread">{unread}<span className="sr-only"> 件の未読</span></span>}
      </Link>
      <Link className="user-name" href="/me" title="管理画面">
        {account.name}
      </Link>
      <button
        className="linklike"
        onClick={async () => {
          await getBrowserClient().auth.signOut();
          // 通知や管理画面など, 本人にだけ見えるものが画面に残らないよう, ページごと読み直す.
          window.location.reload();
        }}
      >
        ログアウト
      </button>
    </span>
  );
}
