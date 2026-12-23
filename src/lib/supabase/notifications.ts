import { getBrowserClient } from "./browser";

const CHANGED = "davixiv:notifications";

/** 未読の通知の件数. 数えられないときは 0 とし, ほかの表示を妨げない. */
export async function countUnread(): Promise<number> {
  const { count } = await getBrowserClient()
    .from("notifications")
    .select("comment_id", { count: "exact", head: true })
    .is("read_at", null);
  return count ?? 0;
}

/** 自分の未読の通知を既読にする. commentIds を渡すと, そのコメントの分だけにする. */
export async function markRead(commentIds?: string[]): Promise<string | null> {
  const query = getBrowserClient().from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  const { error } = await (commentIds ? query.in("comment_id", commentIds) : query);
  if (error) return error.message;
  window.dispatchEvent(new Event(CHANGED));
  return null;
}

/** 既読にしたときに呼ばれる. 戻り値で登録を外す. */
export function onNotificationsChanged(f: () => void): () => void {
  window.addEventListener(CHANGED, f);
  return () => window.removeEventListener(CHANGED, f);
}
