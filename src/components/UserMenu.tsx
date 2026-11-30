"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";

type State = { status: "loading" } | { status: "out" } | { status: "in"; name: string };

export function UserMenu() {
  const [state, setState] = useState<State>(supabaseConfigured ? { status: "loading" } : { status: "out" });
  const router = useRouter();

  useEffect(() => {
    if (!supabaseConfigured) return;
    const supabase = getBrowserClient();
    const load = async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return setState({ status: "out" });
      const { data: prof } = await supabase.from("profiles").select("display_name").eq("id", data.user.id).maybeSingle();
      setState({ status: "in", name: prof?.display_name ?? data.user.email ?? "?" });
    };
    load();
    const { data: sub } = supabase.auth.onAuthStateChange(() => load());
    return () => sub.subscription.unsubscribe();
  }, []);

  if (state.status === "loading") return <span className="user-menu muted">…</span>;
  if (state.status === "out")
    return (
      <span className="user-menu">
        <Link href="/login">ログイン</Link>
      </span>
    );
  return (
    <span className="user-menu">
      <Link href="/submit">投稿する</Link>
      <Link href="/me" title="管理画面">
        {state.name}
      </Link>
      <button
        className="linklike"
        onClick={async () => {
          await getBrowserClient().auth.signOut();
          router.refresh();
        }}
      >
        ログアウト
      </button>
    </span>
  );
}
