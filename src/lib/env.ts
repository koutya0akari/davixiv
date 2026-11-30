// Supabase の接続先. NEXT_PUBLIC_ の値はブラウザにも埋め込まれる (公開してよい鍵だけを置く).
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

export const BUCKET = "papers";

export function publicFileUrl(path: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${encoded}`;
}

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;
