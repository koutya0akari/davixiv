"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { submitPaper, type SubmitInput } from "@/app/actions";
import type { Category, Paper } from "@/lib/data";
import { BUCKET, SLUG_RE, supabaseConfigured } from "@/lib/env";
import { markdownMath } from "@/lib/render";
import { stampPdf, stampText } from "@/lib/stamp";
import { getBrowserClient } from "@/lib/supabase/browser";
import { parseTex, slugFromFilename } from "@/lib/tex";

const SOURCE_EXT = [".tex", ".bib", ".bbl", ".sty", ".cls", ".bst", ".txt"];

const splitList = (s: string) =>
  s
    .split(/[,、，\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

/** Storage のキーに使える名前にする (日本語などは _ に置き換える). */
function safeName(name: string, fallback: string): string {
  const s = name.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._]+/, "");
  return s && s !== "_" ? s : fallback;
}

type Props = { categories: Category[]; mode: "new" } | { categories: Category[]; mode: "revise"; paper: Paper };

export function SubmitForm(props: Props) {
  const { categories, mode } = props;
  const existing = props.mode === "revise" ? props.paper : null;
  const router = useRouter();

  const [user, setUser] = useState<{ id: string } | null | undefined>(supabaseConfigured ? undefined : null);
  const [slug, setSlug] = useState(existing?.slug ?? "");
  const [category, setCategory] = useState(existing?.category ?? "");
  const [cross, setCross] = useState(existing?.cross_lists.join(", ") ?? "");
  const [title, setTitle] = useState(existing?.title ?? "");
  const [subtitle, setSubtitle] = useState(existing?.subtitle ?? "");
  const [authors, setAuthors] = useState(existing?.authors.join(", ") ?? "");
  const [tags, setTags] = useState(existing?.tags.join(", ") ?? "");
  const [abstract, setAbstract] = useState(existing?.abstract ?? "");
  const [sections, setSections] = useState<string[]>(existing?.sections ?? []);
  const [macros, setMacros] = useState<Record<string, string>>(existing?.macros ?? {});
  const [note, setNote] = useState("");
  const [pdf, setPdf] = useState<File | null>(null);
  const [tex, setTex] = useState<File | null>(null);
  const [extra, setExtra] = useState<File[]>([]);
  const [texMsg, setTexMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const supabase = getBrowserClient();
    supabase.auth.getUser().then(async ({ data }) => {
      setUser(data.user ? { id: data.user.id } : null);
      if (data.user && mode === "new") {
        const { data: prof } = await supabase.from("profiles").select("display_name").eq("id", data.user.id).maybeSingle();
        if (prof?.display_name) setAuthors((a) => a || prof.display_name);
      }
    });
  }, [mode]);

  const codes = useMemo(() => new Set(categories.map((c) => c.code)), [categories]);
  const groups = useMemo(() => [...new Set(categories.map((c) => c.grp))], [categories]);
  const badCross = splitList(cross).filter((c) => !codes.has(c));
  const nextN = existing ? (existing.versions.at(-1)?.n ?? 0) + 1 : 1;

  async function onTex(file: File | null) {
    setTex(file);
    setTexMsg(null);
    if (!file) return;
    const info = parseTex(await file.text());
    if (info.title) setTitle((t) => (mode === "new" && !t ? info.title! : t));
    if (info.subtitle) setSubtitle((t) => (mode === "new" && !t ? info.subtitle! : t));
    if (info.abstract) setAbstract((a) => a || info.abstract!);
    if (mode === "new") setSlug((s) => s || slugFromFilename(file.name));
    setSections(info.sections);
    setMacros(info.macros);
    setTexMsg(
      `TeX から読み取った: タイトル${info.title ? "あり" : "なし"}, 節 ${info.sections.length} 個, マクロ ${Object.keys(info.macros).length} 個`,
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!user) return setError("ログインしていない.");
    if (!SLUG_RE.test(slug)) return setError("スラッグは英小文字・数字・ハイフンで 2〜63 文字にする.");
    if (!category) return setError("分野を選ぶ.");
    if (badCross.length) return setError(`分野 ${badCross.join(", ")} がない.`);
    if (!title.trim()) return setError("タイトルを書く.");
    if (mode === "new" && !pdf) return setError("PDF を選ぶ.");
    if (!pdf && (tex || extra.length)) return setError("ソースだけを差し替えることはできない. PDF もいっしょに選ぶ.");
    for (const f of [tex, ...extra].filter(Boolean) as File[]) {
      if (!SOURCE_EXT.some((x) => f.name.toLowerCase().endsWith(x)))
        return setError(`${f.name}: ソースとして置けるのは ${SOURCE_EXT.join(" ")} だけである.`);
    }

    let files: SubmitInput["files"] = null;
    try {
      if (pdf) {
        const supabase = getBrowserClient();
        // ページはキャッシュされているので, 印字する版番号はデータベースの最新から決め直す.
        let n = nextN;
        if (existing) {
          const { data: last } = await supabase
            .from("versions")
            .select("n")
            .eq("paper_id", existing.id)
            .order("n", { ascending: false })
            .limit(1)
            .maybeSingle();
          n = (last?.n ?? 0) + 1;
        }
        setBusy("PDF に版を印字しています…");
        const stamped = await stampPdf(new Uint8Array(await pdf.arrayBuffer()), stampText(slug, n, category));
        const folder = `${user.id}/${slug}-v${n}-${crypto.randomUUID().slice(0, 8)}`;
        const pdfPath = `${folder}/${safeName(pdf.name, `${slug}.pdf`)}`;
        setBusy("PDF をアップロードしています…");
        const up = await supabase.storage
          .from(BUCKET)
          .upload(pdfPath, new Blob([stamped.bytes as BlobPart], { type: "application/pdf" }), { contentType: "application/pdf" });
        if (up.error) throw new Error(`PDF をアップロードできない: ${up.error.message}`);
        const sourcePaths: string[] = [];
        for (const f of [tex, ...extra].filter(Boolean) as File[]) {
          setBusy(`${f.name} をアップロードしています…`);
          const path = `${folder}/${safeName(f.name, "source.tex")}`;
          // File をそのまま渡すと contentType の指定は無視され, ブラウザが付けた型 (.tex は空 → octet-stream) で送られる.
          // バケットが許す text/plain の Blob に包み直す.
          const body = new Blob([await f.arrayBuffer()], { type: "text/plain;charset=utf-8" });
          const r = await supabase.storage.from(BUCKET).upload(path, body, { contentType: "text/plain;charset=utf-8" });
          if (r.error) throw new Error(`${f.name} をアップロードできない: ${r.error.message}`);
          sourcePaths.push(path);
        }
        files = { n, pdfPath, sourcePaths, pages: stamped.pages };
      }
      setBusy("登録しています…");
      const res = await submitPaper({
        mode,
        slug,
        category,
        crossLists: splitList(cross),
        title,
        subtitle,
        authors: splitList(authors),
        tags: splitList(tags),
        abstract,
        sections,
        macros,
        note,
        files,
      });
      if (!res.ok) throw new Error(res.error);
      router.push(`/abs/${res.slug}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  }

  if (user === undefined) return <p className="muted">ログイン状態を確認しています…</p>;
  if (user === null)
    return (
      <p>
        投稿するには <Link href={`/login?next=${mode === "new" ? "/submit" : `/abs/${slug}/revise`}`}>ログイン</Link>{" "}
        する.
      </p>
    );
  if (existing && existing.owner !== user.id) return <p className="err">この原稿を改訂できるのは投稿者だけである.</p>;

  return (
    <form className="form" onSubmit={onSubmit}>
      <fieldset>
        <legend>{mode === "new" ? "ファイル" : `新しい版 (v${nextN}) のファイル`}</legend>
        <div className="field">
          <label htmlFor="tex">TeX ソース (主ファイル)</label>
          <input id="tex" type="file" accept=".tex" onChange={(e) => onTex(e.target.files?.[0] ?? null)} />
          <div className="hint">選ぶとタイトル・概要・目次・数式マクロを読み取ってフォームに入れる.</div>
          {texMsg && <div className="ok">{texMsg}</div>}
        </div>
        <div className="field">
          <label htmlFor="pdf">PDF{mode === "new" ? " (必須)" : ""}</label>
          <input id="pdf" type="file" accept="application/pdf,.pdf" onChange={(e) => setPdf(e.target.files?.[0] ?? null)} />
          <div className="hint">1 ページ目の左余白に「davixiv:{slug || "slug"}v{nextN}」と分野・日付を印字して置く. 50MB まで.</div>
        </div>
        <div className="field">
          <label htmlFor="extra">そのほかのソース (任意, 複数可)</label>
          <input id="extra" type="file" multiple accept={SOURCE_EXT.join(",")} onChange={(e) => setExtra([...(e.target.files ?? [])])} />
          <div className="hint">.bib, .sty など. 画像は置けない.</div>
        </div>
        {mode === "revise" && (
          <div className="field">
            <label htmlFor="note">この版での変更点</label>
            <input id="note" type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="例: 4.3 節の証明を改訂" />
            <div className="hint">ファイルを選ばずに送ると, 下の情報の編集だけを行う.</div>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>原稿の情報</legend>
        <div className="field">
          <label htmlFor="slug">スラッグ (URL になる名前)</label>
          <input
            id="slug"
            type="text"
            value={slug}
            disabled={mode === "revise"}
            onChange={(e) => setSlug(e.target.value.toLowerCase())}
            placeholder="animated-flat-cotangent"
          />
          <div className="hint">英小文字・数字・ハイフン. 後から変えられない. URL は /abs/{slug || "…"} になる.</div>
        </div>
        <div className="field">
          <label htmlFor="cat">主分野</label>
          <select id="cat" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">選ぶ</option>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {categories
                  .filter((c) => c.grp === g)
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} {c.ja}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className={`field ${badCross.length ? "error" : ""}`}>
          <label htmlFor="cross">副分野 (cross-list, 任意)</label>
          <input id="cross" type="text" list="codes" value={cross} onChange={(e) => setCross(e.target.value)} placeholder="math.AT, math.CT" />
          <datalist id="codes">
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.ja}
              </option>
            ))}
          </datalist>
          {badCross.length > 0 && <div className="err">ない分野: {badCross.join(", ")}</div>}
        </div>
        <div className="field">
          <label htmlFor="title">タイトル</label>
          <input id="title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="hint">数式は $...$ で書ける. TeX のマクロも使える.</div>
        </div>
        <div className="field">
          <label htmlFor="subtitle">副題 (任意)</label>
          <input id="subtitle" type="text" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="authors">著者 (カンマ区切り)</label>
          <input id="authors" type="text" value={authors} onChange={(e) => setAuthors(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="tags">タグ (カンマ区切り, 任意)</label>
          <input id="tags" type="text" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="余接複体, ∞ 圏" />
        </div>
        <div className="field">
          <label htmlFor="abstract">概要 (Markdown と $数式$)</label>
          <textarea id="abstract" value={abstract} onChange={(e) => setAbstract(e.target.value)} />
          <button type="button" className="linklike" onClick={() => setPreview((p) => !p)}>
            {preview ? "プレビューを閉じる" : "プレビュー"}
          </button>
          {preview && <div className="preview abstract" dangerouslySetInnerHTML={{ __html: markdownMath(abstract, macros) }} />}
        </div>
        {sections.length > 0 && (
          <div className="field">
            <label>目次 (TeX の \section から)</label>
            <ol className="toc">
              {sections.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
        )}
      </fieldset>

      {error && <p className="err">{error}</p>}
      {busy && <p className="progress">{busy}</p>}
      <button className="button" type="submit" disabled={!!busy}>
        {mode === "new" ? "投稿する" : pdf ? `v${nextN} を投稿する` : "情報を更新する"}
      </button>
    </form>
  );
}
