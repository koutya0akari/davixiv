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

/** Storage のキーに使える名前にする (日本語などは _ に置き換える). 同じ版の中で重ならないよう, 使った名前を taken に覚える. */
export function storageName(name: string, taken: Set<string> = new Set(), fallback = "source"): string {
  const clean = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._]+/, "");
  const dot = name.lastIndexOf(".");
  const ext = dot < 0 ? "" : name.slice(dot).replace(/[^A-Za-z0-9.]+/g, "");
  // 「原稿.typ」のように使える文字が残らない名前は source.typ などにする.
  const stem = clean(dot < 0 ? name : name.slice(0, dot)).replace(/^[-_.]+$/, "") || fallback;
  let out = stem + ext;
  for (let k = 2; taken.has(out.toLowerCase()); k++) out = `${stem}-${k}${ext}`;
  taken.add(out.toLowerCase());
  return out;
}
