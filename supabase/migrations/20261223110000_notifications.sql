-- コメントの通知: 自分の原稿への新しいコメントと, 自分が加わった議論への返信を, サイトの中で知らせる.
-- 適用する前からあるコメントは通知しない.
create table public.notifications (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  comment_id uuid not null references public.comments on delete cascade,
  created_at timestamptz not null default now(),
  read_at    timestamptz,
  primary key (user_id, comment_id)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_comment_idx on public.notifications (comment_id);

-- 通知はこのトリガーだけが作る. 返信は 1 段なので, 返信先のコメントとその返信を書いた人が「議論に加わった人」になる.
create function public.notify_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, comment_id)
    select owner, new.id from public.papers where id = new.paper_id and owner <> new.author
    union
    select author, new.id from public.comments
      where new.parent_id is not null and (id = new.parent_id or parent_id = new.parent_id)
        and not deleted and author <> new.author;
  return null;
end $$;
create trigger after_comment_notify after insert on public.comments
  for each row execute function public.notify_comment();

-- 見えるのも既読にできるのも本人だけ. 削除・非表示のコメントと, 本人に見えない原稿の通知は出さない
-- (下の select にはコメントの RLS もかかる).
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select, update (read_at) on public.notifications to authenticated;
create policy "notifications: read own" on public.notifications for select
  to authenticated using (
    user_id = (select auth.uid())
    and exists (select 1 from public.comments c where c.id = comment_id and not c.deleted and not c.hidden)
  );
create policy "notifications: mark own" on public.notifications for update
  to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
