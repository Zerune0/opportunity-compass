-- Opportunity Compass · C6 主办方第 2 部分：学生自愿分享的结果统计（2026-12-05）
-- 规则见 CONTRACT.md「自愿结果汇总（L6）」，特别是「云端汇总（C6 / L2 接入时必须遵守）」一条。
-- - 主办方只能拿到按固定自然月合并后的统计：organizer_outcome_month(期间) 返回的就是 lib/outcomes/index.ts 的
--   aggregateOutcomeSummaries(那个月全部提交的 summary) 的结果（JSON，键和取值类型完全相同，parity 测试逐键比对）。
--   读不到任何一行提交（outcome_submissions 仍然只有本人能读）。这个文件不建表。
-- - 唯一的参数是月份 'YYYY-MM'，不接受别的写法（bad_period）；只接受已经结束的月份（period_not_closed）：
--   学生在一个月结束后 UTC 14 小时内仍能提交这个月（0003 的 outcome_submissions_guard），所以要等到这之后，
--   也就是 期间 < to_char(UTC 现在 − 14 小时, 'YYYY-MM')。关闭后的月份不会再有新的提交或修改，结果只会因为删除而变化。
-- - 没有任何办法缩小参与合并的行：没有筛选条件、没有自定义时间段、没有滚动窗口、不按调用者区分（每个主办方对同一个月
--   得到同样的结果，包括调用者自己作为学生提交的那一行），也不能只取一个月的一部分。合并规则与 TS 一致：
--   合法记录少于 10 条 → 整份压制（所有数字都是 {"suppressed": true}）；每条记录在每个格子最多计 5；
--   一个格子没有记录贡献 → 0，贡献的记录 1–9 条 → 压制；年月范围只在每个出现的月份都有至少 10 条记录时给出；
--   verified 一律 null；simulated 与 self_reported 永远分开。存进库里的 summary 都经过 0003 的检查，所以 rejected 是 0
--   （或被压制）；这里仍按 isAnonymizedOutcomeSummary 逐条再判一次，万一有不合法的行（只可能是服务端密钥直接写入），
--   和 TS 一样计入 rejected、不参与合并。
-- - organizer_outcome_months() 列出最近 24 个已经结束、至少有 10 条合法提交的月份（新的在前），给页面做选择；
--   列出的月份用 organizer_outcome_month 取到的一定不是整份压制。
-- 已知局限（不靠加噪声解决，在这里如实写下）：
-- 1. 删除会改变已关闭月份的结果：学生撤回 share_outcomes 同意（0003 的触发器删除他的全部提交）、直接删除自己的提交、
--    或删除账号，都会让那个月少一行。前后两次查询相减就是这一个人的贡献：例如一个月有 11 条、其中一人撤回，剩下 10 条
--    照样给出结果，两次结果之差就是这个人（截断到 5 之后）的各格计数（贡献者因此掉到 10 以下的格子变成压制）。
--    一个月正好 10 条、其中一人撤回：之后整份被压制，这个月也从 organizer_outcome_months() 里消失——这本身说明
--    「这个月有人撤回或删除了」，但没有给出新的数字；撤回之前已经给出的那份结果（含这个人当时的贡献）收不回来，
--    存下了它的主办方仍然有。
-- 2. 自己也提交了的主办方，或者控制多个账号提交的人，知道自己那几行的数字，可以从结果里减掉，剩下的更接近个别学生
--    （极端情况：9 个自己控制的账号 + 1 个真实学生）。账号不验证真实身份，数据库这一层无法阻止。
-- 3. 去重按账号（0003 的主键：每个账号每月一份），同一个学生用不同账号提交无法识别。
-- 4. 给出的格子合计和记录数放在一起，有时能推出个别学生报了什么。给出的格子至少有 10 名贡献者、每人至少报 1，所以：
--    一个月 11 条记录、某格合计 10 → 正好 10 人各报 1，另外 1 人报了 0（「有几个学生报了 0」就这样露出来）；
--    合计正好等于贡献者人数（例如 10 条记录、合计 10）→ 每个贡献者都正好报了 1。
--    格子照规则给出，数字与 aggregateOutcomeSummaries 完全相同（那是合同和 lib/outcomes 的规则）；要堵住这一点，
--    得把合同和 lib/outcomes 一起改（例如 1 ≤ 记录数 − 贡献者人数 ≤ 9 时也压制这一格，并把合计也分档），不能只改这里。
-- 这些数字是学生自己报告的，不是核实过的结果，也不说明因果；页面必须照 OUTCOME_AGGREGATE_DISCLAIMER 说明。
-- 在 organizer_0001 之后运行（用到它的 organizer_caller，以及 0003 的 outcome_submissions）；可以重复运行。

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

-- ───────── 一个月的统计 ─────────
-- 检查顺序：未登录 → 没有账号 → 不是主办方 → 月份写法不对（bad_period）→ 月份还没结束（period_not_closed）。
-- 返回的 JSON 与 aggregateOutcomeSummaries 相同：
-- { record_count, suppressed, min_group_size: 10, period_from, period_to,
--   stages: { 阶段: { self_reported, simulated, verified: null } },
--   categories: { self_reported: { 类别: … }, simulated: { 类别: … } }, rejected }
-- 被压制的数字写成 {"suppressed": true}；数字是 JSON 整数；没有的年月范围是 null。
create or replace function public.organizer_outcome_month(p_period text)
returns jsonb
language plpgsql
stable
security definer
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
  v_stat jsonb;
  v_contributors integer;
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
  perform public.organizer_caller();
  if p_period is null or p_period !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'organizer:bad_period';
  end if;
  if not (p_period collate "C" < to_char((now() at time zone 'utc') - interval '14 hours', 'YYYY-MM')) then
    raise exception 'organizer:period_not_closed';
  end if;
  select o.stages, o.categories into v_stages, v_categories from public.organizer_outcome_keys() o;

  -- 这个月的全部行；合法的参与合并，其余计入 rejected。
  select count(*), coalesce(array_agg(o.summary) filter (where public.organizer_outcome_summary_ok(o.summary)), array[]::jsonb[])
    into v_total, v_valid
    from public.outcome_submissions o
    where o.period = p_period;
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
      v_stat := v_cells -> ('stages/' || st || '/' || src);
      v_contributors := coalesce((v_stat ->> 0)::integer, 0);
      v_obj := v_obj || jsonb_build_object(src, case
        when v_too_few then suppressed
        when v_contributors = 0 then '0'::jsonb
        when v_contributors < min_group then suppressed
        else to_jsonb((v_stat ->> 1)::numeric::bigint)
      end);
    end loop;
    v_stages_out := v_stages_out || jsonb_build_object(st, v_obj);
  end loop;

  foreach src in array source_keys loop
    v_obj := '{}'::jsonb;
    foreach cat in array v_categories loop
      v_stat := v_cells -> ('categories/' || src || '/' || cat);
      v_contributors := coalesce((v_stat ->> 0)::integer, 0);
      v_obj := v_obj || jsonb_build_object(cat, case
        when v_too_few then suppressed
        when v_contributors = 0 then '0'::jsonb
        when v_contributors < min_group then suppressed
        else to_jsonb((v_stat ->> 1)::numeric::bigint)
      end);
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
    'record_count', case when v_too_few then suppressed else to_jsonb(v_count) end,
    'suppressed', v_too_few,
    'min_group_size', min_group,
    'period_from', case when v_show_period then to_jsonb(v_from) else 'null'::jsonb end,
    'period_to', case when v_show_period then to_jsonb(v_to) else 'null'::jsonb end,
    'stages', v_stages_out,
    'categories', v_categories_out,
    'rejected', case when v_too_few then suppressed else to_jsonb(v_total - v_count) end
  );
end;
$$;

revoke all on function public.organizer_outcome_month(text) from public;
revoke all on function public.organizer_outcome_month(text) from anon;
grant execute on function public.organizer_outcome_month(text) to authenticated;

-- ───────── 可以查看的月份 ─────────
-- 最近 24 个已经结束的月份里，至少有 10 条合法提交的那些，新的在前。检查同 organizer_outcome_month 的前三道。
create or replace function public.organizer_outcome_months()
returns table (period text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_utc timestamp := (now() at time zone 'utc') - interval '14 hours';
  v_open text := to_char(v_utc, 'YYYY-MM');
  v_oldest text := to_char(date_trunc('month', v_utc) - interval '24 months', 'YYYY-MM');
begin
  perform public.organizer_caller();
  return query
    select o.period
      from public.outcome_submissions o
      where o.period collate "C" < v_open
        and o.period collate "C" >= v_oldest
        and public.organizer_outcome_summary_ok(o.summary)
      group by o.period
      having count(*) >= 10
      order by o.period collate "C" desc;
end;
$$;

revoke all on function public.organizer_outcome_months() from public;
revoke all on function public.organizer_outcome_months() from anon;
grant execute on function public.organizer_outcome_months() to authenticated;
