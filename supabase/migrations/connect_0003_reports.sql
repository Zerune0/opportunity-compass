-- Opportunity Compass · C5 真实 Connect 第 3 部分：举报与处理（2026-12-05）
-- 通用规则见 connect_0001 的开头（只对登录用户开放、带规则的写入走 security definer 函数、'connect:<代码>'、加锁顺序）。
-- - 只能举报自己看得到的东西：已核实的发布者（或给自己发过、没被撤回的邀请的发布者）；列表里看得到的任务
--   （已发布、发布者已核实、没过截止日期，或者自己收到过、没被撤回的邀请指向的任务）；自己收到的邀请；
--   已核实的发布者可以举报看得到的学生卡片。看不到 → not_found。
--   同一个人对同一个对象同时只能有一条未处理的举报；每天最多 connect_limit('reports_per_day') 条。
-- - 证据留在举报里：提交时把举报人当时看得到的内容存进 snapshot（之后对方改内容、撤回、删账号都不影响）；
--   被举报的发布者删除账号后举报仍然保留（publisher_id 变为空），照常可以处理。
-- - 举报人只能读自己的举报，而且读不到 snapshot（列级授权不给 snapshot；举报人能读自己举报的状态、理由、说明）：
--   学生清空分享之后，举报过他卡片的发布者从任何地方都读不到他的技能、兴趣、证据。snapshot 只有审核人能读，
--   而且只能通过 connect_report_snapshot()（规则和审核人读举报的策略相同）。
--   被举报的一方读不到；审核人能读全部，关于自己卡片的举报除外。审核人的说明不存在这里
--   （只写进 connect_review_log），所以举报人看不到。审核人不可能有发布者身份（connect_is_reviewer）；
--   审核人自己的卡片被举报时，他读不到也处理不了（own_record）。
-- - 审核人维持举报（uphold）时：任务举报 → 已发布的任务下架；同一发布者被维持的举报来自
--   connect_limit('upheld_reports_to_suspend') 个不同的举报人，或者涉及这么多件不同的事 → 自动停用（停用时它已发布的
--   任务退回审核中，见 connect_0001）。「一件事」= coalesce(quest_id, target_id)：同一任务的任务举报和邀请举报算
--   同一件事，举报发布者本人算一件事。所以同一个学生对同一件事的两条举报（比如先举报邀请、再举报它指向的任务）
--   只算一次，不会单独让发布者被停用；两个学生举报同一件事，或者举报两件不同的事，才会。
--   学生卡片举报 → 关掉分享并锁定（卡片随即删除）。
--   发给这张卡片的待回应邀请保持待回应（改成 withdrawn 会让发布者看出学生被处理过），锁定期间学生不能接受。
--   之后只有审核人能解锁（connect_unlock_talent），解锁后分享仍然关着，要学生自己重新打开。
-- 在 connect_0002 之后运行；可以重复运行。

-- ───────── 举报 ─────────
-- publisher_id = 被涉及的发布者（学生卡片举报为空；发布者删除账号后也为空）；share_handle 只在学生卡片举报时有值。
-- snapshot = 提交时举报人看得到的内容（由 connect_file_report 填，客户端不能写；客户端不能直接读这一列，
--   审核人通过 connect_report_snapshot() 读，举报人读不到）：
--   quest / invitation：任务的内容列（title、goal、category、eligibility、format、location、schedule、start_date、
--     end_date、hours_per_week、compensation、pay_usd、deadline、source_url）和 publisher_display_name；
--   publisher：display_name、kind、organization_url、description；
--   talent_card：卡片上的 skills、interests、evidence、collaboration_note。
--   举报人当时看不到的部分存为 null（和收件箱、列表的规则一样：任务内容只在任务已发布且发布者已核实时可见，
--   发布者的名字和资料只在已核实时可见），所以 snapshot 不会让举报人读到他本来看不到的东西。
create table if not exists public.connect_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.accounts (id) on delete set null,
  target_kind text not null check (target_kind in ('publisher', 'quest', 'invitation', 'talent_card')),
  target_id uuid not null,
  publisher_id uuid references public.connect_publishers (account_id) on delete set null,
  quest_id uuid references public.connect_quests (id) on delete set null,
  share_handle uuid references public.connect_talent_settings (share_handle) on delete cascade,
  reason text not null check (reason in (
    'asks_for_payment', 'asks_for_contact', 'misleading', 'inappropriate', 'impersonation', 'spam', 'other'
  )),
  details text check (details is null or char_length(details) <= 1000),
  snapshot jsonb,
  status text not null default 'open' check (status in ('open', 'upheld', 'dismissed')),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  constraint connect_reports_card_has_handle check ((target_kind = 'talent_card') = (share_handle is not null)),
  -- 只约束一个方向：其他种类的举报在发布者删除账号后 publisher_id 也会变为空。
  constraint connect_reports_card_has_no_publisher check (target_kind <> 'talent_card' or publisher_id is null)
);

create unique index if not exists connect_reports_one_open on public.connect_reports (reporter_id, target_kind, target_id) where status = 'open';
create index if not exists connect_reports_publisher on public.connect_reports (publisher_id);

alter table public.connect_reports enable row level security;

drop policy if exists "connect_reports: reporter reads own" on public.connect_reports;
create policy "connect_reports: reporter reads own" on public.connect_reports
  for select to authenticated using (auth.uid() = reporter_id);
drop policy if exists "connect_reports: reviewers read all" on public.connect_reports;
-- 关于审核人自己卡片的举报不给他看（他也处理不了）；publisher_id 那一条是多一道保险（审核人不会有发布者身份）。
-- 用 not exists 而不是「share_handle is distinct from (本人句柄)」：没有设置行的审核人和不涉及卡片的举报两边都是 null，
-- is distinct from 会得到 false，把这些举报也藏起来。
create policy "connect_reports: reviewers read all" on public.connect_reports
  for select to authenticated using (
    public.connect_is_reviewer()
    and connect_reports.publisher_id is distinct from auth.uid()
    and not exists (
      select 1 from public.connect_talent_settings s
      where s.account_id = auth.uid() and s.share_handle = connect_reports.share_handle
    )
  );

-- 列级授权：除 snapshot 以外的列都可以读（行仍然受上面的策略限制）。snapshot 只经由 connect_report_snapshot()。
-- revoke all 同时收回以前的版本给过的整表 select 和各列的权限。
revoke all on public.connect_reports from anon, authenticated;
grant select (
  id, reporter_id, target_kind, target_id, publisher_id, quest_id, share_handle,
  reason, details, status, created_at, handled_at
) on public.connect_reports to authenticated;

-- ───────── 审核人读举报的 snapshot ─────────
-- 不是审核人 → not_reviewer；找不到，或是审核人读不到的举报（关于他自己卡片的、涉及他自己发布者身份的）→ not_found。
-- 举报人（不是审核人）一律 not_reviewer，所以举报人读不到自己举报里的 snapshot。
create or replace function public.connect_report_snapshot(p_report uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_snapshot jsonb;
begin
  if not public.connect_is_reviewer() then
    raise exception 'connect:not_reviewer';
  end if;
  select r.snapshot into v_snapshot
    from public.connect_reports r
    where r.id = p_report
      and r.publisher_id is distinct from v_uid
      and not exists (
        select 1 from public.connect_talent_settings s
        where s.account_id = v_uid and s.share_handle = r.share_handle
      );
  if not found then
    raise exception 'connect:not_found';
  end if;
  return v_snapshot;
end;
$$;

revoke all on function public.connect_report_snapshot(uuid) from public;
revoke all on function public.connect_report_snapshot(uuid) from anon;
grant execute on function public.connect_report_snapshot(uuid) to authenticated;

-- ───────── 提交举报 ─────────
-- 检查顺序：未登录 → 没有账号 → 理由不在清单 / 补充说明超过 1000 个字符（invalid_input）→ 对象种类不认识（bad_target）→
-- 按种类找对象（找不到或调用者看不到 → not_found；举报自己 → own_record）→ 已有未处理的同一举报（already_reported）→
-- 每日上限（daily_limit）→ 写入。补充说明去首尾空格，空白视为没填。snapshot 见表的说明。
create or replace function public.connect_file_report(p_target_kind text, p_target_id uuid, p_reason text, p_details text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_details text := nullif(btrim(p_details), '');
  v_my_handle uuid;
  v_pub_status text;
  v_q_status text;
  v_q_deadline date;
  v_publisher uuid;
  v_quest uuid;
  v_handle uuid;
  v_snapshot jsonb;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'connect:not_signed_in';
  end if;
  if not exists (select 1 from public.accounts a where a.id = v_uid) then
    raise exception 'connect:no_account';
  end if;
  if p_reason is null or p_reason not in (
    'asks_for_payment', 'asks_for_contact', 'misleading', 'inappropriate', 'impersonation', 'spam', 'other'
  ) then
    raise exception 'connect:invalid_input';
  end if;
  if v_details is not null and char_length(v_details) > 1000 then
    raise exception 'connect:invalid_input';
  end if;
  if p_target_kind is null or p_target_kind not in ('publisher', 'quest', 'invitation', 'talent_card') then
    raise exception 'connect:bad_target';
  end if;

  -- 调用者自己的分享句柄（没有设置行时为 null）。只在函数里用。
  select s.share_handle into v_my_handle from public.connect_talent_settings s where s.account_id = v_uid;

  if p_target_kind = 'publisher' then
    -- 看得到的发布者：已核实的，或者给调用者发过（没被撤回的）邀请的。
    -- 资料只在已核实时看得到（收件箱和发布者表的规则），否则 snapshot 里都是 null。
    select p.account_id, p.status,
           jsonb_build_object(
             'display_name', v.display_name, 'kind', v.kind,
             'organization_url', v.organization_url, 'description', v.description)
      into v_publisher, v_pub_status, v_snapshot
      from public.connect_publishers p
      left join public.connect_publishers v on v.account_id = p.account_id and p.status = 'verified'
      where p.account_id = p_target_id;
    if not found then
      raise exception 'connect:not_found';
    end if;
    if v_pub_status <> 'verified' and not exists (
      select 1 from public.connect_invitations i
      where i.publisher_id = p_target_id and i.share_handle = v_my_handle and i.status <> 'withdrawn'
    ) then
      raise exception 'connect:not_found';
    end if;
    if v_publisher = v_uid then
      raise exception 'connect:own_record';
    end if;

  elsif p_target_kind = 'quest' then
    -- 看得到的任务：列表里有的（已发布、发布者已核实、截止日期不早于 UTC 今天），或者调用者收到过（没被撤回的）
    -- 邀请指向的。
    select q.publisher_id, q.status, q.deadline, p.status into v_publisher, v_q_status, v_q_deadline, v_pub_status
      from public.connect_quests q
      join public.connect_publishers p on p.account_id = q.publisher_id
      where q.id = p_target_id;
    if not found then
      raise exception 'connect:not_found';
    end if;
    if not coalesce(v_q_status = 'published' and v_pub_status = 'verified' and v_q_deadline >= v_today, false)
       and not exists (
         select 1 from public.connect_invitations i
         where i.quest_id = p_target_id and i.share_handle = v_my_handle and i.status <> 'withdrawn'
       ) then
      raise exception 'connect:not_found';
    end if;
    if v_publisher = v_uid then
      raise exception 'connect:own_record';
    end if;
    v_quest := p_target_id;

  elsif p_target_kind = 'invitation' then
    -- 只有收到这条邀请的学生能举报它（发布者撤回的除外）。
    select i.publisher_id, i.quest_id into v_publisher, v_quest
      from public.connect_invitations i
      where i.id = p_target_id and i.share_handle = v_my_handle and i.status <> 'withdrawn';
    if not found then
      raise exception 'connect:not_found';
    end if;

  else
    -- 学生卡片：调用者必须是已核实的发布者、卡片存在、学生没有屏蔽调用者（被屏蔽时卡片对它不可见，也按 not_found）。
    if not public.connect_is_active_publisher() then
      raise exception 'connect:not_found';
    end if;
    select jsonb_build_object(
             'skills', c.skills, 'interests', c.interests,
             'evidence', c.evidence, 'collaboration_note', c.collaboration_note)
      into v_snapshot
      from public.connect_talent_cards c
      where c.share_handle = p_target_id;
    if not found then
      raise exception 'connect:not_found';
    end if;
    if exists (select 1 from public.connect_blocks b where b.share_handle = p_target_id and b.publisher_id = v_uid) then
      raise exception 'connect:not_found';
    end if;
    if p_target_id = v_my_handle then
      raise exception 'connect:own_record';
    end if;
    v_handle := p_target_id;
  end if;

  -- 任务和邀请举报：任务内容只在任务已发布且发布者已核实时看得到（收件箱、列表的规则），发布者名字只在已核实时。
  if p_target_kind in ('quest', 'invitation') then
    select jsonb_build_object(
             'title', v.title, 'goal', v.goal, 'category', v.category, 'eligibility', v.eligibility,
             'format', v.format, 'location', v.location, 'schedule', v.schedule,
             'start_date', v.start_date, 'end_date', v.end_date, 'hours_per_week', v.hours_per_week,
             'compensation', v.compensation, 'pay_usd', v.pay_usd, 'deadline', v.deadline, 'source_url', v.source_url,
             'publisher_display_name', case when p.status = 'verified' then p.display_name end)
      into v_snapshot
      from public.connect_quests q
      join public.connect_publishers p on p.account_id = q.publisher_id
      left join public.connect_quests v on v.id = q.id and q.status = 'published' and p.status = 'verified'
      where q.id = v_quest;
  end if;

  if exists (
    select 1 from public.connect_reports r
    where r.reporter_id = v_uid and r.target_kind = p_target_kind and r.target_id = p_target_id and r.status = 'open'
  ) then
    raise exception 'connect:already_reported';
  end if;

  perform public.connect_bump_daily('report', public.connect_limit('reports_per_day'));

  -- 同时提交两次同一举报时，后到的一次撞上 connect_reports_one_open，什么都不插入，按 already_reported 拒绝
  -- （抛错会把上面的计数一起回滚）。
  insert into public.connect_reports (reporter_id, target_kind, target_id, publisher_id, quest_id, share_handle, reason, details, snapshot)
  values (v_uid, p_target_kind, p_target_id, v_publisher, v_quest, v_handle, p_reason, v_details, v_snapshot)
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'connect:already_reported';
  end if;
  return v_id;
end;
$$;

revoke all on function public.connect_file_report(text, uuid, text, text) from public;
revoke all on function public.connect_file_report(text, uuid, text, text) from anon;
grant execute on function public.connect_file_report(text, uuid, text, text) to authenticated;

-- ───────── 处理举报 ─────────
-- 检查顺序：不是审核人 → 找不到 → 已处理过或决定不是 uphold / dismiss（bad_transition）→
-- 审核人是举报人、被涉及的发布者或被举报卡片的主人（own_record；审核人没有发布者身份，「被涉及的发布者」只是多一道
-- 保险）→ 没写说明（note_required）→ 说明超过 1000 个字符（invalid_input）→ 写入状态和处理时间，
-- 记录 uphold_report / dismiss_report。
-- 维持时：学生卡片 → 关掉分享并锁定（记录 lock_talent；发给这张卡片的待回应邀请不动，锁定期间学生不能接受）；
-- 其他 → publisher_id 为空（发布者已删除账号）时到此为止；否则先锁发布者行，任务举报且任务已发布 → 下架
-- （记录 remove_quest），再数这个发布者被维持的举报涉及多少个不同的举报人、多少件不同的事
-- （coalesce(quest_id, target_id)），任何一个达到上限且还没停用 → 停用（记录 auto_suspend_publisher）。
-- 加锁顺序：举报 → 发布者 → 任务 → 学生设置 → 邀请。
create or replace function public.connect_handle_report(p_report uuid, p_decision text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(p_note), '');
  v_status text;
  v_kind text;
  v_reporter uuid;
  v_publisher uuid;
  v_quest uuid;
  v_handle uuid;
  v_pub_status text;
  v_reporters integer;
  v_incidents integer;
begin
  if not public.connect_is_reviewer() then
    raise exception 'connect:not_reviewer';
  end if;
  select r.status, r.target_kind, r.reporter_id, r.publisher_id, r.quest_id, r.share_handle
    into v_status, v_kind, v_reporter, v_publisher, v_quest, v_handle
    from public.connect_reports r
    where r.id = p_report
    for update;
  if not found then
    raise exception 'connect:not_found';
  end if;
  if v_status <> 'open' or p_decision is null or p_decision not in ('uphold', 'dismiss') then
    raise exception 'connect:bad_transition';
  end if;
  if v_reporter = v_uid or v_publisher = v_uid then
    raise exception 'connect:own_record';
  end if;
  if v_handle is not null and exists (
    select 1 from public.connect_talent_settings s where s.share_handle = v_handle and s.account_id = v_uid
  ) then
    raise exception 'connect:own_record';
  end if;
  if v_note is null then
    raise exception 'connect:note_required';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'connect:invalid_input';
  end if;

  if p_decision = 'uphold' then
    update public.connect_reports set status = 'upheld', handled_at = now() where id = p_report;
    insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
    values (v_uid, 'uphold_report', 'report', p_report::text, v_note);
  else
    update public.connect_reports set status = 'dismissed', handled_at = now() where id = p_report;
    insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
    values (v_uid, 'dismiss_report', 'report', p_report::text, v_note);
    return;
  end if;

  -- 以下只在维持举报时执行。
  if v_kind = 'talent_card' then
    update public.connect_talent_settings
      set sharing_on = false, locked_by_review = true, updated_at = now()
      where share_handle = v_handle;
    insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
    values (v_uid, 'lock_talent', 'talent', v_handle::text, v_note);
    return;
  end if;

  if v_publisher is null then
    return;
  end if;
  -- 加锁顺序：举报 → 发布者 → 任务。
  select p.status into v_pub_status
    from public.connect_publishers p
    where p.account_id = v_publisher
    for no key update;
  if not found then
    return;
  end if;

  if v_kind = 'quest' and v_quest is not null then
    update public.connect_quests
      set status = 'removed', reviewed_at = now()
      where id = v_quest and status = 'published';
    if found then
      insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
      values (v_uid, 'remove_quest', 'quest', v_quest::text, v_note);
    end if;
  end if;

  -- 不同的举报人（举报人删除账号后 reporter_id 为空，不计入）和不同的事（同一任务的任务举报、邀请举报算一件）。
  select count(distinct r.reporter_id), count(distinct coalesce(r.quest_id, r.target_id))
    into v_reporters, v_incidents
    from public.connect_reports r
    where r.publisher_id = v_publisher and r.status = 'upheld';
  if (v_reporters >= public.connect_limit('upheld_reports_to_suspend')
      or v_incidents >= public.connect_limit('upheld_reports_to_suspend'))
     and v_pub_status <> 'suspended' then
    update public.connect_publishers
      set status = 'suspended', suspended_at = now()
      where account_id = v_publisher;
    insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
    values (v_uid, 'auto_suspend_publisher', 'publisher', v_publisher::text, v_note);
  end if;
end;
$$;

revoke all on function public.connect_handle_report(uuid, text, text) from public;
revoke all on function public.connect_handle_report(uuid, text, text) from anon;
grant execute on function public.connect_handle_report(uuid, text, text) to authenticated;

-- ───────── 解锁学生卡片 ─────────
-- 只有审核人能解锁，要写说明；审核人不能解锁自己的卡片；没被锁定的卡片不能「解锁」（bad_transition）。
-- 解锁后分享仍然关着，要学生自己重新打开。
create or replace function public.connect_unlock_talent(p_share_handle uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(p_note), '');
  v_owner uuid;
  v_locked boolean;
begin
  if not public.connect_is_reviewer() then
    raise exception 'connect:not_reviewer';
  end if;
  select s.account_id, s.locked_by_review into v_owner, v_locked
    from public.connect_talent_settings s
    where s.share_handle = p_share_handle
    for update;
  if not found then
    raise exception 'connect:not_found';
  end if;
  if v_owner = v_uid then
    raise exception 'connect:own_record';
  end if;
  if v_locked is not true then
    raise exception 'connect:bad_transition';
  end if;
  if v_note is null then
    raise exception 'connect:note_required';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'connect:invalid_input';
  end if;
  update public.connect_talent_settings
    set locked_by_review = false, sharing_on = false, updated_at = now()
    where share_handle = p_share_handle;
  insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
  values (v_uid, 'unlock_talent', 'talent', p_share_handle::text, v_note);
end;
$$;

revoke all on function public.connect_unlock_talent(uuid, text) from public;
revoke all on function public.connect_unlock_talent(uuid, text) from anon;
grant execute on function public.connect_unlock_talent(uuid, text) to authenticated;
