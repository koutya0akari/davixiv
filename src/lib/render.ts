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

const md = new Marked({
  gfm: true,
  renderer: {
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
  const stash: string[] = [];
  const protectedSrc = src.replace(new RegExp(MATH_SPLIT.source, "g"), (m) => {
    stash.push(m);
    return `KATEXMATH${stash.length - 1}KATEX`;
  });
  const html = md.parse(protectedSrc, { async: false }) as string;
  return html.replace(/KATEXMATH(\d+)KATEX/g, (_, i) => renderMath(stash[Number(i)], macros));
}
