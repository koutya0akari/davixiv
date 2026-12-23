import { REVIEW_LEVELS, type ReviewLevel } from "@/lib/trust";

/** 投稿者が申告した確認の度合い. */
export function ReviewBadge({ level, inList = false }: { level: ReviewLevel | null; inList?: boolean }) {
  const r = level && REVIEW_LEVELS[level];
  return (
    <span className={`badge review-${level ?? "none"}`} title={r ? r.hint : "投稿者が確認の度合いを書いていない"}>
      {r ? r.label : inList ? "確認: 未記入" : "未記入"}
    </span>
  );
}
