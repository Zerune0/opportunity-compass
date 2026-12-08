-- Opportunity Compass · Connect：原因与防护（connect_0004，2026-12-07；2026-12-08 第二轮修订）
-- 契约见 CONTRACT.md「Connect：原因与防护」。通用规则见 connect_0001 的开头（只对登录用户开放、带规则的写入走
-- security definer 函数、'connect:<代码>'、加锁顺序）。
-- 已经跑过的 connect_0001–0003 不改：这里用 alter table 加列和约束；签名不变、行为要变的函数用 create or replace 换掉
-- 函数体（逐字照抄原来的函数体，只改契约要求的那几行，改的地方都在函数前的说明里列出）；签名变了的两个审核函数先 drop
-- 旧的 4 个参数的版本，再建 5 个参数的版本（不留重载）。
-- 1. 固定原因：connect_publishers.status_reason（发布者当前不是「已核验」的原因）、connect_quests.review_reason
--    （任务被拒绝或移除的原因）。取值只能是表约束里的清单（= lib/connect/cloud/rules.ts 的 CONNECT_PUBLISHER_REASONS /
--    CONNECT_QUEST_REASONS），没有「其他」。发布者行：别人只读得到已核验的行，而已核验的行这一列一定为空（表约束），
--    所以只有本人和审核人读得到原因。任务表本来就只有发布者本人和审核人能读；connect_published_quests()、
--    connect_my_invitations()、举报的 snapshot 都不带这一列。自由文字的说明仍然只写进审核记录（只有审核人能读）。
-- 2. connect_review_publisher / connect_review_quest 改为 5 个参数（多 p_reason）：unverify / suspend / reject / remove
--    必须选审核人可选的原因（reason_required；deadline_passed 只能用于 reject），verify / approve / reinstate 不能带原因
--    （invalid_input）；说明除 reinstate 外都改为可选（reinstate 没有原因代码，说明仍然必须写：note_required）。
--    审核记录不加列：审核人选的原因写在说明前面（`[原因] 说明`）。通过任务时截止日期早于数据库的 UTC 当天 → deadline_passed。
-- 3. 卡片从有到无时（保存时关掉分享或什么都没分享了、停止分享、清空设置、审核人锁定、年龄段改为未成年）：发给这位学生的
--    待回应邀请改为已拒绝，responded_at 和学生自己拒绝时一样是当时的时间（发布者读到的行看不出是哪一种）。运行时把
--    以前就没有卡片、却还有待回应邀请的也改为已拒绝（第二轮）。
-- 4. 被暂停的发布者不能直接写任务表（新建、修改草稿）；撤回、删除走 security definer 函数，不受影响。新建时草稿上限的
--    触发器锁住发布者行之后再查一次暂停（第二轮），堵住暂停恰好在新建途中提交的竞态。
-- 5. 每个发布者最多 connect_limit('drafts_per_publisher') 条从未提交过审核的草稿（只在新建时检查；撤回成草稿的不算，
--    第二轮）。以后不得新增替别的账号新建任务的 security definer 函数（会绕过这个上限，见那一节）。
-- 在 connect_0003 之后运行；可以重复运行，也可以在已经有数据的库上运行（旧的行按审核记录补上能确定的原因、没有卡片的
-- 学生的待回应邀请改为已拒绝，见两处「旧数据」）。
-- 运行须知：
-- - 重新运行 connect_0001–0003 中的任何一个（哪怕只重新运行 connect_0001）之后，都要再运行一遍这个文件。它们会换回旧的
--   函数体：connect_limit 没有 drafts_per_publisher（读不到上限时一律拒绝，之后每次新建草稿都是 draft_limit）、旧的
--   4 个参数的审核函数作为重载回来、connect_update_publisher / connect_submit_quest / connect_handle_report /
--   connect_accounts_minor_cleanup 不再写或清空原因。
-- - 和前三个文件一样没有包在 begin … commit 里：整个文件一次运行（Supabase 的 SQL 编辑器就是这样）。逐条运行时如果在
--   「drop function 旧的审核函数」和「create 新的」之间出错，库里就没有这个审核函数了：改好后把整个文件再运行一遍。
-- - 三个 add constraint … check 会在持锁期间扫描整张表（期间别的读写要等）；现在行数很少、云端开关关着，没有影响。
-- 第一版和契约字面写法不同的两处，第二轮修订后契约已经改成这里的写法（不再是偏离），说明留着：
-- - 草稿上限锁发布者行用 select … for no key update（契约第一版写的是 for update），因为 connect_0001 开头规定锁发布者行
--   一律用它：两个 for no key update 互相等待，同样把同一个发布者的新建排成队；它又不挡别的表插入时外键检查加的
--   for key share（学生屏蔽、举报这个发布者时不用等）。再读暂停状态、数草稿是加锁之后的另外两条语句：在 READ COMMITTED
--   （PostgREST 和 SQL 编辑器的默认）下它们取新的快照，看得到刚提交的暂停和草稿；在 REPEATABLE READ / SERIALIZABLE 下
--   两条并发的新建会各自数到旧的数目、都通过（换成 for update 也一样）。这个上限和暂停复查依赖 READ COMMITTED。
-- - 「卡片消失 → 待回应的邀请改为已拒绝」挂在 connect_talent_cards 的删除上（契约第一版写的是 connect_talent_settings
--   上的触发器），理由见那一节。副作用：用服务端密钥或在 SQL 编辑器里直接删卡片行，也会拒绝发给这张卡片的待回应邀请。
-- 这一版和契约的不同：没有。
-- 审核记录只记审核人选的原因：只有 unverify / suspend / reject / remove 的说明前面有「[原因]」。自动写的原因（reinstated、
-- upheld_report、upheld_reports、account_not_eligible）不进说明，profile_changed 和以前一样不写审核记录。verify / approve /
-- reinstate 的说明原样保存，审核人自己写的以「[…]」开头的说明看起来和原因前缀一样：以后要从审核记录里读原因时，只对上面
-- 那四种动作把开头的「[…]」当成原因。

-- ───────── 上限（唯一来源）─────────
-- 改动：加一项 drafts_per_publisher（每个发布者最多几条草稿）。其余照抄 connect_0001。
create or replace function public.connect_limit(p_name text) returns integer language sql immutable set search_path = '' as $$
  select case p_name
    when 'quest_submissions_per_day' then 5
    when 'invitations_per_day' then 10
    when 'reports_per_day' then 10
    when 'upheld_reports_to_suspend' then 2
    when 'drafts_per_publisher' then 20
  end
$$;

revoke all on function public.connect_limit(text) from public;
revoke all on function public.connect_limit(text) from anon;
grant execute on function public.connect_limit(text) to authenticated;

-- ───────── 原因列 ─────────
-- 两列都可空：从没审核过的新发布者、草稿、审核中和已发布的任务都没有原因；connect_0004 之前的行也可能没有（见「旧数据」）。
-- 客户端不能写：connect_publishers 只有 select 权限；connect_quests 的 insert / update 是列级授权，不含 review_reason。
alter table public.connect_publishers add column if not exists status_reason text;
alter table public.connect_quests add column if not exists review_reason text;

-- 约束先删再建：重新运行时按这里的清单重新检查一遍。
alter table public.connect_publishers drop constraint if exists connect_publishers_status_reason_check;
alter table public.connect_publishers add constraint connect_publishers_status_reason_check check (status_reason is null or status_reason in (
  'identity_not_confirmed', 'website_mismatch', 'email_domain_mismatch', 'contact_person_unclear', 'rules_broken',
  'profile_changed', 'upheld_reports', 'account_not_eligible', 'reinstated'
));
-- 已核验的行没有原因：别人（任何有账号的人）能读已核验的发布者行，这一列在那里一定是空的。
alter table public.connect_publishers drop constraint if exists connect_publishers_verified_has_no_reason;
alter table public.connect_publishers add constraint connect_publishers_verified_has_no_reason check (status <> 'verified' or status_reason is null);

alter table public.connect_quests drop constraint if exists connect_quests_review_reason_check;
alter table public.connect_quests add constraint connect_quests_review_reason_check check (review_reason is null or review_reason in (
  'missing_information', 'fee_or_upfront_payment', 'source_not_official', 'eligibility_unclear',
  'not_an_opportunity', 'unsafe_or_inappropriate', 'duplicate', 'deadline_passed',
  'upheld_report'
));

-- ───────── 旧数据：补上能确定的原因 ─────────
-- connect_0004 之前没有原因列。只补数据库能确定的自动原因；审核人以前手动 unverify / suspend / reject / remove 时只写了
-- 自由文字的说明，选的是哪一项说不准，这些行留空（给发布者看一个审核人没选过的原因，比不说更糟；页面对空的原因
-- 照旧不说原因）。从没审核过的新发布者也是空。
-- 发布者（status_reason 还是空、不是已核验）：看它最新的一条改变状态的审核记录（id 最大的 verify_publisher /
-- unverify_publisher / suspend_publisher / reinstate_publisher / auto_suspend_publisher）：
-- - 已暂停、最新的是 auto_suspend_publisher、没有审核人（年龄段触发器）→ account_not_eligible；
-- - 已暂停、最新的是 auto_suspend_publisher、有审核人（举报成立后的自动暂停）→ upheld_reports；
-- - 未核验、最新的是 reinstate_publisher → reinstated；
-- - 未核验、最新的是 verify_publisher（之后没有审核记录却不再是已核验：只有 connect_update_publisher 会这样）→ profile_changed。
-- 任务（review_reason 还是空、已移除）：只认 connect_handle_report 自己做的下架 → upheld_report。它在一个事务里先写
-- uphold_report（这条任务的一条举报）、再写 remove_quest（这条任务）两条审核记录（审核记录写入后从不修改）。这两条记录
-- 要同时满足：
-- - xmin 相同：是同一个事务写的（PostgreSQL 9.4 起冻结不改 xmin）。审核人手动下架、之后在另一个事务里维持举报时，xmin 不同。
-- - uphold_report 在前（id 更小）。单靠 xmin 不够：从逻辑备份（pg_dump）恢复的库里，一张表的行由同一个事务载入，xmin
--   全都相同；先手动下架、后维持举报的，这个顺序是反的。
-- - created_at 相同（connect_handle_report 写的两条都是这个事务的 now()）。恢复过的库里，先维持举报（任务当时不在发布中，
--   没有下架）、后来才被手动下架的，时间不同。
-- 不能只比时间（以前的写法：举报的 handled_at = 任务的 reviewed_at）：两个事务的 now() 可能相同（测试库的 now() 只到毫秒，
-- 前后两个事务常常相同）。对不上的都留空（说不准的不猜）。补原因时任务的 updated_at 由 connect_quests_stamp 改成现在。
-- 只补还是空的行：connect_0004 之后写入的原因不会被改，补过的库上重新运行什么都不改。
with latest as (
  select distinct on (g.target_id) g.target_id, g.action, g.reviewer_id
  from public.connect_review_log g
  where g.target_kind = 'publisher'
    and g.action in ('verify_publisher', 'unverify_publisher', 'suspend_publisher', 'reinstate_publisher', 'auto_suspend_publisher')
  order by g.target_id, g.id desc
),
derived as (
  select p.account_id,
         case
           when p.status = 'suspended' and l.action = 'auto_suspend_publisher' and l.reviewer_id is null then 'account_not_eligible'
           when p.status = 'suspended' and l.action = 'auto_suspend_publisher' then 'upheld_reports'
           when p.status = 'unverified' and l.action = 'reinstate_publisher' then 'reinstated'
           when p.status = 'unverified' and l.action = 'verify_publisher' then 'profile_changed'
         end as reason
  from public.connect_publishers p
  join latest l on l.target_id = p.account_id::text
  where p.status_reason is null and p.status <> 'verified'
)
update public.connect_publishers p
  set status_reason = d.reason
  from derived d
  where d.account_id = p.account_id and d.reason is not null;

update public.connect_quests q
  set review_reason = 'upheld_report'
  where q.status = 'removed'
    and q.review_reason is null
    and exists (
      select 1
      from public.connect_reports r
      join public.connect_review_log u
        on u.action = 'uphold_report' and u.target_kind = 'report' and u.target_id = r.id::text
      join public.connect_review_log m
        on m.action = 'remove_quest' and m.target_kind = 'quest' and m.target_id = q.id::text
      where r.quest_id = q.id and r.target_kind = 'quest' and r.status = 'upheld'
        and m.xmin = u.xmin
        and m.id > u.id
        and m.created_at = u.created_at
    );

-- ───────── 修改发布者资料 ─────────
-- 改动（照抄 connect_0001，只改一处）：已核验的发布者改了资料、退回未核验时写 status_reason = 'profile_changed'。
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
          status = 'unverified', status_reason = 'profile_changed', verified_at = null, updated_at = now()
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

-- ───────── 审核发布者（5 个参数）─────────
-- verify：未核验 → 已核验（清空原因）；unverify：已核验 → 未核验；suspend：未核验 / 已核验 → 暂停（这两个写审核人选的原因）；
-- reinstate：暂停 → 未核验（原因自动写 reinstated）。
-- 检查顺序：不是审核人 → 审核自己（own_record）→ 找不到 → 决定和状态不符（bad_transition）→
-- verify 时 p_seen_updated_at 不等于资料的 updated_at（stale；其他决定不看这个参数）→
-- unverify / suspend 没有选审核人可选的原因（reason_required）/ verify / reinstate 带了原因（invalid_input）→
-- reinstate 没写说明（note_required：恢复是撤销一项处置，没有原因代码，说明是唯一的理由记录）→
-- 说明超过 1000 个字符（invalid_input；verify / unverify / suspend 的说明可以不写）→ verify 时账号不是成年账号（adults_only）。
-- 每次都写审核记录：审核人选了原因时说明写成「[原因] 说明」（没写说明时只有「[原因]」），否则就是说明。
-- 和 connect_0001 的 4 个参数的版本相比：多了 p_reason 和原因的检查、说明只有 reinstate 必须写（以前除 verify 外都要写）、
-- 四种决定都写 status_reason、审核记录的说明前面加原因；其余照抄。旧的版本删除（不留重载）。
drop function if exists public.connect_review_publisher(uuid, text, text, timestamptz);

create or replace function public.connect_review_publisher(p_account uuid, p_decision text, p_reason text, p_note text, p_seen_updated_at timestamptz)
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
  if v_action in ('unverify_publisher', 'suspend_publisher') then
    if p_reason is null or p_reason not in (
      'identity_not_confirmed', 'website_mismatch', 'email_domain_mismatch', 'contact_person_unclear', 'rules_broken'
    ) then
      raise exception 'connect:reason_required';
    end if;
  elsif p_reason is not null then
    raise exception 'connect:invalid_input';
  end if;
  if v_action = 'reinstate_publisher' and v_note is null then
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
    update public.connect_publishers set status = 'verified', status_reason = null, verified_at = now() where account_id = p_account;
  elsif v_action = 'unverify_publisher' then
    update public.connect_publishers set status = 'unverified', status_reason = p_reason, verified_at = null where account_id = p_account;
  elsif v_action = 'suspend_publisher' then
    update public.connect_publishers set status = 'suspended', status_reason = p_reason, suspended_at = now() where account_id = p_account;
  else
    update public.connect_publishers
      set status = 'unverified', status_reason = 'reinstated', verified_at = null, suspended_at = null
      where account_id = p_account;
  end if;

  insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
  values (v_uid, v_action, 'publisher', p_account::text,
          case when p_reason is null then v_note else '[' || p_reason || ']' || coalesce(' ' || v_note, '') end);
end;
$$;

revoke all on function public.connect_review_publisher(uuid, text, text, text, timestamptz) from public;
revoke all on function public.connect_review_publisher(uuid, text, text, text, timestamptz) from anon;
grant execute on function public.connect_review_publisher(uuid, text, text, text, timestamptz) to authenticated;

-- ───────── 提交审核 ─────────
-- 改动（照抄 connect_0001，只改一处）：提交时清空 review_reason（撤回成草稿后保留，发布者改的时候还看得到；重新提交时清空）。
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
        reviewed_at = null, published_at = null, review_reason = null
    where id = p_quest;
end;
$$;

revoke all on function public.connect_submit_quest(uuid) from public;
revoke all on function public.connect_submit_quest(uuid) from anon;
grant execute on function public.connect_submit_quest(uuid) to authenticated;

-- ───────── 审核任务（5 个参数）─────────
-- approve：审核中 → 已发布（发布者必须已核验、截止日期不早于数据库的 UTC 当天）；reject：审核中 → 退回；remove：已发布 → 下架
-- （这两个写审核人选的原因）。拒绝和移除不看截止日期。
-- 检查顺序：不是审核人 → 找不到或是草稿（not_found：草稿对审核人等于不存在）→ 审核自己的任务（own_record）→
-- 决定和状态不符（bad_transition）→ approve / reject 时 p_seen_submitted_at 不等于任务的 submitted_at
-- （stale：期间被撤回、修改、重新提交过；remove 不看这个参数）→ reject / remove 没有选审核人可选的原因（reason_required；
-- deadline_passed 只能用于 reject——审核中的任务过了截止日期时用；已发布的任务过期后学生本来就看不到
-- （connect_published_quests），remove 选它也是 reason_required）/ approve 带了原因（invalid_input）→ 说明超过 1000 个字符（invalid_input；说明可以不写）→ approve 时发布者不是已核验
-- （not_verified）→ approve 时截止日期早于 UTC 当天（deadline_passed，和提交时同一个代码）。每次都写审核记录
-- （审核人选了原因时说明写成「[原因] 说明」）。审核人不可能有发布者身份（connect_is_reviewer），own_record 只是多一道保险。
-- 和 connect_0001 的 4 个参数的版本相比：多了 p_reason 和原因的检查、不再要求写说明（note_required）、通过时检查截止日期、
-- 写 review_reason（通过时清空）、审核记录的说明前面加原因；其余照抄。旧的版本删除（不留重载）。
drop function if exists public.connect_review_quest(uuid, text, text, timestamptz);

create or replace function public.connect_review_quest(p_quest uuid, p_decision text, p_reason text, p_note text, p_seen_submitted_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_note text := nullif(btrim(p_note), '');
  v_status text;
  v_publisher uuid;
  v_submitted_at timestamptz;
  v_deadline date;
  v_pub_status text;
  v_action text;
begin
  if not public.connect_is_reviewer() then
    raise exception 'connect:not_reviewer';
  end if;
  select q.status, q.publisher_id, q.submitted_at, q.deadline into v_status, v_publisher, v_submitted_at, v_deadline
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
  if v_action in ('reject_quest', 'remove_quest') then
    if p_reason is null or p_reason not in (
      'missing_information', 'fee_or_upfront_payment', 'source_not_official', 'eligibility_unclear',
      'not_an_opportunity', 'unsafe_or_inappropriate', 'duplicate', 'deadline_passed'
    ) then
      raise exception 'connect:reason_required';
    end if;
    if v_action = 'remove_quest' and p_reason in ('deadline_passed') then
      raise exception 'connect:reason_required';
    end if;
  elsif p_reason is not null then
    raise exception 'connect:invalid_input';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'connect:invalid_input';
  end if;

  if v_action = 'approve_quest' then
    select p.status into v_pub_status from public.connect_publishers p where p.account_id = v_publisher;
    if v_pub_status is distinct from 'verified' then
      raise exception 'connect:not_verified';
    end if;
    if v_deadline is null or v_deadline < v_today then
      raise exception 'connect:deadline_passed';
    end if;
    update public.connect_quests
      set status = 'published', review_reason = null, reviewed_at = now(), published_at = now()
      where id = p_quest;
  elsif v_action = 'reject_quest' then
    update public.connect_quests set status = 'rejected', review_reason = p_reason, reviewed_at = now() where id = p_quest;
  else
    update public.connect_quests set status = 'removed', review_reason = p_reason, reviewed_at = now() where id = p_quest;
  end if;

  insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
  values (v_uid, v_action, 'quest', p_quest::text,
          case when p_reason is null then v_note else '[' || p_reason || ']' || coalesce(' ' || v_note, '') end);
end;
$$;

revoke all on function public.connect_review_quest(uuid, text, text, text, timestamptz) from public;
revoke all on function public.connect_review_quest(uuid, text, text, text, timestamptz) from anon;
grant execute on function public.connect_review_quest(uuid, text, text, text, timestamptz) to authenticated;

-- ───────── 被暂停的发布者不能直接写任务表 ─────────
-- 客户端能直接写 connect_quests 的只有自己的草稿（connect_0001 的策略和列级授权）。发布者被暂停后，新建、修改草稿都拒绝
-- （suspended）。只拦客户端的直接写入：current_user = 'authenticated'（PostgREST 用这个角色执行登录用户的请求），
-- 操作者（auth.uid()）是这条任务的发布者，而且发布者现在是 suspended。
-- security definer 函数里 current_user 是函数的所有者，所以撤回（connect_withdraw_quest）、删除（connect_delete_quest）、
-- 暂停时把已发布的任务退回审核中（connect_publishers_suspend_quests）、举报成立时下架都不受影响：被暂停的发布者仍然
-- 可以把自己的东西收回或删掉。服务端密钥（service_role）的写入也不拦。
-- 所以这个函数不能是 security definer（那样 current_user 永远是所有者）：它以调用者的身份读发布者行，
-- 策略「read own」让发布者读得到自己的行（只在 new.publisher_id = auth.uid() 时才读）。
-- 触发器按名字的顺序执行：block_suspended 在 draft_limit 之前，所以被暂停的发布者新建草稿时先得到 suspended。
create or replace function public.connect_quests_block_suspended()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and new.publisher_id = auth.uid()
     and exists (
       select 1 from public.connect_publishers p
       where p.account_id = new.publisher_id and p.status = 'suspended'
     ) then
    raise exception 'connect:suspended';
  end if;
  return new;
end;
$$;

drop trigger if exists connect_quests_block_suspended on public.connect_quests;
create trigger connect_quests_block_suspended before insert or update on public.connect_quests
  for each row execute function public.connect_quests_block_suspended();

revoke all on function public.connect_quests_block_suspended() from public;
revoke all on function public.connect_quests_block_suspended() from anon;
revoke all on function public.connect_quests_block_suspended() from authenticated;

-- ───────── 每个发布者最多 20 条草稿 ─────────
-- 新建任务（新行是草稿）时：先锁住这个发布者在 connect_publishers 的那一行，再数它从未提交过审核的草稿
-- （status = 'draft' and first_submitted_at is null）；已经有 connect_limit('drafts_per_publisher') 条时拒绝（draft_limit）。
-- 上限读不到时也拒绝（宁严勿松，同 connect_bump_daily）。撤回成草稿的（first_submitted_at 不为空）不算：它们删不掉
-- （connect_delete_quest 只删从未提交过的草稿），算进去会让未核验的发布者永远卡在上限上；撤回的数量本来就受每天提交
-- 次数（quest_submissions_per_day）限制。
-- 并发靠这把行锁：同一个发布者同时新建两条时，后到的一条在锁上等前一条的事务结束，再数时就数到了前一条。
-- 本机的测试库（PGlite）只有一个连接，只能做顺序的测试；两个连接的并发由主导在 Supabase 测试项目上验证一次。
-- 行锁写成 select … for no key update：connect_0001 开头规定锁发布者行一律用它。两个 for no key update 互相等待，同样把
-- 同一个发布者的新建排成队；它又不挡别的表插入时外键检查加的 for key share（学生屏蔽、举报这个发布者时不用等）。
-- 暂停的竞态：connect_quests_block_suspended 在加锁之前读发布者状态，审核人恰好在这之后提交暂停时它看不到。所以加锁之后
-- 再读一次状态（加锁的语句等到暂停的事务结束，读到的是提交后的行），是 suspended 就拒绝（suspended，和那个触发器同一个
-- 错误）。只在操作者就是这条任务的发布者时这样做（auth.uid() 不为空；为空的服务端密钥照旧不拦，同那个触发器）。
-- 修改草稿的那一半不补：漏过去的只是一份私有草稿，被暂停的发布者提交不了。
-- 只在新建时检查：撤回成草稿（connect_withdraw_quest 把状态改回 draft）不受这个上限限制，否则发布者收不回已发布的任务；
-- 修改草稿也不检查。security definer：客户端对发布者表没有写权限，自己加不了这把锁；以所有者身份数，不受 RLS 影响。
-- 登录用户替别的发布者新建（new.publisher_id 不是 auth.uid()）时不锁、不数，直接放行，接着由行级权限（connect_0001 的
-- 策略 "connect_quests: publisher adds own draft"）照旧拒绝。行级权限的检查在 before 触发器之后：不先放行的话，这个以
-- 所有者身份运行的触发器会替任何登录用户锁住别人的发布者行、数别人的草稿，从得到的是 draft_limit 还是行级权限的错误
-- 就看得出对方有没有 20 条草稿（草稿只有发布者本人读得到）。没有 security definer 函数新建任务，所以这只会是客户端的
-- 直接写入；服务端密钥（auth.uid() 为空）照样受上限限制。auth.uid() 带着 schema 写，在 search_path = '' 下照样找得到。
-- 以后不得新增「替别的账号新建任务」的 security definer 函数：在那样的函数里 auth.uid() 是调用者、不是 publisher_id，
-- 这个触发器会直接放行，上限（和上面的暂停复查）就被绕过了。
-- 不是发布者的账号新建自己的任务时在这里数到 0 条，之后由外键拒绝（和以前一样）。
create or replace function public.connect_quests_draft_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_limit integer := public.connect_limit('drafts_per_publisher');
  v_pub_status text;
  v_drafts integer;
begin
  if v_uid is not null and new.publisher_id is distinct from v_uid then
    return new;
  end if;
  select p.status into v_pub_status from public.connect_publishers p where p.account_id = new.publisher_id for no key update;
  if v_uid is not null and v_pub_status = 'suspended' then
    raise exception 'connect:suspended';
  end if;
  select count(*) into v_drafts from public.connect_quests q
    where q.publisher_id = new.publisher_id and q.status = 'draft' and q.first_submitted_at is null;
  if v_limit is null or v_drafts >= v_limit then
    raise exception 'connect:draft_limit';
  end if;
  return new;
end;
$$;

drop trigger if exists connect_quests_draft_limit on public.connect_quests;
create trigger connect_quests_draft_limit before insert on public.connect_quests
  for each row when (new.status = 'draft') execute function public.connect_quests_draft_limit();

revoke all on function public.connect_quests_draft_limit() from public;
revoke all on function public.connect_quests_draft_limit() from anon;
revoke all on function public.connect_quests_draft_limit() from authenticated;

-- ───────── 卡片消失 → 待回应的邀请改为已拒绝 ─────────
-- 卡片只由 connect_0002 的触发器 connect_talent_sync_card 根据学生的分享设置写入和删除，所以「卡片从有到无」正好就是
-- 卡片这一行被删除：connect_save_talent_settings 保存后分享关着或一项内容都没有了、停止分享、清空设置、审核人维持卡片
-- 举报并锁定（connect_handle_report 关掉分享、锁定）、年龄段改为未成年（connect_accounts_minor_cleanup 关掉分享）。
-- 契约第一版说的是 connect_talent_settings 上的触发器（第二轮已改成卡片表）；挂在卡片的删除上是同一件事，不用在这里再写一遍「什么时候有卡片」的
-- 规则（那条规则只在 connect_talent_sync_card 里），也不重写 connect_0002 / connect_0003 的任何函数：上面几条路走的是同一条。
-- 和 connect_stop_sharing 一样：发给这张卡片的 pending 邀请改为 declined、responded_at = now()（和学生自己拒绝时
-- connect_respond_invitation 写的一样），所以发布者读到的邀请行看不出是哪一种；已接受、已拒绝、已屏蔽、已撤回的不动。
-- 停止分享、清空设置自己也会改这些邀请：触发器先改了，它们再改时已经没有待回应的了，结果相同（同一个事务里 now() 相同）。
-- 账号删除时卡片随设置行级联删除，邀请也一起删除。加锁顺序：学生设置（触发它的语句已经锁着）→ 邀请。
create or replace function public.connect_talent_cards_decline_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.connect_invitations
    set status = 'declined', responded_at = now()
    where share_handle = old.share_handle and status = 'pending';
  return null;
end;
$$;

drop trigger if exists connect_talent_cards_decline_pending on public.connect_talent_cards;
create trigger connect_talent_cards_decline_pending after delete on public.connect_talent_cards
  for each row execute function public.connect_talent_cards_decline_pending();

revoke all on function public.connect_talent_cards_decline_pending() from public;
revoke all on function public.connect_talent_cards_decline_pending() from anon;
revoke all on function public.connect_talent_cards_decline_pending() from authenticated;

-- 旧数据（第二轮）：触发器只管以后的删除。connect_0004 之前卡片就已经没了（connect_0002 / 0003 删卡片时不动邀请）、
-- 却还有待回应邀请的学生，这里一并改为已拒绝，写法和上面的触发器一样（按 share_handle 找发给这张卡片的邀请；
-- responded_at = now()），所以发布者读到的行同样看不出是哪一种。已接受、已拒绝、已屏蔽、已撤回的不动。
-- 放在触发器建好之后：从这里起每张消失的卡片都由触发器处理，这条语句只补以前的。只改 pending 的行：补过的库上重新运行
-- 什么都不改（还有卡片的学生的邀请也不动）。
update public.connect_invitations i
  set status = 'declined', responded_at = now()
  where i.status = 'pending'
    and not exists (select 1 from public.connect_talent_cards c where c.share_handle = i.share_handle);

-- ───────── 处理举报 ─────────
-- 改动（照抄 connect_0003，只改两处）：维持任务举报时下架任务写 review_reason = 'upheld_report'；自动暂停写
-- status_reason = 'upheld_reports'（不透露次数）。说明仍然必须写（契约只把两个审核函数的说明改成可选）。
-- 学生卡片举报维持时照旧关掉分享并锁定；卡片随即删除，上面的触发器把发给这张卡片的待回应邀请改为已拒绝
-- （connect_0003 开头说的「待回应的邀请保持待回应」从这个文件起不再成立）。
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
      set status = 'removed', review_reason = 'upheld_report', reviewed_at = now()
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
      set status = 'suspended', status_reason = 'upheld_reports', suspended_at = now()
      where account_id = v_publisher;
    insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
    values (v_uid, 'auto_suspend_publisher', 'publisher', v_publisher::text, v_note);
  end if;
end;
$$;

revoke all on function public.connect_handle_report(uuid, text, text) from public;
revoke all on function public.connect_handle_report(uuid, text, text) from anon;
grant execute on function public.connect_handle_report(uuid, text, text) to authenticated;

-- ───────── 账号年龄段改为未成年 → 停用发布者、关掉分享、清掉说明 ─────────
-- 改动（照抄 connect_0002，只改一处）：停用发布者时写 status_reason = 'account_not_eligible'（泛泛的说法，不说是哪一条）。
-- 关掉分享后卡片随即删除，上面的触发器把发给本人的待回应邀请改为已拒绝（已接受的照旧在这里改为已拒绝）。
create or replace function public.connect_accounts_minor_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.age_band is distinct from '18_plus' then
    update public.connect_publishers
      set status = 'suspended', status_reason = 'account_not_eligible', suspended_at = now()
      where account_id = new.id and status <> 'suspended';
    if found then
      insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
      values (null, 'auto_suspend_publisher', 'publisher', new.id::text, 'The account is no longer an adult account.');
    end if;
    update public.connect_talent_settings
      set sharing_on = false, share_note = false, collaboration_note = null, updated_at = now()
      where account_id = new.id and (sharing_on or share_note or collaboration_note is not null);
    update public.connect_invitations
      set status = 'declined', responded_at = now()
      where status = 'accepted'
        and share_handle in (select s.share_handle from public.connect_talent_settings s where s.account_id = new.id);
  end if;
  return null;
end;
$$;

revoke all on function public.connect_accounts_minor_cleanup() from public;
revoke all on function public.connect_accounts_minor_cleanup() from anon;
revoke all on function public.connect_accounts_minor_cleanup() from authenticated;
