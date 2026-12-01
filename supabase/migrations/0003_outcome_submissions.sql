-- Opportunity Compass · L6 自愿结果汇总的云端提交（2026-11-30）
-- 规则见 CONTRACT.md「自愿结果汇总（L6）」→「云端提交」。
-- - 每个账号每个月最多一行（主键 account_id + period）；同一个月重新提交 = 覆盖成最新一份（服务端去重）。
-- - 存的只是 lib/outcomes/ 的匿名汇总（AnonymizedOutcomeSummary）：顶层只能有 schema_version、period、stages、categories
--   四个键，数据库再检查一遍形状，绕过网页直接调用 API 也塞不进姓名、学校等字段。
-- - 没有未撤回的 share_outcomes 同意就不能提交（触发器检查，不只靠界面）；撤回同意时删除该账号的全部提交。
-- - 只有本人能读写自己的行。主办方的汇总（C6）以后只通过按固定月份返回的服务端函数提供，这里不开放。
-- - 提交时间由数据库填；只能提交当前月份。
-- 在 0002 之后运行；可以重复运行。

create table if not exists public.outcome_submissions (
  account_id uuid not null references public.accounts (id) on delete cascade,
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  summary jsonb not null,
  submitted_at timestamptz not null default now(),
  primary key (account_id, period)
);

alter table public.outcome_submissions enable row level security;

drop policy if exists "outcome_submissions: read own" on public.outcome_submissions;
create policy "outcome_submissions: read own" on public.outcome_submissions
  for select using (auth.uid() = account_id);
drop policy if exists "outcome_submissions: add own" on public.outcome_submissions;
create policy "outcome_submissions: add own" on public.outcome_submissions
  for insert with check (auth.uid() = account_id);
drop policy if exists "outcome_submissions: replace own" on public.outcome_submissions;
create policy "outcome_submissions: replace own" on public.outcome_submissions
  for update using (auth.uid() = account_id) with check (auth.uid() = account_id);
drop policy if exists "outcome_submissions: delete own" on public.outcome_submissions;
create policy "outcome_submissions: delete own" on public.outcome_submissions
  for delete using (auth.uid() = account_id);

-- 显式授权（同 0002 的做法）。更新允许写 account_id、period、summary 三列：客户端用 upsert（insert … on conflict do update），
-- PostgREST 会把请求里的每一列都写进 do update set，只授权 summary 会被拒绝。account_id 由 RLS 限定为本人，
-- period 必须等于 summary 里的 period（触发器检查），所以多授权的两列改不出别的结果；submitted_at 由触发器填。
revoke all on public.outcome_submissions from anon, authenticated;
grant select, insert, delete on public.outcome_submissions to authenticated;
grant update (account_id, period, summary) on public.outcome_submissions to authenticated;

-- ───────── 提交前检查 ─────────
-- 阶段和类别的清单必须和 lib/types.ts 的 OUTCOME_STAGES、lib/validation.ts 的 OPPORTUNITY_CATEGORIES 完全一致
-- （按字节序排好；lib/outcomes/migration.test.ts 会比对，改了 TS 不改这里测试会失败，要另写一个新迁移更新函数）。
-- anonymizeOutcomeSummary 总是输出全部阶段、全部类别（没有的记 0），所以这里要求键集合完全相等。
create or replace function public.outcome_submissions_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  stage_keys constant text[] := array['applied', 'discovered_new', 'participated', 'prepared_materials', 'understood_eligibility'];
  category_keys constant text[] := array['competition', 'fellowship', 'hackathon', 'internship', 'other', 'project', 'public_service', 'research', 'scholarship', 'summer_program'];
  source_keys constant text[] := array['self_reported', 'simulated'];
  bad constant text := 'outcome_submissions: summary is not an anonymized outcome summary';
  s jsonb := new.summary;
  utc_now timestamp := now() at time zone 'utc';
  k text;
  v jsonb;
  n jsonb;
  consent_id bigint;
begin
  new.submitted_at := now();

  -- 顶层：先确认是对象，再取键（对非对象调用 jsonb_object_keys 会报内部错误）。
  if jsonb_typeof(s) is distinct from 'object' then
    raise exception '%', bad;
  end if;
  if (select array_agg(key order by key collate "C") from jsonb_object_keys(s) as key)
       is distinct from array['categories', 'period', 'schema_version', 'stages']
     or s -> 'schema_version' is distinct from '1'::jsonb
     or jsonb_typeof(s -> 'period') is distinct from 'string'
     or s ->> 'period' is distinct from new.period then
    raise exception '%', bad;
  end if;

  -- 只接受当前月份（不收过去或未来的月份）。按 UTC 前后各放宽 14 小时，覆盖 UTC-12 到 UTC+14 的时区在月初月末的情况。
  if new.period < to_char(utc_now - interval '14 hours', 'YYYY-MM')
     or new.period > to_char(utc_now + interval '14 hours', 'YYYY-MM') then
    raise exception 'outcome_submissions: period is not the current month';
  end if;

  -- stages：{ 每个阶段: { self_reported: 计数, simulated: 计数 } }，计数 0–9999。
  if jsonb_typeof(s -> 'stages') is distinct from 'object' then
    raise exception '%', bad;
  end if;
  if (select array_agg(key order by key collate "C") from jsonb_object_keys(s -> 'stages') as key) is distinct from stage_keys then
    raise exception '%', bad;
  end if;
  for k, v in select key, value from jsonb_each(s -> 'stages') loop
    if jsonb_typeof(v) is distinct from 'object' then
      raise exception '%', bad;
    end if;
    if (select array_agg(key order by key collate "C") from jsonb_object_keys(v) as key) is distinct from source_keys then
      raise exception '%', bad;
    end if;
    for n in select value from jsonb_each(v) loop
      if jsonb_typeof(n) is distinct from 'number' or (n #>> '{}') !~ '^[0-9]{1,4}$' then
        raise exception '%', bad;
      end if;
    end loop;
  end loop;

  -- categories：{ self_reported: { 每个类别: 计数 }, simulated: { 每个类别: 计数 } }，计数 0–9999。
  if jsonb_typeof(s -> 'categories') is distinct from 'object' then
    raise exception '%', bad;
  end if;
  if (select array_agg(key order by key collate "C") from jsonb_object_keys(s -> 'categories') as key) is distinct from source_keys then
    raise exception '%', bad;
  end if;
  for k, v in select key, value from jsonb_each(s -> 'categories') loop
    if jsonb_typeof(v) is distinct from 'object' then
      raise exception '%', bad;
    end if;
    if (select array_agg(key order by key collate "C") from jsonb_object_keys(v) as key) is distinct from category_keys then
      raise exception '%', bad;
    end if;
    for n in select value from jsonb_each(v) loop
      if jsonb_typeof(n) is distinct from 'number' or (n #>> '{}') !~ '^[0-9]{1,4}$' then
        raise exception '%', bad;
      end if;
    end loop;
  end loop;

  -- 必须有未撤回的匿名分享同意（任何版本都算；版本由客户端判断要不要重新问）。RLS 下只看得到本人的同意记录。
  -- for share 锁住这条同意：同时进行的撤回要等这次提交结束，撤回后触发器再删掉它；撤回先提交的话这里会看到已撤回而拒绝。
  select c.id into consent_id
  from public.consents c
  where c.account_id = new.account_id and c.document = 'share_outcomes' and c.withdrawn_on is null
  limit 1
  for share;
  if consent_id is null then
    raise exception 'outcome_submissions: no active share_outcomes consent';
  end if;

  return new;
end;
$$;

drop trigger if exists outcome_submissions_guard on public.outcome_submissions;
create trigger outcome_submissions_guard before insert or update on public.outcome_submissions
  for each row execute function public.outcome_submissions_guard();

revoke all on function public.outcome_submissions_guard() from public;
revoke all on function public.outcome_submissions_guard() from anon;
revoke all on function public.outcome_submissions_guard() from authenticated;

-- ───────── 撤回同意 → 删除提交 ─────────
-- 学生把 share_outcomes 的 withdrawn_on 从空改成有值时，删除该账号的全部结果提交。
-- security definer：不依赖调用者的删除权限；只删 NEW.account_id 的行，不做别的事。
create or replace function public.delete_outcomes_on_withdrawal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.document = 'share_outcomes' and old.withdrawn_on is null and new.withdrawn_on is not null then
    delete from public.outcome_submissions where account_id = new.account_id;
  end if;
  return null;
end;
$$;

drop trigger if exists delete_outcomes_on_withdrawal on public.consents;
create trigger delete_outcomes_on_withdrawal after update on public.consents
  for each row execute function public.delete_outcomes_on_withdrawal();

revoke all on function public.delete_outcomes_on_withdrawal() from public;
revoke all on function public.delete_outcomes_on_withdrawal() from anon;
revoke all on function public.delete_outcomes_on_withdrawal() from authenticated;
