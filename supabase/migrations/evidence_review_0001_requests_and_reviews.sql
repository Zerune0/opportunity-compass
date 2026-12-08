-- Opportunity Compass · B6 证据审核后端（evidence_review_0001，2026-12-08）
-- 契约见 CONTRACT.md「证据审核（B6 后端…）」。TS 一侧的同一套规则在 lib/evidence-review/（rules.ts、fingerprint.ts），
-- 测试逐条比对（lib/evidence-review/migration.test.ts 比文本，*.db.test.ts 在 PGlite 里真正执行本文件）。
-- 含义：reviewed 只表示「一位审核人打开看过，内容和链接对得上」，不是技能认证。
-- - 像联系方式的内容（connect_looks_like_contact）只查 title 和 description（contact_in_title / contact_in_description）。
--   skills 不查（2026-12-08 用户决定：ASP.NET、Socket.IO 这类技能名会被误判成网址），只查结构和长度；url 也不查。
-- - 只对 18_plus 账号开放：13–17 岁提交一律 adults_only；账号改成未成年时，待审核的申请立即撤回（见触发器）。
-- - 一张表 evidence_review_requests：开 RLS、不建任何策略、anon / authenticated 没有任何表权限，所有读写都经下面的函数。
--   表里不存审核人 id、不存备注：两者只写进已有的审核记录 connect_review_log（action review_evidence，
--   target_kind evidence_request，target_id = 申请 id）。
-- - 快照（学生这条证据的 5 个字段：title、kind、skills、url、description）只在 pending 时存在（表约束）：审核人决定、
--   学生撤回一条 / 全部、停止分享、删除账号、改成未成年，快照立即清空。留下的只有指纹、状态、原因和时间。
-- - 指纹只认服务端算的（evidence_review_fingerprint），客户端传来的不用：
--   部件顺序固定 'v1', title, kind, url ?? '', description ?? '', 然后是去重后按码位排序（collate "C"）的每个 skill；
--   每个部件写成「UTF-8 字节数的十进制 + ':' + UTF-8 字节」，首尾相接，取 SHA-256 的小写十六进制。
--   文字不做大小写或 Unicode 归一：改一个字符指纹就变，原来的审核自动不再对应（学生端按指纹显示）。
-- - 学生端只读得到自己的申请（evidence_review_my_requests）：没有备注、没有审核人；界面只显示固定标签
--   「Opportunity Compass reviewer」。审核人读得到队列（不含账号 id、不含 evidence_id、不含自己提交的）和审核记录
--   （evidence_review_log，不含读取者自己提交的申请的那些行）。
-- - connect_review_log 里 target_kind = 'evidence_request' 的行不能直接读表：这里把 connect_0001 的「审核人读全部」策略
--   换成排除这一类的版本，另加一条 restrictive 策略（重新运行 connect_0001 换回旧策略时，这一条仍然把这些行挡住）。
-- - 每日次数沿用 connect_daily_counts（kind evidence_review，按 UTC 日，上限 evidence_review_limit('requests_per_day')）。
--   学生经 connect_0001 的「read own」策略读得到自己这一类的计数（lib/evidence-review/client.ts 的 fetchUsedToday）；
--   Connect 的 fetchDailyCounts 只读它认识的几类，不受这一类影响。
-- - 被拒绝时抛出 'evidence_review:<代码>'（只有这一串）。代码清单 = lib/evidence-review/rules.ts 的
--   EVIDENCE_REVIEW_ERROR_CODES：not_signed_in, no_account, adults_only, invalid_input, contact_in_title,
--   contact_in_description, already_pending, limit_reached, not_found, bad_transition, not_reviewer, own_record, stale,
--   reason_required。函数先自己检查输入再写入，不靠表约束报错。
-- - 函数全部 security definer、set search_path = ''、对象名写全限定名；先收回 public 和 anon 的执行权限，八个客户端函数
--   只给 authenticated；内部函数和触发器函数谁都不给。
-- - 加锁：提交先锁调用者的账号行（for no key update），同一账号的并发提交排队（pending 唯一、每日次数、已审核的复用都在锁内判断）。
--   其余函数只锁申请行。触发器从账号 / 学生设置那一侧进来，按「账号 → 学生设置 → 申请」的顺序，不会反过来。
-- 在 connect_0004 之后运行（用到 connect_0001 的 connect_daily_counts / connect_review_log / connect_is_reviewer、
-- connect_0002 的 connect_looks_like_contact 和 connect_talent_settings）；可以重复运行，也可以在已经有数据的库上运行。
-- 运行须知：重新运行 connect_0001–0004 中的任何一个之后，也再运行一遍这个文件（connect_0001 会把审核记录的读取策略
-- 换回旧版；restrictive 策略仍然挡着，但两条策略应当保持本文件写的样子）。

-- ───────── 上限（唯一来源）─────────
create or replace function public.evidence_review_limit(p_key text)
returns integer
language plpgsql
immutable
security definer
set search_path = ''
as $$
begin
  if p_key = 'requests_per_day' then
    return 5;
  end if;
  raise exception 'evidence_review:invalid_input';
end;
$$;

revoke all on function public.evidence_review_limit(text) from public;
revoke all on function public.evidence_review_limit(text) from anon;
grant execute on function public.evidence_review_limit(text) to authenticated;

-- ───────── 空白 ─────────
-- 「空白串」：去掉这些字符后什么都不剩（null 也算空白）。TS 一侧 BLANK_CODE_POINTS 是同一组码点：
-- 制表符、LF、VT、FF、CR、空格、U+0085、U+00A0、U+1680、U+2000–U+200A、U+2028、U+2029、U+202F、U+205F、U+3000、U+FEFF。
-- 内部函数，客户端不能直接调用。
create or replace function public.evidence_review_is_blank(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or translate(
    p,
    chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(32) || chr(133) || chr(160) || chr(5760)
      || chr(8192) || chr(8193) || chr(8194) || chr(8195) || chr(8196) || chr(8197) || chr(8198) || chr(8199)
      || chr(8200) || chr(8201) || chr(8202) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288)
      || chr(65279),
    ''
  ) = ''
$$;

revoke all on function public.evidence_review_is_blank(text) from public;
revoke all on function public.evidence_review_is_blank(text) from anon;
revoke all on function public.evidence_review_is_blank(text) from authenticated;

-- ───────── 链接 ─────────
-- 合格的链接：以 https:// 开头、后面至少一个字符、最多 300 个字符；不含任何空白字符（上面那一组）、
-- 也不含控制字符 U+0001–U+001F、U+007F（text 里本来就不会有 U+0000）。TS 一侧 urlProblem 同一个定义。内部函数。
create or replace function public.evidence_review_url_ok(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
    and left(p, 8) = 'https://'
    and char_length(p) between 9 and 300
    and translate(
      p,
      chr(1) || chr(2) || chr(3) || chr(4) || chr(5) || chr(6) || chr(7) || chr(8) || chr(9) || chr(10) || chr(11)
        || chr(12) || chr(13) || chr(14) || chr(15) || chr(16) || chr(17) || chr(18) || chr(19) || chr(20) || chr(21)
        || chr(22) || chr(23) || chr(24) || chr(25) || chr(26) || chr(27) || chr(28) || chr(29) || chr(30) || chr(31)
        || chr(32) || chr(127) || chr(133) || chr(160) || chr(5760)
        || chr(8192) || chr(8193) || chr(8194) || chr(8195) || chr(8196) || chr(8197) || chr(8198) || chr(8199)
        || chr(8200) || chr(8201) || chr(8202) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288)
        || chr(65279),
      ''
    ) = p
$$;

revoke all on function public.evidence_review_url_ok(text) from public;
revoke all on function public.evidence_review_url_ok(text) from anon;
revoke all on function public.evidence_review_url_ok(text) from authenticated;

-- ───────── 指纹 ─────────
-- 见文件头。输入是快照（jsonb）：title / kind 缺失按 ''；url 为 null 按 ''；description 为 null 或空白按 ''；
-- skills 去重（字节相同才算重复）后按 collate "C"（UTF-8 下就是码位顺序）排序。
-- 和 TS 的 evidenceFingerprint 逐字节相同（parity 测试用 emoji、中文、分隔符、空串、只在排序上区分码位顺序和 UTF-16
-- 顺序的 skills 比对）。内部函数：只有提交函数用它，客户端传来的指纹一概不用。
create or replace function public.evidence_review_fingerprint(p_snapshot jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  with parts (ord, part) as (
    select 1::bigint, 'v1'::text
    union all select 2, coalesce(p_snapshot ->> 'title', '')
    union all select 3, coalesce(p_snapshot ->> 'kind', '')
    union all select 4, coalesce(p_snapshot ->> 'url', '')
    union all select 5, case when public.evidence_review_is_blank(p_snapshot ->> 'description') then ''
                             else p_snapshot ->> 'description' end
    union all
    select 5 + row_number() over (order by d.skill collate "C"), d.skill
      from (select distinct e.skill from jsonb_array_elements_text(coalesce(p_snapshot -> 'skills', '[]'::jsonb)) as e (skill)) d
  )
  select encode(
    sha256(coalesce(
      string_agg(convert_to(octet_length(convert_to(part, 'UTF8'))::text || ':', 'UTF8') || convert_to(part, 'UTF8'), ''::bytea order by ord),
      ''::bytea
    )),
    'hex'
  )
  from parts
$$;

revoke all on function public.evidence_review_fingerprint(jsonb) from public;
revoke all on function public.evidence_review_fingerprint(jsonb) from anon;
revoke all on function public.evidence_review_fingerprint(jsonb) from authenticated;

-- ───────── 申请 ─────────
-- account_id 只在学生删除账号时置空（删除前触发器先把 pending 改成 withdrawn、清空快照）。
-- 任何函数都不把 account_id 交给审核人；evidence_id（学生本机的证据 id）只返回给学生本人。
create table if not exists public.evidence_review_requests (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts (id) on delete set null,
  evidence_id text not null,
  fingerprint text not null,
  snapshot jsonb,
  status text not null default 'pending',
  not_confirmed_reason text,
  submitted_at timestamptz not null default now(),
  decided_at timestamptz
);

-- 约束单独写（drop if exists 再 add），重新运行时总是这里的版本。
alter table public.evidence_review_requests drop constraint if exists evidence_review_requests_evidence_id_check;
alter table public.evidence_review_requests add constraint evidence_review_requests_evidence_id_check
  check (char_length(evidence_id) between 1 and 64);
alter table public.evidence_review_requests drop constraint if exists evidence_review_requests_fingerprint_check;
alter table public.evidence_review_requests add constraint evidence_review_requests_fingerprint_check
  check (fingerprint ~ '^[0-9a-f]{64}$');
alter table public.evidence_review_requests drop constraint if exists evidence_review_requests_status_check;
alter table public.evidence_review_requests add constraint evidence_review_requests_status_check
  check (status in ('pending', 'reviewed', 'not_confirmed', 'withdrawn'));
alter table public.evidence_review_requests drop constraint if exists evidence_review_requests_reason_check;
alter table public.evidence_review_requests add constraint evidence_review_requests_reason_check
  check (not_confirmed_reason is null or not_confirmed_reason in ('link_unavailable', 'content_unavailable', 'content_mismatch'));
-- 原因只在 not_confirmed 时有，而且 not_confirmed 一定有原因。
alter table public.evidence_review_requests drop constraint if exists evidence_review_requests_reason_only_not_confirmed;
alter table public.evidence_review_requests add constraint evidence_review_requests_reason_only_not_confirmed
  check ((not_confirmed_reason is not null) = (status = 'not_confirmed'));
-- 快照非空当且仅当 pending。
alter table public.evidence_review_requests drop constraint if exists evidence_review_requests_snapshot_only_pending;
alter table public.evidence_review_requests add constraint evidence_review_requests_snapshot_only_pending
  check ((snapshot is not null) = (status = 'pending'));
-- 决定时间只在有结论（reviewed / not_confirmed）时有；撤回不是决定。
alter table public.evidence_review_requests drop constraint if exists evidence_review_requests_decided_only_decided;
alter table public.evidence_review_requests add constraint evidence_review_requests_decided_only_decided
  check ((decided_at is not null) = (status in ('reviewed', 'not_confirmed')));
-- kind 的取值 = lib/types.ts 的 EvidenceKind（测试比对，多一个少一个都失败）。
alter table public.evidence_review_requests drop constraint if exists evidence_review_requests_kind_check;
alter table public.evidence_review_requests add constraint evidence_review_requests_kind_check
  check (snapshot is null or (snapshot ->> 'kind') in (
    'project', 'portfolio', 'certificate', 'competition_result', 'work_experience', 'volunteer_experience',
    'course', 'recommendation_letter', 'other'
  ));

-- 同一账号同一 evidence_id 最多一条 pending。
create unique index if not exists evidence_review_requests_one_pending
  on public.evidence_review_requests (account_id, evidence_id) where status = 'pending';
create index if not exists evidence_review_requests_account on public.evidence_review_requests (account_id);
create index if not exists evidence_review_requests_queue on public.evidence_review_requests (submitted_at) where status = 'pending';

alter table public.evidence_review_requests enable row level security;
-- 不建任何策略；客户端对这张表没有任何权限。
revoke all on public.evidence_review_requests from public;
revoke all on public.evidence_review_requests from anon, authenticated;

-- ───────── 已有表的取值检查放宽 ─────────
-- connect_0001 的三条列检查（名字是 Postgres 自动起的）。前面的取值逐字照抄 connect_0001，只在最后加新的一项。
alter table public.connect_review_log drop constraint if exists connect_review_log_action_check;
alter table public.connect_review_log add constraint connect_review_log_action_check check (action in (
  'verify_publisher', 'unverify_publisher', 'suspend_publisher', 'reinstate_publisher',
  'approve_quest', 'reject_quest', 'remove_quest',
  'uphold_report', 'dismiss_report', 'auto_suspend_publisher',
  'lock_talent', 'unlock_talent',
  'review_evidence'
));
alter table public.connect_review_log drop constraint if exists connect_review_log_target_kind_check;
alter table public.connect_review_log add constraint connect_review_log_target_kind_check
  check (target_kind in ('publisher', 'quest', 'report', 'talent', 'evidence_request'));
alter table public.connect_daily_counts drop constraint if exists connect_daily_counts_kind_check;
alter table public.connect_daily_counts add constraint connect_daily_counts_kind_check
  check (kind in ('quest_submission', 'invitation', 'report', 'evidence_review'));

-- ───────── 审核记录的读取 ─────────
-- 替换 connect_0001 的「审核人读全部」：evidence_request 的行不能直接读，只能经 evidence_review_log()。
drop policy if exists "connect_review_log: reviewers read" on public.connect_review_log;
create policy "connect_review_log: reviewers read" on public.connect_review_log
  for select to authenticated using (public.connect_is_reviewer() and target_kind <> 'evidence_request');
-- 再保险：restrictive 策略和别的策略同时成立才能读。重新运行 connect_0001 换回旧的读取策略时，这一条仍然有效。
drop policy if exists "connect_review_log: no evidence rows" on public.connect_review_log;
create policy "connect_review_log: no evidence rows" on public.connect_review_log
  as restrictive for select to anon, authenticated using (target_kind <> 'evidence_request');

-- 本文件第一版曾用一条 restrictive 策略挡住证据审核的计数行；已去掉（学生要读自己的次数）。在跑过第一版的库上删掉它。
drop policy if exists "connect_daily_counts: no evidence_review rows" on public.connect_daily_counts;

-- ───────── 撤回某个账号的全部 pending ─────────
-- pending → withdrawn，快照清空；返回撤回了几条。已有结论的（reviewed / not_confirmed）和已撤回的不动。
-- 内部函数（撤回全部、三个触发器共用），客户端不能直接调用。
create or replace function public.evidence_review_withdraw_pending_of(p_account uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  update public.evidence_review_requests
    set status = 'withdrawn', snapshot = null
    where account_id = p_account and status = 'pending';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.evidence_review_withdraw_pending_of(uuid) from public;
revoke all on function public.evidence_review_withdraw_pending_of(uuid) from anon;
revoke all on function public.evidence_review_withdraw_pending_of(uuid) from authenticated;

-- ───────── 学生：提交 ─────────
-- 检查顺序（= TS 的 submitRefusal）：not_signed_in → no_account → adults_only（账号不是 18_plus）→
-- invalid_input（evidence_id 不是 1–64 个字符或是空白；快照不是正好 5 个键的对象；title 不是 1–120 个字符或是空白；
-- kind 不在清单里；skills 不是字符串数组、去重后超过 20 项、某项不是 1–60 个字符或是空白；
-- url 不是 null 也不是合格的链接；description 不是 null 也不是字符串、空白按 null、超过 1000 个字符）→
-- contact_in_title → contact_in_description（connect_looks_like_contact）→
-- 这个账号已有一条指纹相同、状态为 reviewed 的申请：直接返回那一条（不新建、不计入当日次数）→
-- already_pending（这个账号这条 evidence_id 已有 pending，不论指纹；内容改过要先撤回再提交）→
-- limit_reached（今天的次数加一后超过上限；抛错时这次加一一起回滚）→ 写入。
-- 存下的快照是规范化之后的（skills 去重排序、空白 description 为 null）。返回 { id, fingerprint, status, submitted_at }。
create or replace function public.evidence_review_submit(p_evidence_id text, p_snapshot jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_band text;
  v_title text;
  v_kind text;
  v_skills text[];
  v_url text;
  v_description text;
  v_snapshot jsonb;
  v_fingerprint text;
  v_existing public.evidence_review_requests%rowtype;
  v_n integer;
  v_id uuid;
  v_submitted_at timestamptz;
begin
  if v_uid is null then
    raise exception 'evidence_review:not_signed_in';
  end if;
  -- 锁住调用者的账号行：同一账号的并发提交排队；年龄段在锁内读。
  select a.age_band into v_band from public.accounts a where a.id = v_uid for no key update;
  if not found then
    raise exception 'evidence_review:no_account';
  end if;
  if v_band is distinct from '18_plus' then
    raise exception 'evidence_review:adults_only';
  end if;

  if p_evidence_id is null or char_length(p_evidence_id) not between 1 and 64 or public.evidence_review_is_blank(p_evidence_id) then
    raise exception 'evidence_review:invalid_input';
  end if;
  if p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object'
     or (select array_agg(k order by k collate "C") from jsonb_object_keys(p_snapshot) as x (k))
        is distinct from array['description', 'kind', 'skills', 'title', 'url']::text[] then
    raise exception 'evidence_review:invalid_input';
  end if;
  -- title
  if jsonb_typeof(p_snapshot -> 'title') <> 'string' then
    raise exception 'evidence_review:invalid_input';
  end if;
  v_title := p_snapshot ->> 'title';
  if char_length(v_title) not between 1 and 120 or public.evidence_review_is_blank(v_title) then
    raise exception 'evidence_review:invalid_input';
  end if;
  -- kind
  if jsonb_typeof(p_snapshot -> 'kind') <> 'string' then
    raise exception 'evidence_review:invalid_input';
  end if;
  v_kind := p_snapshot ->> 'kind';
  if v_kind not in (
    'project', 'portfolio', 'certificate', 'competition_result', 'work_experience', 'volunteer_experience',
    'course', 'recommendation_letter', 'other'
  ) then
    raise exception 'evidence_review:invalid_input';
  end if;
  -- skills
  if jsonb_typeof(p_snapshot -> 'skills') <> 'array'
     or exists (select 1 from jsonb_array_elements(p_snapshot -> 'skills') as e (v) where jsonb_typeof(e.v) <> 'string') then
    raise exception 'evidence_review:invalid_input';
  end if;
  v_skills := array(
    select d.skill from (select distinct e.skill from jsonb_array_elements_text(p_snapshot -> 'skills') as e (skill)) d
    order by d.skill collate "C"
  );
  if cardinality(v_skills) > 20 then
    raise exception 'evidence_review:invalid_input';
  end if;
  if exists (
    select 1 from unnest(v_skills) as s (skill)
    where char_length(s.skill) not between 1 and 60
       or public.evidence_review_is_blank(s.skill)
  ) then
    raise exception 'evidence_review:invalid_input';
  end if;
  -- url
  if jsonb_typeof(p_snapshot -> 'url') = 'null' then
    v_url := null;
  elsif jsonb_typeof(p_snapshot -> 'url') = 'string' and public.evidence_review_url_ok(p_snapshot ->> 'url') then
    v_url := p_snapshot ->> 'url';
  else
    raise exception 'evidence_review:invalid_input';
  end if;
  -- description
  if jsonb_typeof(p_snapshot -> 'description') = 'null' then
    v_description := null;
  elsif jsonb_typeof(p_snapshot -> 'description') = 'string' then
    v_description := p_snapshot ->> 'description';
    if public.evidence_review_is_blank(v_description) then
      v_description := null;
    elsif char_length(v_description) > 1000 then
      raise exception 'evidence_review:invalid_input';
    end if;
  else
    raise exception 'evidence_review:invalid_input';
  end if;
  if public.connect_looks_like_contact(v_title) then
    raise exception 'evidence_review:contact_in_title';
  end if;
  if public.connect_looks_like_contact(v_description) then
    raise exception 'evidence_review:contact_in_description';
  end if;

  v_snapshot := jsonb_build_object(
    'title', v_title,
    'kind', v_kind,
    'skills', to_jsonb(v_skills),
    'url', v_url,
    'description', v_description
  );
  v_fingerprint := public.evidence_review_fingerprint(v_snapshot);

  select r.* into v_existing
    from public.evidence_review_requests r
    where r.account_id = v_uid and r.fingerprint = v_fingerprint and r.status = 'reviewed'
    order by r.decided_at desc, r.id
    limit 1;
  if found then
    return jsonb_build_object(
      'id', v_existing.id, 'fingerprint', v_existing.fingerprint, 'status', v_existing.status, 'submitted_at', v_existing.submitted_at
    );
  end if;

  if exists (
    select 1 from public.evidence_review_requests r
    where r.account_id = v_uid and r.evidence_id = p_evidence_id and r.status = 'pending'
  ) then
    raise exception 'evidence_review:already_pending';
  end if;

  insert into public.connect_daily_counts as c (account_id, day, kind, n)
  values (v_uid, v_today, 'evidence_review', 1)
  on conflict (account_id, day, kind) do update set n = c.n + 1
  returning c.n into v_n;
  if v_n is null or v_n > public.evidence_review_limit('requests_per_day') then
    raise exception 'evidence_review:limit_reached';
  end if;

  insert into public.evidence_review_requests (account_id, evidence_id, fingerprint, snapshot, status)
  values (v_uid, p_evidence_id, v_fingerprint, v_snapshot, 'pending')
  returning id, submitted_at into v_id, v_submitted_at;
  return jsonb_build_object('id', v_id, 'fingerprint', v_fingerprint, 'status', 'pending', 'submitted_at', v_submitted_at);
end;
$$;

revoke all on function public.evidence_review_submit(text, jsonb) from public;
revoke all on function public.evidence_review_submit(text, jsonb) from anon;
grant execute on function public.evidence_review_submit(text, jsonb) to authenticated;

-- ───────── 学生：撤回一条 ─────────
-- not_signed_in → not_found（没有这条、或不是自己的：不泄露别人的申请是否存在）→ bad_transition（不是 pending）。
create or replace function public.evidence_review_withdraw(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_status text;
begin
  if v_uid is null then
    raise exception 'evidence_review:not_signed_in';
  end if;
  select r.account_id, r.status into v_owner, v_status
    from public.evidence_review_requests r
    where r.id = p_request
    for update;
  if not found or v_owner is distinct from v_uid then
    raise exception 'evidence_review:not_found';
  end if;
  if v_status <> 'pending' then
    raise exception 'evidence_review:bad_transition';
  end if;
  update public.evidence_review_requests set status = 'withdrawn', snapshot = null where id = p_request;
end;
$$;

revoke all on function public.evidence_review_withdraw(uuid) from public;
revoke all on function public.evidence_review_withdraw(uuid) from anon;
grant execute on function public.evidence_review_withdraw(uuid) to authenticated;

-- ───────── 学生：撤回全部 ─────────
-- 和 Talent Board 分享无关，单独可用。返回撤回了几条。
create or replace function public.evidence_review_withdraw_all()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'evidence_review:not_signed_in';
  end if;
  if not exists (select 1 from public.accounts a where a.id = v_uid) then
    raise exception 'evidence_review:no_account';
  end if;
  return public.evidence_review_withdraw_pending_of(v_uid);
end;
$$;

revoke all on function public.evidence_review_withdraw_all() from public;
revoke all on function public.evidence_review_withdraw_all() from anon;
grant execute on function public.evidence_review_withdraw_all() to authenticated;

-- ───────── 学生：我的申请 ─────────
-- 自己的全部申请（含已撤回），新的在前。没有快照、没有备注、没有审核人。
create or replace function public.evidence_review_my_requests()
returns table (
  id uuid,
  evidence_id text,
  fingerprint text,
  status text,
  not_confirmed_reason text,
  submitted_at timestamptz,
  decided_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'evidence_review:not_signed_in';
  end if;
  if not exists (select 1 from public.accounts a where a.id = v_uid) then
    raise exception 'evidence_review:no_account';
  end if;
  return query
    select r.id, r.evidence_id, r.fingerprint, r.status, r.not_confirmed_reason, r.submitted_at, r.decided_at
    from public.evidence_review_requests r
    where r.account_id = v_uid
    order by r.submitted_at desc, r.id;
end;
$$;

revoke all on function public.evidence_review_my_requests() from public;
revoke all on function public.evidence_review_my_requests() from anon;
grant execute on function public.evidence_review_my_requests() to authenticated;

-- ───────── 审核人：队列 ─────────
-- 只含 pending、不含自己提交的、只含提交人现在仍是成年账号的（改成未成年时触发器已经撤回，这里再挡一次），
-- 按提交时间升序。没有账号 id、没有 evidence_id。
create or replace function public.evidence_review_queue()
returns table (id uuid, snapshot jsonb, submitted_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not public.connect_is_reviewer() then
    raise exception 'evidence_review:not_reviewer';
  end if;
  return query
    select r.id, r.snapshot, r.submitted_at
    from public.evidence_review_requests r
    join public.accounts a on a.id = r.account_id
    where r.status = 'pending'
      and r.account_id <> v_uid
      and a.age_band = '18_plus'
    order by r.submitted_at, r.id;
end;
$$;

revoke all on function public.evidence_review_queue() from public;
revoke all on function public.evidence_review_queue() from anon;
grant execute on function public.evidence_review_queue() to authenticated;

-- ───────── 审核人：决定 ─────────
-- 检查顺序（= TS 的 decideRefusal）：not_reviewer → not_found（没有这条；或提交人的账号已删除 / 不再是成年账号）→
-- own_record（自己提交的）→ bad_transition（不是 pending）→ stale（p_seen_submitted_at 为空或不等于这条的 submitted_at：
-- 必须原样传回读到的字符串，经过 JS Date 会丢微秒）→ invalid_input（决定不是 reviewed / not_confirmed）→
-- invalid_input（reviewed 带了原因）/ reason_required（not_confirmed 没有原因或不在固定清单里）→
-- invalid_input（备注去首尾空格后超过 1000 个字符）。备注可选（空白按没写）。
-- 决定后快照立即清空；审核人 id 和备注只写进审核记录。
create or replace function public.evidence_review_decide(
  p_request uuid,
  p_decision text,
  p_reason text,
  p_note text,
  p_seen_submitted_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_note text := nullif(btrim(p_note), '');
  v_owner uuid;
  v_status text;
  v_submitted_at timestamptz;
  v_band text;
begin
  if not public.connect_is_reviewer() then
    raise exception 'evidence_review:not_reviewer';
  end if;
  select r.account_id, r.status, r.submitted_at into v_owner, v_status, v_submitted_at
    from public.evidence_review_requests r
    where r.id = p_request
    for update;
  if not found then
    raise exception 'evidence_review:not_found';
  end if;
  if v_owner = v_uid then
    raise exception 'evidence_review:own_record';
  end if;
  select a.age_band into v_band from public.accounts a where a.id = v_owner;
  if v_owner is null or v_band is distinct from '18_plus' then
    raise exception 'evidence_review:not_found';
  end if;
  if v_status <> 'pending' then
    raise exception 'evidence_review:bad_transition';
  end if;
  if p_seen_submitted_at is null or p_seen_submitted_at <> v_submitted_at then
    raise exception 'evidence_review:stale';
  end if;
  if p_decision is null or p_decision not in ('reviewed', 'not_confirmed') then
    raise exception 'evidence_review:invalid_input';
  end if;
  if p_decision = 'reviewed' then
    if p_reason is not null then
      raise exception 'evidence_review:invalid_input';
    end if;
  elsif p_reason is null or p_reason not in ('link_unavailable', 'content_unavailable', 'content_mismatch') then
    raise exception 'evidence_review:reason_required';
  end if;
  if v_note is not null and char_length(v_note) > 1000 then
    raise exception 'evidence_review:invalid_input';
  end if;

  update public.evidence_review_requests
    set status = p_decision,
        not_confirmed_reason = case when p_decision = 'not_confirmed' then p_reason end,
        decided_at = now(),
        snapshot = null
    where id = p_request;
  insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note)
  values (v_uid, 'review_evidence', 'evidence_request', p_request::text, v_note);
end;
$$;

revoke all on function public.evidence_review_decide(uuid, text, text, text, timestamptz) from public;
revoke all on function public.evidence_review_decide(uuid, text, text, text, timestamptz) from anon;
grant execute on function public.evidence_review_decide(uuid, text, text, text, timestamptz) to authenticated;

-- ───────── 审核人：审核记录 ─────────
-- evidence_request 的审核记录，新的在前；不含读取者自己提交的申请的那些行（既是审核人又提交过证据的人，查不到是谁审了
-- 自己、写了什么备注）。决定和原因取自申请本身（一条申请只会被决定一次，之后状态不再变）。
create or replace function public.evidence_review_log()
returns table (
  id bigint,
  request_id uuid,
  decision text,
  reason text,
  note text,
  reviewer_id uuid,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not public.connect_is_reviewer() then
    raise exception 'evidence_review:not_reviewer';
  end if;
  return query
    select l.id, r.id, r.status, r.not_confirmed_reason, l.note, l.reviewer_id, l.created_at
    from public.connect_review_log l
    join public.evidence_review_requests r on r.id::text = l.target_id
    where l.target_kind = 'evidence_request'
      and l.action = 'review_evidence'
      and r.account_id is distinct from v_uid
    order by l.created_at desc, l.id desc;
end;
$$;

revoke all on function public.evidence_review_log() from public;
revoke all on function public.evidence_review_log() from anon;
grant execute on function public.evidence_review_log() to authenticated;

-- ───────── 触发器：删除账号 ─────────
-- on delete set null 只清账号 id；删除之前先把这个账号的 pending 改成 withdrawn、清空快照。
create or replace function public.evidence_review_accounts_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.evidence_review_withdraw_pending_of(old.id);
  return old;
end;
$$;

drop trigger if exists evidence_review_accounts_before_delete on public.accounts;
create trigger evidence_review_accounts_before_delete before delete on public.accounts
  for each row execute function public.evidence_review_accounts_before_delete();

revoke all on function public.evidence_review_accounts_before_delete() from public;
revoke all on function public.evidence_review_accounts_before_delete() from anon;
revoke all on function public.evidence_review_accounts_before_delete() from authenticated;

-- ───────── 触发器：改成未成年 ─────────
-- 契约只对 18_plus 开放：年龄段改成别的值时，待审核的申请撤回（快照清空），和 connect_accounts_minor_cleanup 同一时机。
create or replace function public.evidence_review_accounts_minor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.evidence_review_withdraw_pending_of(new.id);
  return null;
end;
$$;

drop trigger if exists evidence_review_accounts_minor on public.accounts;
create trigger evidence_review_accounts_minor after update of age_band on public.accounts
  for each row
  when (old.age_band is distinct from new.age_band and new.age_band is distinct from '18_plus')
  execute function public.evidence_review_accounts_minor();

revoke all on function public.evidence_review_accounts_minor() from public;
revoke all on function public.evidence_review_accounts_minor() from anon;
revoke all on function public.evidence_review_accounts_minor() from authenticated;

-- ───────── 触发器：停止分享 ─────────
-- 契约：学生停止分享（connect_stop_sharing / connect_delete_talent_settings）= 撤回全部。connect_0002 不改，触发器挂在
-- connect_talent_settings 的 update 上，只认学生自己的停止：
-- - 审核锁定状态没变（locked_by_review 前后相同）：审核人锁定卡片（connect_handle_report 维持名片举报，同时关掉分享）和
--   解锁（connect_unlock_talent，同时关着分享）都会改这一列，不算学生停止分享，不撤回；
-- - 写完后分享关着，并且
--   - 原来开着（connect_stop_sharing、保存时把分享关掉、年龄段改为未成年时 connect_accounts_minor_cleanup 关掉分享），或者
--   - 这一行被清空（connect_delete_talent_settings 写的样子：四个 share_* 都关、三个标签数组都是 '[]'、合作说明为空）：
--     不论原来开没开，清空设置一律撤回。分享本来就关着时保存一份同样全空的设置，和清空一样，也撤回。
-- 不撤回：分享本来就关着、又没清空时的保存或 connect_stop_sharing（没有停止任何东西）；connect_0002 末尾修正旧证据状态的
-- 那条 update（不改分享开关，也不会让一行变成全空）。已有结论的申请不动。年龄段改为未成年另有触发器，不靠这一条。
create or replace function public.evidence_review_talent_stopped()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.evidence_review_withdraw_pending_of(new.account_id);
  return null;
end;
$$;

drop trigger if exists evidence_review_talent_stopped on public.connect_talent_settings;
create trigger evidence_review_talent_stopped after update on public.connect_talent_settings
  for each row
  when (
    old.locked_by_review is not distinct from new.locked_by_review
    and not new.sharing_on
    and (
      old.sharing_on
      or (
        not new.share_skills and not new.share_interests and not new.share_evidence and not new.share_note
        and new.skills = '[]'::jsonb and new.interests = '[]'::jsonb and new.evidence = '[]'::jsonb
        and new.collaboration_note is null
      )
    )
  )
  execute function public.evidence_review_talent_stopped();

revoke all on function public.evidence_review_talent_stopped() from public;
revoke all on function public.evidence_review_talent_stopped() from anon;
revoke all on function public.evidence_review_talent_stopped() from authenticated;

-- 旧数据：已经不是成年账号、或账号已删除（account_id 为空）却还有 pending 的申请，这里一并撤回（重新运行时没有这样的行，
-- 什么都不改）。
update public.evidence_review_requests r
  set status = 'withdrawn', snapshot = null
  where r.status = 'pending'
    and (r.account_id is null
         or not exists (select 1 from public.accounts a where a.id = r.account_id and a.age_band = '18_plus'));
