// Typst の数式を KaTeX で描ける TeX に変換する. Typst の構文 (0.14) の優先順位に従って読む.
// 描けないものは名前をそのまま立体で出し, warn に記録する (投稿フォームで知らせる).
import { CHARS, EMITTED, lookupSymbol, SHORTHANDS, STRETCHY, UNARY, WIDE } from "./typst-symbols.ts";

/** 原稿の #let で定義された数式の名前. params の k 番目は tex の中で #k と書く. */
export type TypstDef = { params: string[]; tex: string; rel?: boolean; op?: boolean; /** 定義の中の変換できなかった名前. 使われたときに知らせる. */ warn?: string[] };
export type TypstScope = {
  defs: Map<string, TypstDef>;
  /** 変換できなかった名前. */
  warn: Set<string>;
};

type Kind = "atom" | "text" | "space" | "align" | "break" | "delim";
type Node = {
  tex: string;
  kind: Kind;
  /** 分数や添字で外せる括弧の中身. */
  inner?: string;
  /** 括弧の組 (lr で大きさを合わせる). */
  pair?: [string, string, string];
  /** 文字列 (書体の引数では \text を使わない). */
  raw?: string;
  rel?: boolean;
  /** 添字を付けるときに { } で囲まなくてよい. */
  tight?: boolean;
  /** 直後の ( ) を引数のように扱う (f(x)/2 の分子は f(x) になる). */
  callable?: boolean;
};
type Arg = { nodes: Node[]; src: string };
type Args = { rows: Arg[][]; named: Record<string, Arg> };

const OPEN: Record<string, string> = { "(": "(", "[": "[", "{": "\\{", "⟨": "\\langle", "⌊": "\\lfloor", "⌈": "\\lceil", "⟦": "\\llbracket" };
const CLOSE: Record<string, string> = { ")": ")", "]": "]", "}": "\\}", "⟩": "\\rangle", "⌋": "\\rfloor", "⌉": "\\rceil", "⟧": "\\rrbracket" };
const DELIMS = new Set([
  ...Object.values(OPEN), ...Object.values(CLOSE), "|", "\\|", "/", "\\backslash",
  "\\uparrow", "\\downarrow", "\\updownarrow", "\\Uparrow", "\\Downarrow", "\\Updownarrow",
]);
const TALL = /\\(frac|binom|begin|sum|prod|coprod|i*int|oi*int|big[a-z]+|left|overset|underset|overbrace|underbrace|x[a-zA-Z]*arrow|sqrt)(?![A-Za-z])/;

const IDENT = /[\p{L}][\p{L}\p{M}\p{N}]*/uy;
const FIELD = /\.([\p{L}][\p{L}\p{M}\p{N}]*)/uy;
const LETTER = /^[\p{L}]$/u;
const CODE_IDENT = /[\p{L}_][\p{L}\p{M}\p{N}_-]*/uy;

export function escapeText(s: string): string {
  return s.replace(/[\\{}$&#%_^~]/g, (c) => {
    if (c === "\\") return "\\textbackslash{}";
    if (c === "^") return "\\textasciicircum{}";
    if (c === "~") return "\\textasciitilde{}";
    return `\\${c}`;
  });
}

/** Typst の文字列リテラルの中身. */
export function unquote(s: string): string {
  return s.replace(/\\(u\{([0-9a-fA-F]{1,6})\}|[\s\S])/g, (_, e: string, hex?: string) => {
    if (hex) return codePoint(hex);
    return ({ n: "\n", t: "\t", r: "" } as Record<string, string>)[e] ?? e;
  });
}

export function codePoint(hex: string): string {
  const n = parseInt(hex, 16);
  return n <= 0x10ffff ? String.fromCodePoint(n) : "";
}

function matchAt(re: RegExp, s: string, i: number): RegExpExecArray | null {
  re.lastIndex = i;
  return re.exec(s);
}

const atom = (tex: string, extra: Partial<Node> = {}): Node => ({ tex, kind: "atom", ...extra });
const textNode = (s: string): Node => ({ tex: `\\text{${escapeText(s)}}`, kind: "text", raw: s, tight: true });

/** 並んだ部品を一つの TeX にする. 改行や & があれば aligned で囲む. */
function join(nodes: Node[]): string {
  const hasBreak = nodes.some((n) => n.kind === "break");
  const hasAlign = nodes.some((n) => n.kind === "align");
  let out = "";
  nodes.forEach((n, i) => {
    if (n.kind === "space") {
      // 空白は, 文字列に隣り合うときだけ見える.
      const a = nodes[i - 1];
      const b = nodes[i + 1];
      if (a && b && (a.kind === "text" || b.kind === "text") && ![a.kind, b.kind].some((k) => k === "align" || k === "break")) out += "\\ ";
      return;
    }
    if (n.kind === "align") out += "& ";
    else if (n.kind === "break") out += "\\\\ ";
    else out += `${n.tex} `;
  });
  out = out.trim();
  // 行の先頭の [ は \\ の省略可能引数と読まれるので離す.
  out = out.replace(/\\\\ (?=\[)/g, "\\\\ {}");
  if (hasAlign) return `\\begin{aligned} ${out} \\end{aligned}`;
  if (hasBreak) return `\\begin{gathered} ${out} \\end{gathered}`;
  return out;
}

const trim = (nodes: Node[]): Node[] => {
  let a = 0;
  let b = nodes.length;
  while (a < b && nodes[a].kind === "space") a++;
  while (b > a && nodes[b - 1].kind === "space") b--;
  return nodes.slice(a, b);
};

/** 分数や添字の引数. 外側の括弧は外す. */
const bare = (n: Node | null): string => (n ? (n.inner ?? n.tex) : "");

function delimited(nodes: Node[], force = false): Node {
  const [first, last] = [nodes[0], nodes[nodes.length - 1]];
  const inner = join(trim(nodes.slice(1, -1)));
  const big = force || TALL.test(inner);
  const tex = big ? `\\left${first.tex} ${inner} \\right${last.tex}` : `${first.tex}${inner}${last.tex}`;
  return atom(tex, { inner: first.tex === "(" && last.tex === ")" ? inner : undefined, pair: [first.tex, inner, last.tex] });
}

class Parser {
  private i = 0;
  private depth = 0;
  /** 閉じていないとわかった括弧の位置 (読み直しを繰り返さない). */
  private unclosed = new Set<number>();
  private s: string;
  private scope: TypstScope;
  /** 関数の引数の名前 → #1 など. */
  private params: Map<string, string>;
  constructor(s: string, scope: TypstScope, params: Map<string, string>) {
    this.s = s;
    this.scope = scope;
    this.params = params;
  }

  all(): Node[] {
    return trim(this.seq(() => false));
  }

  /** stop が真になるか末尾まで読む. */
  private seq(stop: (c: string) => boolean): Node[] {
    const out: Node[] = [];
    if (++this.depth > 100) throw new Error("数式の入れ子が深すぎる");
    while (this.i < this.s.length) {
      const ws = matchAt(/\s+/y, this.s, this.i);
      if (ws) {
        this.i += ws[0].length;
        out.push({ tex: "", kind: "space" });
        continue;
      }
      if (stop(this.s[this.i])) break;
      out.push(this.expr(0));
    }
    this.depth--;
    return out;
  }

  private skipWs() {
    this.i += matchAt(/\s*/y, this.s, this.i)![0].length;
  }

  private at(c: string) {
    return this.s[this.i] === c;
  }

  /** 演算子 (_ ^ / ') を含む一つの式. min は優先順位, stop は外側の添字が読むべき文字. */
  private expr(min: number, stop = ""): Node {
    let base = this.primary();
    if (base.kind !== "atom" && base.kind !== "text" && base.kind !== "delim") return base;
    if (base.callable && min < 3 && this.at("(")) {
      const g = this.group();
      if (g) base = atom(`${base.tex} ${g.tex}`);
    }
    let sub: string | null = null;
    let sup: string | null = null;
    let primes = 0;
    const flush = () => {
      if (sub === null && sup === null && !primes) return;
      base = attach(base, sub, sup, primes);
      sub = sup = null;
      primes = 0;
    };
    for (;;) {
      // ' は直前に空白がないときだけプライムになる.
      while (this.at("'")) {
        if (sub !== null || sup !== null) flush();
        primes++;
        this.i++;
      }
      const save = this.i;
      this.skipWs();
      const c = this.s[this.i];
      if ((c === "_" || c === "^") && c !== stop && min <= 2) {
        if (c === "_" ? sub !== null : sup !== null) flush();
        this.i++;
        this.skipWs();
        const arg = this.i < this.s.length ? bare(this.expr(2, c === "_" ? "^" : "_")) : "";
        if (c === "_") sub = arg;
        else sup = arg;
        continue;
      }
      if (c === "/" && min <= 1 && !/^\/[/*]/.test(this.s.slice(this.i, this.i + 2))) {
        flush();
        this.i++;
        this.skipWs();
        const den = this.i < this.s.length ? bare(this.expr(2)) : "";
        base = atom(`\\frac{${bare(base)}}{${den}}`);
        continue;
      }
      this.i = save;
      break;
    }
    flush();
    return base;
  }

  /** 開き括弧から対応する閉じ括弧まで. 閉じていなければ null (位置は進めない). */
  private group(): Node | null {
    const start = this.i;
    if (this.unclosed.has(start)) return null;
    const open = OPEN[this.s[start]];
    this.i++;
    const body = this.seq((c) => c in CLOSE);
    if (this.i >= this.s.length) {
      this.unclosed.add(start);
      this.i = start;
      return null;
    }
    const close = CLOSE[this.s[this.i++]];
    return delimited([{ tex: open, kind: "delim" }, ...body, { tex: close, kind: "delim" }]);
  }

  private primary(): Node {
    const { s } = this;
    const c = s[this.i];
    if (c === '"') {
      const m = matchAt(/"((?:\\[\s\S]|[^"\\])*)"/y, s, this.i);
      if (m) {
        this.i += m[0].length;
        return textNode(unquote(m[1]));
      }
      this.i++;
      return atom("\\text{\"}");
    }
    if (c === "\\") {
      const u = matchAt(/\\u\{([0-9a-fA-F]{1,6})\}/y, s, this.i);
      if (u) {
        this.i += u[0].length;
        return char(codePoint(u[1]));
      }
      this.i++;
      if (this.i >= s.length || /\s/.test(s[this.i])) return { tex: "", kind: "break" };
      const ch = String.fromCodePoint(s.codePointAt(this.i)!);
      this.i += ch.length;
      return char(ch);
    }
    if (c === "&") {
      this.i++;
      return { tex: "", kind: "align" };
    }
    if (c === "#") {
      const node = this.code();
      if (node) return node;
      this.i++;
      return atom("\\#");
    }
    if (c in OPEN && !(c === "[" && s[this.i + 1] === "|")) {
      const g = this.group();
      if (g) return g;
      this.i++;
      return { tex: OPEN[c], kind: "delim", tight: true };
    }
    const num = matchAt(/\d+(?:\.\d+)?/y, s, this.i);
    if (num) {
      this.i += num[0].length;
      const bang = this.bang();
      return atom(num[0] + bang, { tight: num[0].length === 1 && !bang });
    }
    const id = matchAt(IDENT, s, this.i);
    if (id) return this.ident(id[0]);
    for (const [short, name] of SHORTHANDS) {
      if (s.startsWith(short, this.i)) {
        this.i += short.length;
        return symbol(name)!;
      }
    }
    if (c === "√") {
      this.i++;
      this.skipWs();
      return atom(`\\sqrt{${this.i < s.length ? bare(this.expr(2)) : ""}}`);
    }
    const ch = String.fromCodePoint(s.codePointAt(this.i)!);
    this.i += ch.length;
    return char(ch);
  }

  private bang(): string {
    if (!this.at("!") || this.s[this.i + 1] === "=") return "";
    this.i++;
    return "!";
  }

  private ident(word: string): Node {
    // 一文字は変数. 二文字以上は名前で, .long などの修飾が続く.
    if ([...word].length === 1) {
      this.i += word.length;
      const bang = this.bang();
      return atom((LETTER.test(word) && /[^\x00-\u052f\u{1d400}-\u{1d7ff}]/u.test(word) ? `\\text{${word}}` : word) + bang, {
        callable: !bang,
        tight: !bang,
      });
    }
    this.i += word.length;
    let name = word;
    for (;;) {
      const f = matchAt(FIELD, this.s, this.i);
      if (!f) break;
      name += f[0];
      this.i += f[0].length;
    }
    return this.named(name, this.at("("));
  }

  /** 名前 (と引数). 原稿の定義, 組み込みの関数, 記号の順に探す. */
  private named(name: string, call: boolean): Node {
    const param = this.params.get(name);
    if (param) return this.maybeCall(atom(param), call);
    const def = this.scope.defs.get(name);
    if (def) {
      markUsed(def, this.scope);
      if (!def.params.length) return this.maybeCall(defNode(def), call);
      if (call) return applyDef(def, flat(this.args()).map((a) => join(trim(a.nodes))));
      this.scope.warn.add(name);
      return unknown(name);
    }
    if (call && isFunction(name)) return builtin(name, this.args(name), this.scope);
    const sym = symbol(name);
    if (sym) return this.maybeCall(sym, call);
    this.scope.warn.add(name);
    return this.maybeCall(unknown(name), call);
  }

  /** 関数でないものの直後の ( ) は, ただの括弧として付ける. */
  private maybeCall(n: Node, call: boolean): Node {
    if (!call) return n;
    const g = this.group();
    return g ? atom(`${n.tex} ${g.tex}`) : n;
  }

  /** ( から ) までの引数. , で区切り, ; で行を分ける. */
  private args(fn = ""): Args {
    this.i++;
    const rows: Arg[][] = [[]];
    const named: Record<string, Arg> = {};
    let twoD = false;
    while (this.i < this.s.length) {
      this.skipWs();
      if (this.at(")")) break;
      const nm = matchAt(/([\p{L}][\p{L}\p{N}_-]*)\s*:(?![:=])\s*/uy, this.s, this.i);
      if (nm) this.i += nm[0].length;
      const from = this.i;
      const before = new Set(this.scope.warn);
      const nodes = trim(this.seq((c) => c === "," || c === ";" || c === ")"));
      // delim: #none や accent(x, hat) の hat のような指定は数式の中身ではない.
      if ((nm && !ATTACH_KEY.test(nm[1])) || (fn === "accent" && rows[0].length)) {
        for (const w of this.scope.warn) if (!before.has(w)) this.scope.warn.delete(w);
      }
      const arg = { nodes, src: this.s.slice(from, this.i).trim() };
      if (nm) named[nm[1]] = arg;
      else if (nodes.length || this.at(",")) rows[rows.length - 1].push(arg);
      if (this.at(";")) {
        rows.push([]);
        twoD = true;
      }
      if (this.at(")") || this.i >= this.s.length) break;
      this.i++;
    }
    this.i++;
    if (twoD && !rows[rows.length - 1].length) rows.pop();
    return { rows, named };
  }

  /** 数式の中の # から始まるコード. */
  private code(): Node | null {
    const r = evalCode(this.s, this.i + 1, this.scope, this.params);
    if (!r) {
      const end = skipCode(this.s, this.i + 1);
      if (end <= this.i + 1) return null;
      this.scope.warn.add(this.s.slice(this.i, end).split(/[([]/)[0]);
      this.i = end;
      return atom("{}");
    }
    this.i = r.end;
    if (this.at(";")) this.i++;
    return r.node;
  }
}

const flat = (a: Args): Arg[] => a.rows.flat();

function char(ch: string): Node {
  if (ch in CHARS) return atom(CHARS[ch], { tight: true, rel: ch === "~" });
  if (/[=<>∈∼≅≃→]/.test(ch)) return atom(ch, { rel: true, tight: true });
  if (ch in CLOSE) return { tex: CLOSE[ch], kind: "delim", tight: true };
  if (/[^\x00-\u2fff\u{1d400}-\u{1d7ff}]/u.test(ch)) return atom(`\\text{${ch}}`, { tight: true });
  return atom(ch, { tight: true });
}

function symbol(name: string): Node | null {
  const s = lookupSymbol(name);
  if (!s) return null;
  return DELIMS.has(s.tex) ? { tex: s.tex, kind: "delim", tight: true } : atom(s.tex, { rel: s.rel, tight: true });
}

const unknown = (name: string): Node => atom(`\\operatorname{${escapeText(name)}}`, { tight: true });

function markUsed(def: TypstDef, scope: TypstScope) {
  for (const w of def.warn ?? []) scope.warn.add(w);
}

function defNode(def: TypstDef): Node {
  return atom(def.op ? def.tex : `{${def.tex}}`, { rel: def.rel, tight: true });
}

function applyDef(def: TypstDef, args: string[]): Node {
  return atom(`{${def.tex.replace(/(\\#)|#(\d)/g, (_, esc, k) => esc ?? `{${args[Number(k) - 1] ?? ""}}`)}}`, { tight: true });
}

function attach(base: Node, sub: string | null, sup: string | null, primes: number): Node {
  if (base.rel && !primes) {
    const x = STRETCHY[base.tex];
    if (x) return atom(`${x}${sub ? `[${sub.includes("]") ? `{${sub}}` : sub}]` : ""}{${sup ?? ""}}`);
    let t = base.tex;
    if (sup !== null) t = `\\overset{${sup}}{${t}}`;
    if (sub !== null) t = `\\underset{${sub}}{${t}}`;
    return atom(t);
  }
  const t = base.tight || base.pair ? base.tex : `{${base.tex}}`;
  return atom(`${t}${"'".repeat(primes)}${sub === null ? "" : `_{${sub}}`}${sup === null ? "" : `^{${sup}}`}`);
}

const FUNCTIONS = new Set(
  (
    "frac binom sqrt root abs norm floor ceil round vec mat cases lr mid op text class accent attach scripts limits stretch primes " +
    "overbrace underbrace overbracket underbracket display inline script sscript equation h"
  ).split(" "),
);
const isFunction = (name: string) => FUNCTIONS.has(name) || name in UNARY;

/** attach の添字の名前. 値は指定ではなく数式の中身. */
const ATTACH_KEY = /^[tb][lr]?$/;

const MATRIX: Record<string, string> = { "(": "pmatrix", ")": "pmatrix", "[": "bmatrix", "]": "bmatrix", "{": "Bmatrix", "}": "Bmatrix", "|": "vmatrix", "||": "Vmatrix", "‖": "Vmatrix" };

function builtin(name: string, args: Args, scope: TypstScope): Node {
  const all = flat(args);
  const tex = (k: number) => (all[k] ? join(trim(all[k].nodes)) : "");
  const rest = () => all.map((_, k) => tex(k)).join(", ");
  const opt = (k: string) => args.named[k]?.src.replace(/^#/, "").trim();

  if (name in UNARY) {
    const cmd = UNARY[name];
    if (!cmd) return atom(tex(0));
    const nodes = trim(all[0]?.nodes ?? []);
    const style = /^\\(math|boldsymbol)/.test(cmd);
    if (style) {
      const only = nodes.length === 1 && nodes[0].raw !== undefined ? nodes[0].raw : null;
      if (only !== null) return atom(`${cmd === "\\boldsymbol" ? "\\mathbf" : cmd}{${escapeText(only).replace(/ /g, "\\ ")}}`, { tight: true });
      const up = /^\\mathrm\{(.*)\}$/.exec(tex(0));
      if (cmd === "\\boldsymbol" && up && !/[{}]/.test(up[1])) return atom(`\\mathbf{${up[1]}}`, { tight: true });
      return atom(`${cmd}{${tex(0)}}`, { tight: true });
    }
    const long = nodes.length > 1 || (nodes[0] && !nodes[0].tight);
    return atom(`${(long && WIDE[cmd]) || cmd}{${tex(0)}}`, { tight: true });
  }

  switch (name) {
    case "frac":
      return atom(`\\frac{${tex(0)}}{${tex(1)}}`);
    case "binom":
      return atom(`\\binom{${tex(0)}}{${all.slice(1).map((_, k) => tex(k + 1)).join(", ")}}`);
    case "sqrt":
      return atom(`\\sqrt{${tex(0)}}`);
    case "root":
      return all.length > 1 ? atom(`\\sqrt[{${tex(0)}}]{${tex(1)}}`) : atom(`\\sqrt{${tex(0)}}`);
    case "abs":
      return wrap("|", tex(0), "|");
    case "norm":
      return wrap("\\|", tex(0), "\\|");
    case "floor":
      return wrap("\\lfloor", tex(0), "\\rfloor");
    case "ceil":
      return wrap("\\lceil", tex(0), "\\rceil");
    case "round":
      return wrap("\\lfloor", tex(0), "\\rceil");
    case "vec":
    case "mat": {
      const rows = name === "vec" ? all.map((a) => [a]) : args.rows;
      const d = opt("delim");
      const q = d && /"([^"]*)"/.exec(d)?.[1];
      const env = d === undefined ? "pmatrix" : (q && MATRIX[q]) || "matrix";
      return atom(`\\begin{${env}} ${rows.map((r) => r.map((a) => cell(a, false)).join(" & ")).join(" \\\\ ")} \\end{${env}}`);
    }
    case "cases": {
      const body = all.map((a) => cell(a, true)).join(" \\\\ ");
      if (/^true\b/.test(opt("reverse") ?? "")) return atom(`\\left. \\begin{matrix} ${body} \\end{matrix} \\right\\}`);
      return atom(`\\begin{cases} ${body} \\end{cases}`);
    }
    case "lr": {
      const nodes = trim(all.flatMap((a, k) => (k ? [atom(","), ...a.nodes] : a.nodes)));
      if (nodes.length === 1 && nodes[0].pair) {
        const [l, inner, r] = nodes[0].pair;
        return atom(`\\left${l} ${inner} \\right${r}`);
      }
      if (nodes.length > 1 && DELIMS.has(nodes[0].tex) && DELIMS.has(nodes[nodes.length - 1].tex)) return { ...delimited(nodes, true), inner: undefined };
      return atom(join(nodes));
    }
    case "mid":
      return atom(tex(0) === "|" ? "\\mid" : tex(0) === "\\|" ? "\\mathrel{\\|}" : `\\mathrel{${tex(0)}}`);
    case "op": {
      const lim = /^true\b/.test(opt("limits") ?? "") ? "*" : "";
      const only = all[0]?.nodes.length === 1 ? all[0].nodes[0].raw : undefined;
      return atom(`\\operatorname${lim}{${only === undefined ? tex(0) : escapeText(only).replace(/ /g, "\\ ")}}`, { tight: true });
    }
    case "text": {
      const n = trim(all[all.length - 1]?.nodes ?? []);
      return n.length === 1 ? n[0] : atom(join(n));
    }
    case "class": {
      const cls = all[0]?.nodes[0]?.raw ?? "";
      const cmd = { relation: "\\mathrel", binary: "\\mathbin", opening: "\\mathopen", closing: "\\mathclose", punctuation: "\\mathpunct", large: "\\mathop" }[cls] ?? "\\mathord";
      return atom(`${cmd}{${tex(1)}}`, { rel: cls === "relation" });
    }
    case "accent": {
      const how = (all[1]?.src ?? "").replace(/^#/, "").replace(/^(?:sym|math)\./, "");
      if (how in UNARY) return builtin(how, { rows: [[all[0]]], named: {} }, scope);
      return atom(`\\overset{${tex(1)}}{${tex(0)}}`);
    }
    case "attach": {
      const n = (k: string) => (args.named[k] ? join(trim(args.named[k].nodes)) : null);
      const [tl, bl] = [n("tl"), n("bl")];
      const left = tl !== null || bl !== null ? `{\\vphantom{${tex(0)}}}${bl === null ? "" : `_{${bl}}`}${tl === null ? "" : `^{${tl}}`}\\!` : "";
      let body = `{${tex(0)}}`;
      if (n("t") !== null && n("tr") === null) body += `^{${n("t")}}`;
      else if (n("t") !== null) body = `\\overset{${n("t")}}{${body}}`;
      if (n("b") !== null && n("br") === null) body += `_{${n("b")}}`;
      else if (n("b") !== null) body = `\\underset{${n("b")}}{${body}}`;
      if (n("tr") !== null) body += `^{${n("tr")}}`;
      if (n("br") !== null) body += `_{${n("br")}}`;
      return atom(left + body);
    }
    case "scripts":
      return atom(/^\\(sum|prod|coprod|big[a-z]+|lim|limsup|liminf|max|min|sup|inf|det|gcd|Pr)$/.test(tex(0)) ? `${tex(0)}\\nolimits` : `{${tex(0)}}`, { tight: true });
    case "limits":
      return atom(`\\mathop{${tex(0)}}\\limits`, { tight: true });
    case "stretch": {
      const n = trim(all[0]?.nodes ?? []);
      return n.length === 1 ? n[0] : atom(tex(0));
    }
    case "primes":
      return atom("'".repeat(Math.min(Number(all[0]?.src.replace(/^#/, "")) || 1, 10)));
    case "overbrace":
    case "underbrace":
    case "overbracket":
    case "underbracket": {
      const note = all.length > 1 ? `${name.startsWith("over") ? "^" : "_"}{${tex(1)}}` : "";
      return atom(`\\${name}{${tex(0)}}${note}`);
    }
    case "display":
    case "inline":
    case "script":
    case "sscript": {
      const cmd = { display: "\\displaystyle", inline: "\\textstyle", script: "\\scriptstyle", sscript: "\\scriptscriptstyle" }[name];
      return atom(`{${cmd} ${tex(0)}}`, { tight: true });
    }
    case "h": {
      const m = /^#?(-?[\d.]+)(em|pt|cm|mm|in)/.exec(all[0]?.src ?? "");
      return atom(m ? `\\hspace{${m[1]}${m[2]}}` : "\\quad");
    }
    default:
      return atom(rest());
  }
}

/** 行列や場合分けの一つの欄. & は cases では列の区切りにし, 行列では捨てる. */
function cell(a: Arg, keepAlign: boolean): string {
  const nodes = trim(a.nodes).filter((n) => keepAlign || n.kind !== "align");
  if (nodes.some((n) => n.kind === "break")) return join(nodes);
  const parts: Node[][] = [[]];
  for (const n of nodes) {
    if (n.kind === "align") parts.push([]);
    else parts[parts.length - 1].push(n);
  }
  const t = parts.map((p) => join(trim(p))).join(" & ");
  return t.startsWith("[") ? `{}${t}` : t;
}

function wrap(l: string, inner: string, r: string): Node {
  const big = TALL.test(inner);
  return atom(big ? `\\left${l} ${inner} \\right${r}` : `\\mathopen{${l}} ${inner} \\mathclose{${r}}`, { pair: [l, inner, r] });
}

// ---------------------------------------------------------------- コード (#let の右辺や # の後)

/** コード片 (`...` か ```...```). */
const RAW = /(`{3,})[\s\S]*?\1|`[^`]*`/y;

/** s[i] の開き括弧に対応する閉じ括弧の次の位置. 文字列と数式の中は飛ばす. 閉じていなければ -1. */
export function balancedEnd(s: string, i: number): number {
  const stack: string[] = [];
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    const raw = c === "`" ? matchAt(RAW, s, j) : null;
    if (raw) j += raw[0].length - 1;
    else if (c === "\\") j++;
    else if (c === '"' && stack[stack.length - 1] !== "[") {
      const m = matchAt(/"(?:\\[\s\S]|[^"\\])*"/y, s, j);
      if (!m) return -1;
      j += m[0].length - 1;
    } else if (c === "$") {
      const e = mathEnd(s, j);
      if (e < 0) return -1;
      j = e - 1;
    } else if (c === "(" || c === "[" || c === "{") {
      // 文章の中の ( ) { } は組になっているとは限らない.
      if (c === "[" || stack[stack.length - 1] !== "[" || /#[^\s[\](){}]*$/.test(s.slice(Math.max(0, j - 80), j))) stack.push(c);
    } else if (c === ")" || c === "]" || c === "}") {
      const want = c === ")" ? "(" : c === "]" ? "[" : "{";
      if (stack[stack.length - 1] !== want) {
        if (stack[stack.length - 1] === "[") continue;
        return -1;
      }
      stack.pop();
      if (!stack.length) return j + 1;
    }
  }
  return -1;
}

/** s[i] === "$" から対応する $ の次の位置. なければ -1. */
export function mathEnd(s: string, i: number): number {
  const m = matchAt(/\$(?:\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|[^$\\"])*\$/y, s, i);
  return m ? i + m[0].length : -1;
}

/** 解釈できないコードを読み飛ばした後の位置. */
export function skipCode(s: string, i: number): number {
  const id = matchAt(/[\p{L}_][\p{L}\p{M}\p{N}_-]*(?:\.[\p{L}_][\p{L}\p{N}_-]*)*/uy, s, i);
  let j = i + (id ? id[0].length : 0);
  while (s[j] === "(" || s[j] === "[" || (!id && j === i && s[j] === "{")) {
    const e = balancedEnd(s, j);
    if (e < 0) break;
    j = e;
  }
  return j;
}

/** 引数の並び (外側の括弧は除く) を最も外の , で分ける. */
export function splitArgs(s: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (let j = 0; j < s.length; j++) {
    const c = s[j];
    const raw = c === "`" ? matchAt(RAW, s, j) : null;
    if (raw) j += raw[0].length - 1;
    else if (c === ",") {
      out.push(s.slice(from, j));
      from = j + 1;
    } else if (c === "(" || c === "[" || c === "{") {
      const e = balancedEnd(s, j);
      if (e < 0) break;
      j = e - 1;
    } else if (c === "$") {
      const e = mathEnd(s, j);
      if (e < 0) break;
      j = e - 1;
    } else if (c === '"') {
      const m = matchAt(/"(?:\\[\s\S]|[^"\\])*"/y, s, j);
      if (!m) break;
      j += m[0].length - 1;
    }
  }
  out.push(s.slice(from));
  return out.map((x) => x.trim()).filter(Boolean);
}

/** 文章の内容 [...] を数式の部品にする. */
function contentNodes(s: string, scope: TypstScope, params: Map<string, string>): Node[] {
  const out: Node[] = [];
  let text = "";
  const flush = () => {
    if (text.trim()) out.push(textNode(text.replace(/\s+/g, " ")));
    text = "";
  };
  for (let j = 0; j < s.length; j++) {
    if (s[j] === "$") {
      const e = mathEnd(s, j);
      if (e > 0) {
        flush();
        out.push(...new Parser(s.slice(j + 1, e - 1), scope, params).all());
        j = e - 1;
        continue;
      }
    }
    if (s[j] === "#") {
      const r = evalCode(s, j + 1, scope, params);
      if (r) {
        flush();
        out.push(r.node);
        j = r.end - 1;
        continue;
      }
    }
    if (s[j] === "\\" && j + 1 < s.length) j++;
    else if (s[j] === "*" || s[j] === "_") continue;
    text += s[j];
  }
  flush();
  return out;
}

/** 位置 i からの Typst のコード式を一つ読む. 数式として扱えなければ null. */
export function evalCode(s: string, i: number, scope: TypstScope, params: Map<string, string> = new Map()): { node: Node; end: number } | null {
  const c = s[i];
  const whole = (nodes: Node[], end: number) => ({ node: nodes.length === 1 ? nodes[0] : atom(join(nodes)), end });
  if (c === "$") {
    const e = mathEnd(s, i);
    return e < 0 ? null : whole(new Parser(s.slice(i + 1, e - 1), scope, params).all(), e);
  }
  if (c === "[") {
    const e = balancedEnd(s, i);
    return e < 0 ? null : whole(contentNodes(s.slice(i + 1, e - 1), scope, params), e);
  }
  if (c === '"') {
    const m = matchAt(/"((?:\\[\s\S]|[^"\\])*)"/y, s, i);
    return m && { node: textNode(unquote(m[1])), end: i + m[0].length };
  }
  if (c === "(" || c === "{") {
    const e = balancedEnd(s, i);
    if (e < 0) return null;
    const from = i + 1 + matchAt(/\s*/y, s, i + 1)![0].length;
    const r = evalCode(s, from, scope, params);
    return r && !s.slice(r.end, e - 1).trim() ? { node: r.node, end: e } : null;
  }
  const num = matchAt(/-?\d+(?:\.\d+)?(?:em|pt|cm|mm|in|%)?/y, s, i);
  if (num) return { node: atom(num[0].replace("%", "\\%")), end: i + num[0].length };

  const id = matchAt(CODE_IDENT, s, i);
  if (!id) return null;
  let j = i + id[0].length;
  let name = id[0];
  if (["let", "set", "show", "if", "for", "while", "import", "include", "context", "none", "true", "false"].includes(name)) return null;
  for (;;) {
    const f = matchAt(FIELD, s, j);
    if (!f) break;
    name += f[0];
    j += f[0].length;
  }
  // 引数: ( ) の中と, 後に続く [ ].
  const pos: Arg[] = [];
  const named: Record<string, Arg> = {};
  let called = false;
  const evalArg = (src: string): Arg => {
    const r = evalCode(src, 0, scope, params);
    return { nodes: r && !src.slice(r.end).trim() ? [r.node] : [], src };
  };
  if (s[j] === "(") {
    const e = balancedEnd(s, j);
    if (e < 0) return null;
    called = true;
    for (const a of splitArgs(s.slice(j + 1, e - 1))) {
      const m = /^([\p{L}_][\p{L}\p{N}_-]*)\s*:\s*([\s\S]*)$/u.exec(a);
      if (!m) pos.push(evalArg(a));
      else if (!ATTACH_KEY.test(m[1])) named[m[1]] = { nodes: [], src: m[2] };
      else if (m[2].trim() !== "none") {
        // attach の添字. 読めないときは, 黙って消さずに知らせる.
        const r = evalCode(m[2], 0, scope, params);
        const ok = r && !m[2].slice(r.end).trim();
        if (!ok) scope.warn.add(m[2].trim().slice(0, 30));
        named[m[1]] = { nodes: ok ? [r.node] : [], src: m[2] };
      }
    }
    j = e;
  }
  while (s[j] === "[") {
    const e = balancedEnd(s, j);
    if (e < 0) break;
    called = true;
    pos.push(evalArg(s.slice(j, e)));
    j = e;
  }

  const param = params.get(name);
  if (param) return called ? null : { node: atom(param), end: j };
  const def = scope.defs.get(name);
  if (def) {
    markUsed(def, scope);
    if (!def.params.length) return called ? null : { node: defNode(def), end: j };
    return called ? { node: applyDef(def, pos.map((a) => join(a.nodes))), end: j } : null;
  }
  const short = name.replace(/^(?:std\.)?(?:math|sym)\./, "");
  if (called) {
    if (short === name && !["h", "text"].includes(name)) return null;
    if (isFunction(short)) return { node: builtin(short, { rows: [pos], named }, scope), end: j };
    return null;
  }
  if (short === name) return null;
  const sym = symbol(short);
  return sym && { node: sym, end: j };
}

// ---------------------------------------------------------------- 外から使う入口

/** 数式 ($ の間の文字列) を TeX にする. */
export function typstMathToTex(src: string, scope: TypstScope): string {
  try {
    return join(new Parser(src, scope, new Map()).all());
  } catch {
    // 入れ子が深すぎるなど. 元の文字列をそのまま見せる.
    scope.warn.add(src.trim().slice(0, 30));
    return `\\text{${escapeText(src.trim())}}`;
  }
}

/** #let name(params) = body の右辺 (位置 i から) を読む. 数式として扱えなければ null. */
export function readDef(s: string, i: number, params: string[], scope: TypstScope): { def: TypstDef; end: number; text: boolean } | null {
  const bound = new Map(params.map((p, k) => [p, `#${k + 1}`]));
  const warn = new Set<string>();
  let r: ReturnType<typeof evalCode> = null;
  try {
    r = evalCode(s, i, { ...scope, warn }, bound);
  } catch {
    // 入れ子が深すぎるものは定義がないものとして扱う.
  }
  if (!r) return null;
  const { node } = r;
  return {
    def: { params, tex: node.tex, rel: node.rel, op: /^\\operatorname\*?\{[^{}]*\}$/.test(node.tex) || node.tight, warn: [...warn] },
    end: r.end,
    text: node.kind === "text",
  };
}

/** コメントなどで \cF のように使えるよう, 定義を KaTeX のマクロ表にする. */
export function defsToMacros(defs: Iterable<[string, TypstDef]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, def] of defs) {
    // KaTeX のマクロ名は英字だけ. 変換の結果に使う命令と同じ名前は, 上書きすると表示が壊れるので除く.
    if (/^[A-Za-z]+$/.test(name) && def.params.length <= 9 && !EMITTED.has(`\\${name}`)) out[`\\${name}`] = def.tex;
  }
  return out;
}
