// Supabase の接続先. NEXT_PUBLIC_ の値はブラウザにも埋め込まれる (公開してよい鍵だけを置く).
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

export const BUCKET = "papers";

export function publicFileUrl(path: string): string {
  // "." や ".." は %2E でもブラウザが親へ辿るので, 落としてバケットの外を指せないようにする.
  const encoded = path
    .split("/")
    .filter((seg) => seg !== "" && seg !== "." && seg !== "..")
    .map(encodeURIComponent)
    .join("/");
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${encoded}`;
}

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;

/** URL の一部を復号する. 不正な % の並び (すでに復号済みの「50%」など) では例外にせずそのまま返す. */
export function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** Storage のパスが利用者 uid のフォルダの中にあり, `..` などで外へ出ないか. */
export function isOwnPath(path: string, uid: string): boolean {
  return path.startsWith(`${uid}/`) && !path.split("/").some((seg) => seg === "" || seg === "." || seg === "..");
}
