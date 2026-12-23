// 原稿のソース (TeX か Typst) を拡張子で見分けて読む.
import { parseTex, type TexInfo } from "./tex.ts";
import { parseTypst } from "./typst.ts";

/** 主ファイルに選べる拡張子. */
export const MAIN_EXT = [".tex", ".typ"];
/** 原稿のソースとして置ける拡張子. */
export const SOURCE_EXT = [...MAIN_EXT, ".bib", ".bbl", ".sty", ".cls", ".bst", ".yml", ".yaml", ".csl", ".txt"];

export type SourceInfo = TexInfo & { kind: "TeX" | "Typst"; unsupported: string[] };

export const isTypst = (name: string) => /\.typ$/i.test(name);

/** others は同時に置くほかの .typ の中身 (Typst の #let を集めるのに使う). */
export function parseSource(name: string, source: string, others: string[] = []): SourceInfo {
  if (isTypst(name)) return { kind: "Typst", ...parseTypst(source, others) };
  return { kind: "TeX", unsupported: [], ...parseTex(source) };
}
