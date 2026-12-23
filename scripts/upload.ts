// 手元の原稿を davixiv に登録する (新規なら v1, 既存なら次の版).
//
//   node --env-file=.env.local scripts/upload.ts --owner you@gmail.com --category math.AG \
//        [--cross math.AT,math.CT] [--slug name] [--tags "a,b"] [--note "変更点"] \
//        [--review unread|read|proofs] [--ai none|partial|mostly] [--license cc-by-4.0|cc-by-sa-4.0|cc0-1.0|reserved] path/to/main.{tex,typ} [path/to/main.pdf]
//
// .env.local に NEXT_PUBLIC_SUPABASE_URL と SUPABASE_SECRET_KEY (service_role の鍵) が要る.
// 新しい原稿では --review (確認の度合い), --ai (AI の利用), --license も必須である.
// 改訂では, 指定しなかった著者・タグ・分野・副分野などは今のまま残る (空にするなら --tags "" のように書く).
// --owner のアカウントは一度サイトにログインしておく.
import { readFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { isRejected } from "../src/lib/db-error.ts";
import { MAIN_EXT, parseSource, storageName } from "../src/lib/source.ts";
import { slugFromFilename } from "../src/lib/tex.ts";
import { trustError, type Trust } from "../src/lib/trust.ts";
import { stampPdf, stampText } from "../src/lib/stamp.ts";

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    owner: { type: "string" },
    category: { type: "string" },
    cross: { type: "string" },
    slug: { type: "string" },
    tags: { type: "string" },
    authors: { type: "string" },
    note: { type: "string", default: "" },
    review: { type: "string" },
    ai: { type: "string" },
    license: { type: "string" },
  },
});

const fail = (msg: string): never => {
  console.error(`error: ${msg}`);
  process.exit(1);
};
const list = (s: string | undefined) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? fail("NEXT_PUBLIC_SUPABASE_URL がない");
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? fail("SUPABASE_SECRET_KEY がない");
const [mainPath, pdfArg] = positionals;
if (!mainPath || !MAIN_EXT.includes(extname(mainPath).toLowerCase())) fail("TeX か Typst のファイル (.tex, .typ) を指定する");
if (!opt.owner) fail("--owner (ログインに使った Google のメールアドレス) を指定する");
const pdfPath = pdfArg ?? mainPath.replace(/\.[^.]*$/, ".pdf");

const sb = createClient(url, key, { auth: { persistSession: false } });

// 所有者を探す.
let ownerId: string | undefined;
for (let page = 1; !ownerId; page++) {
  const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
  if (error) fail(error.message);
  ownerId = data.users.find((u) => u.email?.toLowerCase() === opt.owner!.toLowerCase())?.id;
  if (data.users.length < 200) break;
}
if (!ownerId) fail(`${opt.owner} のアカウントがない (一度サイトにログインする)`);

const info = parseSource(basename(mainPath), readFileSync(mainPath, "utf8"));
if (info.unsupported.length) console.warn(`warning: TeX の数式に変換できない名前がある: ${info.unsupported.join(", ")}`);
const slug = opt.slug ?? slugFromFilename(basename(mainPath));

const { data: existing } = await sb.from("papers").select("id, owner, category, cross_lists, title, subtitle, authors, abstract, tags, review_level, ai_use, license, versions(n)").eq("slug", slug).maybeSingle();
if (existing && existing.owner !== ownerId) fail(`${slug} は別の人の原稿である`);
const category = opt.category ?? existing?.category ?? fail("--category を指定する");
const trust = {
  review_level: opt.review ?? existing?.review_level ?? null,
  ai_use: opt.ai ?? existing?.ai_use ?? null,
  license: opt.license ?? existing?.license ?? null,
} as Trust;
const badTrust = trustError(trust, existing as Trust | null);
if (badTrust) fail(`${badTrust} (--review, --ai, --license)`);
const n = existing ? Math.max(0, ...existing.versions.map((v: { n: number }) => v.n)) + 1 : 1;

const stamped = await stampPdf(new Uint8Array(readFileSync(pdfPath)), stampText(slug, n, category));
const folder = `${ownerId}/${slug}-v${n}-${randomUUID().slice(0, 8)}`;
const pdfKey = `${folder}/${storageName(basename(pdfPath))}`;
const sourceKey = `${folder}/${storageName(basename(mainPath))}`;
// 登録できなかったときは, 送ったファイルを消してから終わる.
const uploaded: string[] = [];
async function failAndClean(msg: string): Promise<never> {
  if (uploaded.length) await sb.storage.from("papers").remove(uploaded);
  return fail(msg);
}
for (const [k, body, type] of [
  [pdfKey, stamped.bytes, "application/pdf"],
  [sourceKey, readFileSync(mainPath), "text/plain;charset=utf-8"],
] as const) {
  const { error } = await sb.storage.from("papers").upload(k, body, { contentType: type });
  if (error) await failAndClean(`${k} をアップロードできない: ${error.message}`);
  uploaded.push(k);
}

const { data: prof } = await sb.from("profiles").select("display_name").eq("id", ownerId).single();
const fields = {
  category,
  cross_lists: (opt.cross === undefined ? (existing?.cross_lists ?? []) : list(opt.cross)).filter((c: string) => c !== category),
  title: info.title ?? existing?.title ?? slug,
  subtitle: info.subtitle ?? existing?.subtitle ?? null,
  authors: opt.authors ? list(opt.authors) : (existing?.authors ?? [prof?.display_name ?? opt.owner]),
  abstract: info.abstract ?? existing?.abstract ?? "",
  tags: opt.tags === undefined ? (existing?.tags ?? []) : list(opt.tags),
  sections: info.sections,
  macros: info.macros,
  ...trust,
};

let paperId = existing?.id as string | undefined;
if (!paperId) {
  const { data, error } = await sb.from("papers").insert({ slug, owner: ownerId, ...fields }).select("id").single();
  if (error) await failAndClean(`原稿を登録できない: ${error.message}`);
  paperId = data!.id;
}
const { data: ver, error: verr } = await sb
  .from("versions")
  .insert({ paper_id: paperId, n, pdf_path: pdfKey, source_paths: [sourceKey], pages: stamped.pages, note: opt.note, uploaded_by: ownerId })
  .select("n")
  .single();
if (verr) {
  if (!isRejected(verr)) fail(`版を登録できたかどうかわからない (${verr.message}). /abs/${slug} に v${n} があるかを確かめる (ファイルは消していない)`);
  // 版のない原稿を残さない (サイトからの投稿と同じ).
  if (!existing) await sb.from("papers").delete().eq("id", paperId);
  if (verr.message.includes("version_conflict")) await failAndClean("ほかの版が先に登録された. もう一度実行する");
  await failAndClean(`版を登録できない: ${verr.message}`);
}
// 既存の原稿の情報は, 版の登録が通ってから書き換える (衝突で拒まれたときに情報だけ上書きしないように).
if (existing) {
  const { error } = await sb.from("papers").update(fields).eq("id", paperId);
  if (error) fail(`v${ver!.n} は登録したが, 情報を更新できない: ${error.message}`);
}

console.log(`${slug} v${ver!.n} を登録した (${stamped.pages ?? "?"} ページ, 印字${stamped.stamped ? "あり" : "なし"}): /abs/${slug}`);
const site = process.env.SITE_URL;
const secret = process.env.REVALIDATE_SECRET;
if (site && secret) {
  const r = await fetch(new URL("/api/revalidate", site), { method: "POST", headers: { authorization: `Bearer ${secret}` } });
  console.log(r.ok ? `${site} のキャッシュを更新した` : `キャッシュを更新できない (${r.status})`);
} else {
  console.log("SITE_URL と REVALIDATE_SECRET がないので, サイトの表示は最大 1 時間遅れる.");
}
