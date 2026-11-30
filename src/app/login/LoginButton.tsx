"use client";
import { useState } from "react";
import { supabaseConfigured } from "@/lib/env";
import { getBrowserClient } from "@/lib/supabase/browser";

export function LoginButton() {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        className="button"
        disabled={!supabaseConfigured}
        onClick={async () => {
          const params = new URLSearchParams(window.location.search);
          const next = params.get("next") ?? "/";
          const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
          const { error } = await getBrowserClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
          if (error) setError(error.message);
        }}
      >
        Google でログイン
      </button>
      {error && <p className="err">{error}</p>}
    </>
  );
}
