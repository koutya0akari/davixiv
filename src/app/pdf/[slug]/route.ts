import { getPaper, latest } from "@/lib/data";
import { publicFileUrl } from "@/lib/env";

// /pdf/<slug> → 最新版の PDF へ転送する.
export async function GET(_req: Request, ctx: RouteContext<"/pdf/[slug]">) {
  const { slug } = await ctx.params;
  const p = await getPaper(slug);
  const v = p && latest(p);
  if (!v) return new Response("not found", { status: 404 });
  return Response.redirect(publicFileUrl(v.pdf_path), 302);
}
