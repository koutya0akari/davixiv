"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";

/** 原稿の投稿者本人にだけ「新しい版を投稿」を見せる (権限の確認はサーバー側で別に行う). */
export function OwnerActions({ owner, slug }: { owner: string; slug: string }) {
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => {
    if (!supabaseConfigured) return;
    getBrowserClient()
      .auth.getUser()
      .then(({ data }) => setIsOwner(data.user?.id === owner));
  }, [owner]);
  if (!isOwner) return null;
  return (
    <Link className="button secondary" href={`/abs/${slug}/revise`}>
      新しい版を投稿 / 情報を編集
    </Link>
  );
}
