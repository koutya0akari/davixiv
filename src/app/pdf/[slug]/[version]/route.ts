import { getPaper } from "@/lib/data";
import { publicFileUrl } from "@/lib/env";

// /pdf/<slug>/v<n> → その版の PDF へ転送する.
export async function GET(req: Request, ctx: RouteContext<"/pdf/[slug]/[version]">) {
  const { slug, version } = await ctx.params;
  const n = Number(/^v(\d+)$/.exec(version)?.[1]);
  const v = (await getPaper(slug))?.versions.find((x) => x.n === n);
  if (!v) return new Response("not found", { status: 404 });
  // 取り下げた版はファイルがないので, 概要のページの投稿履歴 (取り下げの理由) へ送る.
  if (v.withdrawn_at) return Response.redirect(new URL(`/abs/${slug}#v${n}`, req.url), 302);
  return Response.redirect(publicFileUrl(v.pdf_path), 302);
}
