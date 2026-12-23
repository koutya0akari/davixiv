// 公開データの読み取り. 結果はキャッシュし, 投稿・改訂のたびに "papers" タグで破棄する.
//
// 'use cache' (Cache Components) ではなく unstable_cache を使う. Cloudflare Workers (OpenNext) では
// Cache Components がまだ正式に動かず, キャッシュを破棄した直後の再描画が 500 や応答なしになるため.
// https://github.com/opennextjs/opennextjs-cloudflare/pull/1318
// https://github.com/opennextjs/opennextjs-cloudflare/issues/1464
import { unstable_cache } from "next/cache";
import { supabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";
import type { Trust } from "@/lib/trust";

export type Category = {
  code: string;
  grp: string;
  grp_order: number;
  sort: number;
  name: string;
  ja: string;
  description: string;
};

export type Version = {
  n: number;
  pdf_path: string;
  source_paths: string[];
  pages: number | null;
  note: string;
  created_at: string;
  /** 取り下げた日時 (取り下げていなければ null). 取り下げた版はファイルが消えていて, 番号と履歴だけが残る. */
  withdrawn_at: string | null;
  withdrawn_reason: string;
  uploader: { display_name: string } | null;
};

export type Paper = Trust & {
  id: string;
  slug: string;
  owner: string;
  category: string;
  cross_lists: string[];
  title: string;
  subtitle: string | null;
  authors: string[];
  abstract: string;
  tags: string[];
  sections: string[];
  macros: Record<string, string>;
  created_at: string;
  updated_at: string;
  like_count: number;
  comment_count: number;
  /** まだ対応済みになっていない改善提案の数. */
  open_suggestion_count: number;
  owner_profile: { display_name: string } | null;
  versions: Version[];
  /** getPaper だけが読む. */
  comments?: Comment[];
};

export type Comment = {
  id: string;
  parent_id: string | null;
  author: string;
  kind: "comment" | "suggestion";
  version: number | null;
  location: string | null;
  body: string;
  resolved: boolean;
  deleted: boolean;
  /** 管理者が非表示にした. 本文は空で届く. */
  hidden: boolean;
  like_count: number;
  created_at: string;
  updated_at: string;
  author_profile: { display_name: string } | null;
};

const PAPER_SELECT = `*,
  owner_profile:profiles!papers_owner_fkey(display_name),
  versions(*, uploader:profiles!versions_uploaded_by_fkey(display_name))`;

const COMMENT_SELECT = `comments(id, parent_id, author, kind, version, location, body, resolved, deleted, hidden, like_count,
  created_at, updated_at, author_profile:profiles!comments_author_fkey(display_name))`;

function normalize(p: Paper): Paper {
  return {
    ...p,
    versions: [...(p.versions ?? [])]
      .map((v) => ({ ...v, withdrawn_at: v.withdrawn_at ?? null, withdrawn_reason: v.withdrawn_reason ?? "" }))
      .sort((a, b) => a.n - b.n),
    comments: p.comments && [...p.comments].sort((a, b) => a.created_at.localeCompare(b.created_at)),
  };
}

// ビルド中に読んだ結果は, 公開後の読み取りでは使わない (鍵を分ける). ビルドから公開までの間の投稿や削除は
// 古い方のキャッシュしか破棄しないので, 使い回すと新しい方に反映されないまま残る.
const PHASE = process.env.NEXT_PHASE === "phase-production-build" ? "build" : "run";

const DAY = 60 * 60 * 24;
const HOUR = 60 * 60;

export const getCategories = unstable_cache(loadCategories, ["categories"], { tags: ["categories"], revalidate: DAY });

async function loadCategories(): Promise<Category[]> {
  if (!supabaseConfigured) return [];
  const { data, error } = await createPublicClient()
    .from("categories")
    .select("*")
    .order("grp_order")
    .order("sort");
  if (error) throw new Error(`分野を読めない: ${error.message}`);
  return data as Category[];
}

/** すべての原稿 (更新の新しい順). */
export const getPapers = unstable_cache(loadPapers, ["papers", PHASE], { tags: ["papers"], revalidate: HOUR });

async function loadPapers(): Promise<Paper[]> {
  if (!supabaseConfigured) return [];
  const { data, error } = await createPublicClient()
    .from("papers")
    .select(PAPER_SELECT)
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`原稿を読めない: ${error.message}`);
  // 読める版のない原稿 (登録の途中や, API を直接呼んで作られたもの) は一覧に出さない.
  return (data as Paper[]).map(normalize).filter((p) => latest(p));
}

export const getPaper = unstable_cache(loadPaper, ["paper"], { tags: ["papers"], revalidate: HOUR });

async function loadPaper(slug: string): Promise<Paper | null> {
  if (!supabaseConfigured) return null;
  const { data, error } = await createPublicClient()
    .from("papers")
    .select(`${PAPER_SELECT}, ${COMMENT_SELECT}`)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`原稿を読めない: ${error.message}`);
  return data ? normalize(data as Paper) : null;
}

/** 取り下げていない版のうち最新のもの. */
export function latest(p: Paper): Version | undefined {
  return p.versions.findLast((v) => !v.withdrawn_at);
}

export function fmtDate(iso: string, withTime = false): string {
  const d = new Date(iso);
  const opts: Intl.DateTimeFormatOptions = { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" };
  if (withTime) Object.assign(opts, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleString("sv-SE", opts);
}
