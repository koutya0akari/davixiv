// 数式つきのテキストと Markdown を HTML にする (サーバーで KaTeX を描画する).
import katex from "katex";
import { Marked, type Tokens } from "marked";
import { MATH_SPLIT } from "@/lib/tex";

export type Macros = Record<string, string>;

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function renderMath(src: string, macros: Macros): string {
  let display = false;
  let body: string;
  if (src.startsWith("$$") || src.startsWith("\\[")) {
    display = true;
    body = src.slice(2, -2);
  } else if (src.startsWith("\\(")) {
    body = src.slice(2, -2);
  } else {
    body = src.slice(1, -1);
  }
  return katex.renderToString(body, {
    displayMode: display,
    throwOnError: false,
    strict: "ignore",
    macros: { ...macros },
  });
}

/** 数式 ($...$ など) を含む一行のテキスト. */
export function mathText(text: string, macros: Macros = {}): string {
  return text
    .split(new RegExp(MATH_SPLIT.source))
    .map((seg, k) => (k % 2 ? renderMath(seg, macros) : escapeHtml(seg)))
    .join("");
}

function safeHref(href: string): boolean {
  return /^(https?:|mailto:|\/|#)/i.test(href.trim());
}

// 数式は Markdown の解釈の前に私用領域の文字で挟んだ番号に置き換え, 解釈の後で KaTeX の HTML に戻す.
// 利用者が同じ文字を書いても衝突しないよう, 入力からはあらかじめ取り除く.
const OPEN = "\uE000";
const CLOSE = "\uE001";
const PLACEHOLDER = new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g");
let stash: string[] = [];

/** コードの中の数式は描画せず, 元の文字列に戻す. */
const restore = (s: string) => s.replace(PLACEHOLDER, (_, i) => stash[Number(i)] ?? "");

const md = new Marked({
  gfm: true,
  renderer: {
    codespan({ text }: Tokens.Codespan) {
      return `<code>${escapeHtml(restore(text))}</code>`;
    },
    code({ text, lang }: Tokens.Code) {
      const cls = lang ? ` class="language-${escapeHtml(lang.split(/\s/)[0])}"` : "";
      return `<pre><code${cls}>${escapeHtml(restore(text))}\n</code></pre>\n`;
    },
    // 生の HTML は書けないようにする (誰でも投稿できるため).
    html({ text }: Tokens.HTML | Tokens.Tag) {
      return escapeHtml(text);
    },
    link({ href, tokens }: Tokens.Link) {
      const inner = this.parser.parseInline(tokens);
      if (!safeHref(href)) return inner;
      return `<a href="${escapeHtml(href)}" rel="nofollow noopener">${inner}</a>`;
    },
    image({ text }: Tokens.Image) {
      return escapeHtml(text);
    },
  },
});

/** Markdown + 数式. */
export function markdownMath(src: string, macros: Macros = {}): string {
  const local: string[] = [];
  const protectedSrc = src.replace(/[\uE000\uE001]/g, "").replace(new RegExp(MATH_SPLIT.source, "g"), (m) => {
    local.push(m);
    return `${OPEN}${local.length - 1}${CLOSE}`;
  });
  stash = local; // md.parse は同期なので, 解釈の間だけ使う.
  try {
    const html = md.parse(protectedSrc, { async: false }) as string;
    return html.replace(PLACEHOLDER, (_, i) => {
      const m = local[Number(i)];
      return m === undefined ? "" : renderMath(m, macros);
    });
  } finally {
    stash = [];
  }
}
