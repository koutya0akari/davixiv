// バックアップから取り出したファイル (PDF とソース) を, Storage の元の場所に戻す.
//
//   node --env-file=.env.local scripts/restore-files.ts backup/files
//
// .env.local に NEXT_PUBLIC_SUPABASE_URL と SUPABASE_SECRET_KEY が要る. すでにあるファイルは飛ばす.
import { readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { createClient } from "@supabase/supabase-js";

const dir = process.argv[2];
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!dir || !url || !key) {
  console.error("error: フォルダ, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY が要る");
  process.exit(1);
}
const bucket = createClient(url, key, { auth: { persistSession: false } }).storage.from("papers");

let done = 0;
let skipped = 0;
let failed = 0;
for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
  if (!e.isFile()) continue;
  const file = join(e.parentPath, e.name);
  const path = file.slice(join(dir, sep).length).split(sep).join("/");
  const contentType = path.toLowerCase().endsWith(".pdf") ? "application/pdf" : "text/plain;charset=utf-8";
  const { error } = await bucket.upload(path, readFileSync(file), { contentType });
  if (!error) done++;
  else if (/already exists/i.test(error.message)) skipped++;
  else {
    failed++;
    console.error(`error: ${path}: ${error.message}`);
  }
}
console.log(`${done} 個を戻し, ${skipped} 個はすでにあった`);
if (failed) process.exit(1);
