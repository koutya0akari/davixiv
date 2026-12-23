// Typst のソースから, サイトに載せる情報 (タイトル, 概要, 節の見出し, 数式マクロ) を読み取る.
// 数式は TeX に変換して返すので, 保存と表示は TeX の原稿と同じ仕組みで扱える.
// 完全な Typst の解釈はしない. 読み取れなかった項目は投稿フォームで手で直す.
import { MATH_SPLIT, type TexInfo } from "./tex.ts";
import {
  balancedEnd,
  codePoint,
  defsToMacros,
  evalCode,
  mathEnd,
  readDef,
  skipCode,
  splitArgs,
  typstMathToTex,
  unquote,
  type TypstDef,
  type TypstScope,
} from "./typst-math.ts";

export type TypstInfo = TexInfo & {
  /** TeX に変換できなかった数式の名前 (立体の文字で表示される). */
  unsupported: string[];
};

const ABSTRACT = /^(?:概要|要旨|abstract)$/i;

/** コメントを消す. 文字列・コード片・URL の中の // は残す. */
export function stripTypstComments(s: string): string {
  const token = /(`{3,})[\s\S]*?\1|`[^`]*`|"(?:\\.|[^"\\\n])*"|https?:\/\/[^\s)\]"]*|\\[\s\S]|\/\*|\/\/[^\n]*/g;
  let out = "";
  let last = 0;
  for (let m = token.exec(s); m; m = token.exec(s)) {
    if (m[0] === "/*") {
      let depth = 1;
      let j = m.index + 2;
      while (j < s.length && depth) {
        const open = s.startsWith("/*", j);
        const close = !open && s.startsWith("*/", j);
        if (open) depth++;
        else if (close) depth--;
        j += open || close ? 2 : 1;
      }
      out += s.slice(last, m.index);
      last = token.lastIndex = j;
    } else if (m[0].startsWith("//")) {
      out += s.slice(last, m.index);
      last = token.lastIndex;
    }
  }
  return out + s.slice(last);
}

/** コード片の中身を同じ長さの空白にする (見出しや #let と間違えないように). */
function maskRaw(s: string): string {
  return s.replace(/(`{3,})[\s\S]*?\1|`[^`\n]*`/g, (m) => m.replace(/[^\n]/g, " "));
}

/** 文字列の中身も空白にする (文字列の中の title: などを引数と間違えないように). */
const maskStrings = (s: string) => s.replace(/"(?:\\.|[^"\\\n])*"/g, (m) => `"${" ".repeat(m.length - 2)}"`);

type Doc = {
  src: string;
  scope: TypstScope;
  /** #let の右辺のうち, 文章として使えるもの ([...] か "..."). */
  contents: Map<string, string>;
  labels: Set<string>;
  secLabels: Map<string, string>;
};

type Mode = "plain" | "markdown";
/** 見出し用のテキストでの強制改行 (\ や #linebreak()). タイトルと副題の区切りに使う. */
const BREAK = "\v";

/** Typst の文章を, 数式を $TeX$ にしたテキスト (見出し用) か Markdown (概要用) にする. */
function convert(s: string, mode: Mode, doc: Doc, depth = 0): string {
  if (depth > 20) return "";
  const md = mode === "markdown";
  const word = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  // * と _ は語の途中ではただの文字だが, 和文の字の間では強調になる (Typst と同じ).
  const inWord = (c: string | undefined) => word(c) && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(c!);
  let out = "";
  const math = (body: string, display: boolean) => {
    const tex = typstMathToTex(body, doc.scope);
    if (!tex) return "";
    return display && md ? `$$${tex}$$` : `$${tex}$`;
  };
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    const rest = (re: RegExp) => {
      re.lastIndex = i;
      return re.exec(s);
    };
    let m: RegExpExecArray | null;
    if (c === "\\") {
      if ((m = rest(/\\u\{([0-9a-fA-F]{1,6})\}/y))) {
        out += codePoint(m[1]);
        i += m[0].length;
      } else if (i + 1 >= s.length || /\s/.test(s[i + 1])) {
        out += md ? "  \n" : BREAK;
        i += rest(/\\[ \t]*\n?/y)![0].length;
      } else {
        out += md ? s.slice(i, i + 2) : s[i + 1];
        i += 2;
      }
    } else if (c === "$") {
      const e = mathEnd(s, i);
      if (e < 0) {
        out += md ? "\\$" : "";
        i++;
        continue;
      }
      const body = s.slice(i + 1, e - 1);
      out += math(body, /^\s/.test(body) && /\s$/.test(body));
      i = e;
    } else if (c === "`" && (m = rest(/(`+)([\s\S]*?)\1/y))) {
      out += md ? m[0] : m[2];
      i += m[0].length;
    } else if ((c === "*" || c === "_") && !(inWord(s[i - 1]) && inWord(s[i + 1]))) {
      if (md) out += c === "*" ? "**" : "*";
      i++;
    } else if (c === "@" && !word(s[i - 1]) && (m = rest(/@([\p{L}\p{N}_](?:[\p{L}\p{N}_:.-]*[\p{L}\p{N}_-])?)/uy))) {
      i += m[0].length;
      let extra = "";
      if (s[i] === "[") {
        const e = balancedEnd(s, i);
        if (e > 0) {
          extra = convert(s.slice(i + 1, e - 1), mode, doc, depth + 1).trim();
          i = e;
        }
      }
      out += reference(m[1], extra, doc);
    } else if (c === "<" && (m = rest(/<[\p{L}\p{N}_:.-]+>/uy))) {
      i += m[0].length;
    } else if (c === "#" && /^#let\b/.test(s.slice(i, i + 5))) {
      // この文章の中だけで有効な定義.
      const end = statementEnd(s, i);
      const statement = s.slice(i, end);
      doc = { ...doc, src: statement, contents: new Map(doc.contents), scope: { ...doc.scope, defs: new Map(doc.scope.defs) } };
      readLets(maskRaw(statement), doc, new Map());
      i = end;
    } else if (c === "#") {
      const r = codeText(s, i, mode, doc, depth);
      out += r.text;
      i = r.end;
    } else if ((m = rest(/https?:\/\/[^\s)\]"]*/y))) {
      out += m[0];
      i += m[0].length;
    } else if ((m = rest(/---|--|\.\.\.|~/y))) {
      out += { "---": "—", "--": "–", "...": "…", "~": " " }[m[0]];
      i += m[0].length;
    } else if (md && (i === 0 || /\n[ \t]*$/.test(s.slice(0, i))) && (m = rest(/\+(?=\s)|=+\s+/y))) {
      if (m[0] === "+") out += "1.";
      i += m[0].length;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** @key: 節なら番号, 文献なら [key]. 原稿の中の定理などは番号がわからないので消す. */
function reference(key: string, extra: string, doc: Doc): string {
  const n = doc.secLabels.get(key);
  if (n) return extra ? `${extra} ${n}` : `§${n}`;
  if (doc.labels.has(key)) return "";
  return `[${key}${extra ? `, ${extra}` : ""}]`;
}

/** 文章の中の #... を文章にする. */
function codeText(s: string, i: number, mode: Mode, doc: Doc, depth: number): { text: string; end: number } {
  const next = (e: number) => (s[e] === ";" ? e + 1 : e);
  const head = /#(let|set|show|import|include)\b/y;
  head.lastIndex = i;
  if (head.test(s)) return { text: "", end: statementEnd(s, i) };
  if (s[i + 1] === "[") {
    const e = balancedEnd(s, i + 1);
    if (e > 0) return { text: convert(s.slice(i + 2, e - 1), mode, doc, depth + 1), end: e };
  }
  const end = skipCode(s, i + 1);
  if (end <= i + 1) return { text: "#", end: i + 1 };
  const code = s.slice(i + 1, end);
  const name = /^[\p{L}_][\p{L}\p{M}\p{N}_-]*(?:\.[\p{L}_][\p{L}\p{N}_-]*)*/u.exec(code)?.[0] ?? "";
  const content = doc.contents.get(name);
  if (content !== undefined && code === name) return { text: expression(content, mode, doc, depth + 1) ?? "", end: next(end) };
  // 数式として読めるもの (#cF, #sym.arrow, 引数つきの定義).
  if (doc.scope.defs.has(name) || /^sym\./.test(name)) {
    const r = evalCode(s, i + 1, doc.scope);
    if (r?.node.tex) return { text: `$${r.node.tex}$`, end: next(r.end) };
  }
  // 引数を ( ) の中と後の [ ] に分ける.
  let args: string[] = [];
  const blocks: string[] = [];
  for (let j = name.length; j < code.length; ) {
    const e = balancedEnd(code, j);
    if (e < 0) break;
    if (code[j] === "(") args = splitArgs(code.slice(j + 1, e - 1));
    else if (code[j] === "[") blocks.push(code.slice(j + 1, e - 1));
    j = e;
  }
  const positional = args.filter((a) => !/^[\p{L}_][\p{L}\p{N}_-]*\s*:/u.test(a));
  const inner = () =>
    blocks.length
      ? blocks.map((b) => convert(b, mode, doc, depth + 1)).join("")
      : positional.map((a) => (/^["[]/.test(a) ? (expression(a, mode, doc, depth + 1) ?? "") : "")).join("");
  const md = mode === "markdown";
  let text: string;
  switch (name) {
    case "footnote":
    case "label":
    case "bibliography":
    case "outline":
    case "image":
    case "figure":
    case "table":
    case "metadata":
      text = "";
      break;
    case "h":
      text = " ";
      break;
    case "v":
    case "parbreak":
    case "pagebreak":
      text = "\n\n";
      break;
    case "linebreak":
      text = md ? "  \n" : BREAK;
      break;
    case "emph":
      text = md ? `*${inner().trim()}*` : inner();
      break;
    case "strong":
      text = md ? `**${inner().trim()}**` : inner();
      break;
    case "ref":
    case "cite": {
      const key = /^<([^>]+)>$/.exec(positional[0] ?? "")?.[1];
      const sup = args.map((a) => /^supplement\s*:\s*([\s\S]*)$/.exec(a)?.[1]).find(Boolean);
      text = key ? reference(key, sup ? (expression(sup, mode, doc, depth + 1) ?? "").trim() : "", doc) : "";
      break;
    }
    case "link": {
      const url = /^"((?:\\.|[^"\\])*)"$/.exec(positional[0] ?? "")?.[1];
      const label = blocks.length ? inner() : positional[1] ? (expression(positional[1], mode, doc, depth + 1) ?? "") : "";
      if (!url) text = label;
      else if (!md) text = label || unquote(url);
      else text = label ? `[${label}](${unquote(url)})` : unquote(url);
      break;
    }
    default:
      text = inner();
  }
  return { text, end: next(end) };
}

/** #let などの文の終わり. 括弧の外の改行か ; まで. */
function statementEnd(s: string, i: number): number {
  for (let j = i + 1; j < s.length; j++) {
    if (s[j] === "\n" || s[j] === ";") return j + 1;
    if (s[j] === '"') {
      const e = skipString(s, j);
      if (e > 0) j = e - 1;
    }
    if ("([{".includes(s[j])) {
      const e = balancedEnd(s, j);
      if (e > 0) j = e - 1;
    } else if (s[j] === "$") {
      const e = mathEnd(s, j);
      if (e > 0) j = e - 1;
    }
  }
  return s.length;
}

/** [...], "...", 名前のどれかを文章にする. ほかは null. */
function expression(src: string, mode: Mode, doc: Doc, depth = 0): string | null {
  const t = src.trim();
  if (depth > 20) return null;
  if (t[0] === "[") {
    const e = balancedEnd(t, 0);
    return e < 0 ? null : convert(t.slice(1, e - 1), mode, doc, depth + 1);
  }
  if (t[0] === '"') {
    const m = /^"((?:\\[\s\S]|[^"\\])*)"/.exec(t);
    return m && unquote(m[1]);
  }
  if (t[0] === "$" && mathEnd(t, 0) === t.length) return convert(t, mode, doc, depth + 1);
  const name = /^[\p{L}_][\p{L}\p{M}\p{N}_-]*/u.exec(t)?.[0];
  if (!name) return null;
  const content = doc.contents.get(name);
  if (content !== undefined && name === t) return expression(content, mode, doc, depth + 1);
  // text(...)[...] や align(center)[...] など.
  if (/^[([]/.test(t.slice(name.length)) && skipCode(t, 0) === t.length) return codeText(`#${t}`, 0, mode, doc, depth + 1).text;
  return null;
}

const CJK = "[\\u3000-\\u30ff\\u3400-\\u9fff\\uff00-\\uffef]";
// 和文の途中の改行は空白にしない.
const joinCjk = (s: string) => s.replace(new RegExp(`(${CJK})[ \\t]*\\n[ \\t]*(?=${CJK})`, "g"), "$1");
const oneLine = (s: string) => joinCjk(s).replace(/\s+/g, " ").trim();
const KEEP = new RegExp(`(${MATH_SPLIT.source.slice(1, -1)}|\`+[^\`]*\`+)`);
/** 番号のわからない相互参照を消した跡の空の括弧を取り除く. 数式とコードの中の括弧 (f() など) は残す. */
const dropEmptyRefs = (s: string) =>
  s
    .split(KEEP)
    .map((seg, k) => (k % 2 ? seg : seg.replace(/\s*[(（]\s*(?:定理|命題|補題|系|定義|注意|例|§|節)?\s*[)）]/g, "")))
    .join("");

function toMarkdown(src: string, doc: Doc): string {
  // 字下げが残ると Markdown のコードになるので, そろえて取り除く.
  const lines = src.replace(/^[ \t]*\n/, "").replace(/\s+$/, "").split("\n");
  const indents = lines.filter((l, k) => l.trim() && (k > 0 || /^\s/.test(l))).map((l) => /^[ \t]*/.exec(l)![0].length);
  const cut = indents.length ? Math.min(...indents) : 0;
  const body = lines
    .map((l) => l.slice(Math.min(cut, /^[ \t]*/.exec(l)![0].length)))
    .map((l) => (/^\s*[-+]\s/.test(l) ? l : l.replace(/^[ \t]+/, "")))
    .join("\n");
  const text = convert(body, "markdown", doc);
  return joinCjk(dropEmptyRefs(text))
    .replace(/[ \t]+\n(?!\n)/g, (m) => (m.length > 2 ? "  \n" : "\n"))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** 位置 i を囲む関数呼び出しの名前. 囲まれていなければ null. */
function enclosingCall(s: string, i: number): { name: string; at: number } | null {
  let depth = 0;
  for (let j = i - 1; j >= 0; j--) {
    if (s[j] === ")" || s[j] === "]" || s[j] === "}") depth++;
    else if (s[j] === "(" || s[j] === "[" || s[j] === "{") {
      if (depth) {
        depth--;
        continue;
      }
      if (s[j] !== "(") return null;
      const name = /[\p{L}_][\p{L}\p{N}_.-]*$/u.exec(s.slice(Math.max(0, j - 80), j))?.[0];
      return name ? { name, at: j } : null;
    }
  }
  return null;
}

/** 位置ごとの, その時点で有効な定義. */
type DocAt = (at: number) => Doc;

/** 体裁の関数の引数 (#show: article.with(title: [...]) など) から key の値を探す. */
function templateArg(masked: string, key: string, accept: RegExp, mode: Mode, docAt: DocAt): string | null {
  const re = new RegExp(`(?<=[(,]\\s*)${key}\\s*:\\s*`, "g");
  for (const m of masked.matchAll(re)) {
    const call = enclosingCall(masked, m.index!);
    if (!call) continue;
    const line = masked.slice(masked.lastIndexOf("\n", call.at) + 1, call.at);
    if (!accept.test(call.name) && !/^\s*#show\s*:/.test(line)) continue;
    const from = m.index! + m[0].length;
    const doc = docAt(from);
    const v = doc.src[from];
    const id = /[\p{L}_][\p{L}\p{N}_-]*/uy;
    id.lastIndex = from;
    let end = from;
    if (v === "[") end = balancedEnd(doc.src, from);
    else if (v === '"') end = from + (/^"(?:\\[\s\S]|[^"\\])*"/.exec(doc.src.slice(from))?.[0].length ?? 0);
    else if (id.test(doc.src)) end = skipCode(doc.src, from);
    if (end <= from) continue;
    const raw = doc.src.slice(from, end);
    const got = mode === "markdown" ? contentMarkdown(raw, doc) : expression(raw, mode, doc);
    if (got?.trim()) return got;
  }
  return null;
}

/** 概要の式を Markdown にする. */
function contentMarkdown(raw: string, doc: Doc): string | null {
  const t = raw.trim();
  if (t[0] === "[") return toMarkdown(t.slice(1, balancedEnd(t, 0) - 1), doc);
  const c = doc.contents.get(t);
  if (c !== undefined && c !== t) return contentMarkdown(c, doc);
  const text = expression(t, "markdown", doc);
  return text === null ? null : dropEmptyRefs(text).trim();
}

/** 文書の一番外側にある #let の位置. ほかの関数や定義の [ ] { } の中のものは, その中だけで有効なので含めない. */
function outerLets(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length; ) {
    if (s[i] === "\\") i += 2;
    else if (s[i] === "$") i = Math.max(mathEnd(s, i), i + 1);
    else if (s[i] === "#") {
      const word = /^#(let|set|show|import|include)\b/.exec(s.slice(i, i + 9))?.[1];
      if (word === "let") out.push(i);
      i = Math.max(word ? statementEnd(s, i) : skipCode(s, i + 1), i + 1);
    } else i++;
  }
  return out;
}

/** #let の定義を集める. */
function readLets(masked: string, doc: Doc, mathNames: Map<string, TypstDef>, before = Infinity) {
  const re = /#let\s+([\p{L}_][\p{L}\p{M}\p{N}_-]*)(\()?/uy;
  for (const at of outerLets(masked)) {
    if (at >= before) break;
    re.lastIndex = at;
    const m = re.exec(masked);
    if (!m) continue;
    const name = m[1];
    let i = m.index! + m[0].length;
    let params: string[] | null = [];
    const names = (list: string) => {
      const ps = splitArgs(list);
      // 既定値つきの引数や ..args には対応しない.
      return ps.every((p) => /^[\p{L}_][\p{L}\p{N}_-]*$/u.test(p)) && ps.length <= 9 ? ps : null;
    };
    if (m[2]) {
      const e = balancedEnd(doc.src, i - 1);
      if (e < 0) continue;
      params = names(doc.src.slice(i, e - 1));
      i = e;
    }
    const eq = /\s*=\s*/y;
    eq.lastIndex = i;
    const em = eq.exec(doc.src);
    if (!em) continue;
    i += em[0].length;
    const lambda = /(?:\(([^()]*)\)|([\p{L}_][\p{L}\p{N}_-]*))\s*=>\s*/uy;
    lambda.lastIndex = i;
    const lm = lambda.exec(doc.src);
    if (lm) {
      params = names(lm[1] ?? lm[2]);
      i += lm[0].length;
    }
    // 後の定義が前の定義を隠す.
    doc.scope.defs.delete(name);
    mathNames.delete(name);
    doc.contents.delete(name);
    if (params === null) continue;
    const c = doc.src[i];
    if (!params.length && !lm && !m[2]) {
      const e = c === "[" ? balancedEnd(doc.src, i) : c === '"' ? skipString(doc.src, i) : c === "$" ? mathEnd(doc.src, i) : skipCode(doc.src, i);
      if (e > i) doc.contents.set(name, doc.src.slice(i, e));
    }
    const r = readDef(doc.src, i, params, doc.scope);
    if (!r) continue;
    // 途中で終わっている式 (a + b など) は扱わない.
    if (!/^[ \t]*(?:[;\n\])}]|$)/.test(doc.src.slice(r.end, r.end + 200))) continue;
    doc.scope.defs.set(name, r.def);
    if (!r.text && !/[[\d-]/.test(c)) mathNames.set(name, r.def);
    if (!r.text && c !== "[" && c !== '"') doc.contents.delete(name);
  }
}

function skipString(s: string, i: number): number {
  const re = /"(?:\\[\s\S]|[^"\\])*"/y;
  re.lastIndex = i;
  const m = re.exec(s);
  return m ? i + m[0].length : -1;
}

type Heading = { level: number; body: string; label: string | null; start: number; end: number; numbered: boolean };

function readHeadings(masked: string, src: string): Heading[] {
  const out: Heading[] = [];
  for (const m of masked.matchAll(/^[ \t]*(=+)[ \t]+(.*)$/gm)) {
    // 数式や [ ] が行をまたぐ見出しは 1 行目だけを使う.
    const start = m.index!;
    const at = start + m[0].length - m[2].length;
    let body = src.slice(at, start + m[0].length);
    const lab = /\s*<([\p{L}\p{N}_:.-]+)>\s*$/u.exec(body);
    if (lab) body = body.slice(0, lab.index);
    out.push({ level: m[1].length, body, label: lab?.[1] ?? null, start, end: start + m[0].length, numbered: true });
  }
  for (const m of masked.matchAll(/#heading(?=[([])/g)) {
    const start = m.index!;
    const end = skipCode(src, start + 1);
    const call = src.slice(start + 8, end);
    const paren = call[0] === "(" ? balancedEnd(call, 0) : 0;
    if (paren < 0) continue;
    const args = splitArgs(call.slice(1, Math.max(1, paren - 1)));
    const level = Number(args.map((a) => /^(?:level|depth)\s*:\s*(\d+)$/.exec(a)?.[1]).find(Boolean) ?? 1);
    const numbered = !args.some((a) => /^numbering\s*:\s*none$/.test(a));
    const block = call.slice(paren);
    const body = block[0] === "[" ? block.slice(1, -1) : args.find((a) => /^["[]/.test(a))?.slice(1, -1);
    if (body === undefined) continue;
    const lab = /^\s*<([\p{L}\p{N}_:.-]+)>/u.exec(src.slice(end, end + 200));
    out.push({ level, body, label: lab?.[1] ?? null, start, end: end + (lab?.[0].length ?? 0), numbered });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** others には, 主ファイルが #import する .typ の中身を渡す (#let の定義だけを使う). */
export function parseTypst(source: string, others: string[] = []): TypstInfo {
  const clean = (s: string) => stripTypstComments(s.replace(/\r\n?/g, "\n"));
  const src = clean(source);
  const masked = maskRaw(src);
  const scope: TypstScope = { defs: new Map(), warn: new Set() };
  const doc: Doc = { src, scope, contents: new Map(), labels: new Set(), secLabels: new Map() };
  const mathNames = new Map<string, TypstDef>();
  for (const other of others.map(clean)) readLets(maskRaw(other), { ...doc, src: other, contents: new Map() }, mathNames);
  const imported = new Map(scope.defs);
  readLets(masked, doc, mathNames);
  // 同じ名前を定義し直している原稿では, 使う位置より前の定義だけを見る.
  const names = outerLets(masked).map((at) => /^#let\s+([^\s(=]+)/.exec(masked.slice(at, at + 200))?.[1]);
  const redefined = new Set(names).size < names.length;
  const docAt: DocAt = (at) => {
    if (!redefined) return doc;
    const d = { ...doc, contents: new Map<string, string>(), scope: { ...scope, defs: new Map(imported) } };
    readLets(masked, d, new Map(), at);
    return d;
  };

  for (const m of masked.matchAll(/<([\p{L}\p{N}_:.-]+)>/gu)) doc.labels.add(m[1]);

  const info: TypstInfo = { title: null, subtitle: null, abstract: null, sections: [], macros: defsToMacros(mathNames), unsupported: [] };
  let headings = readHeadings(masked, src);

  const searchable = maskStrings(masked);
  // タイトル: 体裁の関数の引数, #set document, #title[...], #let title の順に探す.
  const TEMPLATE = /\.with$|title|article|paper|conf|template|project|report|manuscript|preprint|ams|thesis/i;
  let title = templateArg(searchable, "title", TEMPLATE, "plain", docAt) ?? templateArg(searchable, "title", /^document$/, "plain", docAt);
  if (!title) {
    const m = /#title(?=[([])/.exec(searchable);
    if (m) title = codeText(src, m.index, "plain", docAt(m.index), 0).text;
  }
  if (!title?.trim() && doc.contents.has("title")) title = expression("title", "plain", doc);
  if (!title?.trim()) {
    // 冒頭の = が一つだけで, 節が == から始まる書き方.
    const top = headings.filter((h) => h.level === 1);
    if (top.length === 1 && headings[0] === top[0] && headings.filter((h) => h.level === 2).length >= 2) {
      title = convert(top[0].body, "plain", docAt(top[0].start));
      headings = headings.slice(1).map((h) => ({ ...h, level: h.level - 1 }));
    }
  }
  if (title?.trim()) {
    // 強制改行の後は副題とする.
    const lines = title.split(BREAK).map(oneLine).filter(Boolean);
    info.title = lines[0];
    info.subtitle = lines.slice(1).join(" ") || null;
  }
  const subtitle = templateArg(searchable, "subtitle", TEMPLATE, "plain", docAt) ?? (doc.contents.has("subtitle") ? expression("subtitle", "plain", doc) : null);
  if (subtitle?.trim()) info.subtitle = oneLine(subtitle);

  let num = 0;
  for (const h of headings) {
    if (h.level !== 1 || !h.numbered || ABSTRACT.test(h.body.trim())) continue;
    num++;
    if (h.label) doc.secLabels.set(h.label, String(num));
  }
  for (const h of headings) {
    const text = oneLine(convert(h.body, "plain", docAt(h.start)));
    if (h.level === 1 && h.numbered && text && !ABSTRACT.test(text)) info.sections.push(text);
  }

  // 概要: 体裁の関数の引数, #abstract[...], 「概要」という見出しの節, #let abstract の順に探す.
  let abstract = templateArg(searchable, "abstract", TEMPLATE, "markdown", docAt);
  if (!abstract) {
    const m = /#abstract(?=[([])/.exec(searchable);
    if (m) {
      const call = src.slice(m.index + 1, skipCode(src, m.index + 1));
      const b = call.indexOf("[");
      const e = b < 0 ? -1 : balancedEnd(call, b);
      if (e > 0) abstract = toMarkdown(call.slice(b + 1, e - 1), docAt(m.index));
    }
  }
  if (!abstract) {
    const k = headings.findIndex((h) => ABSTRACT.test(h.body.trim()));
    if (k >= 0) abstract = toMarkdown(src.slice(headings[k].end, headings[k + 1]?.start ?? src.length), docAt(headings[k].end));
  }
  if (!abstract && doc.contents.has("abstract")) abstract = contentMarkdown("abstract", doc);
  info.abstract = abstract || null;
  info.unsupported = [...scope.warn];
  return info;
}
