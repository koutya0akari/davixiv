-- davixiv の Supabase スキーマ.
-- Supabase の SQL Editor に全文を貼って一度実行する. 何度実行しても同じ状態になる.

-- ================================================================ 分野
create table if not exists public.categories (
  code        text primary key,
  grp         text not null,
  grp_order   int  not null,
  sort        int  not null,
  name        text not null,
  ja          text not null,
  description text not null default ''
);

-- ================================================================ 利用者の表示名
create table if not exists public.profiles (
  id           uuid primary key references auth.users on delete cascade,
  display_name text not null check (length(display_name) between 1 and 100),
  created_at   timestamptz not null default now()
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(nullif(new.raw_user_meta_data->>'full_name', ''),
                  nullif(new.raw_user_meta_data->>'name', ''),
                  split_part(new.email, '@', 1), 'anonymous'), 100)
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- すでにいる利用者の分も作る.
insert into public.profiles (id, display_name)
select id, left(coalesce(nullif(raw_user_meta_data->>'full_name', ''),
                         split_part(email, '@', 1), 'anonymous'), 100)
from auth.users
on conflict (id) do nothing;

-- ================================================================ 原稿と版
create table if not exists public.papers (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  owner       uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  category    text not null references public.categories (code),
  cross_lists text[] not null default '{}',
  title       text not null check (length(title) between 1 and 500),
  subtitle    text check (subtitle is null or length(subtitle) <= 500),
  authors     text[] not null default '{}',
  abstract    text not null default '' check (length(abstract) <= 20000),
  tags        text[] not null default '{}',
  sections    text[] not null default '{}',
  macros      jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists papers_category_idx on public.papers (category);

-- 大きさの上限 (src/app/actions.ts の LIMITS と合わせる). API を直接呼ばれても守られるよう表に付ける.
alter table public.papers drop constraint if exists papers_size_limits;
alter table public.papers add constraint papers_size_limits check (
  cardinality(authors) <= 100
  and cardinality(tags) <= 50
  and cardinality(cross_lists) <= 10
  and cardinality(sections) <= 500
  and length(array_to_string(sections, '')) <= 50000
  and jsonb_typeof(macros) = 'object'
  and length(macros::text) <= 100000
);

-- 作成日時と更新日時はデータベースが決める (未来の日時で「最近の更新」の先頭に居座るのを防ぐ).
create or replace function public.stamp_paper_times() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_at := now();
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists before_paper_insert on public.papers;
create trigger before_paper_insert before insert on public.papers
  for each row execute function public.stamp_paper_times();
create index if not exists papers_updated_idx on public.papers (updated_at desc);

create table if not exists public.versions (
  paper_id     uuid not null references public.papers on delete cascade,
  n            int  not null check (n >= 1),
  pdf_path     text not null,
  source_paths text[] not null default '{}',
  pages        int,
  note         text not null default '' check (length(note) <= 2000),
  uploaded_by  uuid not null default auth.uid() references public.profiles (id),
  created_at   timestamptz not null default now(),
  primary key (paper_id, n)
);

alter table public.versions drop constraint if exists versions_size_limits;
alter table public.versions add constraint versions_size_limits check (cardinality(source_paths) <= 50);

-- Storage のパスがログイン中の利用者のフォルダの中にあり, 空・"."・".." の部分を含まないか.
create or replace function public.is_own_path(path text) returns boolean
language sql stable set search_path = '' as $$
  select auth.uid() is not null
     and starts_with(path, auth.uid()::text || '/')
     and path !~ '(^|/)\.{0,2}(/|$)'
$$;

-- 版を足したら原稿の更新日時を進める.
create or replace function public.touch_paper() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.papers set updated_at = now() where id = new.paper_id;
  return new;
end $$;

drop trigger if exists on_version_added on public.versions;
create trigger on_version_added after insert on public.versions
  for each row execute function public.touch_paper();

-- 版番号と投稿日時はデータベースが決める (欠番や日付の偽装を防ぐ).
-- n に 1 以上を渡したとき (PDF に印字した番号) は, 採番と違えば version_conflict で拒む.
-- 0 か null を渡したときは採番した番号をそのまま使う.
create or replace function public.number_version() returns trigger
language plpgsql set search_path = '' as $$
declare
  expected int;
begin
  perform 1 from public.papers where id = new.paper_id for update;
  expected := coalesce((select max(n) from public.versions where paper_id = new.paper_id), 0) + 1;
  if coalesce(new.n, 0) <> 0 and new.n <> expected then
    raise exception 'version_conflict: v% として印字されたが, 次の版は v% である', new.n, expected
      using errcode = '40001';
  end if;
  new.n := expected;
  new.created_at := now();
  return new;
end $$;

drop trigger if exists before_version_insert on public.versions;
create trigger before_version_insert before insert on public.versions
  for each row execute function public.number_version();

-- 書き換えてよい列だけに update 権限を与える (スラッグ・所有者・PDF のパスは変えられない).
revoke update on public.papers   from anon, authenticated;
revoke update on public.versions from anon, authenticated;
revoke update on public.profiles from anon, authenticated;
grant update (category, cross_lists, title, subtitle, authors, abstract, tags, sections, macros)
  on public.papers to authenticated;
grant update (note) on public.versions to authenticated;
grant update (display_name) on public.profiles to authenticated;

-- ================================================================ 権限 (RLS)
-- 閲覧は誰でもできる. 書き込みはログインした本人の分だけ.
alter table public.categories enable row level security;
alter table public.profiles   enable row level security;
alter table public.papers     enable row level security;
alter table public.versions   enable row level security;

drop policy if exists "categories: read" on public.categories;
create policy "categories: read" on public.categories for select using (true);

drop policy if exists "profiles: read" on public.profiles;
create policy "profiles: read" on public.profiles for select using (true);
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles for update
  to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "papers: read" on public.papers;
create policy "papers: read" on public.papers for select using (true);
drop policy if exists "papers: insert own" on public.papers;
create policy "papers: insert own" on public.papers for insert
  to authenticated with check (owner = auth.uid());
drop policy if exists "papers: update own" on public.papers;
create policy "papers: update own" on public.papers for update
  to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

drop policy if exists "papers: delete own" on public.papers;
create policy "papers: delete own" on public.papers for delete
  to authenticated using (owner = auth.uid());

drop policy if exists "versions: read" on public.versions;
create policy "versions: read" on public.versions for select using (true);
drop policy if exists "versions: insert own paper" on public.versions;
create policy "versions: insert own paper" on public.versions for insert
  to authenticated with check (
    uploaded_by = auth.uid()
    and exists (select 1 from public.papers p where p.id = paper_id and p.owner = auth.uid())
    and public.is_own_path(pdf_path)
    and not exists (select 1 from unnest(source_paths) s where not public.is_own_path(s))
  );
drop policy if exists "versions: update note" on public.versions;
create policy "versions: update note" on public.versions for update
  to authenticated
  using (exists (select 1 from public.papers p where p.id = paper_id and p.owner = auth.uid()))
  with check (exists (select 1 from public.papers p where p.id = paper_id and p.owner = auth.uid()));

-- ================================================================ ファイル置き場
-- 公開バケット. 各利用者は自分の ID のフォルダ (<user id>/...) にだけ書ける.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('papers', 'papers', true, 52428800,
        array['application/pdf', 'text/plain', 'text/plain;charset=utf-8'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ログイン中の利用者が papers バケットに置いたファイルの合計 (バイト).
-- 利用者ごとの容量の上限 (既定 200MB). すでに置いたファイルの合計で判定するので,
-- 上限の直前から 1 ファイル (最大 50MB) までははみ出せる. 値は下の関数で変える.
create or replace function public.papers_storage_used() returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum((o.metadata->>'size')::bigint), 0)
  from storage.objects o
  where o.bucket_id = 'papers' and (storage.foldername(o.name))[1] = auth.uid()::text
$$;

create or replace function public.papers_storage_quota() returns bigint
language sql immutable set search_path = '' as $$ select 200::bigint * 1024 * 1024 $$;

revoke execute on function public.papers_storage_used() from public, anon;
grant execute on function public.papers_storage_used() to authenticated;

drop policy if exists "papers bucket: upload own folder" on storage.objects;
create policy "papers bucket: upload own folder" on storage.objects for insert
  to authenticated with check (
    bucket_id = 'papers'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.papers_storage_used() < public.papers_storage_quota()
  );

-- ================================================================ 分野の初期データ (arXiv の math + math-ph)
insert into public.categories (code, grp, grp_order, sort, name, ja, description) values
  ('math.AC', '代数', 0, 0, 'Commutative Algebra', '可換環論', '可換環, 加群, イデアル, ホモロジー代数的方法, 計算可換代数, 不変式論, 組合せ論との関係'),
  ('math.AG', '代数', 0, 1, 'Algebraic Geometry', '代数幾何', '代数多様体, スキーム, スタック, 導来代数幾何, 層とコホモロジー, モジュライ, 交叉理論, Hodge 理論'),
  ('math.CT', '代数', 0, 2, 'Category Theory', '圏論', '圏, 関手, 随伴, モナド, 高次圏と ∞ 圏, トポス, オペラッド, モデル圏'),
  ('math.GR', '代数', 0, 3, 'Group Theory', '群論', '有限群, 位相群, 群のコホモロジー, 組合せ群論, 幾何学的群論'),
  ('math.KT', '代数', 0, 4, 'K-Theory and Homology', 'K 理論とホモロジー', '代数的 K 理論, 位相的 K 理論, 作用素環の K 理論, KK 理論, 巡回ホモロジー, 指数理論'),
  ('math.NT', '代数', 0, 5, 'Number Theory', '数論', '代数的整数論, 解析的整数論, 保型形式, 数論幾何, ディオファントス問題, 超越数論'),
  ('math.QA', '代数', 0, 6, 'Quantum Algebra', '量子代数', '量子群, Hopf 代数, 頂点作用素代数, 量子トポロジー, 変形量子化'),
  ('math.RA', '代数', 0, 7, 'Rings and Algebras', '環と代数', '非可換環, 結合代数, Lie 代数そのもの, 多元環, 普遍代数, 線型代数'),
  ('math.RT', '代数', 0, 8, 'Representation Theory', '表現論', '群・Lie 代数・多元環の表現, 指標, 幾何学的表現論, 調和解析としての表現論'),
  ('math.AT', '幾何・トポロジー', 1, 9, 'Algebraic Topology', '代数トポロジー', 'ホモトピー論, (コ)ホモロジー, 安定ホモトピー論, スペクトラム, 同変トポロジー'),
  ('math.DG', '幾何・トポロジー', 1, 10, 'Differential Geometry', '微分幾何', '多様体, Riemann 幾何, Lie 群, 主束と接続, 特性類, 幾何解析'),
  ('math.GN', '幾何・トポロジー', 1, 11, 'General Topology', '一般位相', '位相空間, 連続体論, 次元論, 集合論的位相'),
  ('math.GT', '幾何・トポロジー', 1, 12, 'Geometric Topology', '幾何トポロジー', '多様体のトポロジー, 結び目, 3・4 次元多様体, 写像類群, 双曲幾何'),
  ('math.MG', '幾何・トポロジー', 1, 13, 'Metric Geometry', '距離幾何', 'Euclid 幾何, 凸幾何, 離散幾何, 距離空間, 初等幾何'),
  ('math.SG', '幾何・トポロジー', 1, 14, 'Symplectic Geometry', 'シンプレクティック幾何', 'シンプレクティック多様体, Hamilton 系, Floer 理論, 接触幾何, Poisson 幾何'),
  ('math.AP', '解析', 2, 15, 'Analysis of PDEs', '偏微分方程式', '偏微分方程式の存在・一意性・正則性, 超局所解析, 分布, 熱核'),
  ('math.CA', '解析', 2, 16, 'Classical Analysis and ODEs', '古典解析・常微分方程式', '実解析, 特殊関数, 直交多項式, 調和解析, 常微分方程式, 変分法'),
  ('math.CV', '解析', 2, 17, 'Complex Variables', '複素解析', '一変数・多変数複素解析, 正則関数, 等角写像, Riemann 面'),
  ('math.DS', '解析', 2, 18, 'Dynamical Systems', '力学系', '力学系, エルゴード理論, 複素力学系, 分岐理論'),
  ('math.FA', '解析', 2, 19, 'Functional Analysis', '関数解析', 'Banach 空間, 位相線型空間, 作用素論, 関数空間, 測度と積分'),
  ('math.NA', '解析', 2, 20, 'Numerical Analysis', '数値解析', '数値計算法, 誤差解析, 数値線型代数, 微分方程式の数値解法'),
  ('math.OA', '解析', 2, 21, 'Operator Algebras', '作用素環', 'C*-環, von Neumann 環, 非可換幾何, 部分因子環'),
  ('math.OC', '解析', 2, 22, 'Optimization and Control', '最適化・制御', '最適化, 最適制御, 変分不等式, ゲーム理論の数学的側面'),
  ('math.SP', '解析', 2, 23, 'Spectral Theory', 'スペクトル理論', '作用素のスペクトル, Schrödinger 作用素, 固有値問題, 散乱理論'),
  ('math.IT', '確率・統計', 3, 24, 'Information Theory', '情報理論', '情報理論, 符号理論, 通信の数学的理論'),
  ('math.PR', '確率・統計', 3, 25, 'Probability', '確率論', '確率過程, 確率解析, 極限定理, ランダム行列, 確率モデル'),
  ('math.ST', '確率・統計', 3, 26, 'Statistics Theory', '統計理論', '数理統計, 推定, 検定, 漸近理論'),
  ('math.CO', '基礎・離散', 4, 27, 'Combinatorics', '組合せ論', '数え上げ, グラフ理論, 代数的組合せ論, 極値組合せ論, 組合せゲーム'),
  ('math.LO', '基礎・離散', 4, 28, 'Logic', '数理論理学', '集合論, モデル理論, 証明論, 計算可能性, 型理論と形式化'),
  ('math-ph', '数理物理', 5, 29, 'Mathematical Physics', '数理物理', '物理に現れる数学の厳密な扱い (arXiv の math.MP と同じ)'),
  ('math.GM', 'その他', 6, 30, 'General Mathematics', '一般数学', 'ほかの分類に当てはまらない数学'),
  ('math.HO', 'その他', 6, 31, 'History and Overview', '数学史・概説', '数学史, 概説, 教育, 講義ノート的な解説')
on conflict (code) do update set grp = excluded.grp, grp_order = excluded.grp_order, sort = excluded.sort,
  name = excluded.name, ja = excluded.ja, description = excluded.description;
