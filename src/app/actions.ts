"use server";
import { updateTag } from "next/cache";
import { isRejected } from "@/lib/db-error";
import { BUCKET, SLUG_RE, isOwnPath } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { trustError, type Trust } from "@/lib/trust";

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
  trust: Trust;
  /** 新しい版のファイル. revise で null なら情報の編集だけを行う.
   *  n は PDF に印字した版番号. データベースの採番と違えば (同時に改訂されたなど) 登録しない. */
  files: { n: number; pdfPath: string; sourcePaths: string[]; pages: number | null } | null;
};

/** 失敗のときの registered は, 版の登録が済んだか, 済んだかもしれないこと (送ったファイルを消してはいけない) を表す. */
export type SubmitResult = { ok: true; slug: string; n: number | null } | { ok: false; error: string; registered?: boolean };

const clean = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

// 大きさの上限 (supabase/migrations の check 制約と合わせる).
const LIMITS = { authors: 100, tags: 50, crossLists: 10, sections: 500, sectionsChars: 50000, macrosChars: 100000, sources: 50 };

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
    const own = (p: string) => isOwnPath(p, user.id);
    if (!own(input.files.pdfPath) || !input.files.sourcePaths.every(own))
      return { ok: false, error: "ファイルの置き場所が不正である." };
    if (input.files.sourcePaths.length > LIMITS.sources) return { ok: false, error: `ソースは ${LIMITS.sources} 個までにする.` };
    if (!Number.isInteger(input.files.n) || input.files.n < 1) return { ok: false, error: "版番号が不正である." };
  }
  const authors = clean(input.authors);
  const tags = clean(input.tags);
  if (authors.length > LIMITS.authors) return { ok: false, error: `著者は ${LIMITS.authors} 人までにする.` };
  if (tags.length > LIMITS.tags) return { ok: false, error: `タグは ${LIMITS.tags} 個までにする.` };
  if (
    !Array.isArray(input.sections) ||
    !input.sections.every((x) => typeof x === "string") ||
    input.sections.length > LIMITS.sections ||
    input.sections.join("").length > LIMITS.sectionsChars
  )
    return { ok: false, error: "目次が大きすぎる." };
  const macros = input.macros ?? {};
  if (
    typeof macros !== "object" ||
    Array.isArray(macros) ||
    !Object.values(macros).every((x) => typeof x === "string") ||
    JSON.stringify(macros).length > LIMITS.macrosChars
  )
    return { ok: false, error: "数式マクロが大きすぎる." };
  const { data: cats } = await supabase.from("categories").select("code");
  const codes = new Set((cats ?? []).map((c) => c.code as string));
  if (!codes.has(input.category)) return { ok: false, error: `分野 ${input.category} がない.` };
  const crossLists = clean(input.crossLists).filter((c) => c !== input.category);
  const badCross = crossLists.filter((c) => !codes.has(c));
  if (badCross.length) return { ok: false, error: `分野 ${badCross.join(", ")} がない.` };
  if (crossLists.length > LIMITS.crossLists) return { ok: false, error: `副分野は ${LIMITS.crossLists} 個までにする.` };

  const trust: Trust = {
    review_level: input.trust?.review_level ?? null,
    ai_use: input.trust?.ai_use ?? null,
    license: input.trust?.license ?? null,
  };

  const fields = {
    category: input.category,
    cross_lists: crossLists,
    title: input.title.trim(),
    subtitle: input.subtitle.trim() || null,
    authors,
    tags,
    abstract: input.abstract.trim(),
    sections: input.sections,
    macros,
    ...trust,
  };

  let paperId: string;
  if (input.mode === "new") {
    const bad = trustError(trust, null);
    if (bad) return { ok: false, error: bad };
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
    const { data: paper } = await supabase.from("papers").select("id, owner, review_level, ai_use, license").eq("slug", slug).maybeSingle();
    if (!paper) return { ok: false, error: `原稿 ${slug} がない.` };
    if (paper.owner !== user.id) return { ok: false, error: "この原稿を改訂できるのは投稿者だけである." };
    const bad = trustError(trust, paper as Trust);
    if (bad) return { ok: false, error: bad };
    paperId = paper.id;
  }

  let n: number | null = null;
  if (input.files) {
    const { data, error } = await supabase
      .from("versions")
      .insert({
        paper_id: paperId,
        n: input.files.n, // トリガーが採番と照らし合わせ, 違えば拒む
        pdf_path: input.files.pdfPath,
        source_paths: input.files.sourcePaths,
        pages: input.files.pages,
        note: input.note.trim(),
        uploaded_by: user.id,
      })
      .select("n")
      .single();
    if (error && !isRejected(error)) {
      updateTag("papers");
      return {
        ok: false,
        registered: true,
        error: `版を登録できたかどうかわからない (${error.message}). 原稿のページを開いて, 新しい版があるかを確かめる.`,
      };
    }
    if (error) {
      if (input.mode === "new") await supabase.from("papers").delete().eq("id", paperId);
      if (error.message.includes("version_conflict"))
        return { ok: false, error: "ほかの版が先に登録された. ページを読み込み直してから, もう一度送信する." };
      return { ok: false, error: `版を登録できない: ${error.message}` };
    }
    n = data.n;
  }

  // 改訂では, 版の登録が通ってから情報を書き換える (版番号の衝突で拒まれた送信が情報だけ上書きしないように).
  if (input.mode === "revise") {
    const { error } = await supabase.from("papers").update(fields).eq("id", paperId);
    if (error) {
      updateTag("papers");
      return {
        ok: false,
        registered: n !== null,
        error: n === null ? `情報を更新できない: ${error.message}` : `v${n} は登録したが, 情報を更新できない: ${error.message}`,
      };
    }
  }

  updateTag("papers");
  return { ok: true, slug, n };
}

export type DeleteResult = { ok: true; warning?: string } | { ok: false; error: string };

type OwnVersion = { n: number; pdf_path: string; source_paths: string[]; withdrawn_at?: string | null };
type OwnPaper = { id: string; versions: OwnVersion[] };

/** ログイン中の利用者が投稿者である原稿を, 版のファイルの場所と一緒に読む. */
async function loadOwnPaper(slug: string): Promise<{ supabase: Awaited<ReturnType<typeof createClient>>; paper: OwnPaper } | string> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "ログインしていない.";
  const { data } = await supabase
    .from("papers")
    .select("id, owner, versions(*)")
    .eq("slug", slug)
    .maybeSingle();
  if (!data) return `原稿 ${slug} がない.`;
  if (data.owner !== user.id) return "削除できるのは原稿の投稿者だけである.";
  return { supabase, paper: data as OwnPaper };
}

/** Storage からファイルを消す. 消せなかったときは警告の文を返す (データベースの行はすでに消えている). */
async function removeFiles(supabase: Awaited<ReturnType<typeof createClient>>, paths: string[]): Promise<string | undefined> {
  if (!paths.length) return undefined;
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  return error ? `ページは消したが, ファイルの一部を消せなかった (${error.message}).` : undefined;
}

// 取り下げた版のファイルはすでに消えている.
const filesOf = (v: OwnVersion) => (v.withdrawn_at ? [] : [v.pdf_path, ...(v.source_paths ?? [])]);
const isActive = (v: OwnVersion) => !v.withdrawn_at;

/** 原稿を, すべての版・コメント・いいねとファイルごと消す. 投稿者だけができる. */
export async function deletePaper(slug: string): Promise<DeleteResult> {
  const r = await loadOwnPaper(slug);
  if (typeof r === "string") return { ok: false, error: r };
  const { supabase, paper } = r;
  // 行を先に消す (ファイルだけ消えて壊れたページが残らないように). 版・コメント・いいねは外部キーで一緒に消える.
  const { data, error } = await supabase.from("papers").delete().eq("id", paper.id).select("id");
  if (error) return { ok: false, error: `原稿を削除できない: ${error.message}` };
  if (!data?.length) return { ok: false, error: "原稿を削除する権限がない." };
  const warning = await removeFiles(supabase, paper.versions.flatMap(filesOf));
  updateTag("papers");
  return { ok: true, warning };
}

/** 最新の版だけを消す (誤って上げた版の取り消し). 版が 1 つしかないときは原稿ごと消す (deletePaper). */
export async function deleteLatestVersion(slug: string): Promise<DeleteResult> {
  const r = await loadOwnPaper(slug);
  if (typeof r === "string") return { ok: false, error: r };
  const { supabase, paper } = r;
  const latest = paper.versions.reduce<OwnVersion | null>((a, v) => (!a || v.n > a.n ? v : a), null);
  if (!latest) return { ok: false, error: "版がない." };
  if (!paper.versions.some((v) => v.n !== latest.n && isActive(v)))
    return { ok: false, error: "ほかに読める版がない. 原稿ごと削除する." };
  const { data, error } = await supabase
    .from("versions")
    .delete()
    .eq("paper_id", paper.id)
    .eq("n", latest.n)
    .select("n");
  if (error) return { ok: false, error: `版を削除できない: ${error.message}` };
  if (!data?.length) return { ok: false, error: `v${latest.n} を削除できない (ほかの版が先に登録されたか, 権限がない).` };
  const warning = await removeFiles(supabase, filesOf(latest));
  updateTag("papers");
  return { ok: true, warning };
}

/** 過去の版を取り下げる. 番号と履歴の行は残し, PDF とソース のファイルを消す. */
export async function withdrawVersion(slug: string, n: number, reason: string): Promise<DeleteResult> {
  const r = await loadOwnPaper(slug);
  if (typeof r === "string") return { ok: false, error: r };
  const { supabase, paper } = r;
  const target = paper.versions.find((v) => v.n === n);
  if (!target) return { ok: false, error: `v${n} がない.` };
  if (!isActive(target)) return { ok: false, error: `v${n} はすでに取り下げてある.` };
  if (!paper.versions.some((v) => v.n !== n && isActive(v)))
    return { ok: false, error: "ほかに読める版がない. すべて消すなら原稿ごと削除する." };
  const withdrawn_reason = reason.trim().slice(0, 500);
  const { data, error } = await supabase
    .from("versions")
    // 日時はトリガーが now() に置き換える.
    .update({ withdrawn_at: new Date().toISOString(), withdrawn_reason })
    .eq("paper_id", paper.id)
    .eq("n", n)
    .select("n");
  if (error) {
    const m = /^version_\w+: (.*)$/.exec(error.message);
    return { ok: false, error: m ? `${m[1]}.` : `v${n} を取り下げられない: ${error.message}` };
  }
  if (!data?.length) return { ok: false, error: `v${n} を取り下げる権限がない.` };
  const warning = await removeFiles(supabase, filesOf(target));
  updateTag("papers");
  return { ok: true, warning: warning && `v${n} は取り下げたが, ${warning.replace(/^ページは消したが, /, "")}` };
}

export async function updateDisplayName(name: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "ログインしていない." };
  const display_name = name.trim();
  if (!display_name || display_name.length > 100) return { ok: false, error: "表示名は 1〜100 文字にする." };
  const { data: before } = await supabase.from("profiles").select("display_name").eq("id", user.id).single();
  const { error } = await supabase.from("profiles").update({ display_name }).eq("id", user.id);
  if (error) return { ok: false, error: error.message };

  // 著者欄は投稿時の表示名を文字列で持つので, 自分の原稿にある古い名前を新しい名前に置き換える.
  const old = before?.display_name;
  let failed = 0;
  if (old && old !== display_name) {
    const { data: papers } = await supabase.from("papers").select("id, authors").eq("owner", user.id).contains("authors", [old]);
    for (const p of papers ?? []) {
      const authors = [...new Set((p.authors as string[]).map((a) => (a === old ? display_name : a)))];
      const { error: e } = await supabase.from("papers").update({ authors }).eq("id", p.id);
      if (e) failed++;
    }
  }
  updateTag("papers");
  if (failed) return { ok: false, error: `表示名は変えたが, ${failed} 本の原稿の著者欄を書き換えられなかった.` };
  return { ok: true };
}
