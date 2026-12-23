"use client";
import { useEffect, useState } from "react";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";

/** ログイン中の利用者が管理者か (調べている間は undefined). 表示を変えるだけで, 権限はデータベースが守る. */
export function useAdmin(): boolean | undefined {
  const [admin, setAdmin] = useState<boolean | undefined>(supabaseConfigured ? undefined : false);
  useEffect(() => {
    if (!supabaseConfigured) return;
    const supabase = getBrowserClient();
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return setAdmin(false);
      const { data: yes } = await supabase.rpc("is_admin");
      setAdmin(yes === true);
    });
  }, []);
  return admin;
}
