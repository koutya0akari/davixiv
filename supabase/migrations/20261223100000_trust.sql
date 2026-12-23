-- 質と信頼の表示: 確認の度合い, AI の利用, ライセンス, 未対応の改善提案の件数, 通報, 管理者による非表示.
-- 公開中のコードはこのファイルを適用した後もそのまま動く. 新しい列を使うコードは, 適用してから main に入れる.

-- ================================================================ 投稿者の申告 (null は「未記入」)
-- 選べる値は src/lib/trust.ts と合わせる. 新しい投稿で必須にするのはサーバーアクションで行う.
alter table public.papers
  add column review_level text check (review_level in ('unread', 'read', 'proofs')),
  add column ai_use       text check (ai_use in ('none', 'partial', 'mostly')),
  add column license      text check (license in ('cc0-1.0', 'cc-by-4.0', 'cc-by-sa-4.0', 'reserved')),
  add column open_suggestion_count int not null default 0,
  -- 管理者が隠した日時と理由. 書き換えられるのは下の set_paper_hidden だけである.
  add column hidden_at     timestamptz,
  add column hidden_reason text not null default '' check (length(hidden_reason) <= 500);
grant update (review_level, ai_use, license) on public.papers to authenticated;

create or replace function public.stamp_paper_times() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  new.updated_at := now();
  -- 件数はトリガーだけが数え, 非表示は管理者だけが決める.
  new.like_count := 0;
  new.comment_count := 0;
  new.open_suggestion_count := 0;
  new.hidden_at := null;
  new.hidden_reason := '';
  return new;
end $$;

-- ================================================================ 管理者
-- 管理者の一覧は API から読み書きできない. SQL Editor で足す (README の「管理者」).
create table public.admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

-- ================================================================ 隠した原稿は, 投稿者と管理者にだけ見える
drop policy "papers: read" on public.papers;
create policy "papers: read" on public.papers for select
  using (hidden_at is null or owner = (select auth.uid()) or (select public.is_admin()));
-- 版とコメントは, 原稿が見える人にだけ見える. 関数にするのは, 版を消す規則が版を読むので,
-- ここに直接 select を書くと規則の循環になるため.
create function public.can_see_paper(paper uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.papers where id = paper)
$$;
drop policy "versions: read" on public.versions;
create policy "versions: read" on public.versions for select
  using (public.can_see_paper(paper_id));
drop policy "comments: read" on public.comments;
create policy "comments: read" on public.comments for select
  using (public.can_see_paper(paper_id));

create function public.set_paper_hidden(paper uuid, hide boolean, reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'admin_only: 管理者だけができる' using errcode = '42501';
  end if;
  update public.papers
    set hidden_at = case when hide then coalesce(hidden_at, now()) end,
        hidden_reason = case when hide then left(btrim(coalesce(reason, '')), 500) else '' end
    where id = paper;
  if not found then
    raise exception 'admin_missing: 原稿がない';
  end if;
end $$;

-- ================================================================ 隠したコメント
-- 返信のつながりを保つため行は残し, 本文と箇所を管理者だけが読める表へ移す.
alter table public.comments add column hidden boolean not null default false;
alter table public.comments drop constraint comments_body_present;
alter table public.comments add constraint comments_body_present check (deleted or hidden or length(btrim(body)) > 0);

create table public.hidden_comments (
  comment_id uuid primary key references public.comments on delete cascade,
  body       text not null,
  location   text,
  created_at timestamptz not null default now()
);
alter table public.hidden_comments enable row level security;
revoke all on public.hidden_comments from anon, authenticated;
grant select on public.hidden_comments to authenticated;
create policy "hidden_comments: read by admin" on public.hidden_comments for select
  to authenticated using ((select public.is_admin()));

create function public.set_comment_hidden(comment uuid, hide boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.comments;
begin
  if not public.is_admin() then
    raise exception 'admin_only: 管理者だけができる' using errcode = '42501';
  end if;
  select * into c from public.comments where id = comment for update;
  if c.id is null or c.deleted then
    raise exception 'admin_missing: コメントがないか, 削除されている';
  end if;
  if c.hidden = hide then
    return;
  end if;
  if hide then
    insert into public.hidden_comments (comment_id, body, location) values (c.id, c.body, c.location);
    update public.comments set hidden = true, body = '', location = null where id = c.id;
  else
    update public.comments t set hidden = false, body = h.body, location = h.location
      from public.hidden_comments h where t.id = c.id and h.comment_id = c.id;
    delete from public.hidden_comments where comment_id = c.id;
  end if;
end $$;

-- 新しいコメントを, はじめから隠れた状態や対応済みの状態では作れない.
create function public.comment_starts_visible() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.hidden := false;
  return new;
end $$;
create trigger before_comment_insert_visible before insert on public.comments
  for each row execute function public.comment_starts_visible();

create or replace function public.before_comment_update() returns trigger
language plpgsql set search_path = '' as $$
declare
  me          uuid := auth.uid();
  paper_owner uuid;
begin
  if me is null then
    return new; -- service_role (管理用) はそのまま通す
  end if;
  if new.hidden is distinct from old.hidden then
    return new; -- hidden の列は利用者には書けず, 管理者を確かめる set_comment_hidden だけが変える
  end if;
  select owner into paper_owner from public.papers where id = old.paper_id;
  if new.body is distinct from old.body and not new.deleted then
    if me <> old.author then
      raise exception 'comment_forbidden: 本文を直せるのは書いた人だけである';
    end if;
    if old.deleted then
      raise exception 'comment_forbidden: 削除したコメントは直せない';
    end if;
    if old.hidden then
      raise exception 'comment_forbidden: 管理者が非表示にしたコメントは直せない';
    end if;
    new.updated_at := now();
  end if;
  if new.resolved is distinct from old.resolved and me <> old.author and me <> paper_owner then
    raise exception 'comment_forbidden: 対応済みにできるのは書いた人か原稿の投稿者だけである';
  end if;
  if new.deleted is distinct from old.deleted then
    if not new.deleted then
      raise exception 'comment_forbidden: 削除したコメントは戻せない';
    end if;
    if me <> old.author and me <> paper_owner then
      raise exception 'comment_forbidden: 削除できるのは書いた人か原稿の投稿者だけである';
    end if;
    new.body := '';
    new.location := null;
  end if;
  return new;
end $$;

-- 件数: 見えるコメントと, そのうち未対応の改善提案を, 変わった分だけ足し引きする.
create or replace function public.count_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  seen int := (not new.deleted and not new.hidden)::int;
  open int := (not new.deleted and not new.hidden and not new.resolved and new.kind = 'suggestion')::int;
begin
  if tg_op = 'UPDATE' then
    seen := seen - (not old.deleted and not old.hidden)::int;
    open := open - (not old.deleted and not old.hidden and not old.resolved and old.kind = 'suggestion')::int;
    -- 隠されたコメントを書いた人が削除したら, 控えも残さない.
    if new.deleted and not old.deleted then
      delete from public.hidden_comments where comment_id = new.id;
    end if;
  end if;
  if seen <> 0 or open <> 0 then
    update public.papers
      set comment_count = greatest(comment_count + seen, 0),
          open_suggestion_count = greatest(open_suggestion_count + open, 0)
      where id = new.paper_id;
  end if;
  return null;
end $$;

drop trigger after_comment_change on public.comments;
create trigger after_comment_change after insert or update of deleted, hidden, resolved on public.comments
  for each row execute function public.count_comment();

update public.papers p set open_suggestion_count =
  (select count(*) from public.comments c
   where c.paper_id = p.id and c.kind = 'suggestion' and not c.resolved and not c.deleted);

-- ================================================================ 通報
-- 中身は管理者だけが読める. 投稿者には, 通報があったことも誰がしたかも見えない.
create table public.reports (
  id         uuid primary key default gen_random_uuid(),
  paper_id   uuid not null references public.papers on delete cascade,
  comment_id uuid references public.comments on delete cascade,
  reporter   uuid default auth.uid() references public.profiles (id) on delete set null,
  reason     text not null check (length(btrim(reason)) > 0 and length(reason) <= 1000),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index reports_open_idx on public.reports (created_at) where handled_at is null;
create index reports_reporter_idx on public.reports (reporter, created_at desc);

create function public.before_report_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.comment_id is not null
     and not exists (select 1 from public.comments where id = new.comment_id and paper_id = new.paper_id) then
    raise exception 'report_target: 通報するコメントがこの原稿にない';
  end if;
  if (select count(*) from public.reports
      where reporter = new.reporter and created_at > now() - interval '1 day') >= 10 then
    raise exception 'report_rate: 通報は 1 日に 10 件までである';
  end if;
  return new;
end $$;
create trigger before_report_insert before insert on public.reports
  for each row execute function public.before_report_insert();

alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;
grant select, insert (paper_id, comment_id, reason), update (handled_at) on public.reports to authenticated;
create policy "reports: insert own" on public.reports for insert
  to authenticated with check (
    reporter = auth.uid() and exists (select 1 from public.papers p where p.id = paper_id)
  );
create policy "reports: read by admin" on public.reports for select
  to authenticated using ((select public.is_admin()));
create policy "reports: handle by admin" on public.reports for update
  to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
