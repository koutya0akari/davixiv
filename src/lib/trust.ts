// 原稿の確かさと利用条件についての, 投稿者の申告. 値は supabase/migrations の check 制約と合わせる.
// scripts/upload.ts からも読むので, ほかのモジュールに頼らない.

export const REVIEW_LEVELS = {
  unread: { label: "未確認", hint: "投稿者はまだ中身を確かめていない" },
  read: { label: "通読した", hint: "投稿者が最後まで読んだ. 証明の細部までは確かめていない" },
  proofs: { label: "証明まで確認", hint: "投稿者が証明や計算を追って確かめた" },
} as const;

export const AI_USES = {
  none: { label: "使っていない" },
  partial: { label: "一部で使った" },
  mostly: { label: "主に AI が書いた" },
} as const;

export const LICENSES = {
  "cc-by-4.0": { label: "CC BY 4.0", hint: "著作者を示せば, 転載も改変もできる", url: "https://creativecommons.org/licenses/by/4.0/deed.ja" },
  "cc-by-sa-4.0": {
    label: "CC BY-SA 4.0",
    hint: "著作者を示し, 改変したものも同じ条件で公開すれば, 転載も改変もできる",
    url: "https://creativecommons.org/licenses/by-sa/4.0/deed.ja",
  },
  "cc0-1.0": { label: "CC0 1.0", hint: "権利を放棄し, 誰でも自由に使える", url: "https://creativecommons.org/publicdomain/zero/1.0/deed.ja" },
  reserved: { label: "著作権を保持", hint: "読むのは自由だが, 転載や改変には投稿者の許可が要る", url: null },
} as const;

export type ReviewLevel = keyof typeof REVIEW_LEVELS;
export type AiUse = keyof typeof AI_USES;
export type License = keyof typeof LICENSES;

/** null は未記入 (この欄ができる前の原稿). */
export type Trust = { review_level: ReviewLevel | null; ai_use: AiUse | null; license: License | null };

const FIELDS = [
  ["review_level", REVIEW_LEVELS, "確認の度合い"],
  ["ai_use", AI_USES, "AI の利用"],
  ["license", LICENSES, "ライセンス"],
] as const;

/** 申告を確かめ, 誤りがあれば文を返す. before は改訂前の値で, すでに書いた欄は未記入に戻せない (新しい投稿では null を渡し, すべて必須). */
export function trustError(t: Trust, before: Trust | null): string | null {
  for (const [key, options, name] of FIELDS) {
    const v = t[key];
    if (v === null) {
      if (!before || before[key] !== null) return `${name}を選ぶ.`;
    } else if (typeof v !== "string" || !Object.hasOwn(options, v)) return `${name}が不正である.`;
  }
  return null;
}
