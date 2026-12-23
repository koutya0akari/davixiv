-- バックアップ (data.sql) を, マイグレーションを適用したばかりの新しいデータベースに戻す.
--   psql "$NEW_DB_URL" -v data=data.sql -f scripts/restore.sql
-- 今ある public の中身と, アカウントを消してから入れる. 使っているデータベースには流さない.
\set ON_ERROR_STOP on
begin;
-- トリガー (日時や番号の付け直し) と外部キーの検査を止めて, 写したときのまま入れる.
set local session_replication_role = replica;
delete from public.comment_likes;
delete from public.paper_likes;
delete from public.comments;
delete from public.versions;
delete from public.papers;
delete from public.profiles;
delete from public.categories;
delete from auth.identities;
delete from auth.users;
\i :data
commit;
select (select count(*) from public.papers) as papers,
       (select count(*) from public.versions) as versions,
       (select count(*) from public.comments) as comments,
       (select count(*) from auth.users) as users;
