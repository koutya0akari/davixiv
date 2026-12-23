// マイグレーションを手元の Postgres (PGlite) に流し, 権限と制約が API を直接呼ばれても守られることを確かめる.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { before, beforeEach, afterEach, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { AI_USES, LICENSES, REVIEW_LEVELS, trustError } from "../src/lib/trust.ts";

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
const admin = (uid: string) => db.query("insert into admins (user_id) values ($1)", [uid]);
const hidePaper = (uid: string | null, hide = true) => as(uid, "select set_paper_hidden($1, $2, '理由')", [PAPER, hide]);
const hideComment = (uid: string | null, id: string, hide = true) => as(uid, "select set_comment_hidden($1, $2)", [id, hide]);
const counts = async () =>
  (await as<{ all: number; open: number }>(null, `select comment_count as "all", open_suggestion_count as "open" from papers where id = $1`, [PAPER]))[0];
const comment = (uid: string, body = "c") =>
  as<{ id: string }>(uid, "insert into comments (paper_id, author, body) values ($1, $2, $3) returning id", [PAPER, uid, body]);

before(async () => {
  await db.exec(readFileSync(new URL("tests/supabase-stub.sql", root), "utf8"));
  const dir = new URL("supabase/migrations/", root);
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  // 最初のファイルは, 同じ中身の schema.sql を手で流してきたデータベースにも流れるので, 2 回流す.
  for (const f of [files[0], ...files]) await db.exec(readFileSync(new URL(f, dir), "utf8"));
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

test("確認の度合いなどは決まった値だけで, 投稿者だけが直せる", async () => {
  const set = (uid: string, v: string) => as(uid, `update papers set ${v} where id = $1 returning id`, [PAPER]);
  assert.equal((await set(ALICE, "review_level = 'proofs', ai_use = 'partial', license = 'cc-by-4.0'")).length, 1);
  await none(set(BOB, "review_level = 'unread'"));
  for (const v of ["review_level = 'x'", "ai_use = 'x'", "license = 'x'"]) await denied(set(ALICE, v), /check constraint/);
});

test("選択肢はデータベースの制約と同じである", async () => {
  for (const [column, options] of [["review_level", REVIEW_LEVELS], ["ai_use", AI_USES], ["license", LICENSES]] as const)
    for (const v of Object.keys(options)) await as(ALICE, `update papers set ${column} = $1 where id = $2`, [v, PAPER]);
});

test("新しい投稿は 3 つの申告が必須で, 既存の未記入はそのまま直せる", () => {
  const empty = { review_level: null, ai_use: null, license: null };
  const full = { review_level: "read", ai_use: "none", license: "reserved" } as const;
  assert.match(trustError(empty, null) ?? "", /確認の度合い/);
  assert.match(trustError({ ...full, license: null }, null) ?? "", /ライセンス/);
  assert.equal(trustError(full, null), null);
  assert.equal(trustError(empty, empty), null);
  assert.match(trustError({ ...full, ai_use: null }, full) ?? "", /AI/);
  assert.match(trustError({ ...full, license: "toString" as never }, null) ?? "", /不正/);
});

test("管理者だけが隠せて, 管理者には自分でなれない", async () => {
  const [{ id }] = await comment(BOB);
  for (const uid of [null, ALICE, BOB]) {
    await denied(hidePaper(uid), /admin_only/);
    await denied(hideComment(uid, id), /admin_only/);
  }
  await denied(as(BOB, "insert into admins (user_id) values ($1)", [BOB]));
  await denied(as(BOB, "select * from admins"));
  await denied(as(ALICE, "update papers set hidden_at = now() where id = $1", [PAPER]));
  await denied(as(BOB, "update comments set hidden = true where id = $1", [id]));
});

test("隠した原稿は, 版とコメントも含めて投稿者と管理者にだけ見え, 投稿者は戻せない", async () => {
  await comment(BOB);
  await admin(CAROL);
  await hidePaper(CAROL);
  for (const table of ["papers", "versions", "comments"]) {
    for (const uid of [null, BOB]) await none(as(uid, `select * from ${table}`));
    for (const uid of [ALICE, CAROL]) assert.equal((await as(uid, `select * from ${table}`)).length, 1);
  }
  await denied(comment(BOB));
  await denied(as(ALICE, "update papers set hidden_at = null where id = $1", [PAPER]));
  await denied(hidePaper(ALICE, false), /admin_only/);
  assert.equal((await as<{ hidden_reason: string }>(ALICE, "select hidden_reason from papers"))[0].hidden_reason, "理由");
  await hidePaper(CAROL, false);
  assert.equal((await as(null, "select * from papers where hidden_reason = ''")).length, 1);
});

test("はじめから隠れた原稿やコメントは作れない", async () => {
  const [p] = await as<{ hidden_at: unknown }>(BOB, "insert into papers (slug, category, title, hidden_at) values ('hid', 'math.AG', 't', now()) returning hidden_at");
  assert.equal(p.hidden_at, null);
  const [c] = await as<{ hidden: boolean }>(BOB, "insert into comments (paper_id, body, hidden) values ($1, 'c', true) returning hidden", [PAPER]);
  assert.equal(c.hidden, false);
});

test("隠したコメントの本文は管理者だけが読め, 元に戻せる", async () => {
  const [{ id }] = await comment(BOB, "本文");
  await admin(CAROL);
  await hideComment(CAROL, id);
  await hideComment(CAROL, id);
  for (const uid of [null, ALICE, BOB]) assert.equal((await as<{ body: string }>(uid, "select body from comments"))[0].body, "");
  await denied(as(null, "select * from hidden_comments"));
  await none(as(BOB, "select * from hidden_comments"));
  assert.equal((await as(CAROL, "select * from hidden_comments where body = '本文'")).length, 1);
  await denied(as(BOB, "update comments set body = '書き直し' where id = $1", [id]), /comment_forbidden/);
  assert.equal((await counts()).all, 0);
  await hideComment(CAROL, id, false);
  assert.equal((await as<{ body: string }>(null, "select body from comments"))[0].body, "本文");
  assert.equal((await counts()).all, 1);
  await none(as(CAROL, "select * from hidden_comments"));
});

test("隠したコメントを書いた人が削除すると, 控えも消える", async () => {
  const [{ id }] = await comment(BOB);
  await admin(CAROL);
  await hideComment(CAROL, id);
  await as(BOB, "update comments set deleted = true where id = $1", [id]);
  await none(as(CAROL, "select * from hidden_comments"));
  assert.equal((await counts()).all, 0);
  await denied(hideComment(CAROL, id, false), /admin_missing/);
});

test("未対応の改善提案の件数は, 対応済み・非表示・削除に合わせて変わる", async () => {
  await comment(BOB);
  const suggest = async () =>
    (await as<{ id: string }>(BOB, "insert into comments (paper_id, kind, body) values ($1, 'suggestion', 's') returning id", [PAPER]))[0].id;
  const [a, b] = [await suggest(), await suggest()];
  assert.deepEqual(await counts(), { all: 3, open: 2 });
  await as(ALICE, "update comments set resolved = true where id = $1", [a]);
  assert.deepEqual(await counts(), { all: 3, open: 1 });
  await admin(CAROL);
  await hideComment(CAROL, b);
  assert.deepEqual(await counts(), { all: 2, open: 0 });
  await hideComment(CAROL, b, false);
  await as(ALICE, "update comments set resolved = false where id = $1", [a]);
  assert.deepEqual(await counts(), { all: 3, open: 2 });
  await as(BOB, "update comments set deleted = true where id = $1", [a]);
  assert.deepEqual(await counts(), { all: 2, open: 1 });
});

test("コメントは原稿の投稿者に, 返信は議論に加わった人にも通知し, 書いた本人には通知しない", async () => {
  const notified = async (id: string) =>
    (await db.query<{ user_id: string }>("select user_id from notifications where comment_id = $1 order by user_id", [id])).rows.map((r) => r.user_id);
  const reply = async (uid: string, parent: string) =>
    (await as<{ id: string }>(uid, "insert into comments (paper_id, parent_id, body) values ($1, $2, 'r') returning id", [PAPER, parent]))[0].id;
  const [{ id: top }] = await comment(BOB);
  assert.deepEqual(await notified(top), [ALICE]);
  assert.deepEqual(await notified((await comment(ALICE))[0].id), []);
  const first = await reply(CAROL, top);
  assert.deepEqual(await notified(first), [ALICE, BOB]);
  // 返信への返信も, 同じ議論の全員に届く.
  assert.deepEqual(await notified(await reply(ALICE, first)), [BOB, CAROL]);
  await as(CAROL, "update comments set deleted = true where id = $1", [first]);
  assert.deepEqual(await notified(await reply(ALICE, top)), [BOB]);
});

test("通知は本人だけが読んで既読にでき, 自分では作れない", async () => {
  const [{ id }] = await comment(BOB);
  await denied(as(null, "select * from notifications"));
  await none(as(BOB, "select * from notifications"));
  await none(as(BOB, "update notifications set read_at = now() returning comment_id"));
  await denied(as(BOB, "insert into notifications (user_id, comment_id) values ($1, $2)", [ALICE, id]));
  await denied(as(ALICE, "update notifications set user_id = $1", [BOB]));
  await denied(as(ALICE, "delete from notifications"));
  assert.equal((await as(ALICE, "update notifications set read_at = now() where read_at is null returning comment_id")).length, 1);
  await none(as(ALICE, "select * from notifications where read_at is null"));
});

test("隠したコメントや原稿, 削除したコメントの通知は出ない", async () => {
  const [{ id }] = await comment(BOB);
  const seen = async (uid: string) => (await as(uid, "select * from notifications")).length;
  await as(CAROL, "insert into comments (paper_id, parent_id, body) values ($1, $2, 'r')", [PAPER, id]);
  await admin(CAROL);
  assert.deepEqual([await seen(ALICE), await seen(BOB)], [2, 1]);
  await hideComment(CAROL, id);
  assert.equal(await seen(ALICE), 1);
  await hideComment(CAROL, id, false);
  await hidePaper(CAROL);
  assert.deepEqual([await seen(ALICE), await seen(BOB)], [2, 0]);
  await hidePaper(CAROL, false);
  await as(BOB, "update comments set deleted = true where id = $1", [id]);
  assert.deepEqual([await seen(ALICE), await seen(BOB)], [1, 1]);
});

test("通報はログインした人が送れ, 管理者だけが読んで片付けられる", async () => {
  const send = (uid: string | null, commentId: string | null = null) =>
    as(uid, "insert into reports (paper_id, comment_id, reason) values ($1, $2, 'r')", [PAPER, commentId]);
  await denied(send(null));
  await send(BOB, (await comment(BOB))[0].id);
  await denied(as(BOB, "insert into reports (paper_id, reporter, reason) values ($1, $2, 'r')", [PAPER, ALICE]));
  const [other] = await addPaper(CAROL, "carol-paper");
  await denied(as(BOB, "insert into reports (paper_id, comment_id, reason) select $1, id, 'r' from comments limit 1", [other.id]), /report_target/);
  for (const uid of [ALICE, BOB]) {
    await none(as(uid, "select * from reports"));
    await none(as(uid, "update reports set handled_at = now() returning id"));
  }
  await admin(CAROL);
  assert.equal((await as(CAROL, "select * from reports")).length, 1);
  assert.equal((await as(CAROL, "update reports set handled_at = now() returning id")).length, 1);
  for (let i = 1; i < 10; i++) await send(BOB);
  await denied(send(BOB), /report_rate/);
});
