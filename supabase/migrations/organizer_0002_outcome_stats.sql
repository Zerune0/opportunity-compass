-- Opportunity Compass · C6 主办方第 2 部分：学生自愿分享的结果统计（2026-12-05；2026-12-07 用户决定的隐私修正）
-- 规则见 CONTRACT.md「自愿结果汇总（L6）」，特别是「云端汇总（C6 / L2 接入时必须遵守）」一条。
-- - 主办方只能拿到按固定自然月合并后的统计：organizer_outcome_month(期间) 返回的是 lib/outcomes/index.ts 的
--   aggregateOutcomeSummaries(那个月**计入**的全部 summary) 的结果（JSON，键和取值完全相同，parity 测试逐键比对）。
--   读不到任何一行提交（outcome_submissions 仍然只有本人能读）。
-- - 唯一的参数是月份 'YYYY-MM'，不接受别的写法（bad_period）；只接受已经结束的月份（period_not_closed）：
--   学生在一个月结束后 UTC 14 小时内仍能提交这个月（0003 的 outcome_submissions_guard），所以要等到这之后，
--   也就是 期间 < to_char(UTC 现在 − 14 小时, 'YYYY-MM')。关闭后的月份不会再有新的提交或修改。
-- - 没有任何办法缩小参与合并的行：没有筛选条件、没有自定义时间段、没有滚动窗口、不按调用者区分（每个主办方对同一个月
--   得到同样的结果），也不能只取一个月的一部分。
-- - 哪些提交计入（防止「这个月才注册的一批账号」凑数，organizer_outcome_counted）：提交这个月的账号必须在这个月开始
--   （UTC 1 日 0 点）之前建立，而且有一份在这个月开始之前（accepted_on 早于 1 日）给出、没有撤回的 share_outcomes 同意。
-- - 合并规则与 TS 一致：计入的合法记录少于 10 条 → 整份压制（所有数字都是 {"suppressed": true}）；每条记录在每个格子
--   最多计 5；一个格子没有记录贡献 → {"kind": "zero"}；贡献的记录 1–9 条 → 压制；没有贡献的记录（记录数 − 贡献者）
--   有 1–9 条 → 压制（互补规则）；其余给出合计所在的档（宽度 10：{"kind": "range", "low": 20, "high": 29}）。
--   记录数和 rejected 也只给档位（organizer_outcome_band，与 lib/joint/bands 的 bandCount 相同）。年月范围只在每个出现的
--   月份都有至少 10 条记录时给出；verified 一律 null；simulated 与 self_reported 永远分开。存进库里的 summary 都经过
--   0003 的检查，所以 rejected 是 0 档（或被压制）；这里仍按 isAnonymizedOutcomeSummary 逐条再判一次，万一有不合法的行
--   （只可能是服务端密钥直接写入），和 TS 一样计入 rejected、不参与合并。
-- - 一个月的结果只算一次（organizer_outcome_month_snapshots）：月份结束（UTC 月底 + 14 小时）之后第一次有人查这个月
--   （organizer_outcome_month，或列出月份的 organizer_outcome_months），结果存进快照表，以后一直返回这份快照，不再重算。
--   学生撤回同意、删除提交或删除账号时，原始的行照样删除（之后不会进入还没发布的月份），但已经发布的月份不变——
--   前后两次查询相减得不出这个人的贡献。快照表只能插入（触发器拒绝 update / delete），客户端没有任何权限。
--   这个月一行提交都没有时不存快照（结束的月份不会再有新的行，空的结果每次算出来都一样）。
-- - organizer_outcome_months() 列出最近 24 个已经结束的月份里、快照没有整份压制的那些（新的在前），给页面做选择；
--   列出之前先把这些月份里还没有快照、而且有提交的月份算好存下（所以列出的月份用 organizer_outcome_month 取到的
--   一定就是列出时的那份结果）。
-- 已知局限（不靠加噪声解决，在这里如实写下）：
-- 1. 还没发布的月份：月份结束之后、第一次有人查之前的删除仍会改变这个月的结果（那时还没有人见过数字）。
--    已经发布的快照里含着撤回者当时的贡献，收不回来（按档位给出，不是确切值）；存下了它的主办方仍然有。
-- 2. 控制多个账号的人：只计入月初之前建立、月初之前同意分享的账号，挡住了「这个月临时注册 9 个账号 + 1 个真实学生」，
--    但挡不住提前一个月准备好的账号。他知道自己那几行，可以从结果里减掉。账号不验证真实身份，数据库这一层无法阻止；
--    分档和互补规则让减出来的只是范围，不是确切值。
-- 3. 去重按账号（0003 的主键：每个账号每月一份），同一个学生用不同账号提交无法识别。
-- 这些数字是学生自己报告的，不是核实过的结果，也不说明因果；页面必须照 OUTCOME_AGGREGATE_DISCLAIMER 说明。
-- 在 organizer_0001 之后运行（用到它的 organizer_caller，以及 0001 的 accounts、consents 和 0003 的 outcome_submissions）；
-- 可以重复运行。

-- ───────── 阶段和类别清单 ─────────
-- 必须和 lib/types.ts 的 OUTCOME_STAGES、lib/validation.ts 的 OPPORTUNITY_CATEGORIES 完全一致（按字节序排好），
-- 也就是和 0003 的 outcome_submissions_guard 里的清单相同（migration.test.ts 比对）。只在函数内部用。
create or replace function public.organizer_outcome_keys(out stages text[], out categories text[])
returns record
language plpgsql
immutable
set search_path = ''
as $$
declare
  stage_keys constant text[] := array['applied', 'discovered_new', 'participated', 'prepared_materials', 'understood_eligibility'];
  category_keys constant text[] := array['competition', 'fellowship', 'hackathon', 'internship', 'other', 'project', 'public_service', 'research', 'scholarship', 'summer_program'];
begin
  stages := stage_keys;
  categories := category_keys;
end;
$$;

revoke all on function public.organizer_outcome_keys() from public;
revoke all on function public.organizer_outcome_keys() from anon;
revoke all on function public.organizer_outcome_keys() from authenticated;

-- ───────── 一条记录合不合法 ─────────
-- 与 lib/outcomes/index.ts 的 isAnonymizedOutcomeSummary 相同：顶层键正好是 schema_version、period、stages、categories；
-- schema_version = 1；period 为 null 或 'YYYY-MM'（月份 01–12）；stages 正好是全部阶段，每项正好是 self_reported、simulated；
-- categories 正好是 self_reported、simulated，各自正好是全部类别；每个计数都是非负整数。只在函数内部用。
create or replace function public.organizer_outcome_summary_ok(p_summary jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  source_keys constant text[] := array['self_reported', 'simulated'];
  v_stages text[];
  v_categories text[];
  s jsonb := p_summary;
  v jsonb;
  n jsonb;
begin
  select o.stages, o.categories into v_stages, v_categories from public.organizer_outcome_keys() o;
  -- 顶层：先确认是对象，再取键（对非对象调用 jsonb_object_keys 会报内部错误）。
  if jsonb_typeof(s) is distinct from 'object' then
    return false;
  end if;
  if (select array_agg(key order by key collate "C") from jsonb_object_keys(s) as key)
       is distinct from array['categories', 'period', 'schema_version', 'stages']
     or s -> 'schema_version' is distinct from '1'::jsonb then
    return false;
  end if;
  if jsonb_typeof(s -> 'period') is distinct from 'null'
     and (jsonb_typeof(s -> 'period') is distinct from 'string' or (s ->> 'period') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$') then
    return false;
  end if;

  if jsonb_typeof(s -> 'stages') is distinct from 'object'
     or (select array_agg(key order by key collate "C") from jsonb_object_keys(s -> 'stages') as key) is distinct from v_stages then
    return false;
  end if;
  for v in select value from jsonb_each(s -> 'stages') loop
    if jsonb_typeof(v) is distinct from 'object'
       or (select array_agg(key order by key collate "C") from jsonb_object_keys(v) as key) is distinct from source_keys then
      return false;
    end if;
    for n in select value from jsonb_each(v) loop
      if jsonb_typeof(n) is distinct from 'number' or n::numeric < 0 or n::numeric <> trunc(n::numeric) then
        return false;
      end if;
    end loop;
  end loop;

  if jsonb_typeof(s -> 'categories') is distinct from 'object'
     or (select array_agg(key order by key collate "C") from jsonb_object_keys(s -> 'categories') as key) is distinct from source_keys then
    return false;
  end if;
  for v in select value from jsonb_each(s -> 'categories') loop
    if jsonb_typeof(v) is distinct from 'object'
       or (select array_agg(key order by key collate "C") from jsonb_object_keys(v) as key) is distinct from v_categories then
      return false;
    end if;
    for n in select value from jsonb_each(v) loop
      if jsonb_typeof(n) is distinct from 'number' or n::numeric < 0 or n::numeric <> trunc(n::numeric) then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

revoke all on function public.organizer_outcome_summary_ok(jsonb) from public;
revoke all on function public.organizer_outcome_summary_ok(jsonb) from anon;
revoke all on function public.organizer_outcome_summary_ok(jsonb) from authenticated;

-- ───────── 档位 ─────────
-- 与 lib/joint/bands.ts 的 bandCount 相同（档宽 10）：0 → {"kind": "zero"}；1–9 → {"kind": "fewer_than", "limit": 10}；
-- n ≥ 10 → {"kind": "range", "low": ⌊n/10⌋·10, "high": low + 9}。只在函数内部用。
create or replace function public.organizer_outcome_band(p_n bigint)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p_n = 0 then jsonb_build_object('kind', 'zero')
    when p_n < 10 then jsonb_build_object('kind', 'fewer_than', 'limit', 10)
    else jsonb_build_object('kind', 'range', 'low', (p_n / 10) * 10, 'high', (p_n / 10) * 10 + 9)
  end
$$;

revoke all on function public.organizer_outcome_band(bigint) from public;
revoke all on function public.organizer_outcome_band(bigint) from anon;
revoke all on function public.organizer_outcome_band(bigint) from authenticated;

-- ───────── 一个格子 ─────────
-- p_stat = [贡献者人数, 截断后的合计]（没有这一格时为 null = 没有贡献者）；p_count = 计入的合法记录数。
-- 与 aggregateOutcomeSummaries 的 cell 相同：记录太少 → 压制；没有贡献者 → 0 档；贡献者少于 10 → 压制；
-- 没有贡献的记录有 1–9 条 → 压制（互补规则）；否则合计所在的档。只在函数内部用。
create or replace function public.organizer_outcome_cell(p_stat jsonb, p_count integer, p_too_few boolean)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  min_group constant integer := 10;
  v_contributors integer := coalesce((p_stat ->> 0)::integer, 0);
begin
  if p_too_few then
    return '{"suppressed": true}'::jsonb;
  end if;
  if v_contributors = 0 then
    return public.organizer_outcome_band(0);
  end if;
  if v_contributors < min_group then
    return '{"suppressed": true}'::jsonb;
  end if;
  if p_count - v_contributors between 1 and min_group - 1 then
    return '{"suppressed": true}'::jsonb;
  end if;
  return public.organizer_outcome_band((p_stat ->> 1)::numeric::bigint);
end;
$$;

revoke all on function public.organizer_outcome_cell(jsonb, integer, boolean) from public;
revoke all on function public.organizer_outcome_cell(jsonb, integer, boolean) from anon;
revoke all on function public.organizer_outcome_cell(jsonb, integer, boolean) from authenticated;

-- ───────── 一个月计入哪些提交 ─────────
-- 这个月的提交里，账号在月初（UTC 这个月 1 日 0 点）之前建立、而且有一份月初之前给出（accepted_on 早于 1 日）、
-- 没有撤回的 share_outcomes 同意的那些。0000 年的月份（月份写法允许，但日期不存在）没有「之前」：一条都不计入。
-- 只在函数内部用。
create or replace function public.organizer_outcome_counted(p_period text)
returns setof jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_start timestamptz;
  v_start_date date;
begin
  if p_period collate "C" < '0001-01' then
    return;
  end if;
  v_start_date := (p_period || '-01')::date;
  v_start := v_start_date::timestamp at time zone 'utc';
  return query
    select o.summary
      from public.outcome_submissions o
      join public.accounts a on a.id = o.account_id
      where o.period = p_period
        and a.created_at < v_start
        and exists (
          select 1 from public.consents c
          where c.account_id = o.account_id
            and c.document = 'share_outcomes'
            and c.withdrawn_on is null
            and c.accepted_on < v_start_date
        );
end;
$$;

revoke all on function public.organizer_outcome_counted(text) from public;
revoke all on function public.organizer_outcome_counted(text) from anon;
revoke all on function public.organizer_outcome_counted(text) from authenticated;

-- ───────── 一个月的统计（计算）─────────
-- 返回的 JSON 与 aggregateOutcomeSummaries 相同：
-- { record_count, suppressed, min_group_size: 10, period_from, period_to,
--   stages: { 阶段: { self_reported, simulated, verified: null } },
--   categories: { self_reported: { 类别: … }, simulated: { 类别: … } }, rejected }
-- 被压制的数字写成 {"suppressed": true}，其余是档位（organizer_outcome_band）；没有的年月范围是 null。
-- 不检查调用者、不存快照：只在 organizer_outcome_frozen 里用，客户端不能执行。
create or replace function public.organizer_outcome_aggregate(p_period text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  min_group constant integer := 10;
  cell_cap constant integer := 5;
  suppressed constant jsonb := '{"suppressed": true}'::jsonb;
  source_keys constant text[] := array['self_reported', 'simulated'];
  v_stages text[];
  v_categories text[];
  v_total integer;
  v_valid jsonb[];
  v_count integer;
  v_too_few boolean;
  v_cells jsonb;
  v_every_month_full boolean;
  v_from text;
  v_to text;
  v_show_period boolean;
  v_obj jsonb;
  v_stages_out jsonb := '{}'::jsonb;
  v_categories_out jsonb := '{}'::jsonb;
  st text;
  src text;
  cat text;
begin
  select o.stages, o.categories into v_stages, v_categories from public.organizer_outcome_keys() o;

  -- 这个月计入的全部行；合法的参与合并，其余计入 rejected。
  select count(*), coalesce(array_agg(c.summary) filter (where public.organizer_outcome_summary_ok(c.summary)), array[]::jsonb[])
    into v_total, v_valid
    from public.organizer_outcome_counted(p_period) as c(summary);
  v_count := cardinality(v_valid);
  v_too_few := v_count < min_group;

  -- 每个格子：贡献的记录数（计数大于 0 的记录）和每条截断到 cell_cap 之后的总和。
  select coalesce(jsonb_object_agg(x.cell, jsonb_build_array(x.contributors, x.total)), '{}'::jsonb)
    into v_cells
    from (
      select 'stages/' || st_.key || '/' || src_.key as cell,
             count(*) filter (where src_.value::numeric > 0) as contributors,
             sum(least(src_.value::numeric, cell_cap)) as total
        from unnest(v_valid) as v(s)
        cross join lateral jsonb_each(v.s -> 'stages') as st_
        cross join lateral jsonb_each(st_.value) as src_
        group by 1
      union all
      select 'categories/' || src_.key || '/' || cat_.key,
             count(*) filter (where cat_.value::numeric > 0),
             sum(least(cat_.value::numeric, cell_cap))
        from unnest(v_valid) as v(s)
        cross join lateral jsonb_each(v.s -> 'categories') as src_
        cross join lateral jsonb_each(src_.value) as cat_
        group by 1
    ) as x;

  foreach st in array v_stages loop
    v_obj := jsonb_build_object('verified', null);
    foreach src in array source_keys loop
      v_obj := v_obj || jsonb_build_object(src, public.organizer_outcome_cell(v_cells -> ('stages/' || st || '/' || src), v_count, v_too_few));
    end loop;
    v_stages_out := v_stages_out || jsonb_build_object(st, v_obj);
  end loop;

  foreach src in array source_keys loop
    v_obj := '{}'::jsonb;
    foreach cat in array v_categories loop
      v_obj := v_obj || jsonb_build_object(cat, public.organizer_outcome_cell(v_cells -> ('categories/' || src || '/' || cat), v_count, v_too_few));
    end loop;
    v_categories_out := v_categories_out || jsonb_build_object(src, v_obj);
  end loop;

  -- 年月范围：合法记录里出现的月份（period 为 null 的不算），每个都至少有 min_group 条才给出。
  select bool_and(m.n >= min_group), min(m.p collate "C"), max(m.p collate "C")
    into v_every_month_full, v_from, v_to
    from (
      select v.s ->> 'period' as p, count(*) as n
        from unnest(v_valid) as v(s)
        where jsonb_typeof(v.s -> 'period') = 'string'
        group by 1
    ) as m;
  v_show_period := not v_too_few and v_from is not null and coalesce(v_every_month_full, false);

  return jsonb_build_object(
    'record_count', case when v_too_few then suppressed else public.organizer_outcome_band(v_count) end,
    'suppressed', v_too_few,
    'min_group_size', min_group,
    'period_from', case when v_show_period then to_jsonb(v_from) else 'null'::jsonb end,
    'period_to', case when v_show_period then to_jsonb(v_to) else 'null'::jsonb end,
    'stages', v_stages_out,
    'categories', v_categories_out,
    'rejected', case when v_too_few then suppressed else public.organizer_outcome_band(v_total - v_count) end
  );
end;
$$;

revoke all on function public.organizer_outcome_aggregate(text) from public;
revoke all on function public.organizer_outcome_aggregate(text) from anon;
revoke all on function public.organizer_outcome_aggregate(text) from authenticated;

-- ───────── 快照：一个月只算一次 ─────────
-- 月份结束之后第一次被查时存下的结果（organizer_outcome_frozen）。只能插入：update / delete 一律拒绝（invalid_input），
-- 已经发布的月份不会被重算或改掉。客户端没有任何权限（没有策略、收回全部授权），只有本文件的函数读写。
create table if not exists public.organizer_outcome_month_snapshots (
  period text primary key check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  result jsonb not null,
  computed_at timestamptz not null default now()
);

alter table public.organizer_outcome_month_snapshots enable row level security;
-- organizer_outcome_month_snapshots：没有任何策略。
revoke all on public.organizer_outcome_month_snapshots from anon, authenticated;

create or replace function public.organizer_outcome_snapshots_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.computed_at := now();
    return new;
  end if;
  raise exception 'organizer:invalid_input';
end;
$$;

drop trigger if exists organizer_outcome_snapshots_guard on public.organizer_outcome_month_snapshots;
create trigger organizer_outcome_snapshots_guard before insert or update or delete on public.organizer_outcome_month_snapshots
  for each row execute function public.organizer_outcome_snapshots_guard();

revoke all on function public.organizer_outcome_snapshots_guard() from public;
revoke all on function public.organizer_outcome_snapshots_guard() from anon;
revoke all on function public.organizer_outcome_snapshots_guard() from authenticated;

-- 一个已经结束的月份的结果：有快照就返回快照；没有快照、但这个月有提交 → 算一次、存下、返回存下的那份
-- （同时第一次查询的两个调用：on conflict do nothing，两边都返回先存下的那份）；一行提交都没有 → 算出来返回，不存
-- （结束的月份不会再有新的行）。不检查调用者和月份：只在下面两个函数里、检查过之后调用，客户端不能执行。
create or replace function public.organizer_outcome_frozen(p_period text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  select s.result into v_result from public.organizer_outcome_month_snapshots s where s.period = p_period;
  if found then
    return v_result;
  end if;
  if not exists (select 1 from public.outcome_submissions o where o.period = p_period) then
    return public.organizer_outcome_aggregate(p_period);
  end if;
  insert into public.organizer_outcome_month_snapshots (period, result)
    values (p_period, public.organizer_outcome_aggregate(p_period))
    on conflict (period) do nothing;
  select s.result into v_result from public.organizer_outcome_month_snapshots s where s.period = p_period;
  return v_result;
end;
$$;

revoke all on function public.organizer_outcome_frozen(text) from public;
revoke all on function public.organizer_outcome_frozen(text) from anon;
revoke all on function public.organizer_outcome_frozen(text) from authenticated;

-- ───────── 一个月的统计 ─────────
-- 检查顺序：未登录 → 没有账号 → 不是主办方 → 月份写法不对（bad_period）→ 月份还没结束（period_not_closed）。
-- 返回这个月的快照（organizer_outcome_frozen；第一次查时算好存下）。
create or replace function public.organizer_outcome_month(p_period text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.organizer_caller();
  if p_period is null or p_period !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'organizer:bad_period';
  end if;
  if not (p_period collate "C" < to_char((now() at time zone 'utc') - interval '14 hours', 'YYYY-MM')) then
    raise exception 'organizer:period_not_closed';
  end if;
  return public.organizer_outcome_frozen(p_period);
end;
$$;

revoke all on function public.organizer_outcome_month(text) from public;
revoke all on function public.organizer_outcome_month(text) from anon;
grant execute on function public.organizer_outcome_month(text) to authenticated;

-- ───────── 可以查看的月份 ─────────
-- 最近 24 个已经结束的月份里，快照没有整份压制的那些，新的在前。检查同 organizer_outcome_month 的前三道。
-- 先把这些月份里有提交、还没有快照的算好存下（organizer_outcome_frozen），所以列出的就是以后返回的结果。
create or replace function public.organizer_outcome_months()
returns table (period text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_utc timestamp := (now() at time zone 'utc') - interval '14 hours';
  v_open text := to_char(v_utc, 'YYYY-MM');
  v_oldest text := to_char(date_trunc('month', v_utc) - interval '24 months', 'YYYY-MM');
  v_period text;
begin
  perform public.organizer_caller();
  for v_period in
    select distinct o.period collate "C"
      from public.outcome_submissions o
      where o.period collate "C" < v_open
        and o.period collate "C" >= v_oldest
        and not exists (select 1 from public.organizer_outcome_month_snapshots s where s.period = o.period)
      order by 1
  loop
    perform public.organizer_outcome_frozen(v_period);
  end loop;
  return query
    select s.period
      from public.organizer_outcome_month_snapshots s
      where s.period collate "C" < v_open
        and s.period collate "C" >= v_oldest
        and s.result -> 'suppressed' = 'false'::jsonb
      order by s.period collate "C" desc;
end;
$$;

revoke all on function public.organizer_outcome_months() from public;
revoke all on function public.organizer_outcome_months() from anon;
grant execute on function public.organizer_outcome_months() to authenticated;
