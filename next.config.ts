import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents は使わない. Cloudflare Workers (OpenNext) ではまだ正式に動かない (src/lib/data.ts を参照).
};

export default nextConfig;

// `next dev` で wrangler.jsonc の束縛 (R2, D1 など) を使えるようにする.
// https://opennext.js.org/cloudflare/get-started
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
initOpenNextCloudflareForDev();
