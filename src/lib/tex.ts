// TeX のソースから, サイトに載せる情報 (タイトル, 概要, 節の見出し, 数式マクロ) を読み取る.
// 完全な TeX の解釈はしない. 読み取れなかった項目は投稿フォームで手で直す.

export type TexInfo = {
  title: string | null;
  subtitle: string | null;
  abstract: string | null;
  sections: string[];
  macros: Record<string, string>;
};

/** % から行末までを消す. \% は文字なので残し, \\% (改行の直後のコメント) は消す. */
export function stripComments(s: string): string {
  return s.replace(/(^|[^\\])((?:\\\\)*)%.*$/gm, "$1$2");
}

/** s[i] === "{" から対応する "}" までの中身と, その直後の位置. */
function readGroup(s: string, i: number): [string | null, number] {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === "\\") {
      j++;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return [s.slice(i + 1, j), j + 1];
    }
  }
  return [null, s.length];
}

function skipWs(s: string, i: number): number {
  while (i < s.length && " \t\r\n".includes(s[i])) i++;
  return i;
}

/** 次の引数 ({...}, 制御綴, 一文字のどれか). */
function readArg(s: string, i: number): [string | null, number] {
  i = skipWs(s, i);
  if (i >= s.length) return [null, i];
  if (s[i] === "{") return readGroup(s, i);
  if (s[i] === "\\") {
    const m = /^\\([A-Za-z@]+|.)/.exec(s.slice(i));
    if (m) return [m[0], i + m[0].length];
  }
  return [s[i], i + 1];
}

/** 省略可能引数 [...]. なければ [null, i]. */
function readOpt(s: string, i: number): [string | null, number] {
  const j = skipWs(s, i);
  if (s[j] === "[") {
    const k = s.indexOf("]", j);
    if (k >= 0) return [s.slice(j + 1, k), k + 1];
  }
  return [null, i];
}

const MACRO_DEF =
  /\\(newcommand|renewcommand|providecommand|DeclareRobustCommand|DeclareMathOperator|def)(\*?)/g;

/** \newcommand などを KaTeX のマクロ表 ({"\\cF": "\\mathcal{F}"} の形) にする. */
export function texMacros(src: string): Record<string, string> {
  const macros: Record<string, string> = {};
  for (const m of src.matchAll(MACRO_DEF)) {
    const [, kind, star] = m;
    let i = m.index! + m[0].length;
    let name: string | null;
    let body: string | null;
    if (kind === "def") {
      const mm = /^\s*(\\[A-Za-z]+)((?:#\d)*)\s*\{/.exec(src.slice(i));
      if (!mm) continue;
      name = mm[1];
      [body] = readGroup(src, i + mm[0].length - 1);
    } else {
      [name, i] = readArg(src, i);
      name = name?.trim() ?? null;
      if (!name || !/^\\[A-Za-z]+$/.test(name)) continue;
      if (kind === "DeclareMathOperator") {
        const [text] = readArg(src, i);
        body = text === null ? null : `\\operatorname${star}{${text}}`;
      } else {
        [, i] = readOpt(src, i);
        const [def] = readOpt(src, i);
        if (def !== null) continue; // KaTeX のマクロは省略可能引数を扱えない
        [body] = readArg(src, i);
      }
    }
    if (body === null) continue;
    macros[name] = body.replace(/\\(ensuremath|xspace)(?![A-Za-z])/g, "").trim();
  }
  return macros;
}

/** \name[opt]{a1}...{an} を fn(a1, ..., an) で置き換える. */
function replaceCmd(t: string, name: string, nargs: number, fn: (...a: string[]) => string): string {
  const pat = new RegExp(`\\\\${name}(?![A-Za-z])`, "g");
  let out = "";
  let i = 0;
  for (;;) {
    pat.lastIndex = i;
    const m = pat.exec(t);
    if (!m) return out + t.slice(i);
    out += t.slice(i, m.index);
    let [, j] = readOpt(t, m.index + m[0].length);
    const args: string[] = [];
    for (let k = 0; k < nargs; k++) {
      const [a, j2] = readArg(t, j);
      args.push(a ?? "");
      j = j2;
    }
    out += fn(...args);
    i = j;
  }
}

export const MATH_SPLIT = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?:\\.|[^$\\])+?\$)/;

/** 見出し程度の TeX を, 数式 ($...$) を残したプレーンテキストにする. */
export function texInline(t: string): string {
  t = replaceCmd(t, "texorpdfstring", 2, (a) => a);
  for (const c of ["label", "cite", "footnote", "thanks", "index", "ref", "eqref"])
    t = replaceCmd(t, c, 1, () => "");
  for (const c of ["textbf", "textit", "emph", "textsf", "texttt", "textrm", "mbox", "textup", "textsc"])
    t = replaceCmd(t, c, 1, (a) => a);
  const parts = t.split(new RegExp(MATH_SPLIT.source));
  const out = parts.map((seg, k) => {
    if (k % 2) return seg;
    return seg
      .replace(
        /\\(tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge|bfseries|itshape|sffamily|ttfamily|rmfamily|upshape|normalfont)(?![A-Za-z])/g,
        "",
      )
      .replaceAll("\\S", "§")
      .replaceAll("~", " ")
      .replaceAll("\\,", " ")
      .replaceAll("\\&", "&")
      .replaceAll("---", "—")
      .replaceAll("--", "–")
      .replaceAll("``", "“")
      .replaceAll("''", "”")
      .replace(/\\[A-Za-z]+\*?/g, "")
      .replace(/[{}\\]/g, "");
  });
  return out.join("").replace(/\s+/g, " ").trim();
}

function roman(n: number): string {
  const t: [number, string][] = [[10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let s = "";
  for (const [v, r] of t) {
    while (n >= v) {
      s += r;
      n -= v;
    }
  }
  return s;
}

/** enumerate の label=(\Alph*) などから k 番目 (0 始まり) の見出しを作る. */
function enumLabel(opt: string | undefined, k: number): string | null {
  const fmt = opt && /label\s*=\s*([^,]*)/.exec(opt)?.[1].trim();
  if (!fmt) return null;
  return fmt
    .replace("\\Alph*", String.fromCharCode(65 + k))
    .replace("\\alph*", String.fromCharCode(97 + k))
    .replace("\\arabic*", String(k + 1))
    .replace("\\Roman*", roman(k + 1).toUpperCase())
    .replace("\\roman*", roman(k + 1))
    .replace(/[{}]/g, "");
}

/** 概要の節のような短い TeX を Markdown にする. 節への参照は番号にし, それ以外の相互参照は消す. */
function texBlockToMarkdown(body: string, secLabels: Record<string, string>): string {
  body = replaceCmd(body, "addcontentsline", 3, () => "");
  body = body.replace(/\\cite(?:\[([^\]]*)\])?\{([^}]*)\}/g, (_, opt, keys) => `[${keys}${opt ? `, ${opt}` : ""}]`);
  body = body.replace(/\\ref\{([^}]*)\}/g, (m, key) => secLabels[key] ?? m);
  const out: string[] = [];
  const parts = body.split(/(\\begin\{(?:enumerate|itemize)\}(?:\[[^\]]*\])?[\s\S]*?\\end\{(?:enumerate|itemize)\})/);
  parts.forEach((part, i) => {
    if (i % 2 === 0) {
      for (const para of part.split(/\n\s*\n/)) {
        const t = texInline(para);
        if (t) out.push(t);
      }
      return;
    }
    const m = /^\\begin\{(enumerate|itemize)\}(?:\[([^\]]*)\])?([\s\S]*)\\end\{\1\}$/.exec(part)!;
    const [, env, opt, inner] = m;
    const items = inner.split(/\\item(?![A-Za-z])/).slice(1);
    out.push(
      items
        .map((it, k) => {
          const label = env === "enumerate" ? enumLabel(opt, k) : null;
          const text = texInline(it);
          if (env === "enumerate" && !label) return `${k + 1}. ${text}`;
          return `- ${label ? `${label} ` : ""}${text}`;
        })
        .join("\n"),
    );
  });
  return out
    .join("\n\n")
    .replace(/\s*[(（]\s*(?:定理|命題|補題|系|定義|注意|例|§|節)?\s*[)）]/g, "")
    .trim();
}

export function parseTex(source: string): TexInfo {
  const src = stripComments(source);
  const info: TexInfo = { title: null, subtitle: null, abstract: null, sections: [], macros: texMacros(src) };
  const tm = /\\title\s*(?:\[[^\]]*\])?\s*\{/.exec(src);
  if (tm) {
    const [body] = readGroup(src, tm.index + tm[0].length - 1);
    if (body) {
      const parts = body
        .split(/\\\\(?:\[[^\]]*\])?/)
        .map(texInline)
        .filter(Boolean);
      if (parts.length) {
        info.title = parts[0];
        info.subtitle = parts.slice(1).join(" ") || null;
      }
    }
  }
  const am = /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/.exec(src);
  if (am) {
    info.abstract =
      am[1]
        .split(/\n\s*\n/)
        .map(texInline)
        .filter(Boolean)
        .join("\n\n") || null;
  }
  const doc = src.split("\\begin{document}").at(-1)!;
  const appendixAt = doc.search(/\\appendix(?![A-Za-z])/);
  const secLabels: Record<string, string> = {};
  let num = 0;
  let app = 0;
  for (const m of doc.matchAll(/\\section\s*(?:\[[^\]]*\])?\s*\{/g)) {
    const [body, end] = readGroup(doc, m.index! + m[0].length - 1);
    if (!body) continue;
    info.sections.push(texInline(body));
    const inAppendix = appendixAt >= 0 && m.index! > appendixAt;
    const label = inAppendix ? String.fromCharCode(65 + app++) : String(++num);
    const key = /\\label\{([^}]*)\}/.exec(body)?.[1] ?? /^\s*\\label\{([^}]*)\}/.exec(doc.slice(end))?.[1];
    if (key) secLabels[key] = label;
  }
  if (!info.abstract) {
    const sm = /\\section\*\s*\{\s*(?:概要|要旨|Abstract)\s*\}([\s\S]*?)(?=\\section|\\end\{document\}|$)/.exec(doc);
    if (sm) info.abstract = texBlockToMarkdown(sm[1], secLabels) || null;
  }
  return info;
}

/** TeX ファイル名からスラッグの候補を作る (animated_flat_cotangent.tex → animated-flat-cotangent). */
export function slugFromFilename(name: string): string {
  return name
    .replace(/\.[^.]*$/, "")
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}
