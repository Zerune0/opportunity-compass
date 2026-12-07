-- Opportunity Compass · C6 主办方第 1 部分：团队、云端汇总（2026-12-05）
-- 规则见 CONTRACT.md「⑧ 上线版契约」的「主办方导入的名单」「后端」两节和 C6 任务书。
-- - 只对登录用户开放：anon 在任何 organizer_* 表和函数上都没有权限。每张表都开行级权限（RLS），策略都写 to authenticated。
-- - 主办方 = 账号的 roles 含 'organizer'、而且 age_band = '18_plus'（organizer_is_organizer()；角色由 admin 用服务端密钥设置）。
--   不再是主办方的人（角色被拿掉，或年龄段改成别的）：accounts 上的触发器 organizer_accounts_lost_organizer 立即
--   （organizer_drop_access）取消这个人所有汇总的分享、删除他的全部成员关系；他拥有的团队随之删除（走拥有者离开的同一条路：
--   队友分享进去的汇总回到各自主人手里，不再分享；邀请码作废）。他自己的汇总仍然保存、不分享（角色可能恢复；恢复后也不会
--   自动再分享）。他是成员的团队和离开时一样换一个邀请码：角色恢复后不能用原来的码再加入。
--   之后他只读得到自己存的汇总（策略「owner reads own」不要求主办方角色），读不到团队、成员、别人的汇总；函数拒绝
--   （not_organizer）——只有离开团队和删除自己的汇总两个函数不要求主办方角色（只要求登录、有账号），
--   任何人都能把自己的东西拿出来：页面给他列出自己的汇总，只能删除。
--   触发器关着时（恢复备份、以 session_replication_role = replica 跑的批量任务）降级不会清理：本文件末尾的补做会清理。
--   恢复备份、或者任何关着触发器的任务之后，要再运行一次本文件。
-- - 汇总（summary 列）只能是 OrganizerCloudSummary v1（organizer_summary_guard 逐项检查：键集合完全一致、格子键只能是
--   固定清单里的、每个计数只能是三种分档形状之一、每个数字按文字比对写法、整份不超过 32768 字节），
--   学生的行、姓名、备注、确切的小数目在汇总里都没有地方放。少于 10 名学生的名单不保存（list_too_small）。
-- - 汇总的标题（title）只有主人自己读得到（2026-12-07 用户决定）：客户端对 organizer_summaries 只有不含 title 的
--   列级读权限（id、owner_id、team_id、summary、created_at），主人通过 organizer_my_summary_titles() 取自己的标题；
--   队友看到的是页面用固定字段（评估日期、名单学生数）生成的标签，不是标题。
--   团队名（name）仍是主办方自己打的自由文字，队友读得到。数据库没法阻止有人在那里打学生的名字
--   （页面提醒不要这样做）；数据库只拒绝看不见或显示成空白的字符、连着超过 3 个的组合符号，并要求至少有 2 个字母或数字
--   （organizer_text_problem）。挡不住的：别的文字里长得一样的字母、文字区块里还没分配的码点、很宽的字形（详见那个函数）。
-- - 汇总存下之后不能修改，只能分享 / 取消分享或删除：organizer_summaries 的触发器只在 insert 时跑检查；update 只能改
--   team_id，改别的列（summary、title、owner_id、created_at、id）一律拒绝（invalid_input）。这样以后的迁移收紧检查
--   （例如加一个键）时，旧的行照样能取消分享、离开、移除、删团队、删账号。以后的迁移要改写已经存下的汇总，得先换掉这个触发器函数。
-- - 所有写入都走 security definer 函数：函数以所有者身份运行、不受 RLS 限制，所以每个函数都自己用 auth.uid() 判断调用者，
--   从不相信参数里传来的身份；客户端对任何表都没有写权限。
-- - 被拒绝时抛出 'organizer:<代码>'（只有这一串）。代码清单与 lib/organizer-cloud/rules.ts 的 ORGANIZER_ERROR_CODES 一致：
--   not_signed_in, no_account, not_organizer, invalid_input, not_summary, list_too_small, limit_reached, not_found,
--   not_member, not_owner, team_full, already_member, owner_cannot_leave, bad_period, period_not_closed。
-- - 不泄露存在性：调用者看不到的团队 id、汇总 id 和不存在的一样处理（同一个代码）；错的邀请码只得到 not_found，
--   不说明团队是否存在、是否满员。
-- - 队友之间能读到的只有：团队名、成员的账号 id、角色和加入时间，以及分享给这个团队的汇总（不含标题）。
--   读不到队友的账号行（accounts 只有本人能读），也读不到邀请码（只有拥有者通过函数拿到）。
--   队友彼此看得到账号 id：装了 Connect 时，一个账号 id 可以对上一份已认证的发布者资料（那些资料本来就对所有登录用户公开）。
--   团队是给拥有者邀请的人用的。
-- - 上限只在 organizer_limit() 一处定义：每个账号最多 50 份汇总、最多属于 5 个团队（自己建的和加入的都算）、每个团队最多 20 人。
--   上限是同时存在的数量（删掉一份汇总就能再存一份）；计数前先锁住调用者的账号行，同一账号的并发调用不会一起越过上限。
-- - 离开或被移除时，这个人分享给该团队的汇总立即取消分享（team_id 置空），访问立即停止。
--   成员离开或被移除时都自动换一个邀请码：这个人手里的旧码失效，不能用它重新加入（拥有者再把新码给要加入的人）。
-- - 拥有者不能离开团队（owner_cannot_leave），要么删除团队；拥有者的账号被删除、或拥有者不再是主办方时（成员行随之删除）
--   团队一并删除，不留下没人能管理的团队。团队删除时成员和邀请码一起删除，分享给它的汇总留给各自的主人（team_id 置空）。
-- - 加锁顺序（所有函数一致，避免死锁）：调用者的账号行 → 团队行 → 成员行 → 邀请码行 → 汇总行。
--   账号行和团队行都被别的表的外键引用，锁它们一律用 for no key update（不改主键）：插入成员 / 汇总时外键检查只对它们加
--   for key share，二者不冲突。只有删除团队对团队行用 for update（反正要删）。离开 / 移除时先删成员行再改汇总，
--   和删除账号时的级联顺序（账号 → 成员 → 汇总）一致。不再是主办方时：账号行（update 本身已经锁住）→ 他所在的团队行
--   （按 id 排序）→ 成员行 → 汇总行。
--   角色在函数开头（organizer_caller）查过一次；锁账号行的函数（建团队、加入、保存汇总）在拿到锁之后再查一次：在 READ COMMITTED
--   下，开头的检查和加锁之间降级可能已经提交（降级的 update 和清理在同一个事务里，拿到账号行的锁时它已经提交，下一条语句看得到）。
--   不锁账号行的函数（分享、换码、移除、删团队）锁的是团队行，降级的清理也要先锁同一些团队行：两者排队，后到的一方看得到
--   先到的结果（分享在先 → 清理随后把它取消分享；清理在先 → 分享时已经不是成员，not_member）。
--   这些并发只能在多个连接下出现，PGlite 只有一个连接，测试只能比对源码（migration.test.ts）。
-- 在主导的 0001–0003 之后运行（在 Connect 的迁移之后也可以；不引用 connect_* 的任何东西）；可以重复运行。

-- ───────── 上限（唯一来源）─────────
create or replace function public.organizer_limit(p_name text) returns integer language sql immutable set search_path = '' as $$
  select case p_name
    when 'summaries_per_account' then 50
    when 'teams_per_account' then 5
    when 'members_per_team' then 20
  end
$$;

revoke all on function public.organizer_limit(text) from public;
revoke all on function public.organizer_limit(text) from anon;
grant execute on function public.organizer_limit(text) to authenticated;

-- ───────── 主办方 ─────────
-- 调用者是主办方：账号有 organizer 角色、而且是成年账号。策略里会调用，所以登录用户可以执行（只能查到自己）。
create or replace function public.organizer_is_organizer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.accounts a
    where a.id = auth.uid() and 'organizer' = any (a.roles) and a.age_band = '18_plus'
  )
$$;

revoke all on function public.organizer_is_organizer() from public;
revoke all on function public.organizer_is_organizer() from anon;
grant execute on function public.organizer_is_organizer() to authenticated;

-- 前两道检查：未登录（not_signed_in）→ 没有账号（no_account）。返回调用者的账号 id。
-- 离开团队、删除自己的汇总只做这两道（不再是主办方的人也能把自己的东西拿出来）；其余函数用下面的 organizer_caller()。
-- 只在函数内部用，客户端不能执行。
create or replace function public.organizer_account_caller()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'organizer:not_signed_in';
  end if;
  if not exists (select 1 from public.accounts a where a.id = v_uid) then
    raise exception 'organizer:no_account';
  end if;
  return v_uid;
end;
$$;

revoke all on function public.organizer_account_caller() from public;
revoke all on function public.organizer_account_caller() from anon;
revoke all on function public.organizer_account_caller() from authenticated;

-- 其余客户端函数开头的三道检查：未登录（not_signed_in）→ 没有账号（no_account）→ 不是主办方（not_organizer）。
-- 返回调用者的账号 id。只在函数内部用，客户端不能执行。
create or replace function public.organizer_caller()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_account_caller();
begin
  if not public.organizer_is_organizer() then
    raise exception 'organizer:not_organizer';
  end if;
  return v_uid;
end;
$$;

revoke all on function public.organizer_caller() from public;
revoke all on function public.organizer_caller() from anon;
revoke all on function public.organizer_caller() from authenticated;

-- ───────── 名称和标题的文字 ─────────
-- 团队名和汇总标题是主办方自己打的自由文字（团队名队友读得到；标题只有主人读得到）。规则与 lib/organizer-cloud/rules.ts 的 titleProblem /
-- teamNameProblem 相同，不随 locale 变（码点范围都明确写出；migration.test.ts 比对两边的范围，*.db.test.ts 逐个边界比对结果）：
-- 1. null → missing；去首尾空格（只去 U+0020，btrim 的默认）后的码点数 < p_min → too_short，> p_max → too_long；
-- 2. 含有看不见、或者显示成空白的字符 → bad_characters：Unicode 17 的 Cc、Cf（零宽字符、双向控制符、BOM 等）、Zl、Zp，
--    U+0020 以外的 Zs（不换行空格、全角空格等），所有已分配的 Default_Ignorable_Code_Point（组合字形连接符 U+034F、
--    谚文填充符 U+115F U+1160 U+3164 U+FFA0、高棉文固有元音 U+17B4–U+17B5、蒙古文自由变体选择符 U+180B–U+180F、
--    变体选择符 U+FE00–U+FE0F U+E0100–U+E01EF 等），以及盲文空白 U+2800、音乐符号空符头 U+1D159。
--    第一个正则就是这些码点，一个不多一个不少；
-- 3. 组合附加符号连着超过 3 个 → bad_characters（第二个正则；堆叠的「Zalgo」乱码）。组合附加符号是通用的五个组合符号区
--    U+0300–U+036F U+1AB0–U+1AFF U+1DC0–U+1DFF U+20D0–U+20FF U+FE20–U+FE2F，加上西里尔文 U+0483–U+0489、
--    希伯来文的点和吟诵符号 U+0591–U+05BD U+05BF U+05C1–U+05C2 U+05C4–U+05C5 U+05C7、阿拉伯文的元音符号和小字母
--    U+0610–U+061A U+064B–U+065F U+0670 U+06D6–U+06DC U+06DF–U+06E4 U+06E7–U+06E8 U+06EA–U+06ED
--    （这三种文字的这些符号是可写可不写的标注；印度系等文字的元音符号是音节必需的部分，不在其中）；
-- 4. 「字母或数字」少于 2 个 → bad_characters。这里的「字母或数字」是按块近似（不逐字查 Unicode 类别，那要几百段）：
--    ASCII 的 0-9 A-Z a-z，加上 U+00C0 起的字符，但不算上面第 2、3 条的字符、× ÷、
--    标点和符号 U+2000–U+2BFF、补充标点 U+2E00–U+2E7F、中日韩标点 U+3000–U+3004 U+3008–U+3020 U+3030 U+303D–U+303F、
--    代理区和私用区 U+D800–U+F8FF、变体选择符和竖排 / 小写标点 U+FE00–U+FE6F、全角标点和符号 U+FF01–U+FF0F U+FF1A–U+FF20
--    U+FF3B–U+FF40 U+FF5B–U+FF65 U+FFE0–U+FFFF、表情和符号 U+1F000–U+1FBFF、标签和变体选择符补充 U+E0000–U+E0FFF、
--    补充私用区 U+F0000–U+10FFFF。第三个正则就是「不是字母或数字」。它拦住只有空白、标点、符号、表情或组合符号的名字。
-- 挡不住的（照实写下）：别的文字里长得一样的字母（西里尔文的 а 冒充拉丁文的 a）；文字区块里还没分配的码点（例如 U+0378，
-- 算作字母，通常显示成方框）；很宽的字形（例如 U+FDFD，80 个可以很宽）；印度系等文字的元音符号和零散的符号（算作字母）；
-- 以及在名字里打学生的名字（见文件头）。
-- 合法时返回 null。只在函数内部用，客户端不能执行。
create or replace function public.organizer_text_problem(p_text text, p_min integer, p_max integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_text is null then 'missing'
    when char_length(btrim(p_text)) < p_min then 'too_short'
    when char_length(btrim(p_text)) > p_max then 'too_long'
    when p_text ~ '[\u0000-\u001F\u007F-\u00A0\u00AD\u034F\u0600-\u0605\u061C\u06DD\u070F\u0890-\u0891\u08E2\u115F-\u1160\u1680\u17B4-\u17B5\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u2064\u2066-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF9-\uFFFB\U000110BD\U000110CD\U00013430-\U0001343F\U0001BCA0-\U0001BCA3\U0001D159\U0001D173-\U0001D17A\U000E0001\U000E0020-\U000E007F\U000E0100-\U000E01EF]'
      then 'bad_characters'
    when p_text ~ '[\u0300-\u036F\u0483-\u0489\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7-\u06E8\u06EA-\u06ED\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]{4}'
      then 'bad_characters'
    when char_length(regexp_replace(p_text, '[^0-9A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u0482\u048A-\u0590\u05BE\u05C0\u05C3\u05C6\u05C8-\u05FF\u0606-\u060F\u061B\u061D-\u064A\u0660-\u066F\u0671-\u06D5\u06DE\u06E5-\u06E6\u06E9\u06EE-\u070E\u0710-\u088F\u0892-\u08E1\u08E3-\u115E\u1161-\u167F\u1681-\u17B3\u17B6-\u180A\u1810-\u1AAF\u1B00-\u1DBF\u1E00-\u1FFF\u2C00-\u2DFF\u2E80-\u2FFF\u3005-\u3007\u3021-\u302F\u3031-\u303C\u3040-\u3163\u3165-\uD7FF\uF900-\uFDFF\uFE70-\uFEFE\uFF00\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A\uFF66-\uFF9F\uFFA1-\uFFDF\U00010000-\U000110BC\U000110BE-\U000110CC\U000110CE-\U0001342F\U00013440-\U0001BC9F\U0001BCA4-\U0001D158\U0001D15A-\U0001D172\U0001D17B-\U0001EFFF\U0001FC00-\U000DFFFF\U000E1000-\U000EFFFF]', '', 'g')) < 2
      then 'bad_characters'
  end
$$;

revoke all on function public.organizer_text_problem(text, integer, integer) from public;
revoke all on function public.organizer_text_problem(text, integer, integer) from anon;
revoke all on function public.organizer_text_problem(text, integer, integer) from authenticated;

-- ───────── 团队、成员、邀请码 ─────────
create table if not exists public.organizer_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  created_at timestamptz not null default now()
);

create table if not exists public.organizer_team_members (
  team_id uuid not null references public.organizer_teams (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, account_id)
);

-- 每个团队正好一个拥有者：这里保证最多一个；建团队时同时写入拥有者，拥有者的成员行消失时团队一并删除（见下面的触发器）。
create unique index if not exists organizer_team_members_one_owner on public.organizer_team_members (team_id) where role = 'owner';
create index if not exists organizer_team_members_account on public.organizer_team_members (account_id);

-- 邀请码：随机 uuid。客户端没有任何权限，只有函数读写（拥有者用 organizer_team_code 取，加入时用 organizer_join_team 对）。
create table if not exists public.organizer_team_codes (
  team_id uuid primary key references public.organizer_teams (id) on delete cascade,
  code uuid not null unique default gen_random_uuid()
);

-- 调用者是不是这个团队的成员（策略里会调用，只能查到自己）。
create or replace function public.organizer_is_member(p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organizer_team_members m
    where m.team_id = p_team and m.account_id = auth.uid()
  )
$$;

revoke all on function public.organizer_is_member(uuid) from public;
revoke all on function public.organizer_is_member(uuid) from anon;
grant execute on function public.organizer_is_member(uuid) to authenticated;

-- 拥有者的成员行被删除（只会因为拥有者的账号被删除，或 admin 直接删除）→ 团队一并删除。
-- 删除团队本身时级联删除成员行也会触发这里，那时团队行已经删掉，这里什么都不做。
create or replace function public.organizer_team_members_owner_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' then
    delete from public.organizer_teams where id = old.team_id;
  end if;
  return null;
end;
$$;

drop trigger if exists organizer_team_members_owner_gone on public.organizer_team_members;
create trigger organizer_team_members_owner_gone after delete on public.organizer_team_members
  for each row execute function public.organizer_team_members_owner_gone();

revoke all on function public.organizer_team_members_owner_gone() from public;
revoke all on function public.organizer_team_members_owner_gone() from anon;
revoke all on function public.organizer_team_members_owner_gone() from authenticated;

alter table public.organizer_teams enable row level security;
alter table public.organizer_team_members enable row level security;
alter table public.organizer_team_codes enable row level security;

drop policy if exists "organizer_teams: members read" on public.organizer_teams;
create policy "organizer_teams: members read" on public.organizer_teams
  for select to authenticated using (public.organizer_is_organizer() and public.organizer_is_member(id));
drop policy if exists "organizer_team_members: members of the same team read" on public.organizer_team_members;
create policy "organizer_team_members: members of the same team read" on public.organizer_team_members
  for select to authenticated using (public.organizer_is_organizer() and public.organizer_is_member(team_id));
-- organizer_team_codes：没有任何策略。

-- 只读；建团队、加入、离开、移除、删除都走下面的函数。邀请码表连读都不行。
revoke all on public.organizer_teams, public.organizer_team_members, public.organizer_team_codes from anon, authenticated;
grant select on public.organizer_teams, public.organizer_team_members to authenticated;

-- ───────── 云端汇总 ─────────
-- 一份 OrganizerCloudSummary v1（lib/organizer-cloud/summary.ts）。不合法 → not_summary；名单少于 10 名学生 → list_too_small。
-- 检查（与 summaryProblem 相同）：
-- - 整份 JSON 的文字（jsonb 输出的写法：冒号和逗号后面各有一个空格）不超过 32768 字节（ORGANIZER_SUMMARY_MAX_SIZE；
--   一份真实的汇总约 11 KB，名单和格子都取最大值也只有约 14 KB）。先查这一条，超大的输入不用逐项看。
-- - 每个数字都按文字比对（jsonb_typeof = 'number'，而且 `#>> '{}'` 正好是那几个数字）：jsonb 的 = 不看写法
--   （10.0 = 10、10.000…0 = 10），而存下来的是原来的写法，所以不能用 = 比对数字。
-- - 顶层键正好是 schema_version、kind、evaluation_date、band_width、list、cells；schema_version 写作 1；
--   kind = 'imported_barrier_summary'；band_width 写作 10；evaluation_date 是存在的日期 YYYY-MM-DD（与 lib/eligibility/dates
--   的 parseISODate 相同：月 1–12、日不超过当月天数，闰年按公历；不允许前后空格）。
-- - list 的键正好是 students、opportunities、pairs，都是不带小数点、不带指数的整数：students ≤ 10,000，
--   opportunities ≤ 1,000，pairs 正好等于 students × opportunities（因此 ≤ 10,000,000）。导入页最多 2,000 名学生
--   （lib/organizer-import 的 MAX_STUDENT_ROWS），机会是目录里挑的（现在 41 个）加上主办方自己的一个项目，都远在上限之内。
-- - cells 是对象的数组，长度正好是清单的长度（121，最多 400）；每个对象的键正好是 key、band；key 是下面固定清单里的一个、
--   不重复（所以每个键正好出现一次，与 isOrganizerCloudSummary 相同）；band 正好是
--   {kind:'zero'}、{kind:'fewer_than', limit:10}、{kind:'range', low, high}（low 是 10 的倍数、10 ≤ low ≤ 10,000,000
--   （= pairs 的上限，任何格子都不超过对数）、high = low + 9）三者之一。
-- - 以上都合法之后才看 list.students < 10 → list_too_small。
-- 格子键清单必须和 lib/organizer-cloud/summary-keys.ts 的 ORGANIZER_SUMMARY_KEYS 完全一致（同样的顺序，一行一个；
-- migration.test.ts 比对）。已经存进云端的汇总靠这些键读回，已有的键不能改名或删除；加键要另写迁移更新这个函数。
create or replace function public.organizer_summary_guard(p_summary jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  summary_keys constant text[] := array[
    -- summary-keys:begin
    'barrier.cost.affected_pairs',
    'barrier.cost.not_removable',
    'barrier.cost.reason.deadline_passed',
    'barrier.cost.reason.eligibility_unknown',
    'barrier.cost.reason.information_missing',
    'barrier.cost.reason.no_measure',
    'barrier.cost.reason.not_eligible',
    'barrier.cost.reason.other_opportunity_only',
    'barrier.cost.reason.partial_match',
    'barrier.cost.reason.pending_only',
    'barrier.cost.removable_by_approved_measure',
    'barrier.device.affected_pairs',
    'barrier.device.not_removable',
    'barrier.device.reason.deadline_passed',
    'barrier.device.reason.eligibility_unknown',
    'barrier.device.reason.information_missing',
    'barrier.device.reason.no_measure',
    'barrier.device.reason.not_eligible',
    'barrier.device.reason.other_opportunity_only',
    'barrier.device.reason.partial_match',
    'barrier.device.reason.pending_only',
    'barrier.device.removable_by_approved_measure',
    'barrier.other.affected_pairs',
    'barrier.other.not_removable',
    'barrier.other.reason.deadline_passed',
    'barrier.other.reason.eligibility_unknown',
    'barrier.other.reason.information_missing',
    'barrier.other.reason.no_measure',
    'barrier.other.reason.not_eligible',
    'barrier.other.reason.other_opportunity_only',
    'barrier.other.reason.partial_match',
    'barrier.other.reason.pending_only',
    'barrier.other.removable_by_approved_measure',
    'barrier.time.affected_pairs',
    'barrier.time.not_removable',
    'barrier.time.reason.deadline_passed',
    'barrier.time.reason.eligibility_unknown',
    'barrier.time.reason.information_missing',
    'barrier.time.reason.no_measure',
    'barrier.time.reason.not_eligible',
    'barrier.time.reason.other_opportunity_only',
    'barrier.time.reason.partial_match',
    'barrier.time.reason.pending_only',
    'barrier.time.removable_by_approved_measure',
    'barrier.transport.affected_pairs',
    'barrier.transport.not_removable',
    'barrier.transport.reason.deadline_passed',
    'barrier.transport.reason.eligibility_unknown',
    'barrier.transport.reason.information_missing',
    'barrier.transport.reason.no_measure',
    'barrier.transport.reason.not_eligible',
    'barrier.transport.reason.other_opportunity_only',
    'barrier.transport.reason.partial_match',
    'barrier.transport.reason.pending_only',
    'barrier.transport.removable_by_approved_measure',
    'eligibility.eligible.could_become_reachable',
    'eligibility.eligible.not_removable',
    'eligibility.eligible.pairs',
    'eligibility.eligible.with_unresolved_barrier',
    'eligibility.not_eligible.could_become_reachable',
    'eligibility.not_eligible.not_removable',
    'eligibility.not_eligible.pairs',
    'eligibility.not_eligible.with_unresolved_barrier',
    'eligibility.unknown.could_become_reachable',
    'eligibility.unknown.not_removable',
    'eligibility.unknown.pairs',
    'eligibility.unknown.with_unresolved_barrier',
    'eligibility_detail.age.not_eligible_pairs',
    'eligibility_detail.age.unknown_pairs',
    'eligibility_detail.citizenship.not_eligible_pairs',
    'eligibility_detail.citizenship.unknown_pairs',
    'eligibility_detail.grade.not_eligible_pairs',
    'eligibility_detail.grade.unknown_pairs',
    'eligibility_detail.manual.not_eligible_pairs',
    'eligibility_detail.manual.unknown_pairs',
    'eligibility_detail.other.not_eligible_pairs',
    'eligibility_detail.other.unknown_pairs',
    'eligibility_detail.portfolio.not_eligible_pairs',
    'eligibility_detail.portfolio.unknown_pairs',
    'eligibility_detail.prerequisite_skill.not_eligible_pairs',
    'eligibility_detail.prerequisite_skill.unknown_pairs',
    'eligibility_detail.region.not_eligible_pairs',
    'eligibility_detail.region.unknown_pairs',
    'eligibility_detail.status.not_eligible_pairs',
    'eligibility_detail.status.unknown_pairs',
    'materials.none.eligible_pairs',
    'materials.none.pairs',
    'materials.one_or_two.eligible_pairs',
    'materials.one_or_two.pairs',
    'materials.three_or_more.eligible_pairs',
    'materials.three_or_more.pairs',
    'participation.hybrid.devices_not_recorded',
    'participation.hybrid.home_internet_not_listed',
    'participation.hybrid.pairs',
    'participation.hybrid.transport_limited_or_none',
    'participation.hybrid.transport_not_recorded',
    'participation.in_person.pairs',
    'participation.in_person.transport_limited_or_none',
    'participation.in_person.transport_not_recorded',
    'participation.online.devices_not_recorded',
    'participation.online.home_internet_not_listed',
    'participation.online.pairs',
    'participation.unknown.pairs',
    'summary.could_become_reachable',
    'summary.reachability_unknown',
    'summary.reachability_unknown_by_category.eligibility_unknown',
    'summary.reachability_unknown_by_category.evaluation_date',
    'summary.reachability_unknown_by_category.opportunity_listing',
    'summary.reachability_unknown_by_category.other',
    'summary.reachability_unknown_by_category.student_profile',
    'summary.reachable_now',
    'summary.with_barrier_resolved_by_existing_support',
    'summary.with_unresolved_barrier',
    'team_requirement.not_recorded.eligible_pairs',
    'team_requirement.not_recorded.pairs',
    'team_requirement.not_required.eligible_pairs',
    'team_requirement.not_required.pairs',
    'team_requirement.required.eligible_pairs',
    'team_requirement.required.pairs',
    'team_requirement.unclear.eligible_pairs',
    'team_requirement.unclear.pairs'
    -- summary-keys:end
  ];
  s jsonb := p_summary;
  v_list jsonb;
  v_cell jsonb;
  v_band jsonb;
  v_band_keys text[];
  v_key text;
  v_seen text[] := array[]::text[];
  v_date text;
  v_year integer;
  v_month integer;
  v_day integer;
  v_low integer;
  n jsonb;
begin
  -- 大小：先于一切（null 在下一步拒绝）。
  if octet_length(s::text) > 32768 then
    raise exception 'organizer:not_summary';
  end if;
  -- 顶层：先确认是对象，再取键（对非对象调用 jsonb_object_keys 会报内部错误）。
  if jsonb_typeof(s) is distinct from 'object' then
    raise exception 'organizer:not_summary';
  end if;
  if (select array_agg(key order by key collate "C") from jsonb_object_keys(s) as key)
       is distinct from array['band_width', 'cells', 'evaluation_date', 'kind', 'list', 'schema_version']
     or jsonb_typeof(s -> 'schema_version') is distinct from 'number' or (s ->> 'schema_version') is distinct from '1'
     or s -> 'kind' is distinct from '"imported_barrier_summary"'::jsonb
     or jsonb_typeof(s -> 'band_width') is distinct from 'number' or (s ->> 'band_width') is distinct from '10'
     or jsonb_typeof(s -> 'evaluation_date') is distinct from 'string'
     or jsonb_typeof(s -> 'list') is distinct from 'object'
     or jsonb_typeof(s -> 'cells') is distinct from 'array' then
    raise exception 'organizer:not_summary';
  end if;

  -- evaluation_date：YYYY-MM-DD，而且是存在的日期。
  v_date := s ->> 'evaluation_date';
  if v_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'organizer:not_summary';
  end if;
  v_year := substr(v_date, 1, 4)::integer;
  v_month := substr(v_date, 6, 2)::integer;
  v_day := substr(v_date, 9, 2)::integer;
  if v_month < 1 or v_month > 12 or v_day < 1 or v_day > (
       case
         when v_month = 2 then case when (v_year % 4 = 0 and v_year % 100 <> 0) or v_year % 400 = 0 then 29 else 28 end
         when v_month in (4, 6, 9, 11) then 30
         else 31
       end
     ) then
    raise exception 'organizer:not_summary';
  end if;

  -- list：名单本身的大小，照实。
  v_list := s -> 'list';
  if (select array_agg(key order by key collate "C") from jsonb_object_keys(v_list) as key)
       is distinct from array['opportunities', 'pairs', 'students'] then
    raise exception 'organizer:not_summary';
  end if;
  for n in select value from jsonb_each(v_list) loop
    if jsonb_typeof(n) is distinct from 'number' or (n #>> '{}') !~ '^[0-9]{1,8}$' then
      raise exception 'organizer:not_summary';
    end if;
  end loop;
  if (v_list ->> 'students')::integer > 10000
     or (v_list ->> 'opportunities')::integer > 1000
     or (v_list ->> 'pairs')::bigint <> (v_list ->> 'students')::bigint * (v_list ->> 'opportunities')::bigint then
    raise exception 'organizer:not_summary';
  end if;

  -- cells：每个计数一格，都是分档。长度正好是清单的长度（因此最多 400）、键不重复 = 清单里的每个键正好出现一次。
  if jsonb_array_length(s -> 'cells') <> cardinality(summary_keys) or cardinality(summary_keys) > 400 then
    raise exception 'organizer:not_summary';
  end if;
  for v_cell in select value from jsonb_array_elements(s -> 'cells') loop
    if jsonb_typeof(v_cell) is distinct from 'object' then
      raise exception 'organizer:not_summary';
    end if;
    if (select array_agg(key order by key collate "C") from jsonb_object_keys(v_cell) as key) is distinct from array['band', 'key']
       or jsonb_typeof(v_cell -> 'key') is distinct from 'string'
       or jsonb_typeof(v_cell -> 'band') is distinct from 'object' then
      raise exception 'organizer:not_summary';
    end if;
    v_key := v_cell ->> 'key';
    if not (v_key = any (summary_keys)) or v_key = any (v_seen) then
      raise exception 'organizer:not_summary';
    end if;
    v_seen := v_seen || v_key;

    v_band := v_cell -> 'band';
    v_band_keys := (select array_agg(key order by key collate "C") from jsonb_object_keys(v_band) as key);
    if v_band_keys = array['kind'] and v_band -> 'kind' = '"zero"'::jsonb then
      continue;
    end if;
    if v_band_keys = array['kind', 'limit'] and v_band -> 'kind' = '"fewer_than"'::jsonb
       and jsonb_typeof(v_band -> 'limit') = 'number' and (v_band ->> 'limit') = '10' then
      continue;
    end if;
    if v_band_keys = array['high', 'kind', 'low'] and v_band -> 'kind' = '"range"'::jsonb
       and jsonb_typeof(v_band -> 'low') = 'number' and (v_band ->> 'low') ~ '^[0-9]{2,8}$'
       and jsonb_typeof(v_band -> 'high') = 'number' and (v_band ->> 'high') ~ '^[0-9]{2,8}$' then
      v_low := (v_band ->> 'low')::integer;
      if v_low >= 10 and v_low <= 10000000 and v_low % 10 = 0 and (v_band ->> 'high')::integer = v_low + 9 then
        continue;
      end if;
    end if;
    raise exception 'organizer:not_summary';
  end loop;

  if (v_list ->> 'students')::integer < 10 then
    raise exception 'organizer:list_too_small';
  end if;
end;
$$;

revoke all on function public.organizer_summary_guard(jsonb) from public;
revoke all on function public.organizer_summary_guard(jsonb) from anon;
revoke all on function public.organizer_summary_guard(jsonb) from authenticated;

create table if not exists public.organizer_summaries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.accounts (id) on delete cascade,
  team_id uuid references public.organizer_teams (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  summary jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists organizer_summaries_owner on public.organizer_summaries (owner_id);
create index if not exists organizer_summaries_team on public.organizer_summaries (team_id);

-- 不管谁写（包括服务端密钥的直接写入）：
-- - insert：汇总要通过检查；创建时间由数据库填。
-- - update：只能改 team_id（分享 / 取消分享；离开、移除、删团队、删账号、不再是主办方时置空）。改 id、owner_id、title、
--   summary（按文字比，10 改写成 10.0 也算改）、created_at → invalid_input。update 时不再跑汇总检查：
--   以后的迁移收紧检查（例如加一个键）时，旧的行照样能取消分享、被级联置空。
--   以后的迁移要改写已经存下的汇总，得先换掉这个触发器函数。
create or replace function public.organizer_summaries_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.organizer_summary_guard(new.summary);
    new.created_at := now();
    return new;
  end if;
  if new.id is distinct from old.id
     or new.owner_id is distinct from old.owner_id
     or new.title is distinct from old.title
     or new.summary::text is distinct from old.summary::text
     or new.created_at is distinct from old.created_at then
    raise exception 'organizer:invalid_input';
  end if;
  return new;
end;
$$;

drop trigger if exists organizer_summaries_guard on public.organizer_summaries;
create trigger organizer_summaries_guard before insert or update on public.organizer_summaries
  for each row execute function public.organizer_summaries_guard();

revoke all on function public.organizer_summaries_guard() from public;
revoke all on function public.organizer_summaries_guard() from anon;
revoke all on function public.organizer_summaries_guard() from authenticated;

alter table public.organizer_summaries enable row level security;

-- 自己存的汇总，自己总能读到（不要求主办方角色）：不再是主办方的人也能列出自己的汇总、逐个删除。
-- 这时它们都没有分享（失去主办方身份时已经全部取消分享）；保存、分享、团队都仍然要求主办方。
drop policy if exists "organizer_summaries: owner reads own" on public.organizer_summaries;
create policy "organizer_summaries: owner reads own" on public.organizer_summaries
  for select to authenticated using (owner_id = auth.uid());
-- 团队成员读分享给团队的汇总；同时要求汇总的主人仍是这个团队的成员（函数在离开 / 移除时已经取消分享，这里多一道保险）。
drop policy if exists "organizer_summaries: team members read shared" on public.organizer_summaries;
create policy "organizer_summaries: team members read shared" on public.organizer_summaries
  for select to authenticated using (
    public.organizer_is_organizer()
    and team_id is not null
    and public.organizer_is_member(team_id)
    and exists (
      select 1 from public.organizer_team_members m
      where m.team_id = organizer_summaries.team_id and m.account_id = organizer_summaries.owner_id
    )
  );

-- 列级读权限：没有 title（标题只有主人读得到，走下面的 organizer_my_summary_titles）。revoke all 也收回以前的列级权限，
-- 重复运行结果相同。
revoke all on public.organizer_summaries from anon, authenticated;
grant select (id, owner_id, team_id, summary, created_at) on public.organizer_summaries to authenticated;

-- 调用者自己存的汇总的标题（id、title）。只要求登录、有账号（organizer_account_caller）：不再是主办方的人也能看到
-- 自己旧汇总的标题再删除。只返回 owner_id = 调用者的行，别人的标题（包括分享给同一团队的）一概不返回。
create or replace function public.organizer_my_summary_titles()
returns table (id uuid, title text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := public.organizer_account_caller();
begin
  return query
    select s.id, s.title from public.organizer_summaries s where s.owner_id = v_uid order by s.created_at desc, s.id;
end;
$$;

revoke all on function public.organizer_my_summary_titles() from public;
revoke all on function public.organizer_my_summary_titles() from anon;
grant execute on function public.organizer_my_summary_titles() to authenticated;

-- ───────── 不再是主办方 ─────────
-- organizer_drop_access(账号 id)：先锁住账号行；账号不存在、或者现在仍是主办方（organizer 角色 + 18_plus）→ 什么都不做。
-- 否则锁住他所在的团队行（按 id 排序），删除他的全部成员关系（他拥有的团队由 organizer_team_members_owner_gone 删除：
-- 成员、邀请码一起删除，队友分享进去的汇总回到各自主人手里），他作为成员所在的团队各换一个邀请码（同离开），
-- 再取消他所有汇总的分享。他自己的汇总留着、不分享：
-- 自己总能读到、删除（见上面的策略），角色恢复后也不会自动再分享。重复执行不改变任何东西。
-- 两处调用：accounts 上的触发器（角色或年龄段改了之后），以及本文件末尾的补做（触发器关着时的降级）。
-- 只在内部用，客户端不能执行。
create or replace function public.organizer_drop_access(p_account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member_of uuid[];
begin
  perform 1 from public.accounts a where a.id = p_account for no key update;
  if not found or exists (
    select 1 from public.accounts a
    where a.id = p_account and 'organizer' = any (a.roles) and a.age_band = '18_plus'
  ) then
    return;
  end if;
  perform 1 from public.organizer_teams t
    where t.id in (select m.team_id from public.organizer_team_members m where m.account_id = p_account)
    order by t.id
    for no key update;
  select coalesce(array_agg(m.team_id order by m.team_id), array[]::uuid[]) into v_member_of
    from public.organizer_team_members m where m.account_id = p_account and m.role = 'member';
  delete from public.organizer_team_members where account_id = p_account;
  insert into public.organizer_team_codes (team_id)
    select t.id from public.organizer_teams t where t.id = any (v_member_of) order by t.id
    on conflict (team_id) do update set code = excluded.code;
  update public.organizer_summaries set team_id = null where owner_id = p_account and team_id is not null;
end;
$$;

revoke all on function public.organizer_drop_access(uuid) from public;
revoke all on function public.organizer_drop_access(uuid) from anon;
revoke all on function public.organizer_drop_access(uuid) from authenticated;

-- accounts 的 roles 或 age_band 被改、改之前是主办方而改之后不是 → organizer_drop_access。
-- 角色从来不是主办方、或改了之后仍是主办方：触发器不运行。
create or replace function public.organizer_accounts_lost_organizer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.organizer_drop_access(new.id);
  return null;
end;
$$;

drop trigger if exists organizer_accounts_lost_organizer on public.accounts;
create trigger organizer_accounts_lost_organizer after update of roles, age_band on public.accounts
  for each row
  when (
    coalesce('organizer' = any (old.roles) and old.age_band = '18_plus', false)
    and not coalesce('organizer' = any (new.roles) and new.age_band = '18_plus', false)
  )
  execute function public.organizer_accounts_lost_organizer();

revoke all on function public.organizer_accounts_lost_organizer() from public;
revoke all on function public.organizer_accounts_lost_organizer() from anon;
revoke all on function public.organizer_accounts_lost_organizer() from authenticated;

-- ───────── 建团队 ─────────
-- 名字不合法（organizer_text_problem：去首尾空格后 2–80 个字符、没有控制字符和看不见的字符、至少 2 个字母或数字；
-- invalid_input）→ 已经属于 teams_per_account 个团队（limit_reached）→ 建团队、写入拥有者、生成邀请码。
-- 存去掉首尾空格后的名字。返回团队 id。
create or replace function public.organizer_create_team(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_caller();
  v_name text := btrim(p_name);
  v_team uuid;
begin
  if public.organizer_text_problem(p_name, 2, 80) is not null then
    raise exception 'organizer:invalid_input';
  end if;
  perform 1 from public.accounts a where a.id = v_uid for no key update;
  -- 加锁之后再查一次角色（见文件头「加锁顺序」：开头的检查和加锁之间，降级可能已经提交）。
  if not public.organizer_is_organizer() then
    raise exception 'organizer:not_organizer';
  end if;
  if (select count(*) from public.organizer_team_members m where m.account_id = v_uid) >= public.organizer_limit('teams_per_account') then
    raise exception 'organizer:limit_reached';
  end if;
  insert into public.organizer_teams (name) values (v_name) returning id into v_team;
  insert into public.organizer_team_members (team_id, account_id, role) values (v_team, v_uid, 'owner');
  insert into public.organizer_team_codes (team_id) values (v_team);
  return v_team;
end;
$$;

revoke all on function public.organizer_create_team(text) from public;
revoke all on function public.organizer_create_team(text) from anon;
grant execute on function public.organizer_create_team(text) to authenticated;

-- ───────── 邀请码 ─────────
-- 只有拥有者：不是成员（或团队不存在）→ not_found；是成员但不是拥有者 → not_owner。
create or replace function public.organizer_team_code(p_team uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_caller();
  v_role text;
  v_code uuid;
begin
  select m.role into v_role from public.organizer_team_members m where m.team_id = p_team and m.account_id = v_uid;
  if not found then
    raise exception 'organizer:not_found';
  end if;
  if v_role <> 'owner' then
    raise exception 'organizer:not_owner';
  end if;
  select c.code into v_code from public.organizer_team_codes c where c.team_id = p_team;
  if v_code is null then
    raise exception 'organizer:not_found';
  end if;
  return v_code;
end;
$$;

revoke all on function public.organizer_team_code(uuid) from public;
revoke all on function public.organizer_team_code(uuid) from anon;
grant execute on function public.organizer_team_code(uuid) to authenticated;

-- 换一个新的邀请码（旧码立即失效）。检查同 organizer_team_code。返回新码。
create or replace function public.organizer_reset_team_code(p_team uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_caller();
  v_role text;
  v_code uuid;
begin
  perform 1 from public.organizer_teams t where t.id = p_team for no key update;
  select m.role into v_role from public.organizer_team_members m where m.team_id = p_team and m.account_id = v_uid;
  if not found then
    raise exception 'organizer:not_found';
  end if;
  if v_role <> 'owner' then
    raise exception 'organizer:not_owner';
  end if;
  insert into public.organizer_team_codes (team_id) values (p_team)
    on conflict (team_id) do update set code = excluded.code
    returning code into v_code;
  return v_code;
end;
$$;

revoke all on function public.organizer_reset_team_code(uuid) from public;
revoke all on function public.organizer_reset_team_code(uuid) from anon;
grant execute on function public.organizer_reset_team_code(uuid) to authenticated;

-- ───────── 加入团队 ─────────
-- 没有这个邀请码（包括 null、已经换掉的旧码）→ not_found → 已经是成员（already_member）→ 团队满员（team_full）→
-- 调用者已经属于 teams_per_account 个团队（limit_reached）→ 加入。返回团队 id。
create or replace function public.organizer_join_team(p_code uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_caller();
  v_team uuid;
begin
  select c.team_id into v_team from public.organizer_team_codes c where c.code = p_code;
  if not found then
    raise exception 'organizer:not_found';
  end if;
  perform 1 from public.accounts a where a.id = v_uid for no key update;
  -- 加锁之后再查一次角色（见文件头「加锁顺序」）。
  if not public.organizer_is_organizer() then
    raise exception 'organizer:not_organizer';
  end if;
  perform 1 from public.organizer_teams t where t.id = v_team for no key update;
  -- 加锁之后再对一次：期间邀请码可能被换掉，团队可能被删除。
  if not exists (select 1 from public.organizer_team_codes c where c.code = p_code and c.team_id = v_team) then
    raise exception 'organizer:not_found';
  end if;
  if exists (select 1 from public.organizer_team_members m where m.team_id = v_team and m.account_id = v_uid) then
    raise exception 'organizer:already_member';
  end if;
  if (select count(*) from public.organizer_team_members m where m.team_id = v_team) >= public.organizer_limit('members_per_team') then
    raise exception 'organizer:team_full';
  end if;
  if (select count(*) from public.organizer_team_members m where m.account_id = v_uid) >= public.organizer_limit('teams_per_account') then
    raise exception 'organizer:limit_reached';
  end if;
  insert into public.organizer_team_members (team_id, account_id, role) values (v_team, v_uid, 'member');
  return v_team;
end;
$$;

revoke all on function public.organizer_join_team(uuid) from public;
revoke all on function public.organizer_join_team(uuid) from anon;
grant execute on function public.organizer_join_team(uuid) to authenticated;

-- ───────── 离开团队 ─────────
-- 不要求主办方角色（只要求登录、有账号：organizer_account_caller），任何人都能离开自己所在的团队。
-- 不是成员（或团队不存在）→ not_member；拥有者 → owner_cannot_leave（拥有者要删除团队）。
-- 离开的人分享给这个团队的汇总取消分享；邀请码自动换一个（离开的人手里的旧码失效，不能用它再加入）。
create or replace function public.organizer_leave_team(p_team uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_account_caller();
  v_role text;
begin
  perform 1 from public.organizer_teams t where t.id = p_team for no key update;
  select m.role into v_role from public.organizer_team_members m where m.team_id = p_team and m.account_id = v_uid;
  if not found then
    raise exception 'organizer:not_member';
  end if;
  if v_role = 'owner' then
    raise exception 'organizer:owner_cannot_leave';
  end if;
  delete from public.organizer_team_members where team_id = p_team and account_id = v_uid;
  insert into public.organizer_team_codes (team_id) values (p_team)
    on conflict (team_id) do update set code = excluded.code;
  update public.organizer_summaries set team_id = null where owner_id = v_uid and team_id = p_team;
end;
$$;

revoke all on function public.organizer_leave_team(uuid) from public;
revoke all on function public.organizer_leave_team(uuid) from anon;
grant execute on function public.organizer_leave_team(uuid) to authenticated;

-- ───────── 移除成员 ─────────
-- 调用者不是成员（或团队不存在）→ not_found；不是拥有者 → not_owner；移除自己 → owner_cannot_leave；
-- 对方不是成员 → not_member。移除后：换邀请码（对方手里的旧码失效），对方分享给这个团队的汇总取消分享。
create or replace function public.organizer_remove_member(p_team uuid, p_account uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_caller();
  v_role text;
begin
  perform 1 from public.organizer_teams t where t.id = p_team for no key update;
  select m.role into v_role from public.organizer_team_members m where m.team_id = p_team and m.account_id = v_uid;
  if not found then
    raise exception 'organizer:not_found';
  end if;
  if v_role <> 'owner' then
    raise exception 'organizer:not_owner';
  end if;
  if p_account = v_uid then
    raise exception 'organizer:owner_cannot_leave';
  end if;
  delete from public.organizer_team_members where team_id = p_team and account_id = p_account;
  if not found then
    raise exception 'organizer:not_member';
  end if;
  insert into public.organizer_team_codes (team_id) values (p_team)
    on conflict (team_id) do update set code = excluded.code;
  update public.organizer_summaries set team_id = null where owner_id = p_account and team_id = p_team;
end;
$$;

revoke all on function public.organizer_remove_member(uuid, uuid) from public;
revoke all on function public.organizer_remove_member(uuid, uuid) from anon;
grant execute on function public.organizer_remove_member(uuid, uuid) to authenticated;

-- ───────── 删除团队 ─────────
-- 只有拥有者：不是成员（或团队不存在）→ not_found；不是拥有者 → not_owner。
-- 成员和邀请码随之删除；分享给团队的汇总留给各自的主人（team_id 置空）。
create or replace function public.organizer_delete_team(p_team uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_caller();
  v_role text;
begin
  perform 1 from public.organizer_teams t where t.id = p_team for update;
  select m.role into v_role from public.organizer_team_members m where m.team_id = p_team and m.account_id = v_uid;
  if not found then
    raise exception 'organizer:not_found';
  end if;
  if v_role <> 'owner' then
    raise exception 'organizer:not_owner';
  end if;
  delete from public.organizer_teams where id = p_team;
end;
$$;

revoke all on function public.organizer_delete_team(uuid) from public;
revoke all on function public.organizer_delete_team(uuid) from anon;
grant execute on function public.organizer_delete_team(uuid) to authenticated;

-- ───────── 保存汇总 ─────────
-- 标题不合法（organizer_text_problem：去首尾空格后 1–80 个字符、没有控制字符和看不见的字符、至少 2 个字母或数字；
-- invalid_input）→ 汇总检查（not_summary / list_too_small）→
-- p_team 不为空时调用者必须是这个团队的成员（not_member；团队不存在也一样）→ 已有 summaries_per_account 份（limit_reached）→
-- 保存（标题存去掉首尾空格后的写法）。返回汇总 id。
create or replace function public.organizer_save_summary(p_title text, p_summary jsonb, p_team uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_caller();
  v_title text := btrim(p_title);
  v_id uuid;
begin
  if public.organizer_text_problem(p_title, 1, 80) is not null then
    raise exception 'organizer:invalid_input';
  end if;
  perform public.organizer_summary_guard(p_summary);
  perform 1 from public.accounts a where a.id = v_uid for no key update;
  -- 加锁之后再查一次角色（见文件头「加锁顺序」）。
  if not public.organizer_is_organizer() then
    raise exception 'organizer:not_organizer';
  end if;
  if p_team is not null then
    perform 1 from public.organizer_teams t where t.id = p_team for no key update;
    if not exists (select 1 from public.organizer_team_members m where m.team_id = p_team and m.account_id = v_uid) then
      raise exception 'organizer:not_member';
    end if;
  end if;
  if (select count(*) from public.organizer_summaries s where s.owner_id = v_uid) >= public.organizer_limit('summaries_per_account') then
    raise exception 'organizer:limit_reached';
  end if;
  insert into public.organizer_summaries (owner_id, team_id, title, summary)
  values (v_uid, p_team, v_title, p_summary)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.organizer_save_summary(text, jsonb, uuid) from public;
revoke all on function public.organizer_save_summary(text, jsonb, uuid) from anon;
grant execute on function public.organizer_save_summary(text, jsonb, uuid) to authenticated;

-- ───────── 分享 / 取消分享 ─────────
-- 不是自己的汇总（包括队友分享进来的）或不存在 → not_found；p_team 为空 = 取消分享；
-- 否则调用者必须是这个团队的成员（not_member；团队不存在也一样）。
create or replace function public.organizer_share_summary(p_summary uuid, p_team uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_caller();
begin
  if p_team is not null then
    perform 1 from public.organizer_teams t where t.id = p_team for no key update;
  end if;
  perform 1 from public.organizer_summaries s where s.id = p_summary and s.owner_id = v_uid for update;
  if not found then
    raise exception 'organizer:not_found';
  end if;
  if p_team is not null
     and not exists (select 1 from public.organizer_team_members m where m.team_id = p_team and m.account_id = v_uid) then
    raise exception 'organizer:not_member';
  end if;
  update public.organizer_summaries set team_id = p_team where id = p_summary;
end;
$$;

revoke all on function public.organizer_share_summary(uuid, uuid) from public;
revoke all on function public.organizer_share_summary(uuid, uuid) from anon;
grant execute on function public.organizer_share_summary(uuid, uuid) to authenticated;

-- ───────── 删除汇总 ─────────
-- 不要求主办方角色（只要求登录、有账号：organizer_account_caller），任何人都能删除自己存的汇总。
-- 不是自己的（包括队友分享进来的）或不存在 → not_found。
create or replace function public.organizer_delete_summary(p_summary uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public.organizer_account_caller();
begin
  delete from public.organizer_summaries where id = p_summary and owner_id = v_uid;
  if not found then
    raise exception 'organizer:not_found';
  end if;
end;
$$;

revoke all on function public.organizer_delete_summary(uuid) from public;
revoke all on function public.organizer_delete_summary(uuid) from anon;
grant execute on function public.organizer_delete_summary(uuid) to authenticated;

-- ───────── 补做：触发器关着时失去主办方身份的账号 ─────────
-- 恢复备份、或者以 session_replication_role = replica 跑的批量任务不会触发 organizer_accounts_lost_organizer。
-- 这里找出现在不是主办方、却还有成员关系或分享着的汇总的账号，照触发器的做法清理（organizer_drop_access，按账号 id 排序）。
-- 健康的数据库上没有这样的账号，什么都不改；可以重复运行。恢复备份、或者任何关着触发器的任务之后，要再运行一次本文件。
do $$
declare
  v_account uuid;
begin
  for v_account in
    select a.id from public.accounts a
    where not coalesce('organizer' = any (a.roles) and a.age_band = '18_plus', false)
      and (
        exists (select 1 from public.organizer_team_members m where m.account_id = a.id)
        or exists (select 1 from public.organizer_summaries s where s.owner_id = a.id and s.team_id is not null)
      )
    order by a.id
  loop
    perform public.organizer_drop_access(v_account);
  end loop;
end
$$;
