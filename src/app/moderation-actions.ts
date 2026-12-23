"use server";
// 通報と, 管理者による非表示. 権限は supabase/migrations の RLS と関数が守る.
import { updateTag } from "next/cache";
import type { ActionResult } from "@/app/discussion-actions";
import { createClient } from "@/lib/supabase/server";

const REASON_MAX = 1000;

/** データベースが投げる "admin_xxx: 説明" や "report_xxx: 説明" から説明だけを取り出す. */
function dbError(e: { message: string }): string {
  return /^(?:admin|report)_\w+: (.*)$/.exec(e.message)?.[1] ?? e.message;
}

export async function report(target: { paperId: string; commentId: string | null }, reason: string): Promise<ActionResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "ログインしていない. ログインし直してから再度送信する." };
  const r = reason.trim();
  if (!r) return { ok: false, error: "理由が空である." };
  if (r.length > REASON_MAX) return { ok: false, error: `理由は ${REASON_MAX} 文字までにする.` };
  const { error } = await supabase.from("reports").insert({ paper_id: target.paperId, comment_id: target.commentId, reason: r });
  return error ? { ok: false, error: `通報できない: ${dbError(error)}` } : { ok: true };
}

export async function setPaperHidden(paperId: string, hide: boolean, reason = ""): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_paper_hidden", { paper: paperId, hide, reason });
  if (error) return { ok: false, error: dbError(error) };
  updateTag("papers");
  return { ok: true };
}

export async function setCommentHidden(commentId: string, hide: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_comment_hidden", { comment: commentId, hide });
  if (error) return { ok: false, error: dbError(error) };
  updateTag("papers");
  return { ok: true };
}

export async function handleReport(id: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("reports").update({ handled_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error) return { ok: false, error: dbError(error) };
  return data.length ? { ok: true } : { ok: false, error: "管理者だけができる." };
}
