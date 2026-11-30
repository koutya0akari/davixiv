// 公開データの読み取り. 結果はキャッシュし, 投稿・改訂のたびに "papers" タグで破棄する.
import { cacheLife, cacheTag } from "next/cache";
import { supabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";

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
  uploader: { display_name: string } | null;
};

export type Paper = {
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
  owner_profile: { display_name: string } | null;
  versions: Version[];
};

const PAPER_SELECT = `*,
  owner_profile:profiles!papers_owner_fkey(display_name),
  versions(n, pdf_path, source_paths, pages, note, created_at, uploader:profiles!versions_uploaded_by_fkey(display_name))`;

function normalize(p: Paper): Paper {
  return { ...p, versions: [...(p.versions ?? [])].sort((a, b) => a.n - b.n) };
}

export async function getCategories(): Promise<Category[]> {
  "use cache";
  cacheTag("categories");
  cacheLife("days");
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
export async function getPapers(): Promise<Paper[]> {
  "use cache";
  cacheTag("papers");
  cacheLife("hours");
  if (!supabaseConfigured) return [];
  const { data, error } = await createPublicClient()
    .from("papers")
    .select(PAPER_SELECT)
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`原稿を読めない: ${error.message}`);
  // 版のない原稿 (登録の途中や, API を直接呼んで作られたもの) は一覧に出さない.
  return (data as Paper[]).map(normalize).filter((p) => p.versions.length > 0);
}

export async function getPaper(slug: string): Promise<Paper | null> {
  "use cache";
  cacheTag("papers");
  cacheLife("hours");
  if (!supabaseConfigured) return null;
  const { data, error } = await createPublicClient()
    .from("papers")
    .select(PAPER_SELECT)
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`原稿を読めない: ${error.message}`);
  return data ? normalize(data as Paper) : null;
}

export function latest(p: Paper): Version | undefined {
  return p.versions.at(-1);
}

export function fmtDate(iso: string, withTime = false): string {
  const d = new Date(iso);
  const opts: Intl.DateTimeFormatOptions = { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit" };
  if (withTime) Object.assign(opts, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleString("sv-SE", opts);
}
