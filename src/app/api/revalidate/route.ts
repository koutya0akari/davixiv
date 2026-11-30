import { revalidateTag } from "next/cache";

// 外部 (scripts/upload.ts など) から公開ページのキャッシュを破棄する. REVALIDATE_SECRET が要る.
export async function POST(req: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("forbidden", { status: 403 });
  }
  revalidateTag("papers", { expire: 0 });
  return Response.json({ ok: true });
}
