-- Opportunity Compass · L2 账号与学生数据同步（2026-11-30，按审查意见修订）
-- 规则见 CONTRACT.md「⑧ 上线版契约」。每张表都开行级权限（RLS）：只有本人能读自己的行。
-- 这里不存姓名、学校、出生日；敏感字段（出生日期、身份标签、交通备注）和规划快照只有学生给了 sync_sensitive
-- 同意后才会由客户端上传（lib/sync/），数据库这边不另作判断。
-- 账号只能通过 create_my_account() 建立（一次事务里同时写账号和同意记录）；角色、年龄段本人都不能改。

-- ───────── 账号 ─────────
create table if not exists public.accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  -- 13 岁以下不开放注册：约束直接拒绝 under_13。
  age_band text not null check (age_band in ('13_17', '18_plus')),
  roles text[] not null default array['student']::text[]
    check (roles <@ array['student', 'organizer', 'reviewer', 'admin']::text[]),
  created_at timestamptz not null default now()
);

alter table public.accounts enable row level security;

create policy "accounts: read own" on public.accounts
  for select using (auth.uid() = id);

-- 不开放直接写：建账号只走 create_my_account()；角色和年龄段由 admin 用服务端密钥修改
-- （13–17 岁的账号不能把自己改成成年人）。
revoke insert, update, delete on public.accounts from anon, authenticated;

-- ───────── 同意记录 ─────────
create table if not exists public.consents (
  id bigserial primary key,
  account_id uuid not null references public.accounts (id) on delete cascade,
  document text not null check (document in ('terms', 'privacy', 'sync_sensitive', 'share_outcomes')),
  version text not null,
  accepted_on date not null default current_date,
  withdrawn_on date
);

alter table public.consents enable row level security;

create policy "consents: read own" on public.consents
  for select using (auth.uid() = account_id);
create policy "consents: add own" on public.consents
  for insert with check (auth.uid() = account_id);
-- 撤回 = 填 withdrawn_on；其他字段写入后不能改，旧记录不能删。
create policy "consents: withdraw own" on public.consents
  for update using (auth.uid() = account_id) with check (auth.uid() = account_id);

revoke insert, update, delete on public.consents from anon, authenticated;
grant insert (account_id, document, version) on public.consents to authenticated;
grant update (withdrawn_on) on public.consents to authenticated;
grant usage on sequence public.consents_id_seq to authenticated;

-- 同意日期由数据库填（不能由客户端倒填）；撤回日期只能是今天，且只能从空改成有值。
create or replace function public.consents_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.accepted_on := current_date;
    new.withdrawn_on := null;
  elsif tg_op = 'UPDATE' then
    if old.withdrawn_on is not null then
      raise exception 'consent already withdrawn';
    end if;
    if new.withdrawn_on is not null then
      new.withdrawn_on := current_date;
    end if;
  end if;
  return new;
end;
$$;

create trigger consents_guard before insert or update on public.consents
  for each row execute function public.consents_guard();

-- ───────── 建账号（一次事务：账号 + 条款与隐私政策的同意）─────────
create or replace function public.create_my_account(p_age_band text, p_terms_version text, p_privacy_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  insert into public.accounts (id, age_band, roles) values (auth.uid(), p_age_band, array['student']::text[]);
  insert into public.consents (account_id, document, version) values
    (auth.uid(), 'terms', p_terms_version),
    (auth.uid(), 'privacy', p_privacy_version);
end;
$$;

revoke all on function public.create_my_account(text, text, text) from public;
grant execute on function public.create_my_account(text, text, text) to authenticated;

-- ───────── 学生数据（按存储键整份同步，与 lib/store.ts 的键一一对应）─────────
-- revision 由数据库在每次写入时从全局序列取号（单调递增、不受设备时钟影响）；客户端记住上次见到的 revision，
-- 不一样就说明别的设备改过。updated_at 也由数据库填，只用于显示。
create sequence if not exists public.student_store_revision_seq;

create table if not exists public.student_store (
  account_id uuid not null references public.accounts (id) on delete cascade,
  key text not null check (key in (
    'profile', 'saved_opportunity_ids', 'journal', 'materials', 'plan_snapshots', 'view_preference'
  )),
  data jsonb not null,
  revision bigint not null default nextval('public.student_store_revision_seq'),
  updated_at timestamptz not null default now(),
  primary key (account_id, key)
);

create or replace function public.student_store_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.revision := nextval('public.student_store_revision_seq');
  new.updated_at := now();
  return new;
end;
$$;

create trigger student_store_stamp before insert or update on public.student_store
  for each row execute function public.student_store_stamp();

alter table public.student_store enable row level security;

create policy "student_store: read own" on public.student_store
  for select using (auth.uid() = account_id);
create policy "student_store: write own" on public.student_store
  for insert with check (auth.uid() = account_id);
create policy "student_store: update own" on public.student_store
  for update using (auth.uid() = account_id) with check (auth.uid() = account_id);
create policy "student_store: delete own" on public.student_store
  for delete using (auth.uid() = account_id);

revoke all on public.student_store from anon;
grant usage on sequence public.student_store_revision_seq to authenticated;

-- ───────── 删除账号 ─────────
-- 删除登录用户本身；accounts、consents、student_store 通过 on delete cascade 一起删除。
-- 也用于 13 岁以下：在建账号之前删除刚建的登录记录（不保留邮箱）。
create or replace function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = auth.uid();
$$;

revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;
