"use server";
import { updateTag } from "next/cache";
import { SLUG_RE } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type SubmitInput = {
  mode: "new" | "revise";
  slug: string;
  category: string;
  crossLists: string[];
  title: string;
  subtitle: string;
  authors: string[];
  tags: string[];
  abstract: string;
  sections: string[];
  macros: Record<string, string>;
  note: string;
  /** 新しい版のファイル. revise で null なら情報の編集だけを行う. */
  files: { pdfPath: string; sourcePaths: string[]; pages: number | null } | null;
};

export type SubmitResult = { ok: true; slug: string; n: number | null } | { ok: false; error: string };

const clean = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

export async function submitPaper(input: SubmitInput): Promise<SubmitResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "ログインしていない. ログインし直してから再度送信する." };

  const slug = input.slug.trim();
  if (!SLUG_RE.test(slug)) return { ok: false, error: "スラッグは英小文字・数字・ハイフンで 2〜63 文字にする." };
  if (!input.title.trim()) return { ok: false, error: "タイトルが空である." };
  if (input.mode === "new" && !input.files) return { ok: false, error: "PDF がない." };
  if (input.files) {
    const own = (p: string) => p.startsWith(`${user.id}/`);
    if (!own(input.files.pdfPath) || !input.files.sourcePaths.every(own))
      return { ok: false, error: "ファイルの置き場所が不正である." };
  }
  const { data: cats } = await supabase.from("categories").select("code");
  const codes = new Set((cats ?? []).map((c) => c.code as string));
  if (!codes.has(input.category)) return { ok: false, error: `分野 ${input.category} がない.` };
  const crossLists = clean(input.crossLists).filter((c) => c !== input.category);
  const badCross = crossLists.filter((c) => !codes.has(c));
  if (badCross.length) return { ok: false, error: `分野 ${badCross.join(", ")} がない.` };

  const fields = {
    category: input.category,
    cross_lists: crossLists,
    title: input.title.trim(),
    subtitle: input.subtitle.trim() || null,
    authors: clean(input.authors),
    tags: clean(input.tags),
    abstract: input.abstract.trim(),
    sections: input.sections,
    macros: input.macros,
  };

  let paperId: string;
  if (input.mode === "new") {
    const { data, error } = await supabase
      .from("papers")
      .insert({ slug, owner: user.id, ...fields })
      .select("id")
      .single();
    if (error) {
      if (error.code === "23505") return { ok: false, error: `スラッグ ${slug} はすでに使われている.` };
      return { ok: false, error: `原稿を登録できない: ${error.message}` };
    }
    paperId = data.id;
  } else {
    const { data: paper } = await supabase.from("papers").select("id, owner").eq("slug", slug).maybeSingle();
    if (!paper) return { ok: false, error: `原稿 ${slug} がない.` };
    if (paper.owner !== user.id) return { ok: false, error: "この原稿を改訂できるのは投稿者だけである." };
    const { error } = await supabase.from("papers").update(fields).eq("id", paper.id);
    if (error) return { ok: false, error: `情報を更新できない: ${error.message}` };
    paperId = paper.id;
  }

  let n: number | null = null;
  if (input.files) {
    const { data, error } = await supabase
      .from("versions")
      .insert({
        paper_id: paperId,
        n: 0, // データベースのトリガーが採番する
        pdf_path: input.files.pdfPath,
        source_paths: input.files.sourcePaths,
        pages: input.files.pages,
        note: input.note.trim(),
        uploaded_by: user.id,
      })
      .select("n")
      .single();
    if (error) {
      if (input.mode === "new") await supabase.from("papers").delete().eq("id", paperId);
      return { ok: false, error: `版を登録できない: ${error.message}` };
    }
    n = data.n;
  }

  updateTag("papers");
  return { ok: true, slug, n };
}

export async function updateDisplayName(name: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "ログインしていない." };
  const display_name = name.trim();
  if (!display_name || display_name.length > 100) return { ok: false, error: "表示名は 1〜100 文字にする." };
  const { error } = await supabase.from("profiles").update({ display_name }).eq("id", user.id);
  if (error) return { ok: false, error: error.message };
  updateTag("papers");
  return { ok: true };
}
