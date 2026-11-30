"use client";

/** 直後の一覧 (li[data-search]) を入力文字列で絞り込む. */
export function Filter({ target }: { target: string }) {
  return (
    <input
      className="filter"
      type="search"
      placeholder="タイトル・著者・分野・タグで絞り込む"
      autoComplete="off"
      onChange={(e) => {
        const words = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
        document.querySelectorAll<HTMLElement>(`${target} li[data-search]`).forEach((li) => {
          const s = li.dataset.search ?? "";
          li.hidden = !words.every((w) => s.includes(w));
        });
      }}
    />
  );
}
