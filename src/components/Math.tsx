import { markdownMath, mathText, type Macros } from "@/lib/render";

/** 数式を含む一行のテキスト. */
export function MathText({ text, macros, className }: { text: string; macros?: Macros; className?: string }) {
  return <span className={className} dangerouslySetInnerHTML={{ __html: mathText(text, macros) }} />;
}

/** Markdown + 数式のまとまった文章. */
export function MathMarkdown({ text, macros, className }: { text: string; macros?: Macros; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: markdownMath(text, macros) }} />;
}
