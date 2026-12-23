import assert from "node:assert/strict";
import { test } from "node:test";
import katex from "katex";
import { parseSource, storageName } from "../src/lib/source.ts";
import { parseTypst } from "../src/lib/typst.ts";
import { typstMathToTex, type TypstScope } from "../src/lib/typst-math.ts";

function tex(src: string): string {
  const scope: TypstScope = { defs: new Map(), warn: new Set() };
  const out = typstMathToTex(src, scope);
  assert.deepEqual([...scope.warn], [], `未対応の名前: ${src}`);
  katex.renderToString(out, { throwOnError: true, strict: "ignore", displayMode: true });
  return out;
}

// 左の式の構文木は Typst 0.14.2 の repr で確かめてある.
const CASES: [string, string][] = [
  ["x_i^2/y", "\\frac{x_{i}^{2}}{y}"],
  ["a/b/c", "\\frac{\\frac{a}{b}}{c}"],
  ["(a+b)/(c d)", "\\frac{a + b}{c d}"],
  ["f(x)/2", "\\frac{f (x)}{2}"],
  ["-1/2", "- \\frac{1}{2}"],
  ["H^i(X)", "H^{i (X)}"],
  ["H^i (X)", "H^{i} (X)"],
  ["f'^2", "f'^{2}"],
  ["bb(L)_(X\\/Y)", "\\mathbb{L}_{X / Y}"],
  ["sum_(i=0)^oo a_i", "\\sum_{i = 0}^{\\infty} a_{i}"],
  ["X arrow.r.long^f Y", "X \\xrightarrow{f} Y"],
  ["A arrow.r.hook B", "A \\hookrightarrow B"],
  ["op(\"colim\", limits: #true)_i X_i", "\\operatorname*{colim}_{i} X_{i}"],
  ["upright(\"GL\")_n (k)", "\\mathrm{GL}_{n} (k)"],
  ["mat(delim: \"[\", 1, 2; 0, 1)", "\\begin{bmatrix} 1 & 2 \\\\ 0 & 1 \\end{bmatrix}"],
  ["cases(1 \"if\" x > 0, 0)", "\\begin{cases} 1 \\ \\text{if} \\ x > 0 \\\\ 0 \\end{cases}"],
  ["[0, 1) union (2, 3]", "[0 , 1) \\cup (2 , 3]"],
  ["(a/b)", "\\left( \\frac{a}{b} \\right)"],
  ["a &= b \\ &= c", "\\begin{aligned} a & = b \\\\ & = c \\end{aligned}"],
  ["epsilon epsilon.alt phi phi.alt", "\\varepsilon \\epsilon \\varphi \\phi"],
  ["accent(x, hat)", "\\hat{x}"],
  ["x^#[a]", "x^{\\text{a}}"],
];
for (const [src, want] of CASES) test(`数式 ${src}`, () => assert.equal(tex(src), want));

test("未対応の名前は知らせて立体で出す", () => {
  const scope: TypstScope = { defs: new Map(), warn: new Set() };
  assert.equal(typstMathToTex("foo x", scope), "\\operatorname{foo} x");
  assert.deepEqual([...scope.warn], ["foo"]);
});

const PAPER = String.raw`
#import "template.typ": article
// title: [コメント]
#let cF = $cal(F)$
#let Hom = math.op("Hom")
#let LL(a) = $bb(L)_(#a)$
#let phi = $phi.alt$
#show: article.with(
  title: [余接複体 $LL(X\/Y)$ \ $cF$ の計算],
  abstract: [
    環の射の*余接複体*を
    調べる. @lurie[7 章] と @sec:pre による (@thm:main).

    $ Hom(cF, phi) tilde.eq 0 $

    + 一つ目
  ],
)
#outline(title: [目次])
= 序論
${"```"}typ
= コードの中
${"```"}
= $EE_oo$ 環 <sec:pre>
== 小節
#heading(numbering: none)[謝辞]
定理 <thm:main>
#bibliography("refs.bib", title: [文献])
`;

test("原稿からタイトル・概要・目次・マクロを読む", () => {
  const p = parseSource("paper.typ", PAPER);
  assert.equal(p.kind, "Typst");
  assert.equal(p.title, "余接複体 ${\\mathbb{L}_{{X / Y}}}$");
  assert.equal(p.subtitle, "$\\mathcal{F}$ の計算");
  assert.deepEqual(p.sections, ["序論", "$\\mathbb{E}_{\\infty}$ 環"]);
  assert.equal(
    p.abstract,
    "環の射の**余接複体**を調べる. [lurie, 7 章] と §2 による.\n\n$$\\operatorname{Hom} (\\mathcal{F} , \\phi) \\simeq 0$$\n\n1. 一つ目",
  );
  // \phi を上書きするマクロは作らない.
  assert.deepEqual(p.macros, { "\\cF": "\\mathcal{F}", "\\Hom": "\\operatorname{Hom}", "\\LL": "\\mathbb{L}_{#1}" });
  assert.deepEqual(p.unsupported, []);
});

test("#set document と見出しの概要", () => {
  const p = parseTypst('#set document(title: "On flatness")\n= 概要\n層 $"Sh"(X)$ を扱う.\n= 定義\n= 応用\n');
  assert.equal(p.title, "On flatness");
  assert.equal(p.abstract, "層 $\\text{Sh} (X)$ を扱う.");
  assert.deepEqual(p.sections, ["定義", "応用"]);
});

test("空の括弧は, 参照を消した跡だけを取り除く", () => {
  const p = parseTypst("#abstract[$f()$ と $()$ と `g()` を定理 (@thm) で使う.]\n= A\n本文 <thm>");
  assert.equal(p.abstract, "$f ()$ と $()$ と `g()` を定理 で使う.");
});

test("コード片の中の括弧や $ で概要を切らない", () => {
  assert.equal(parseTypst("#abstract[Hello `a ] b $` world]").abstract, "Hello `a ] b $` world");
  assert.equal(parseTypst('#show: article.with(title: "T", abstract: [x ```c a[0]] ``` y])').abstract, "x ```c a[0]] ``` y");
});

test("#let の中の未対応は, その定義を使ったときに知らせる", () => {
  const lets = "#let a = $phantom(x)$\n#let b = $a + 1$\n#let f(x) = $foo(#x)$\n";
  assert.deepEqual(parseTypst(`${lets}#abstract[$x$]`).unsupported, []);
  assert.deepEqual(parseTypst("#let inv = $phantom(x)$\n#let two = $inv + 1$\n#abstract[$two$]").unsupported, ["phantom"]);
  assert.deepEqual(parseTypst("#let ff(x) = $foo(#x)$\n#abstract[$ff(y)$]").unsupported, ["foo"]);
});

test("[ ] の中の #let は, その中だけで有効", () => {
  const p = parseTypst("#let cF = $cal(F)$\n#let example = [#let cF = $bb(F)$]\n#block[#let cF = $frak(F)$\n]\n#abstract[$cF$]");
  assert.equal(p.abstract, "$\\mathcal{F}$");
  assert.deepEqual(p.macros, { "\\cF": "\\mathcal{F}" });
  const q = parseTypst("#let cF = $cal(F)$\n#abstract[#let cF = $bb(F)$\n$cF$]\n= $cF$");
  assert.equal(q.abstract, "$\\mathbb{F}$");
  assert.deepEqual(q.sections, ["$\\mathcal{F}$"]);
  assert.equal(parseTypst('#let a = "["\n#let cF = $cal(F)$\n#abstract[$cF$]').abstract, "$\\mathcal{F}$");
});

test("後で定義し直した名前は, 前の概要に影響しない", () => {
  const p = parseTypst("#let cF = $cal(F)$\n#abstract[$cF$]\n= $cF$\n#let cF = $bb(F)$\n= $cF$");
  assert.equal(p.abstract, "$\\mathcal{F}$");
  assert.deepEqual(p.sections, ["$\\mathcal{F}$", "$\\mathbb{F}$"]);
});

test("文字列の中の title: を引数と間違えない", () => {
  assert.equal(parseTypst('#let note = "article(title: [Fake])"\n#set document(title: "Real")').title, "Real");
});

test("保存する名前は拡張子を保ち, 重ならない", () => {
  const taken = new Set<string>();
  const names = ["原稿.pdf", "原稿.tex", "文献.bib", "定義.tex", "my paper.v2.typ", "../a.sty"];
  assert.deepEqual(names.map((n) => storageName(n, taken)), ["source.pdf", "source.tex", "source.bib", "source-2.tex", "my_paper.v2.typ", "a.sty"]);
});

test("コードの中の attach の添字を残す", () => {
  const p = parseTypst("#let closure(x) = math.attach(x, t: $star$)\n#let low(x, i) = math.attach(x, b: i, tl: $*$, t: none)\n#abstract[$closure(y)$]");
  assert.equal(p.abstract, "${{{y}}^{\\star}}$");
  assert.equal(p.macros["\\closure"], "{#1}^{\\star}");
  assert.match(p.macros["\\low"], /\{#1\}_\{#2\}$/);
  assert.deepEqual(p.unsupported, []);
  assert.deepEqual(parseTypst("#let ff(x) = math.attach(x, t: foo)\n#abstract[$ff(y)$]").unsupported, ["foo"]);
  assert.deepEqual(parseTypst('#let mm(x) = math.mat(delim: "[", x)\n#abstract[$mm(y)$]').unsupported, []);
});

test("別の .typ の #let を使う", () => {
  const main = "#import \"macros.typ\": *\n#abstract[$cF$]";
  assert.deepEqual(parseTypst(main).unsupported, ["cF"]);
  const p = parseTypst(main, ["#let cF = $cal(F)$"]);
  assert.equal(p.abstract, "$\\mathcal{F}$");
  assert.deepEqual(p.unsupported, []);
});

test("壊れた入力でも止まらない", () => {
  for (const s of ["$" + "(".repeat(3000) + "$", "$" + "(".repeat(300) + ")".repeat(300) + "$", "#f(".repeat(500), "$a", "#", "\\"])
    assert.doesNotThrow(() => parseTypst(`#abstract[${s}]\n= ${s}`));
});

test("TeX の原稿はこれまでどおり読む", () => {
  const p = parseSource("a.tex", "\\newcommand{\\cF}{\\mathcal{F}}\\title{T $\\cF$}\\begin{document}\\section{S}\\end{document}");
  assert.equal(p.kind, "TeX");
  assert.equal(p.title, "T $\\cF$");
  assert.deepEqual(p.sections, ["S"]);
});
