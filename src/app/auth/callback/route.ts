import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** ログイン後の戻り先. 同じサイトの中の URL だけを許す (`/\evil.com` のような外部への転送を防ぐ). */
function safeNext(next: string | null, origin: string): URL {
  try {
    const dest = new URL(next ?? "/", origin);
    if (dest.origin === origin) return dest;
  } catch {
    // 解釈できない値はトップへ戻す.
  }
  return new URL("/", origin);
}

// Google からの戻り先. 認可コードをセッションに換えて, 元のページへ戻す.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"), url.origin);
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(next);
  }
  return NextResponse.redirect(new URL("/login?error=1", url.origin));
}
