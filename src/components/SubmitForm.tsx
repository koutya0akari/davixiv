"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { submitPaper, type SubmitInput } from "@/app/actions";
import type { Category, Paper } from "@/lib/data";
import { BUCKET, SLUG_RE, supabaseConfigured } from "@/lib/env";
import { markdownMath } from "@/lib/render";
import { MAIN_EXT, SOURCE_EXT, isTypst, parseSource, storageName, type SourceInfo } from "@/lib/source";
import { stampPdf, stampText } from "@/lib/stamp";
import { getBrowserClient } from "@/lib/supabase/browser";
import { slugFromFilename } from "@/lib/tex";
import { AI_USES, LICENSES, REVIEW_LEVELS, trustError, type Trust } from "@/lib/trust";

const splitList = (s: string) =>
  s
    .split(/[,、，\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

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
  const [trust, setTrust] = useState<Trust>({
    review_level: existing?.review_level ?? null,
    ai_use: existing?.ai_use ?? null,
    license: existing?.license ?? null,
  });
  const [note, setNote] = useState("");
  const [pdf, setPdf] = useState<File | null>(null);
  const [main, setMain] = useState<File | null>(null);
  const [extra, setExtra] = useState<File[]>([]);
  const [read, setRead] = useState<SourceInfo | null>(null);
  /** 最後にソースから入れた値. 手で直していなければ, 読み直したときに入れ替える. */
  const filled = useRef<{ title?: string | null; subtitle?: string | null; abstract?: string | null }>({});
  const reading = useRef(0);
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

  async function readSource(file: File | null, others: File[]) {
    const turn = ++reading.current;
    if (!file) return setRead(null);
    const typ = isTypst(file.name) ? others.filter((f) => isTypst(f.name)) : [];
    const [text, ...rest] = await Promise.all([file, ...typ].map((f) => f.text()));
    if (turn !== reading.current) return; // 読んでいる間に別のファイルが選ばれた.
    const info = parseSource(file.name, text, rest);
    const prev = filled.current;
    if (mode === "new") {
      if (info.title) setTitle((t) => (!t || t === prev.title ? info.title! : t));
      if (info.subtitle) setSubtitle((t) => (!t || t === prev.subtitle ? info.subtitle! : t));
      setSlug((s) => s || slugFromFilename(file.name));
    }
    if (info.abstract) setAbstract((a) => (!a || a === prev.abstract ? info.abstract! : a));
    filled.current = { title: info.title, subtitle: info.subtitle, abstract: info.abstract };
    setSections(info.sections);
    setMacros(info.macros);
    setRead(info);
  }

  function onExtra(files: File[]) {
    setExtra(files);
    // Typst の #let は別の .typ に分けて書かれることが多いので, 合わせて読み直す.
    if (main && isTypst(main.name)) readSource(main, files);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!user) return setError("ログインしていない.");
    if (!SLUG_RE.test(slug)) return setError("スラッグは英小文字・数字・ハイフンで 2〜63 文字にする.");
    if (!category) return setError("分野を選ぶ.");
    if (badCross.length) return setError(`分野 ${badCross.join(", ")} がない.`);
    if (!title.trim()) return setError("タイトルを書く.");
    const badTrust = trustError(trust, existing);
    if (badTrust) return setError(badTrust);
    if (mode === "new" && !pdf) return setError("PDF を選ぶ.");
    if (!pdf && (main || extra.length)) return setError("ソースだけを差し替えることはできない. PDF もいっしょに選ぶ.");
    for (const f of [main, ...extra].filter(Boolean) as File[]) {
      if (!SOURCE_EXT.some((x) => f.name.toLowerCase().endsWith(x)))
        return setError(`${f.name}: ソースとして置けるのは ${SOURCE_EXT.join(" ")} だけである.`);
    }

    let files: SubmitInput["files"] = null;
    // 登録されなかったときに消すファイル (残すと利用者の容量の枠を使い続ける).
    let unused: string[] = [];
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
        const taken = new Set<string>();
        const pdfPath = `${folder}/${storageName(pdf.name, taken, slug)}`;
        setBusy("PDF をアップロードしています…");
        const up = await supabase.storage
          .from(BUCKET)
          .upload(pdfPath, new Blob([stamped.bytes as BlobPart], { type: "application/pdf" }), { contentType: "application/pdf" });
        if (up.error) throw new Error(`PDF をアップロードできない: ${up.error.message}`);
        unused.push(pdfPath);
        const sourcePaths: string[] = [];
        for (const f of [main, ...extra].filter(Boolean) as File[]) {
          setBusy(`${f.name} をアップロードしています…`);
          const path = `${folder}/${storageName(f.name, taken)}`;
          // File をそのまま渡すと contentType の指定は無視され, ブラウザが付けた型 (.tex や .typ は空 → octet-stream) で送られる.
          // バケットが許す text/plain の Blob に包み直す.
          const body = new Blob([await f.arrayBuffer()], { type: "text/plain;charset=utf-8" });
          const r = await supabase.storage.from(BUCKET).upload(path, body, { contentType: "text/plain;charset=utf-8" });
          if (r.error) throw new Error(`${f.name} をアップロードできない: ${r.error.message}`);
          sourcePaths.push(path);
          unused.push(path);
        }
        files = { n, pdfPath, sourcePaths, pages: stamped.pages };
      }
      setBusy("登録しています…");
      // 応答が届かなかったときは登録されたかわからないので, 登録されなかったと返ってきたときだけ消す.
      const uploaded = unused;
      unused = [];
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
        trust,
        files,
      });
      if (!res.ok) {
        if (!res.registered) unused = uploaded;
        throw new Error(res.error);
      }
      router.push(`/abs/${res.slug}`);
    } catch (err) {
      // 消せなくても, 元の失敗の理由を見せる.
      if (unused.length) await getBrowserClient().storage.from(BUCKET).remove(unused).catch(() => {});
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
          <label htmlFor="main">TeX か Typst のソース (主ファイル)</label>
          <input
            id="main"
            type="file"
            accept={MAIN_EXT.join(",")}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              setMain(file);
              readSource(file, extra);
            }}
          />
          <div className="hint">選ぶとタイトル・概要・目次・数式マクロを読み取ってフォームに入れる.</div>
          {read && (
            <div className="ok">
              {read.kind} から読み取った: タイトル{read.title ? "あり" : "なし"}, 概要{read.abstract ? "あり" : "なし"}, 節 {read.sections.length} 個, マクロ{" "}
              {Object.keys(read.macros).length} 個
            </div>
          )}
          {read && read.unsupported.length > 0 && (
            <div className="err">
              TeX の数式に変換できない名前がある: {read.unsupported.slice(0, 10).join(", ")}
              {read.unsupported.length > 10 && " など"}. 別の .typ で定義しているなら「そのほかのソース」に加えると読み直す.
              パッケージのものなら, タイトルと概要を手で直す.
            </div>
          )}
        </div>
        <div className="field">
          <label htmlFor="pdf">PDF{mode === "new" ? " (必須)" : ""}</label>
          <input id="pdf" type="file" accept="application/pdf,.pdf" onChange={(e) => setPdf(e.target.files?.[0] ?? null)} />
          <div className="hint">1 ページ目の左余白に「davixiv:{slug || "slug"}v{nextN}」と分野・日付を印字して置く. 50MB まで.</div>
        </div>
        <div className="field">
          <label htmlFor="extra">そのほかのソース (任意, 複数可)</label>
          <input id="extra" type="file" multiple accept={SOURCE_EXT.join(",")} onChange={(e) => onExtra([...(e.target.files ?? [])])} />
          <div className="hint">.bib, .sty, 主ファイルから読み込む .typ など. 画像は置けない.</div>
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
          <div className="hint">数式は $...$ の中に TeX の書き方で書く (Typst の原稿の数式は TeX に変換して入れる). 原稿のマクロも使える.</div>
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
          <label htmlFor="abstract">概要 (Markdown と $TeX の数式$)</label>
          <textarea id="abstract" value={abstract} onChange={(e) => setAbstract(e.target.value)} />
          <button type="button" className="linklike" onClick={() => setPreview((p) => !p)}>
            {preview ? "プレビューを閉じる" : "プレビュー"}
          </button>
          {preview && <div className="preview abstract" dangerouslySetInnerHTML={{ __html: markdownMath(abstract, macros) }} />}
        </div>
        {sections.length > 0 && (
          <div className="field">
            <label>目次 (ソースの節の見出しから)</label>
            <ol className="toc">
              {sections.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>確かさと利用条件</legend>
        <TrustSelect
          id="review"
          label="確認の度合い"
          options={REVIEW_LEVELS}
          value={trust.review_level}
          before={existing?.review_level}
          onChange={(review_level) => setTrust((t) => ({ ...t, review_level }))}
          hint="投稿者がどこまで確かめたか. 一覧と原稿のページに出る. 改訂したときは, 新しい版に合わせて直す."
        />
        <TrustSelect
          id="ai"
          label="AI の利用"
          options={AI_USES}
          value={trust.ai_use}
          before={existing?.ai_use}
          onChange={(ai_use) => setTrust((t) => ({ ...t, ai_use }))}
          hint="本文や証明を書くのに生成 AI を使ったか."
        />
        <TrustSelect
          id="license"
          label="ライセンス"
          options={LICENSES}
          value={trust.license}
          before={existing?.license}
          onChange={(license) => setTrust((t) => ({ ...t, license }))}
          hint="ほかの人がこの原稿をどう使えるか. CC のライセンスは, 一度公開すると, すでに受け取った人には取り消せない."
        />
        <p className="hint">
          投稿の前に <Link href="/rules" target="_blank">投稿の決まり</Link> を読む.
        </p>
      </fieldset>

      {error && <p className="err">{error}</p>}
      {busy && <p className="progress">{busy}</p>}
      <button className="button" type="submit" disabled={!!busy}>
        {mode === "new" ? "投稿する" : pdf ? `v${nextN} を投稿する` : "情報を更新する"}
      </button>
    </form>
  );
}

function TrustSelect<K extends string>({
  id,
  label,
  options,
  value,
  before,
  onChange,
  hint,
}: {
  id: string;
  label: string;
  options: Record<K, { label: string; hint?: string }>;
  value: K | null;
  /** 改訂前の値. 未記入 (null) だった原稿だけ, 未記入のまま送れる. */
  before: K | null | undefined;
  onChange: (v: K | null) => void;
  hint: string;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value ?? ""} onChange={(e) => onChange((e.target.value || null) as K | null)}>
        <option value="">{before === null ? "未記入のまま" : "選ぶ"}</option>
        {(Object.entries(options) as [K, { label: string; hint?: string }][]).map(([k, o]) => (
          <option key={k} value={k}>
            {o.label}
            {o.hint ? ` (${o.hint})` : ""}
          </option>
        ))}
      </select>
      <div className="hint">{hint}</div>
    </div>
  );
}
