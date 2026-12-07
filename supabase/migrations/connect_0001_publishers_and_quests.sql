-- Opportunity Compass · C5 真实 Connect 第 1 部分：发布者、任务、审核记录、每日计数（2026-12-05）
-- 这一部分只有数据库，没有页面；正式环境里 Connect 仍然隐藏（app/connect/unavailable.tsx），本地示例不受影响。
-- - 只对登录用户开放：anon 在任何 connect_* 表和函数上都没有权限。每张表都开行级权限（RLS）。
--   学生能读的东西（已发布的任务列表、已核实的发布者、标签词表）还要求 auth.uid() 有 accounts 行
--   （connect_has_account）：只登录、没建账号（没同意条款、没填年龄段）的会话什么都读不到。
-- - 带规则的写入一律走 security definer 函数。这些函数以所有者身份运行、不受 RLS 限制，所以每个函数都自己用
--   auth.uid() 判断「是不是调用者本人的行」，从不相信参数里传来的身份。
--   客户端能直接写的只有任务草稿：列级授权只给内容列，状态和时间列只能由函数改；删除草稿也走函数
--   （只有从没提交过审核的草稿能删）。
-- - 被拒绝时抛出 'connect:<代码>'（只有这一串，不加别的文字）。代码清单与 lib/connect/cloud/rules.ts 的
--   CONNECT_ERROR_CODES 完全一致，不另造代码。函数先自己检查输入再写入，不靠表约束报错，拒绝时一定是约定的代码。
-- - 上限只在 connect_limit() 一处定义（测试会和 TS 的 CONNECT_LIMITS 比对）；「一天」按 UTC 日期算。
--   每日计数先加一再比较：超过上限就抛错，整个调用回滚，计数也一起回滚。
-- - 发布者必须是成年账号（age_band = '18_plus'）：13–17 岁不能注册，核实时再查一次，「已核实」也要求成年。
-- - 审核人和发布者必须是不同的人：有 reviewer 角色的账号不能注册发布者；有发布者身份的账号不算审核人
--   （即使之后被加上 reviewer 角色），所以审核人永远不会审核到自己。
-- - 审核按审核人看到的那一版决定：核实发布者要带上看到的 updated_at，通过 / 退回任务要带上看到的 submitted_at；
--   对不上（期间被修改或重新提交过）就拒绝（stale），审核人重新看一遍再决定。
-- - 任务离开草稿之前必须填完整，并声明「不收任何费用」「不要求预先付款」（表约束 connect_quests_complete）：
--   「不允许收费任务」就靠这一条执行，审核人再核对这份声明。
-- - 学生只能通过 connect_published_quests() 读到已发布的任务；没有任何策略让别的账号直接读任务表。
-- - 发布者被停用（不管是审核人手动、举报自动还是年龄段更正）：它已发布的任务全部退回审核中（触发器
--   connect_publishers_suspend_quests），离开学生的列表。恢复（reinstate → 未核实）、再核实都不会让它们自动回来：
--   审核人要逐个重新通过（approve）。
-- - 加锁顺序（三个文件一致，避免死锁）：举报 → 发布者 → 任务 → 学生分享设置 → 邀请。
--   锁发布者行一律用 for no key update（不改主键）：别的表插入时外键检查会对发布者行加 for key share，
--   它和 for no key update 不冲突，所以学生屏蔽发布者（插入 connect_blocks）这类在学生设置之后才碰到发布者行的
--   外键检查不会和锁着发布者的事务互相等待。外键检查只加 for key share，不计入上面的顺序。
--   学生回应邀请（connect_respond_invitation）先对邀请的发布者行加 for key share（过程中它不会被删除），
--   再锁学生设置、再锁邀请，也按这个顺序。
-- 在 0003 之后运行；可以重复运行。之后依次运行 connect_0002、connect_0003。

-- ───────── 上限（唯一来源）─────────
create or replace function public.connect_limit(p_name text) returns integer language sql immutable set search_path = '' as $$
  select case p_name
    when 'quest_submissions_per_day' then 5
    when 'invitations_per_day' then 10
    when 'reports_per_day' then 10
    when 'upheld_reports_to_suspend' then 2
  end
$$;

revoke all on function public.connect_limit(text) from public;
revoke all on function public.connect_limit(text) from anon;
grant execute on function public.connect_limit(text) to authenticated;

-- ───────── 每日计数 ─────────
-- 每个账号每个 UTC 日、每种操作一行。只有 connect_bump_daily() 能写；本人可以读自己的计数。
create table if not exists public.connect_daily_counts (
  account_id uuid not null references public.accounts (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('quest_submission', 'invitation', 'report')),
  n integer not null,
  primary key (account_id, day, kind)
);

alter table public.connect_daily_counts enable row level security;

drop policy if exists "connect_daily_counts: read own" on public.connect_daily_counts;
create policy "connect_daily_counts: read own" on public.connect_daily_counts
  for select to authenticated using (auth.uid() = account_id);

revoke all on public.connect_daily_counts from anon, authenticated;
grant select on public.connect_daily_counts to authenticated;

-- 调用者今天这种操作的计数加一；加完超过上限就拒绝（抛错会把这次加一连同整个调用一起回滚）。
-- 上限缺失（名字写错）时也拒绝：宁严勿松。内部函数，客户端不能直接调用。
create or replace function public.connect_bump_daily(p_kind text, p_limit integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_n integer;
begin
  if v_uid is null then
    raise exception 'connect:not_signed_in';
  end if;
  insert into public.connect_daily_counts as c (account_id, day, kind, n)
  values (v_uid, v_today, p_kind, 1)
  on conflict (account_id, day, kind) do update set n = c.n + 1
  returning c.n into v_n;
  if p_limit is null or v_n is null or v_n > p_limit then
    raise exception 'connect:daily_limit';
  end if;
end;
$$;

revoke all on function public.connect_bump_daily(text, integer) from public;
revoke all on function public.connect_bump_daily(text, integer) from anon;
revoke all on function public.connect_bump_daily(text, integer) from authenticated;

-- ───────── 发布者 ─────────
-- 一个账号最多一个发布者身份。资料（名称、种类、网址、简介）改了就要重新核实（见 connect_update_publisher）。
-- updated_at 只由注册和 connect_update_publisher 更新（审核不改它）：审核人核实时带上看到的值，对不上就是 stale。
create table if not exists public.connect_publishers (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 80),
  kind text not null check (kind in ('research_group', 'student_club', 'nonprofit', 'project_team', 'individual')),
  organization_url text check (organization_url is null or (char_length(organization_url) <= 300 and organization_url ~ '^https://\S+$')),
  description text check (description is null or char_length(description) <= 1000),
  status text not null default 'unverified' check (status in ('unverified', 'verified', 'suspended')),
  verified_at timestamptz,
  suspended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ───────── 有账号 ─────────
-- 调用者有 accounts 行（只登录、没建账号的会话没有）。策略里会调用，所以登录用户可以执行（只能查到自己）。
create or replace function public.connect_has_account()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.accounts a where a.id = auth.uid())
$$;

revoke all on function public.connect_has_account() from public;
revoke all on function public.connect_has_account() from anon;
grant execute on function public.connect_has_account() to authenticated;

-- ───────── 审核人 ─────────
-- 调用者是审核人：账号有 reviewer 角色、是成年账号、而且没有发布者身份（审核人和发布者必须是不同的人）。
-- 策略里会调用，所以登录用户可以执行（只能查到自己）。
create or replace function public.connect_is_reviewer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.accounts a
    where a.id = auth.uid()
      and 'reviewer' = any (a.roles)
      and a.age_band = '18_plus'
      and not exists (select 1 from public.connect_publishers p where p.account_id = a.id)
  )
$$;

revoke all on function public.connect_is_reviewer() from public;
revoke all on function public.connect_is_reviewer() from anon;
grant execute on function public.connect_is_reviewer() to authenticated;

-- 调用者是已核实、而且是成年账号的发布者。策略里会调用，所以登录用户可以执行（只能查到自己）。
create or replace function public.connect_is_active_publisher()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.connect_publishers p
    join public.accounts a on a.id = p.account_id
    where p.account_id = auth.uid() and p.status = 'verified' and a.age_band = '18_plus'
  )
$$;

revoke all on function public.connect_is_active_publisher() from public;
revoke all on function public.connect_is_active_publisher() from anon;
grant execute on function public.connect_is_active_publisher() to authenticated;

alter table public.connect_publishers enable row level security;

drop policy if exists "connect_publishers: read own" on public.connect_publishers;
create policy "connect_publishers: read own" on public.connect_publishers
  for select to authenticated using (auth.uid() = account_id);
drop policy if exists "connect_publishers: reviewers read all" on public.connect_publishers;
create policy "connect_publishers: reviewers read all" on public.connect_publishers
  for select to authenticated using (public.connect_is_reviewer());
drop policy if exists "connect_publishers: signed-in read verified" on public.connect_publishers;
create policy "connect_publishers: signed-in read verified" on public.connect_publishers
  for select to authenticated using (status = 'verified' and public.connect_has_account());

-- 只读；注册、修改、审核都走下面的函数。
revoke all on public.connect_publishers from anon, authenticated;
grant select on public.connect_publishers to authenticated;

-- ───────── 审核记录 ─────────
-- 只有 definer 函数写入；审核人可以读。举报人看不到审核人的说明（说明只存在这里）。
-- reviewer_id 故意不加外键：审核人的账号删除后，这条记录仍然要留着「是谁做的决定」（外键只能级联删除或置空）。
-- 自动执行的动作（自动停用发布者）没有审核人，reviewer_id 为空。
create table if not exists public.connect_review_log (
  id bigserial primary key,
  reviewer_id uuid,
  action text not null check (action in (
    'verify_publisher', 'unverify_publisher', 'suspend_publisher', 'reinstate_publisher',
    'approve_quest', 'reject_quest', 'remove_quest',
    'uphold_report', 'dismiss_report', 'auto_suspend_publisher',
    'lock_talent', 'unlock_talent'
  )),
  target_kind text not null check (target_kind in ('publisher', 'quest', 'report', 'talent')),
  target_id text not null,
  note text,
  created_at timestamptz not null default now()
);

alter table public.connect_review_log enable row level security;

drop policy if exists "connect_review_log: reviewers read" on public.connect_review_log;
create policy "connect_review_log: reviewers read" on public.connect_review_log
  for select to authenticated using (public.connect_is_reviewer());

revoke all on public.connect_review_log from anon, authenticated;
grant select on public.connect_review_log to authenticated;
-- 自增序列也不给客户端（只有 definer 函数插入）。
revoke all on sequence public.connect_review_log_id_seq from anon, authenticated;

-- ───────── 注册发布者 ─────────
-- 检查顺序：未登录 → 没有账号 → 不是成年账号（adults_only）→ 有 reviewer 角色（reviewers_cannot_publish）→
-- 已经注册过（already_registered）→ 输入不对（invalid_input）。
-- 名称去首尾空格后 2–80 个字符；网址、简介去首尾空格，空白视为没填（null）。
create or replace function public.connect_register_publisher(p_display_name text, p_kind text, p_organization_url text, p_description text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_band text;
  v_roles text[];
  v_name text := btrim(p_display_name);
  v_url text := nullif(btrim(p_organization_url), '');
  v_desc text := nullif(btrim(p_description), '');
begin
  if v_uid is null then
    raise exception 'connect:not_signed_in';
  end if;
  select a.age_band, a.roles into v_band, v_roles from public.accounts a where a.id = v_uid;
  if not found then
    raise exception 'connect:no_account';
  end if;
  if v_band is distinct from '18_plus' then
    raise exception 'connect:adults_only';
  end if;
  if 'reviewer' = any (v_roles) then
    raise exception 'connect:reviewers_cannot_publish';
  end if;
  if exists (select 1 from public.connect_publishers p where p.account_id = v_uid) then
    raise exception 'connect:already_registered';
  end if;
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'connect:invalid_input';
  end if;
  if p_kind is null or p_kind not in ('research_group', 'student_club', 'nonprofit', 'project_team', 'individual') then
    raise exception 'connect:invalid_input';
  end if;
  if v_url is not null and (char_length(v_url) > 300 or v_url !~ '^https://\S+$') then
    raise exception 'connect:invalid_input';
  end if;
  if v_desc is not null and char_length(v_desc) > 1000 then
    raise exception 'connect:invalid_input';
  end if;
  -- 同时注册两次时，后到的一次什么都不插入，按已注册处理。
  insert into public.connect_publishers (account_id, display_name, kind, organization_url, description, status, updated_at)
  values (v_uid, v_name, p_kind, v_url, v_desc, 'unverified', now())
  on conflict (account_id) do nothing;
  if not found then
    raise exception 'connect:already_registered';
  end if;
end;
$$;

revoke all on function public.connect_register_publisher(text, text, text, text) from public;
revoke all on function public.connect_register_publisher(text, text, text, text) from anon;
grant execute on function public.connect_register_publisher(text, text, text, text) to authenticated;

-- ───────── 修改发布者资料 ─────────
-- 学生能读到的发布者资料（名称、种类、网址、简介）都经过审核人核对：已核实的发布者改了其中任何一项 → 回到未核实，
-- 要重新审核。每次调用都把 updated_at 设为现在（审核人手里那一版随即过期）。
create or replace function public.connect_update_publisher(p_display_name text, p_kind text, p_organization_url text, p_description text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
  v_old_name text;
  v_old_kind text;
  v_old_url text;
  v_old_desc text;
  v_name text := btrim(p_display_name);
  v_url text := nullif(btrim(p_organization_url), '');
  v_desc text := nullif(btrim(p_description), '');
begin
  select p.status, p.display_name, p.kind, p.organization_url, p.description
    into v_status, v_old_name, v_old_kind, v_old_url, v_old_desc
    from public.connect_publishers p
    where p.account_id = v_uid
    for no key update;
  if not found then
    raise exception 'connect:not_publisher';
  end if;
  if v_status = 'suspended' then
    raise exception 'connect:suspended';
  end if;
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'connect:invalid_input';
  end if;
  if p_kind is null or p_kind not in ('research_group', 'student_club', 'nonprofit', 'project_team', 'individual') then
    raise exception 'connect:invalid_input';
  end if;
  if v_url is not null and (char_length(v_url) > 300 or v_url !~ '^https://\S+$') then
    raise exception 'connect:invalid_input';
  end if;
  if v_desc is not null and char_length(v_desc) > 1000 then
    raise exception 'connect:invalid_input';
  end if;
  if v_status = 'verified'
     and (v_name is distinct from v_old_name or p_kind is distinct from v_old_kind
          or v_url is distinct from v_old_url or v_desc is distinct from v_old_desc) then
    update public.connect_publishers
      set display_name = v_name, kind = p_kind, organization_url = v_url, description = v_desc,
          status = 'unverified', verified_at = null, updated_at = now()
      where account_id = v_uid;
  else
    update public.connect_publishers
      set display_name = v_name, kind = p_kind, organization_url = v_url, description = v_desc, updated_at = now()
      where account_id = v_uid;
  end if;
end;
$$;

revoke all on function public.connect_update_publisher(text, text, text, text) from public;
revoke all on function public.connect_update_publisher(text, text, text, text) from anon;
grant execute on function public.connect_update_publisher(text, text, text, text) to authenticated;

-- ───────── 审核发布者 ─────────
-- verify：未核实 → 已核实；unverify：已核实 → 未核实；suspend：未核实 / 已核实 → 停用；reinstate：停用 → 未核实。
-- 检查顺序：不是审核人 → 审核自己（own_record）→ 找不到 → 决定和状态不符（bad_transition）→
-- verify 时 p_seen_updated_at 不等于资料的 updated_at（stale；其他决定不看这个参数）→ 除 verify 外没写说明
-- （note_required）→ 说明超过 1000 个字符（invalid_input）→ verify 时账号不是成年账号（adults_only）。
-- 每次都写审核记录。旧的三个参数的版本删除（不留重载）。
drop function if exists public.connect_review_publisher(uuid, text, text);

create or replace function public.connect_review_publisher(p_account uuid, p_decision text, p_note text, p_seen_updated_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(p_note), '');
  v_status text;
  v_updated_at timestamptz;
  v_band text;
  v_action text;
begin
  if not public.connect_is_reviewer() then
    raise exception 'connect:not_reviewer';
  end if;
  if p_account = v_uid then
    raise exception 'connect:own_record';
  end if;
  select p.status, p.updated_at into v_status, v_updated_at
    from public.connect_publishers p
    where p.account_id = p_account
    for no key update;
  if not found then
    raise exception 'connect:not_found';
  end if;
  if p_decision = 'verify' and v_status = 'unverified' then
    v_action := 'verify_publisher';
  elsif p_decision = 'unverify' and v_status = 'verified' then
    v_action := 'unverify_publisher';
  elsif p_decision = 'suspend' and v_status in ('unverified', 'verified') then
    v_action := 'suspend_publisher';
  elsif p_decision = 'reinstate' and v_status = 'suspended' then
    v_action := 'reinstate_publisher';
  else
    raise exception 'connect:bad_transition';
  end if;
  if v_action = 'verify_publisher' and (p_seen_updated_at is null or p_seen_updated_at <> v_updated_at) then
    raise exception 'connect:stale';
  end if;
  if v_action <> 'verify_publisher' and v_note is null then
    raise exception 'connect:note_required';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'connect:invalid_input';
  end if;

  if v_action = 'verify_publisher' then
    select a.age_band into v_band from public.accounts a where a.id = p_account;
    if v_band is distinct from '18_plus' then
      raise exception 'connect:adults_only';
    end if;
    update public.connect_publishers set status = 'verified', verified_at = now() where account_id = p_account;
  elsif v_action = 'unverify_publisher' then
    update public.connect_publishers set status = 'unverified', verified_at = null where account_id = p_account;
  elsif v_action = 'suspend_publisher' then
    update public.connect_publishers set status = 'suspended', suspended_at = now() where account_id = p_account;
  else
    update public.connect_publishers set status = 'unverified', verified_at = null, suspended_at = null where account_id = p_account;
  end if;

  insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
  values (v_uid, v_action, 'publisher', p_account::text, v_note);
end;
$$;

revoke all on function public.connect_review_publisher(uuid, text, text, timestamptz) from public;
revoke all on function public.connect_review_publisher(uuid, text, text, timestamptz) from anon;
grant execute on function public.connect_review_publisher(uuid, text, text, timestamptz) to authenticated;

-- ───────── 任务 ─────────
-- 内容列都可以为空，草稿可以只填一部分；离开草稿时由 connect_quests_complete 保证填完整。
-- 类别清单与 lib/validation.ts 的 OPPORTUNITY_CATEGORIES 一致。
create table if not exists public.connect_quests (
  id uuid primary key default gen_random_uuid(),
  publisher_id uuid not null references public.connect_publishers (account_id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'in_review', 'published', 'rejected', 'removed')),
  title text check (title is null or char_length(title) <= 120),
  goal text check (goal is null or char_length(goal) <= 1000),
  category text check (category is null or category in (
    'research', 'scholarship', 'hackathon', 'competition', 'internship',
    'fellowship', 'summer_program', 'public_service', 'project', 'other'
  )),
  eligibility text check (eligibility is null or char_length(eligibility) <= 1000),
  format text check (format is null or format in ('online', 'in_person', 'hybrid')),
  location text check (location is null or char_length(location) <= 200),
  schedule text check (schedule is null or char_length(schedule) <= 500),
  start_date date,
  end_date date,
  -- numeric 可以存 NaN 和 ±Infinity；Postgres 把 NaN 排在所有数之上，所以上限同时挡住 NaN 和 Infinity，下限挡住 -Infinity。
  hours_per_week numeric check (hours_per_week is null or (hours_per_week > 0 and hours_per_week <= 168)),
  compensation text check (compensation is null or char_length(compensation) <= 500),
  pay_usd numeric check (pay_usd is null or (pay_usd >= 0 and pay_usd <= 1000000)),
  no_fee boolean not null default false,
  no_upfront_payment boolean not null default false,
  deadline date,
  source_url text check (source_url is null or (char_length(source_url) <= 300 and source_url ~ '^https://\S+$')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  -- 第一次提交审核的时间：由 connect_submit_quest 在为空时填上；任务不管经由哪条路离开草稿（包括服务端密钥的
  -- 直接写入），触发器 connect_quests_stamp 也会补上。之后不再改变、不会清空（撤回也不清）；客户端没有写权限。
  -- 不为空的任务不能删除。
  first_submitted_at timestamptz,
  reviewed_at timestamptz,
  published_at timestamptz,
  constraint connect_quests_dates check (start_date is null or end_date is null or start_date <= end_date),
  -- 每个子条件在列为空时都明确得到 false（不会是 null：CHECK 遇到 null 会放行）。
  constraint connect_quests_complete check (
    status = 'draft' or (
      title is not null and btrim(title) <> ''
      and goal is not null and btrim(goal) <> ''
      and category is not null
      and eligibility is not null and btrim(eligibility) <> ''
      and format is not null
      and schedule is not null and btrim(schedule) <> ''
      and compensation is not null and btrim(compensation) <> ''
      and deadline is not null
      and source_url is not null and btrim(source_url) <> ''
      and no_fee and no_upfront_payment
      and (format = 'online' or (location is not null and btrim(location) <> ''))
    )
  )
);

create index if not exists connect_quests_publisher on public.connect_quests (publisher_id);

-- 时间由数据库填。状态和其他时间列客户端没有写权限（列级授权），只有下面的函数能改。
-- first_submitted_at 一旦有值就不再改变（连服务端密钥的直接写入也改不了）；不是草稿的行一定有值。
create or replace function public.connect_quests_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.first_submitted_at := coalesce(old.first_submitted_at, new.first_submitted_at);
  end if;
  if new.status <> 'draft' and new.first_submitted_at is null then
    new.first_submitted_at := coalesce(new.submitted_at, now());
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists connect_quests_stamp on public.connect_quests;
create trigger connect_quests_stamp before insert or update on public.connect_quests
  for each row execute function public.connect_quests_stamp();

revoke all on function public.connect_quests_stamp() from public;
revoke all on function public.connect_quests_stamp() from anon;
revoke all on function public.connect_quests_stamp() from authenticated;

alter table public.connect_quests enable row level security;

drop policy if exists "connect_quests: publisher reads own" on public.connect_quests;
create policy "connect_quests: publisher reads own" on public.connect_quests
  for select to authenticated using (auth.uid() = publisher_id);
drop policy if exists "connect_quests: reviewers read submitted" on public.connect_quests;
create policy "connect_quests: reviewers read submitted" on public.connect_quests
  for select to authenticated using (status <> 'draft' and public.connect_is_reviewer());
drop policy if exists "connect_quests: publisher adds own draft" on public.connect_quests;
create policy "connect_quests: publisher adds own draft" on public.connect_quests
  for insert to authenticated with check (auth.uid() = publisher_id and status = 'draft');
drop policy if exists "connect_quests: publisher edits own draft" on public.connect_quests;
create policy "connect_quests: publisher edits own draft" on public.connect_quests
  for update to authenticated
  using (auth.uid() = publisher_id and status = 'draft')
  with check (auth.uid() = publisher_id and status = 'draft');
-- 不能直接删除：删除走 connect_delete_quest（只有从没提交过审核的草稿能删）。
drop policy if exists "connect_quests: publisher deletes own draft" on public.connect_quests;

-- 草稿：新增可以写 publisher_id 和内容列；更新只能写内容列（不能把草稿挪给别的发布者）。
revoke all on public.connect_quests from anon, authenticated;
grant select on public.connect_quests to authenticated;
grant insert (
  publisher_id,
  title, goal, category, eligibility, format, location, schedule, start_date, end_date,
  hours_per_week, compensation, pay_usd, no_fee, no_upfront_payment, deadline, source_url
) on public.connect_quests to authenticated;
grant update (
  title, goal, category, eligibility, format, location, schedule, start_date, end_date,
  hours_per_week, compensation, pay_usd, no_fee, no_upfront_payment, deadline, source_url
) on public.connect_quests to authenticated;

-- ───────── 提交审核 ─────────
-- 检查顺序与 TS 的 submitQuestRefusal 一致：不是自己的 / 不存在 → not_found；不是草稿 → bad_transition；
-- 发布者停用 → suspended；未核实 → not_verified；没填完整（与 connect_quests_complete 同一个条件）→ incomplete；
-- 截止日期早于 UTC 今天 → deadline_passed；当天提交次数超过上限 → daily_limit。
create or replace function public.connect_submit_quest(p_quest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_pub_status text;
  v_status text;
  v_deadline date;
  v_complete boolean;
begin
  -- 先锁发布者行（加锁顺序：发布者 → 任务）；不是发布者时这里查不到，下面按 not_found 拒绝。
  select p.status into v_pub_status from public.connect_publishers p where p.account_id = v_uid for no key update;
  select q.status, q.deadline,
         (q.title is not null and btrim(q.title) <> ''
          and q.goal is not null and btrim(q.goal) <> ''
          and q.category is not null
          and q.eligibility is not null and btrim(q.eligibility) <> ''
          and q.format is not null
          and q.schedule is not null and btrim(q.schedule) <> ''
          and q.compensation is not null and btrim(q.compensation) <> ''
          and q.deadline is not null
          and q.source_url is not null and btrim(q.source_url) <> ''
          and q.no_fee and q.no_upfront_payment
          and (q.format = 'online' or (q.location is not null and btrim(q.location) <> '')))
    into v_status, v_deadline, v_complete
    from public.connect_quests q
    where q.id = p_quest and q.publisher_id = v_uid
    for update;
  if not found then
    raise exception 'connect:not_found';
  end if;
  if v_status <> 'draft' then
    raise exception 'connect:bad_transition';
  end if;
  if v_pub_status = 'suspended' then
    raise exception 'connect:suspended';
  end if;
  if v_pub_status is distinct from 'verified' then
    raise exception 'connect:not_verified';
  end if;
  if v_complete is not true then
    raise exception 'connect:incomplete';
  end if;
  if v_deadline < v_today then
    raise exception 'connect:deadline_passed';
  end if;
  perform public.connect_bump_daily('quest_submission', public.connect_limit('quest_submissions_per_day'));
  update public.connect_quests
    set status = 'in_review', submitted_at = now(), first_submitted_at = coalesce(first_submitted_at, now()),
        reviewed_at = null, published_at = null
    where id = p_quest;
end;
$$;

revoke all on function public.connect_submit_quest(uuid) from public;
revoke all on function public.connect_submit_quest(uuid) from anon;
grant execute on function public.connect_submit_quest(uuid) to authenticated;

-- ───────── 撤回为草稿 ─────────
-- 审核中、已发布、被退回的任务可以撤回成草稿再修改（清空提交、审核、发布时间）；已下架的不能。
create or replace function public.connect_withdraw_quest(p_quest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
begin
  select q.status into v_status
    from public.connect_quests q
    where q.id = p_quest and q.publisher_id = v_uid
    for update;
  if not found then
    raise exception 'connect:not_found';
  end if;
  if v_status not in ('in_review', 'published', 'rejected') then
    raise exception 'connect:bad_transition';
  end if;
  update public.connect_quests
    set status = 'draft', submitted_at = null, reviewed_at = null, published_at = null
    where id = p_quest;
end;
$$;

revoke all on function public.connect_withdraw_quest(uuid) from public;
revoke all on function public.connect_withdraw_quest(uuid) from anon;
grant execute on function public.connect_withdraw_quest(uuid) to authenticated;

-- ───────── 删除草稿 ─────────
-- 不是自己的 / 不存在 → not_found；不是草稿，或者提交过审核（first_submitted_at 不为空，撤回成草稿的也算）→
-- bad_transition。规则只看任务自己的这两列：提交过的任务可能已经有邀请或举报指向它（删除会销毁证据），
-- 但发布者不该从删除成不成功里看出有没有人举报，所以一律不能删。从没提交过的草稿不会被任何东西引用。
create or replace function public.connect_delete_quest(p_quest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
  v_first_submitted_at timestamptz;
begin
  select q.status, q.first_submitted_at into v_status, v_first_submitted_at
    from public.connect_quests q
    where q.id = p_quest and q.publisher_id = v_uid
    for update;
  if not found then
    raise exception 'connect:not_found';
  end if;
  if v_status <> 'draft' or v_first_submitted_at is not null then
    raise exception 'connect:bad_transition';
  end if;
  delete from public.connect_quests where id = p_quest;
end;
$$;

revoke all on function public.connect_delete_quest(uuid) from public;
revoke all on function public.connect_delete_quest(uuid) from anon;
grant execute on function public.connect_delete_quest(uuid) to authenticated;

-- ───────── 审核任务 ─────────
-- approve：审核中 → 已发布（发布者必须已核实）；reject：审核中 → 退回（要说明）；remove：已发布 → 下架（要说明）。
-- 检查顺序：不是审核人 → 找不到或是草稿（not_found：草稿对审核人等于不存在）→ 审核自己的任务（own_record）→
-- 决定和状态不符（bad_transition）→ approve / reject 时 p_seen_submitted_at 不等于任务的 submitted_at
-- （stale：期间被撤回、修改、重新提交过；remove 不看这个参数）→ 没写说明（note_required）→
-- 说明超过 1000 个字符（invalid_input）→ approve 时发布者不是已核实（not_verified）。每次都写审核记录。
-- 审核人不可能有发布者身份（connect_is_reviewer），own_record 只是多一道保险。旧的三个参数的版本删除（不留重载）。
drop function if exists public.connect_review_quest(uuid, text, text);

create or replace function public.connect_review_quest(p_quest uuid, p_decision text, p_note text, p_seen_submitted_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(p_note), '');
  v_status text;
  v_publisher uuid;
  v_submitted_at timestamptz;
  v_pub_status text;
  v_action text;
begin
  if not public.connect_is_reviewer() then
    raise exception 'connect:not_reviewer';
  end if;
  select q.status, q.publisher_id, q.submitted_at into v_status, v_publisher, v_submitted_at
    from public.connect_quests q
    where q.id = p_quest
    for update;
  if not found or v_status = 'draft' then
    raise exception 'connect:not_found';
  end if;
  if v_publisher = v_uid then
    raise exception 'connect:own_record';
  end if;
  if p_decision = 'approve' and v_status = 'in_review' then
    v_action := 'approve_quest';
  elsif p_decision = 'reject' and v_status = 'in_review' then
    v_action := 'reject_quest';
  elsif p_decision = 'remove' and v_status = 'published' then
    v_action := 'remove_quest';
  else
    raise exception 'connect:bad_transition';
  end if;
  if v_action in ('approve_quest', 'reject_quest')
     and (p_seen_submitted_at is null or v_submitted_at is null or p_seen_submitted_at <> v_submitted_at) then
    raise exception 'connect:stale';
  end if;
  if v_action <> 'approve_quest' and v_note is null then
    raise exception 'connect:note_required';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'connect:invalid_input';
  end if;

  if v_action = 'approve_quest' then
    select p.status into v_pub_status from public.connect_publishers p where p.account_id = v_publisher;
    if v_pub_status is distinct from 'verified' then
      raise exception 'connect:not_verified';
    end if;
    update public.connect_quests
      set status = 'published', reviewed_at = now(), published_at = now()
      where id = p_quest;
  elsif v_action = 'reject_quest' then
    update public.connect_quests set status = 'rejected', reviewed_at = now() where id = p_quest;
  else
    update public.connect_quests set status = 'removed', reviewed_at = now() where id = p_quest;
  end if;

  insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
  values (v_uid, v_action, 'quest', p_quest::text, v_note);
end;
$$;

revoke all on function public.connect_review_quest(uuid, text, text, timestamptz) from public;
revoke all on function public.connect_review_quest(uuid, text, text, timestamptz) from anon;
grant execute on function public.connect_review_quest(uuid, text, text, timestamptz) to authenticated;

-- ───────── 已发布的任务（学生看到的列表）─────────
-- 未登录 → not_signed_in；没有账号 → no_account。
-- 只返回：已发布、发布者已核实、截止日期不早于 UTC 今天的任务。不返回状态和其他时间列（只有 published_at）。
-- 输出列名同时是 plpgsql 变量名，所以查询里每一列都写表别名，并声明冲突时按列名解释。
create or replace function public.connect_published_quests()
returns table (
  id uuid,
  title text,
  goal text,
  category text,
  eligibility text,
  format text,
  location text,
  schedule text,
  start_date date,
  end_date date,
  hours_per_week numeric,
  compensation text,
  pay_usd numeric,
  deadline date,
  source_url text,
  published_at timestamptz,
  publisher_id uuid,
  publisher_name text,
  publisher_kind text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if auth.uid() is null then
    raise exception 'connect:not_signed_in';
  end if;
  if not public.connect_has_account() then
    raise exception 'connect:no_account';
  end if;
  return query
    select q.id, q.title, q.goal, q.category, q.eligibility, q.format, q.location, q.schedule,
           q.start_date, q.end_date, q.hours_per_week, q.compensation, q.pay_usd, q.deadline, q.source_url,
           q.published_at, p.account_id, p.display_name, p.kind
    from public.connect_quests q
    join public.connect_publishers p on p.account_id = q.publisher_id
    where q.status = 'published'
      and p.status = 'verified'
      and q.deadline >= (now() at time zone 'utc')::date
    order by q.published_at desc, q.id;
end;
$$;

revoke all on function public.connect_published_quests() from public;
revoke all on function public.connect_published_quests() from anon;
grant execute on function public.connect_published_quests() to authenticated;

-- ───────── 发布者被停用 → 已发布的任务退回审核中 ─────────
-- 状态从别的变成 suspended 时：它已发布的任务改为 in_review（清空 reviewed_at、published_at；submitted_at 保留，
-- 审核人重新通过时照常带上看到的 submitted_at），离开学生的列表；指向这些任务的待回应邀请由 connect_0002 的
-- 任务状态触发器撤回。恢复（reinstate）和再核实都不会自动重新发布：发布者核实之后，审核人要逐个重新通过。
-- 草稿、审核中、退回、下架的任务不动。加锁顺序：发布者（正在更新的行）→ 任务。
create or replace function public.connect_publishers_suspend_quests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.connect_quests
    set status = 'in_review', reviewed_at = null, published_at = null
    where publisher_id = new.account_id and status = 'published';
  return null;
end;
$$;

drop trigger if exists connect_publishers_suspend_quests on public.connect_publishers;
create trigger connect_publishers_suspend_quests after update of status on public.connect_publishers
  for each row
  when (new.status = 'suspended' and old.status is distinct from 'suspended')
  execute function public.connect_publishers_suspend_quests();

revoke all on function public.connect_publishers_suspend_quests() from public;
revoke all on function public.connect_publishers_suspend_quests() from anon;
revoke all on function public.connect_publishers_suspend_quests() from authenticated;
