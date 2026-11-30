-- Opportunity Compass · L2 账号与学生数据同步（2026-11-30）
-- 规则见 CONTRACT.md「⑧ 上线版契约」。每张表都开行级权限（RLS）：只有本人能读写自己的行。
-- 这里不存姓名、学校、出生日；敏感字段（出生日期、身份标签、交通备注）只有学生给了 sync_sensitive 同意后
-- 才会由客户端上传（lib/sync/sensitive.ts），数据库这边不另作判断。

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

-- 只能为自己建账号，而且只能是学生角色（不能自己给自己 organizer / reviewer / admin）。
create policy "accounts: create own as student" on public.accounts
  for insert with check (auth.uid() = id and roles = array['student']::text[]);

-- 本人不能改角色：只开放 age_band 的更新权限。角色由 admin 在后台用服务端密钥修改。
revoke update on public.accounts from authenticated;
grant update (age_band) on public.accounts to authenticated;
create policy "accounts: update own age band" on public.accounts
  for update using (auth.uid() = id) with check (auth.uid() = id);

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
-- 撤回 = 填 withdrawn_on；不删除旧记录。
create policy "consents: withdraw own" on public.consents
  for update using (auth.uid() = account_id) with check (auth.uid() = account_id);

-- ───────── 学生数据（按存储键整份同步，与 lib/store.ts 的键一一对应）─────────
create table if not exists public.student_store (
  account_id uuid not null references public.accounts (id) on delete cascade,
  key text not null check (key in (
    'profile', 'saved_opportunity_ids', 'journal', 'materials', 'plan_snapshots', 'view_preference'
  )),
  data jsonb not null,
  updated_at timestamptz not null,
  primary key (account_id, key)
);

alter table public.student_store enable row level security;

create policy "student_store: read own" on public.student_store
  for select using (auth.uid() = account_id);
create policy "student_store: write own" on public.student_store
  for insert with check (auth.uid() = account_id);
create policy "student_store: update own" on public.student_store
  for update using (auth.uid() = account_id) with check (auth.uid() = account_id);
create policy "student_store: delete own" on public.student_store
  for delete using (auth.uid() = account_id);

-- ───────── 删除账号 ─────────
-- 删除登录用户本身；accounts、consents、student_store 通过 on delete cascade 一起删除。
-- security definer：普通用户没有删除 auth.users 的权限，只能通过这个函数删除自己。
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
