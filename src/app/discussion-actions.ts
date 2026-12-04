"use server";
// 議論 (コメント・改善提案) といいねの書き込み. 権限は supabase/schema.sql の RLS とトリガーでも守る.
import { updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type ActionResult = { ok: true } | { ok: false; error: string };

const BODY_MAX = 10000;
const LOCATION_MAX = 200;

/** トリガーが投げる "comment_xxx: 説明" から説明だけを取り出す. */
function dbError(e: { message: string; code?: string }): string {
  const m = /^comment_\w+: (.*)$/.exec(e.message);
  return m ? m[1] : e.message;
}

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

const NOT_LOGGED_IN: ActionResult = { ok: false, error: "ログインしていない. ログインし直してから再度送信する." };

export async function postComment(input: {
  paperId: string;
  parentId: string | null;
  kind: "comment" | "suggestion";
  version: number | null;
  location: string;
  body: string;
}): Promise<ActionResult> {
  const { supabase, user } = await session();
  if (!user) return NOT_LOGGED_IN;
  const body = input.body.trim();
  const location = input.location.trim();
  if (!body) return { ok: false, error: "本文が空である." };
  if (body.length > BODY_MAX) return { ok: false, error: `本文は ${BODY_MAX} 文字までにする.` };
  if (location.length > LOCATION_MAX) return { ok: false, error: `箇所は ${LOCATION_MAX} 文字までにする.` };
  if (input.kind !== "comment" && input.kind !== "suggestion") return { ok: false, error: "種類が不正である." };
  if (input.version !== null && (!Number.isInteger(input.version) || input.version < 1))
    return { ok: false, error: "版が不正である." };
  const { error } = await supabase.from("comments").insert({
    paper_id: input.paperId,
    parent_id: input.parentId,
    author: user.id,
    kind: input.kind,
    version: input.version,
    location: location || null,
    body,
  });
  if (error) return { ok: false, error: `送信できない: ${dbError(error)}` };
  updateTag("papers");
  return { ok: true };
}

/** コメントの列を書き換える. RLS で弾かれると 0 行になるので, それも失敗として返す. */
async function updateComment(id: string, fields: Record<string, unknown>): Promise<ActionResult> {
  const { supabase, user } = await session();
  if (!user) return NOT_LOGGED_IN;
  const { data, error } = await supabase.from("comments").update(fields).eq("id", id).select("id");
  if (error) return { ok: false, error: dbError(error) };
  if (!data?.length) return { ok: false, error: "このコメントを書き換える権限がない." };
  updateTag("papers");
  return { ok: true };
}

export async function editComment(id: string, body: string): Promise<ActionResult> {
  const b = body.trim();
  if (!b) return { ok: false, error: "本文が空である." };
  if (b.length > BODY_MAX) return { ok: false, error: `本文は ${BODY_MAX} 文字までにする.` };
  return updateComment(id, { body: b });
}

export async function deleteComment(id: string): Promise<ActionResult> {
  return updateComment(id, { deleted: true });
}

export async function setResolved(id: string, resolved: boolean): Promise<ActionResult> {
  return updateComment(id, { resolved });
}

export async function setLike(target: "paper" | "comment", id: string, like: boolean): Promise<ActionResult> {
  const { supabase, user } = await session();
  if (!user) return NOT_LOGGED_IN;
  const table = target === "paper" ? "paper_likes" : "comment_likes";
  const key = target === "paper" ? "paper_id" : "comment_id";
  if (like) {
    const { error } = await supabase.from(table).insert({ [key]: id, user_id: user.id });
    if (error && error.code !== "23505") return { ok: false, error: error.message }; // 23505: すでにいいね済み
  } else {
    const { error } = await supabase.from(table).delete().eq(key, id).eq("user_id", user.id);
    if (error) return { ok: false, error: error.message };
  }
  updateTag("papers");
  return { ok: true };
}
