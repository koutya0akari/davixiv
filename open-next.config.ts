import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";

// https://opennext.js.org/cloudflare/caching
export default defineCloudflareConfig({
  // ページと 'use cache' の結果は R2 に置く.
  incrementalCache: r2IncrementalCache,
  // updateTag("papers") の時刻は D1 に置く (すぐに全リージョンで見える).
  tagCache: d1NextTagCache,
  // 古いページの作り直しは Durable Object の列で行う.
  queue: doQueue,
  // cacheComponents (PPR) を使うので false のままにする.
  enableCacheInterception: false,
});
