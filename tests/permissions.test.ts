// マイグレーションを手元の Postgres (PGlite) に流し, 権限と制約が API を直接呼ばれても守られることを確かめる.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { before, beforeEach, afterEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const ALICE = "00000000-0000-4000-8000-00000000000a";
const BOB = "00000000-0000-4000-8000-00000000000b";
const CAROL = "00000000-0000-4000-8000-00000000000c";
const PAPER = "00000000-0000-4000-8000-0000000000f1";

const root = new URL("..", import.meta.url);
const db = new PGlite();

/** 利用者として (null なら未ログインで) SQL を実行する. 失敗しても外側のトランザクションは続けられる. */
async function as<T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec("savepoint s");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid ?? ""]);
    await db.exec(`set local role ${uid ? "authenticated" : "anon"}`);
    const { rows } = await db.query<T>(sql, params);
    await db.exec("reset role; release savepoint s");
    return rows;
  } catch (e) {
    await db.exec("rollback to savepoint s; reset role");
    throw e;
  }
}
const denied = (p: Promise<unknown>, re: RegExp = /row-level security|permission denied/) => assert.rejects(p, re);
const none = async (p: Promise<unknown[]>) => assert.equal((await p).length, 0);

const addPaper = (uid: string | null, slug: string, owner = uid) =>
  as(uid, "insert into papers (slug, owner, category, title) values ($1, $2, 'math.AG', 't') returning id, created_at", [slug, owner]);
const addVersion = (uid: string, n = 0, path = `${uid}/x/a.pdf`) =>
  as<{ n: number }>(uid, "insert into versions (paper_id, n, pdf_path, uploaded_by) values ($1, $2, $3, $4) returning n", [PAPER, n, path, uid]);
const comment = (uid: string, body = "c") =>
  as<{ id: string }>(uid, "insert into comments (paper_id, author, body) values ($1, $2, $3) returning id", [PAPER, uid, body]);

before(async () => {
  await db.exec(readFileSync(new URL("tests/supabase-stub.sql", root), "utf8"));
  const dir = new URL("supabase/migrations/", root);
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) await db.exec(readFileSync(new URL(f, dir), "utf8"));
  // 最初のファイルは, schema.sql を手で流してきた既存のデータベースにもう一度流れる.
  await db.exec(readFileSync(new URL(files[0], dir), "utf8"));
  for (const [id, name] of [[ALICE, "alice"], [BOB, "bob"], [CAROL, "carol"]])
    await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${name}@example.com`, { full_name: name }]);
});

// テストごとに, alice の原稿 (v1) が 1 本ある状態から始めて, 終わったら戻す.
beforeEach(async () => {
  await db.exec("begin");
  await as(ALICE, "insert into papers (id, slug, category, title) values ($1, 'alice-paper', 'math.AG', 't')", [PAPER]);
  await addVersion(ALICE);
});
afterEach(async () => {
  await db.exec("rollback");
});

test("ログインしていない人は, 読めるが書けない", async () => {
  assert.equal((await as(null, "select slug from papers")).length, 1);
  await denied(addPaper(null, "anon-paper", ALICE));
  await none(as(null, "delete from papers returning id"));
  await denied(as(null, "insert into comments (paper_id, author, body) values ($1, $2, 'x')", [PAPER, ALICE]));
});

test("他人の名前で投稿できない", async () => {
  await denied(addPaper(BOB, "fake", ALICE));
});

test("他人の原稿を書き換え, 改訂, 削除できない", async () => {
  await none(as(BOB, "update papers set title = 'x' where id = $1 returning id", [PAPER]));
  await none(as(BOB, "delete from papers where id = $1 returning id", [PAPER]));
  await denied(addVersion(BOB));
  await none(as(BOB, "update versions set note = 'x' where paper_id = $1 returning n", [PAPER]));
  await none(as(BOB, "delete from versions where paper_id = $1 returning n", [PAPER]));
});

test("投稿者は自分の原稿を書き換え, 改訂, 削除できる", async () => {
  assert.equal((await as(ALICE, "update papers set title = 'x' where id = $1 returning id", [PAPER])).length, 1);
  assert.equal((await addVersion(ALICE, 2))[0].n, 2);
  assert.equal((await as(ALICE, "delete from papers where id = $1 returning id", [PAPER])).length, 1);
});

test("投稿者でも, スラッグ・所有者・日時・件数は書き換えられない", async () => {
  for (const set of ["slug = 'y'", `owner = '${BOB}'`, "updated_at = '2099-01-01'", "like_count = 99"])
    await denied(as(ALICE, `update papers set ${set} where id = $1`, [PAPER]), /permission denied/);
});

test("投稿の日時と件数はデータベースが決める", async () => {
  const [p] = await as<{ y: number; like_count: number }>(
    BOB,
    `insert into papers (slug, category, title, created_at, updated_at, like_count) values ('future', 'math.AG', 't', '2099-01-01', '2099-01-01', 99)
     returning extract(year from updated_at)::int as y, like_count`,
  );
  assert.notEqual(p.y, 2099);
  assert.equal(p.like_count, 0);
});

test("ほかの人のフォルダや .. を含むファイルの場所は登録できない", async () => {
  for (const path of [`${BOB}/x/a.pdf`, `${ALICE}/../${BOB}/a.pdf`, `${ALICE}//a.pdf`, "a.pdf"]) await denied(addVersion(ALICE, 0, path));
});

test("印字した版番号が採番と違えば拒む", async () => {
  await denied(addVersion(ALICE, 3), /version_conflict/);
});

test("読める版が 1 つしかなければ, 取り下げも版の削除もできない", async () => {
  await denied(as(ALICE, "update versions set withdrawn_at = now() where paper_id = $1 and n = 1", [PAPER]), /version_last/);
  await none(as(ALICE, "delete from versions where paper_id = $1 and n = 1 returning n", [PAPER]));
});

test("消せるのは最新の版だけで, 取り下げた版は戻せない", async () => {
  await addVersion(ALICE, 2);
  await none(as(ALICE, "delete from versions where paper_id = $1 and n = 1 returning n", [PAPER]));
  await as(ALICE, "update versions set withdrawn_at = now() where paper_id = $1 and n = 1", [PAPER]);
  await denied(as(ALICE, "update versions set withdrawn_at = null where paper_id = $1 and n = 1", [PAPER]), /version_withdrawn/);
});

test("コメントの本文は書いた人だけが直せ, 原稿の投稿者は消すことだけができる", async () => {
  const [{ id }] = await comment(BOB);
  await denied(as(ALICE, "update comments set body = 'x' where id = $1", [id]), /comment_forbidden/);
  await none(as(CAROL, "update comments set body = 'x' where id = $1 returning id", [id]));
  await none(as(CAROL, "update comments set deleted = true where id = $1 returning id", [id]));
  const [c] = await as<{ body: string }>(ALICE, "update comments set deleted = true where id = $1 returning body", [id]);
  assert.equal(c.body, "");
});

test("コメントは 10 分に 20 件まで", async () => {
  for (let i = 0; i < 20; i++) await comment(BOB);
  await denied(comment(BOB), /comment_rate/);
});

test("いいねは 1 人 1 回で, 誰が付けたかは本人にしか見えない", async () => {
  const like = () => as(BOB, "insert into paper_likes (paper_id) values ($1)", [PAPER]);
  await like();
  await denied(like(), /duplicate key/);
  await denied(as(BOB, "insert into paper_likes (paper_id, user_id) values ($1, $2)", [PAPER, CAROL]));
  assert.equal((await as(BOB, "select * from paper_likes")).length, 1);
  await none(as(ALICE, "select * from paper_likes"));
  assert.equal((await as<{ like_count: number }>(null, "select like_count from papers where id = $1", [PAPER]))[0].like_count, 1);
});

test("ファイルは自分のフォルダにだけ, 容量の上限まで置ける", async () => {
  const put = (uid: string, name: string, size: number) =>
    as(uid, "insert into storage.objects (bucket_id, name, metadata) values ('papers', $1, $2)", [name, { size }]);
  await denied(put(BOB, `${ALICE}/x/a.pdf`, 1));
  await put(ALICE, `${ALICE}/x/a.pdf`, 200 * 1024 * 1024);
  await denied(put(ALICE, `${ALICE}/x/b.pdf`, 1));
  await none(as(BOB, "delete from storage.objects returning name"));
});

test("他人の表示名は変えられない", async () => {
  await none(as(BOB, "update profiles set display_name = 'x' where id = $1 returning id", [ALICE]));
});
