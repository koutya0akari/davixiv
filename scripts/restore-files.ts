// バックアップから取り出したファイル (PDF とソース) を, Storage の元の場所に戻す.
//
//   node --env-file=.env.local scripts/restore-files.ts backup/files.txt backup/files
//
// .env.local に NEXT_PUBLIC_SUPABASE_URL と SUPABASE_SECRET_KEY が要る. すでにあるファイルは飛ばす.
// files/ にはほかの世代のファイル (後で消された原稿など) も入っているので, 戻す世代の files.txt にあるものだけを戻す.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const [list, dir] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!list || !dir || !url || !key) {
  console.error("error: files.txt, フォルダ, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY が要る");
  process.exit(1);
}
const bucket = createClient(url, key, { auth: { persistSession: false } }).storage.from("papers");

let done = 0;
let skipped = 0;
let failed = 0;
for (const path of readFileSync(list, "utf8").split("\n").filter(Boolean)) {
  let body: Buffer;
  try {
    body = readFileSync(join(dir, path));
  } catch {
    failed++;
    console.error(`error: ${path}: バックアップにない`);
    continue;
  }
  const contentType = path.toLowerCase().endsWith(".pdf") ? "application/pdf" : "text/plain;charset=utf-8";
  const { error } = await bucket.upload(path, body, { contentType });
  if (!error) done++;
  else if (/already exists/i.test(error.message)) skipped++;
  else {
    failed++;
    console.error(`error: ${path}: ${error.message}`);
  }
}
console.log(`${done} 個を戻し, ${skipped} 個はすでにあった`);
if (failed) process.exit(1);
