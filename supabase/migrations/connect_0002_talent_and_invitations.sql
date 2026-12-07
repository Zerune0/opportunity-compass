-- Opportunity Compass · C5 真实 Connect 第 2 部分：学生分享设置、公开卡片、屏蔽、邀请（2026-12-05）
-- 通用规则见 connect_0001 的开头（只对登录用户开放、带规则的写入走 security definer 函数、'connect:<代码>'、加锁顺序）。
-- - 学生的分享设置（connect_talent_settings）只有本人能读。发布者能查的只有 connect_talent_cards：
--   卡片里只有学生授权分享、而且非空的字段，没有账号 id；学生对发布者只以 share_handle（随机 uuid）出现。
-- - 卡片只由触发器 connect_talent_sync_card 根据设置生成：关掉分享、被审核锁定、什么都没分享 → 卡片删除。
-- - 标签（技能名、兴趣、作品证据里的技能）只能用封闭词表 connect_tag_vocabulary 里的词（所有账号都一样）：
--   先按 lib/tags.ts 的 normalizeTag 归一化，归一化后的写法才是存下来的写法；不在词表里 → tag_not_allowed。
--   学生能写自由文字的地方只剩合作说明（只有成年学生的会保存），它要通过 connect_looks_like_contact。
-- - 13–17 岁账号（age_band 不是 '18_plus'，缺失也按未成年处理）：合作说明从不保存、从不进卡片；
--   打开分享要先确认和可信任的大人谈过（p_confirmed_with_adult）；不能接受邀请（只能拒绝或屏蔽，
--   想参加就走任务的官方链接）。
-- - 第一版没有任何联系方式交换：接受邀请不带联系方式，数据库里没有存学生联系方式的列（以前的版本有
--   connect_invitations.student_contact，重新运行时删掉）。接受之后双方怎么联系，走任务的官方链接。
-- - 作品证据的状态只能是学生自己能如实声明的 self_reported / unverified：evidence_attached、reviewed 表示「附了
--   材料」「有人审阅过」，云端无法核对，客户端写不进来（以前存下的在重新运行时降为 self_reported）。
-- - 学生停止分享（connect_stop_sharing）时，发给他的待回应邀请全部改为已拒绝。
-- - 发布者不能写任何留言：邀请只指向一个审核通过、已发布的任务。
-- - 屏蔽不对被屏蔽的发布者隐藏：它发出的邀请会显示为 blocked。它看不到这张卡片，再发邀请按 nothing_shared 拒绝
--   （和学生没分享任何东西时同一个代码）。
-- - 审核人不读邀请：举报里已经带着涉及的发布者和任务。
-- 在 connect_0001 之后运行；可以重复运行。

-- ───────── 像联系方式吗 ─────────
-- 定义（TS 一侧实现同一个定义，测试逐条比对）：
-- 1. null → false。n = NFKC 归一化后的 p；删掉零宽字符 U+200B、U+200C、U+200D、U+2060、U+FEFF 和软连字符 U+00AD；
--    把制表符、换行、VT、FF、CR、U+0085、U+1680、U+2028、U+2029 换成空格。n 里除了空格什么都没有 → false。
--    （NFKC 已经把其他空白字符变成普通空格，所以之后 n 里唯一的空白就是空格：下面用 [ ] / [^ ] 代替 \s / \S。）
-- 2. 以下任何一条成立 → true：p 超过 1000 个字符；n 里有 @；n 里有 http:// / https:// / www. 后面紧跟非空格；
--    n 里有域名（[a-z0-9-]+(\.[a-z0-9-]+)*\.常见后缀，两边都是 ASCII 单词边界）；n 里有「字母或数字.两个以上字母/」；
--    n 里有 (at) / [dot] 这样的写法，或者「单词 at、空白、一个 1–40 个非空白字符的词、空白、单词 dot」
--    （jane at gmail dot com；「at a lab ... polka dot」中间隔了好几个词，不算）；去掉 YYYY-MM-DD 日期后 n 里的 ASCII 数字
--    一共有 7 个或更多（不管中间隔着什么）。
-- 不分大小写的匹配做法：先只把 ASCII 大写字母换成小写，再用小写的模式匹配（等于 JS 不带 u 标志的 /i）。
-- 单词边界写成前后查找 (?<![A-Za-z0-9_]) / (?![A-Za-z0-9_])，字符类都写明 ASCII 范围，结果不受数据库 locale 影响。
create or replace function public.connect_looks_like_contact(p text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  n text;
begin
  if p is null then
    return false;
  end if;
  n := normalize(p, nfkc);
  n := translate(n, chr(8203) || chr(8204) || chr(8205) || chr(8288) || chr(65279) || chr(173), '');
  n := translate(
    n,
    chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(133) || chr(5760) || chr(8232) || chr(8233),
    repeat(' ', 9)
  );
  if n !~ '[^ ]' then
    return false;
  end if;
  if char_length(p) > 1000 then
    return true;
  end if;
  n := translate(n, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz');
  if strpos(n, '@') > 0 then
    return true;
  end if;
  if n ~ '(https?://|www\.)[^ ]' then
    return true;
  end if;
  if n ~ '(?<![A-Za-z0-9_])[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|edu|gov|io|me|co|us|uk|ca|au|info|app|dev|ly|ai|xyz|gg|tv|cc|ee|link|site|online)(?![A-Za-z0-9_])' then
    return true;
  end if;
  if n ~ '[a-z0-9]\.[a-z]{2,}/' then
    return true;
  end if;
  if n ~ '[(\[][ ]*(at|dot)[ ]*[)\]]' then
    return true;
  end if;
  if n ~ '(?<![A-Za-z0-9_])at[ ]+[^ ]{1,40}[ ]+dot(?![A-Za-z0-9_])' then
    return true;
  end if;
  if char_length(regexp_replace(
       regexp_replace(n, '(?<![A-Za-z0-9_])[0-9]{4}-[0-9]{2}-[0-9]{2}(?![A-Za-z0-9_])', ' ', 'g'),
       '[^0-9]', '', 'g')) >= 7 then
    return true;
  end if;
  return false;
end;
$$;

revoke all on function public.connect_looks_like_contact(text) from public;
revoke all on function public.connect_looks_like_contact(text) from anon;
grant execute on function public.connect_looks_like_contact(text) to authenticated;

-- ───────── 标签词表 ─────────
-- 学生分享设置里允许的标签，所有账号一样。登录用户可以读（填写时给提示）；没有任何写权限，admin 用服务端密钥加词。
-- 种子数据和 lib/connect/cloud/vocabulary.ts 的 CONNECT_TAG_VOCABULARY 必须完全相同（测试逐项比对）；
-- 重新运行迁移只补上缺的词，不删 admin 加的词。
create table if not exists public.connect_tag_vocabulary (
  tag text primary key check (tag ~ '^[a-z0-9]+(_[a-z0-9]+)*$' and char_length(tag) <= 40)
);

alter table public.connect_tag_vocabulary enable row level security;

drop policy if exists "connect_tag_vocabulary: signed-in read" on public.connect_tag_vocabulary;
create policy "connect_tag_vocabulary: signed-in read" on public.connect_tag_vocabulary
  for select to authenticated using (public.connect_has_account());

revoke all on public.connect_tag_vocabulary from anon, authenticated;
grant select on public.connect_tag_vocabulary to authenticated;

-- vocabulary:begin
insert into public.connect_tag_vocabulary (tag) values
  ('3d_modeling'),
  ('3d_printing'),
  ('accessibility'),
  ('accounting'),
  ('acting'),
  ('advocacy'),
  ('aerospace'),
  ('aerospace_engineering'),
  ('agriculture'),
  ('algebra'),
  ('algorithms'),
  ('american_sign_language'),
  ('anatomy'),
  ('animal_care'),
  ('animation'),
  ('anthropology'),
  ('arabic'),
  ('archaeology'),
  ('architecture'),
  ('art'),
  ('art_history'),
  ('artificial_intelligence'),
  ('astronomy'),
  ('astrophysics'),
  ('biochemistry'),
  ('bioinformatics'),
  ('biology'),
  ('biomedical_engineering'),
  ('biomedical_research'),
  ('botany'),
  ('business'),
  ('c_plus_plus'),
  ('calculus'),
  ('cell_biology'),
  ('ceramics'),
  ('chemical_engineering'),
  ('chemistry'),
  ('chess'),
  ('choir'),
  ('circuits'),
  ('citizen_science'),
  ('civics'),
  ('civil_engineering'),
  ('climate'),
  ('cloud_computing'),
  ('coding'),
  ('college_transfer'),
  ('communication'),
  ('community_organizing'),
  ('community_service'),
  ('competitive_programming'),
  ('computer_science'),
  ('computer_vision'),
  ('computing'),
  ('conservation'),
  ('cooking'),
  ('creative_writing'),
  ('css'),
  ('cultural_heritage'),
  ('cybersecurity'),
  ('dance'),
  ('data_analysis'),
  ('data_collection'),
  ('data_science'),
  ('data_structures'),
  ('data_visualization'),
  ('databases'),
  ('debate'),
  ('deep_learning'),
  ('digital_art'),
  ('digital_humanities'),
  ('discrete_mathematics'),
  ('drawing'),
  ('early_childhood_education'),
  ('earth_science'),
  ('ecology'),
  ('economics'),
  ('editing'),
  ('education'),
  ('electrical_engineering'),
  ('electronics'),
  ('embedded_systems'),
  ('energy'),
  ('engineering'),
  ('english'),
  ('entrepreneurship'),
  ('environment'),
  ('environmental_engineering'),
  ('environmental_science'),
  ('epidemiology'),
  ('ethics'),
  ('event_planning'),
  ('fashion_design'),
  ('fieldwork'),
  ('film'),
  ('filmmaking'),
  ('finance'),
  ('financial_aid'),
  ('fitness'),
  ('food_science'),
  ('forestry'),
  ('french'),
  ('fundraising'),
  ('game_design'),
  ('game_development'),
  ('gardening'),
  ('gender_equality'),
  ('genetics'),
  ('geographic_information_systems'),
  ('geography'),
  ('geology'),
  ('geometry'),
  ('german'),
  ('git'),
  ('global_health'),
  ('government'),
  ('graphic_design'),
  ('health_care'),
  ('heliophysics'),
  ('hindi'),
  ('history'),
  ('html'),
  ('human_rights'),
  ('illustration'),
  ('immigration'),
  ('immunology'),
  ('industrial_design'),
  ('interdisciplinary_study'),
  ('international_education'),
  ('italian'),
  ('japanese'),
  ('java'),
  ('javascript'),
  ('journalism'),
  ('korean'),
  ('laboratory_research'),
  ('laboratory_safety'),
  ('laboratory_techniques'),
  ('languages'),
  ('latin'),
  ('law'),
  ('leadership'),
  ('life_sciences'),
  ('linear_algebra'),
  ('linguistics'),
  ('literature'),
  ('literature_review'),
  ('machine_learning'),
  ('mandarin'),
  ('marine_biology'),
  ('marine_conservation'),
  ('marketing'),
  ('materials_science'),
  ('mathematics'),
  ('mechanical_engineering'),
  ('medicine'),
  ('mental_health'),
  ('mentoring'),
  ('meteorology'),
  ('microbiology'),
  ('microcontrollers'),
  ('mobile_development'),
  ('mock_trial'),
  ('model_united_nations'),
  ('museums'),
  ('music'),
  ('music_composition'),
  ('music_production'),
  ('natural_language_processing'),
  ('networking'),
  ('neuroscience'),
  ('nonprofit_management'),
  ('nursing'),
  ('nutrition'),
  ('ocean_science'),
  ('oceanography'),
  ('open_source'),
  ('orchestra'),
  ('organic_chemistry'),
  ('outdoor_education'),
  ('painting'),
  ('personal_finance'),
  ('pharmacology'),
  ('philosophy'),
  ('photography'),
  ('physics'),
  ('physiology'),
  ('planetary_science'),
  ('podcasting'),
  ('poetry'),
  ('political_science'),
  ('portuguese'),
  ('precalculus'),
  ('probability'),
  ('product_design'),
  ('programming'),
  ('project_management'),
  ('psychology'),
  ('public_health'),
  ('public_policy'),
  ('public_speaking'),
  ('python'),
  ('quantum_computing'),
  ('r_programming'),
  ('reading'),
  ('renewable_energy'),
  ('research'),
  ('research_methods'),
  ('robotics'),
  ('russian'),
  ('scientific_writing'),
  ('sculpture'),
  ('singing'),
  ('social_innovation'),
  ('social_justice'),
  ('sociology'),
  ('software_development'),
  ('space_exploration'),
  ('spanish'),
  ('special_education'),
  ('sports'),
  ('sports_science'),
  ('spreadsheets'),
  ('sql'),
  ('statistics'),
  ('stem'),
  ('study_abroad'),
  ('survey_design'),
  ('sustainability'),
  ('teaching'),
  ('teamwork'),
  ('theater'),
  ('translation'),
  ('trigonometry'),
  ('tutoring'),
  ('typescript'),
  ('urban_planning'),
  ('user_experience_design'),
  ('video_editing'),
  ('volunteering'),
  ('water_resources'),
  ('web_development'),
  ('wildlife'),
  ('world_history'),
  ('writing'),
  ('zoology')
on conflict (tag) do nothing;
-- vocabulary:end

-- ───────── 标签归一化 ─────────
-- 与 lib/tags.ts 的 normalizeTag 相同：去掉首尾的 JS 空白（String.prototype.trim 去掉的那些字符）→ 转小写 →
-- 连续的 JS 空白 / 下划线 / 连字符合并成一个下划线。
-- 转小写只处理 ASCII 字母和开尔文符号 K（U+212A，JS 把它转成 k）：词表只有 ASCII，转完能落进词表的只有这些字符，
-- 所以「是否在词表里」和存下来的写法都和 JS 完全相同；其他非 ASCII 字符留着不动（反正不在词表里），也就不受
-- 数据库 locale 影响。内部函数，客户端不能直接调用。
create or replace function public.connect_normalize_tag(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    translate(
      regexp_replace(
        p,
        '^[\u0009-\u000D    -     　﻿]+|[\u0009-\u000D    -     　﻿]+$',
        '', 'g'),
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ' || chr(8490),
      'abcdefghijklmnopqrstuvwxyzk'),
    '[\u0009-\u000D    -     　﻿_-]+',
    '_', 'g')
$$;

revoke all on function public.connect_normalize_tag(text) from public;
revoke all on function public.connect_normalize_tag(text) from anon;
revoke all on function public.connect_normalize_tag(text) from authenticated;

-- ───────── 学生的分享设置（只有本人能读）─────────
-- 只能通过 connect_save_talent_settings / connect_stop_sharing / connect_delete_talent_settings 修改。
-- skills = [{name, level}]；interests = [字符串]；evidence = [{kind, status, skills}]（没有标题、没有 id；
-- status 只能是 self_reported / unverified）。
-- 标签都是词表里的写法。这一行（连同 share_handle、审核锁）只在账号删除时随之删除。
create table if not exists public.connect_talent_settings (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  share_handle uuid not null unique default gen_random_uuid(),
  sharing_on boolean not null default false,
  share_skills boolean not null default false,
  skills jsonb not null default '[]'::jsonb check (jsonb_typeof(skills) = 'array'),
  share_interests boolean not null default false,
  interests jsonb not null default '[]'::jsonb check (jsonb_typeof(interests) = 'array'),
  share_evidence boolean not null default false,
  evidence jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence) = 'array'),
  share_note boolean not null default false,
  collaboration_note text check (collaboration_note is null or char_length(collaboration_note) <= 1000),
  locked_by_review boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.connect_talent_settings enable row level security;

drop policy if exists "connect_talent_settings: read own" on public.connect_talent_settings;
create policy "connect_talent_settings: read own" on public.connect_talent_settings
  for select to authenticated using (auth.uid() = account_id);

revoke all on public.connect_talent_settings from anon, authenticated;
grant select on public.connect_talent_settings to authenticated;

-- ───────── 公开卡片（发布者能查的只有这个）─────────
-- 每个字段为空 = 没分享。没有账号 id 列。只由触发器 connect_talent_sync_card 写入。
create table if not exists public.connect_talent_cards (
  share_handle uuid primary key references public.connect_talent_settings (share_handle) on delete cascade,
  skills jsonb,
  interests jsonb,
  evidence jsonb,
  collaboration_note text,
  updated_on date not null
);

-- ───────── 屏蔽 ─────────
-- 学生在收到的邀请上选「屏蔽」时写入；只有学生本人能读这张表。被屏蔽的发布者看不到这张卡片、也不能再发邀请；
-- 屏蔽本身不对它隐藏（它发出的邀请显示为 blocked）。
create table if not exists public.connect_blocks (
  share_handle uuid not null references public.connect_talent_settings (share_handle) on delete cascade,
  publisher_id uuid not null references public.connect_publishers (account_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (share_handle, publisher_id)
);

-- 这张卡片的学生屏蔽了调用者。卡片的策略会调用，所以登录用户可以执行。
create or replace function public.connect_has_blocked_me(p_share_handle uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.connect_blocks b
    where b.share_handle = p_share_handle and b.publisher_id = auth.uid()
  )
$$;

revoke all on function public.connect_has_blocked_me(uuid) from public;
revoke all on function public.connect_has_blocked_me(uuid) from anon;
grant execute on function public.connect_has_blocked_me(uuid) to authenticated;

alter table public.connect_talent_cards enable row level security;

drop policy if exists "connect_talent_cards: active publishers read" on public.connect_talent_cards;
create policy "connect_talent_cards: active publishers read" on public.connect_talent_cards
  for select to authenticated
  using (public.connect_is_active_publisher() and not public.connect_has_blocked_me(share_handle));
drop policy if exists "connect_talent_cards: reviewers read" on public.connect_talent_cards;
create policy "connect_talent_cards: reviewers read" on public.connect_talent_cards
  for select to authenticated using (public.connect_is_reviewer());
drop policy if exists "connect_talent_cards: student reads own" on public.connect_talent_cards;
create policy "connect_talent_cards: student reads own" on public.connect_talent_cards
  for select to authenticated
  using (share_handle = (select s.share_handle from public.connect_talent_settings s where s.account_id = auth.uid()));

revoke all on public.connect_talent_cards from anon, authenticated;
grant select on public.connect_talent_cards to authenticated;

alter table public.connect_blocks enable row level security;

drop policy if exists "connect_blocks: student reads own" on public.connect_blocks;
create policy "connect_blocks: student reads own" on public.connect_blocks
  for select to authenticated
  using (share_handle = (select s.share_handle from public.connect_talent_settings s where s.account_id = auth.uid()));

revoke all on public.connect_blocks from anon, authenticated;
grant select on public.connect_blocks to authenticated;

-- ───────── 设置 → 卡片 ─────────
-- 一个字段进卡片的条件：分享已打开、没被审核锁定、这一项勾选了分享、内容非空（数组长度 > 0 / 说明不是空白）。
-- 合作说明另外要求账号是 18_plus（每次都重新读账号的年龄段），并且不像联系方式（再保险一次）。
-- 四个字段都为空 → 删除卡片；否则写入卡片，updated_on = UTC 今天。
create or replace function public.connect_talent_sync_card()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_band text;
  v_skills jsonb;
  v_interests jsonb;
  v_evidence jsonb;
  v_note text;
begin
  if new.sharing_on and not new.locked_by_review then
    if new.share_skills and jsonb_typeof(new.skills) = 'array' then
      if jsonb_array_length(new.skills) > 0 then
        v_skills := new.skills;
      end if;
    end if;
    if new.share_interests and jsonb_typeof(new.interests) = 'array' then
      if jsonb_array_length(new.interests) > 0 then
        v_interests := new.interests;
      end if;
    end if;
    if new.share_evidence and jsonb_typeof(new.evidence) = 'array' then
      if jsonb_array_length(new.evidence) > 0 then
        v_evidence := new.evidence;
      end if;
    end if;
    if new.share_note and new.collaboration_note is not null then
      if btrim(new.collaboration_note) <> '' and not public.connect_looks_like_contact(new.collaboration_note) then
        select a.age_band into v_band from public.accounts a where a.id = new.account_id;
        if v_band = '18_plus' then
          v_note := new.collaboration_note;
        end if;
      end if;
    end if;
  end if;

  if v_skills is null and v_interests is null and v_evidence is null and v_note is null then
    delete from public.connect_talent_cards c where c.share_handle = new.share_handle;
  else
    insert into public.connect_talent_cards (share_handle, skills, interests, evidence, collaboration_note, updated_on)
    values (new.share_handle, v_skills, v_interests, v_evidence, v_note, (now() at time zone 'utc')::date)
    on conflict (share_handle) do update set
      skills = excluded.skills,
      interests = excluded.interests,
      evidence = excluded.evidence,
      collaboration_note = excluded.collaboration_note,
      updated_on = excluded.updated_on;
  end if;
  return null;
end;
$$;

drop trigger if exists connect_talent_sync_card on public.connect_talent_settings;
create trigger connect_talent_sync_card after insert or update on public.connect_talent_settings
  for each row execute function public.connect_talent_sync_card();

revoke all on function public.connect_talent_sync_card() from public;
revoke all on function public.connect_talent_sync_card() from anon;
revoke all on function public.connect_talent_sync_card() from authenticated;

-- ───────── 邀请 ─────────
-- 同一发布者对同一学生、同一任务只能邀请一次；同一发布者对同一学生同时最多一条待回应的邀请。
create table if not exists public.connect_invitations (
  id uuid primary key default gen_random_uuid(),
  publisher_id uuid not null references public.connect_publishers (account_id) on delete cascade,
  share_handle uuid not null references public.connect_talent_settings (share_handle) on delete cascade,
  quest_id uuid not null references public.connect_quests (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'blocked', 'withdrawn')),
  sent_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint connect_invitations_once unique (publisher_id, share_handle, quest_id)
);

-- 第一版没有联系方式交换：以前的版本留下的列和约束在重新运行时删掉（连同存过的联系方式）。
alter table public.connect_invitations drop constraint if exists connect_invitations_contact_only_accepted;
alter table public.connect_invitations drop column if exists student_contact;

create unique index if not exists connect_invitations_one_pending on public.connect_invitations (publisher_id, share_handle) where status = 'pending';
create index if not exists connect_invitations_handle on public.connect_invitations (share_handle);
create index if not exists connect_invitations_quest on public.connect_invitations (quest_id);

alter table public.connect_invitations enable row level security;

drop policy if exists "connect_invitations: publisher reads own" on public.connect_invitations;
create policy "connect_invitations: publisher reads own" on public.connect_invitations
  for select to authenticated using (auth.uid() = publisher_id);
drop policy if exists "connect_invitations: student reads own" on public.connect_invitations;
create policy "connect_invitations: student reads own" on public.connect_invitations
  for select to authenticated
  using (
    status <> 'withdrawn'
    and share_handle = (select s.share_handle from public.connect_talent_settings s where s.account_id = auth.uid())
  );
-- 审核人不读邀请（以前的版本有这条策略，重新运行时删掉）。
drop policy if exists "connect_invitations: reviewers read all" on public.connect_invitations;

revoke all on public.connect_invitations from anon, authenticated;
grant select on public.connect_invitations to authenticated;

-- ───────── 保存分享设置 ─────────
-- 检查顺序：未登录 → 没有账号 → 形状不对（invalid_input）→ 有标签归一化后不在词表里（tag_not_allowed）→
-- 合作说明像联系方式（contact_details）→ 未成年：说明清空、share_note 关闭；打开分享但没确认和大人谈过 →
-- adult_confirmation_required → 被审核锁定时不能打开分享（sharing_locked）→ 按账号写入（share_handle、
-- locked_by_review 保持不变）。
-- 存下来的标签是归一化后的写法；同一列表里归一化后重复的只留第一次出现的（技能保留第一次出现时的水平）。
create or replace function public.connect_save_talent_settings(p_settings jsonb, p_confirmed_with_adult boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_band text;
  v_locked boolean;
  v_bad_tag boolean := false;
  v_sharing_on boolean;
  v_share_skills boolean;
  v_share_interests boolean;
  v_share_evidence boolean;
  v_share_note boolean;
  v_skills jsonb;
  v_interests jsonb;
  v_evidence jsonb;
  v_skills_out jsonb := '[]'::jsonb;
  v_interests_out jsonb := '[]'::jsonb;
  v_evidence_out jsonb := '[]'::jsonb;
  v_seen text[];
  v_item_skills jsonb;
  v_note text;
  v_item jsonb;
  v_elem jsonb;
  v_str text;
  v_tag text;
begin
  if v_uid is null then
    raise exception 'connect:not_signed_in';
  end if;
  select a.age_band into v_band from public.accounts a where a.id = v_uid;
  if not found then
    raise exception 'connect:no_account';
  end if;

  -- 顶层：先确认是对象再取键（对非对象调用 jsonb_object_keys 会报内部错误）；键集合必须正好是这九个（按字节序写）。
  if jsonb_typeof(p_settings) is distinct from 'object' then
    raise exception 'connect:invalid_input';
  end if;
  if (select array_agg(t.k order by t.k collate "C") from jsonb_object_keys(p_settings) as t(k))
       is distinct from array['collaboration_note', 'evidence', 'interests', 'share_evidence', 'share_interests',
                              'share_note', 'share_skills', 'sharing_on', 'skills'] then
    raise exception 'connect:invalid_input';
  end if;

  -- 五个开关：必须是 true / false。
  if jsonb_typeof(p_settings -> 'sharing_on') is distinct from 'boolean'
     or jsonb_typeof(p_settings -> 'share_skills') is distinct from 'boolean'
     or jsonb_typeof(p_settings -> 'share_interests') is distinct from 'boolean'
     or jsonb_typeof(p_settings -> 'share_evidence') is distinct from 'boolean'
     or jsonb_typeof(p_settings -> 'share_note') is distinct from 'boolean' then
    raise exception 'connect:invalid_input';
  end if;
  v_sharing_on := (p_settings ->> 'sharing_on')::boolean;
  v_share_skills := (p_settings ->> 'share_skills')::boolean;
  v_share_interests := (p_settings ->> 'share_interests')::boolean;
  v_share_evidence := (p_settings ->> 'share_evidence')::boolean;
  v_share_note := (p_settings ->> 'share_note')::boolean;

  -- skills：最多 30 项，每项正好是 {name, level}（StudentSkill）；name 1–60 个字符；level 是 SkillLevel。
  v_skills := p_settings -> 'skills';
  if jsonb_typeof(v_skills) is distinct from 'array' then
    raise exception 'connect:invalid_input';
  end if;
  if jsonb_array_length(v_skills) > 30 then
    raise exception 'connect:invalid_input';
  end if;
  v_seen := '{}';
  for v_item in select t.x from jsonb_array_elements(v_skills) as t(x) loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'connect:invalid_input';
    end if;
    if (select array_agg(t.k order by t.k collate "C") from jsonb_object_keys(v_item) as t(k))
         is distinct from array['level', 'name'] then
      raise exception 'connect:invalid_input';
    end if;
    if jsonb_typeof(v_item -> 'name') is distinct from 'string'
       or jsonb_typeof(v_item -> 'level') is distinct from 'string' then
      raise exception 'connect:invalid_input';
    end if;
    v_str := v_item ->> 'name';
    if char_length(v_str) < 1 or char_length(v_str) > 60 then
      raise exception 'connect:invalid_input';
    end if;
    if (v_item ->> 'level') not in ('beginner', 'intermediate', 'advanced') then
      raise exception 'connect:invalid_input';
    end if;
    v_tag := public.connect_normalize_tag(v_str);
    if not exists (select 1 from public.connect_tag_vocabulary v where v.tag = v_tag) then
      v_bad_tag := true;
    elsif not (v_tag = any (v_seen)) then
      v_seen := v_seen || v_tag;
      v_skills_out := v_skills_out || jsonb_build_array(jsonb_build_object('name', v_tag, 'level', v_item ->> 'level'));
    end if;
  end loop;

  -- interests：最多 30 项，每项是 1–60 个字符的字符串。
  v_interests := p_settings -> 'interests';
  if jsonb_typeof(v_interests) is distinct from 'array' then
    raise exception 'connect:invalid_input';
  end if;
  if jsonb_array_length(v_interests) > 30 then
    raise exception 'connect:invalid_input';
  end if;
  v_seen := '{}';
  for v_elem in select t.x from jsonb_array_elements(v_interests) as t(x) loop
    if jsonb_typeof(v_elem) is distinct from 'string' then
      raise exception 'connect:invalid_input';
    end if;
    v_str := v_elem #>> '{}';
    if char_length(v_str) < 1 or char_length(v_str) > 60 then
      raise exception 'connect:invalid_input';
    end if;
    v_tag := public.connect_normalize_tag(v_str);
    if not exists (select 1 from public.connect_tag_vocabulary v where v.tag = v_tag) then
      v_bad_tag := true;
    elsif not (v_tag = any (v_seen)) then
      v_seen := v_seen || v_tag;
      v_interests_out := v_interests_out || to_jsonb(v_tag);
    end if;
  end loop;

  -- evidence：最多 30 项，每项正好是 {kind, status, skills}（没有标题、没有 id）；kind 是 EvidenceKind；
  -- status 只能是 self_reported / unverified（evidence_attached、reviewed 云端无法核对，客户端不能声明）；skills 最多 20 项，每项是 1–60 个字符的字符串（每一项自己的 skills 里去重）。
  v_evidence := p_settings -> 'evidence';
  if jsonb_typeof(v_evidence) is distinct from 'array' then
    raise exception 'connect:invalid_input';
  end if;
  if jsonb_array_length(v_evidence) > 30 then
    raise exception 'connect:invalid_input';
  end if;
  for v_item in select t.x from jsonb_array_elements(v_evidence) as t(x) loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'connect:invalid_input';
    end if;
    if (select array_agg(t.k order by t.k collate "C") from jsonb_object_keys(v_item) as t(k))
         is distinct from array['kind', 'skills', 'status'] then
      raise exception 'connect:invalid_input';
    end if;
    if jsonb_typeof(v_item -> 'kind') is distinct from 'string'
       or jsonb_typeof(v_item -> 'status') is distinct from 'string'
       or jsonb_typeof(v_item -> 'skills') is distinct from 'array' then
      raise exception 'connect:invalid_input';
    end if;
    if (v_item ->> 'kind') not in (
      'project', 'portfolio', 'certificate', 'competition_result', 'work_experience',
      'volunteer_experience', 'course', 'recommendation_letter', 'other'
    ) then
      raise exception 'connect:invalid_input';
    end if;
    if (v_item ->> 'status') not in ('self_reported', 'unverified') then
      raise exception 'connect:invalid_input';
    end if;
    if jsonb_array_length(v_item -> 'skills') > 20 then
      raise exception 'connect:invalid_input';
    end if;
    v_seen := '{}';
    v_item_skills := '[]'::jsonb;
    for v_elem in select t.x from jsonb_array_elements(v_item -> 'skills') as t(x) loop
      if jsonb_typeof(v_elem) is distinct from 'string' then
        raise exception 'connect:invalid_input';
      end if;
      v_str := v_elem #>> '{}';
      if char_length(v_str) < 1 or char_length(v_str) > 60 then
        raise exception 'connect:invalid_input';
      end if;
      v_tag := public.connect_normalize_tag(v_str);
      if not exists (select 1 from public.connect_tag_vocabulary v where v.tag = v_tag) then
        v_bad_tag := true;
      elsif not (v_tag = any (v_seen)) then
        v_seen := v_seen || v_tag;
        v_item_skills := v_item_skills || to_jsonb(v_tag);
      end if;
    end loop;
    v_evidence_out := v_evidence_out || jsonb_build_array(jsonb_build_object(
      'kind', v_item ->> 'kind', 'status', v_item ->> 'status', 'skills', v_item_skills
    ));
  end loop;

  -- collaboration_note：null 或最多 1000 个字符的字符串；空白视为 null。
  if jsonb_typeof(p_settings -> 'collaboration_note') = 'string' then
    v_note := p_settings ->> 'collaboration_note';
    if char_length(v_note) > 1000 then
      raise exception 'connect:invalid_input';
    end if;
    if btrim(v_note) = '' then
      v_note := null;
    end if;
  elsif jsonb_typeof(p_settings -> 'collaboration_note') = 'null' then
    v_note := null;
  else
    raise exception 'connect:invalid_input';
  end if;

  if v_bad_tag then
    raise exception 'connect:tag_not_allowed';
  end if;
  if v_note is not null and public.connect_looks_like_contact(v_note) then
    raise exception 'connect:contact_details';
  end if;

  -- 未成年（年龄段不是 18_plus）：说明不保存、不分享；打开分享前必须确认和可信任的大人谈过。
  if v_band is distinct from '18_plus' then
    v_share_note := false;
    v_note := null;
    if v_sharing_on and p_confirmed_with_adult is not true then
      raise exception 'connect:adult_confirmation_required';
    end if;
  end if;

  -- 锁住已有的行（加锁顺序：学生设置 → 邀请）；被审核锁定时不能打开分享（关掉、改内容仍然可以）。
  select s.locked_by_review into v_locked
    from public.connect_talent_settings s
    where s.account_id = v_uid
    for update;
  if v_locked is true and v_sharing_on then
    raise exception 'connect:sharing_locked';
  end if;

  insert into public.connect_talent_settings (
    account_id, sharing_on, share_skills, skills, share_interests, interests,
    share_evidence, evidence, share_note, collaboration_note, updated_at
  )
  values (
    v_uid, v_sharing_on, v_share_skills, v_skills_out, v_share_interests, v_interests_out,
    v_share_evidence, v_evidence_out, v_share_note, v_note, now()
  )
  on conflict (account_id) do update set
    sharing_on = excluded.sharing_on,
    share_skills = excluded.share_skills,
    skills = excluded.skills,
    share_interests = excluded.share_interests,
    interests = excluded.interests,
    share_evidence = excluded.share_evidence,
    evidence = excluded.evidence,
    share_note = excluded.share_note,
    collaboration_note = excluded.collaboration_note,
    updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.connect_save_talent_settings(jsonb, boolean) from public;
revoke all on function public.connect_save_talent_settings(jsonb, boolean) from anon;
grant execute on function public.connect_save_talent_settings(jsonb, boolean) to authenticated;

-- 以前的版本允许客户端写 evidence_attached / reviewed：已经存下的降为 self_reported（触发器随即更新卡片）。
-- 只改含有这两种状态的行，所以在已经符合规则的数据库上重新运行什么都不改。
update public.connect_talent_settings s
  set evidence = (
    select coalesce(jsonb_agg(
             case when t.e ->> 'status' in ('self_reported', 'unverified') then t.e
                  else jsonb_set(t.e, '{status}', '"self_reported"') end
             order by t.ord), '[]'::jsonb)
    from jsonb_array_elements(s.evidence) with ordinality as t(e, ord)
  )
  where exists (
    select 1 from jsonb_array_elements(s.evidence) as x(e)
    where (x.e ->> 'status') is distinct from 'self_reported' and (x.e ->> 'status') is distinct from 'unverified'
  );

-- ───────── 停止分享 ─────────
-- 关掉分享（不需要确认）；触发器随即删除卡片。发给本人的待回应邀请全部改为已拒绝（发布者看到的和普通的拒绝
-- 一样）；已接受、已拒绝、已屏蔽的不动。没有设置行时什么都不做。加锁顺序：学生设置 → 邀请。
-- 以前的版本是 language sql，函数签名没变，create or replace 可以直接换成 plpgsql。
create or replace function public.connect_stop_sharing()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_handle uuid;
begin
  select s.share_handle into v_handle
    from public.connect_talent_settings s
    where s.account_id = v_uid
    for update;
  if v_handle is null then
    return;
  end if;
  update public.connect_talent_settings
    set sharing_on = false, updated_at = now()
    where account_id = v_uid;
  update public.connect_invitations
    set status = 'declined', responded_at = now()
    where share_handle = v_handle and status = 'pending';
end;
$$;

revoke all on function public.connect_stop_sharing() from public;
revoke all on function public.connect_stop_sharing() from anon;
grant execute on function public.connect_stop_sharing() to authenticated;

-- ───────── 清空分享设置 ─────────
-- 清空本人分享的全部内容：分享关掉、各项开关关掉、标签清空、说明清空（卡片随即删除）；本人收到的待回应和已接受的
-- 邀请改为已拒绝（发布者看到的和普通的拒绝一样）。
-- 设置行本身、share_handle、审核锁、屏蔽记录和举报都留着：删掉行会换一个新句柄，等于甩掉未处理的举报、审核锁和
-- 所有屏蔽。被审核锁定时也可以清空（锁仍在）。设置行只在账号删除时随之删除。没有设置行时什么都不做。
create or replace function public.connect_delete_talent_settings()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_handle uuid;
begin
  select s.share_handle into v_handle
    from public.connect_talent_settings s
    where s.account_id = v_uid
    for update;
  if v_handle is null then
    return;
  end if;
  update public.connect_talent_settings
    set sharing_on = false,
        share_skills = false, skills = '[]'::jsonb,
        share_interests = false, interests = '[]'::jsonb,
        share_evidence = false, evidence = '[]'::jsonb,
        share_note = false, collaboration_note = null,
        updated_at = now()
    where account_id = v_uid;
  update public.connect_invitations
    set status = 'declined', responded_at = now()
    where share_handle = v_handle and status in ('pending', 'accepted');
end;
$$;

revoke all on function public.connect_delete_talent_settings() from public;
revoke all on function public.connect_delete_talent_settings() from anon;
grant execute on function public.connect_delete_talent_settings() to authenticated;

-- ───────── 发送邀请 ─────────
-- 先锁发布者行，再检查（加锁顺序：发布者 → 任务 → 学生设置 → 邀请；锁住学生设置是为了和学生同时进行的
-- 屏蔽、停止分享排队，不会出现屏蔽之后又冒出一条待回应的邀请）。
-- 没有卡片和学生屏蔽了这个发布者都按 nothing_shared 拒绝（同一个代码；屏蔽本身并不对它隐藏，
-- 它之前发出的邀请显示为 blocked）。
create or replace function public.connect_send_invitation(p_share_handle uuid, p_quest uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_pub_status text;
  v_q_status text;
  v_q_deadline date;
  v_student uuid;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'connect:not_signed_in';
  end if;
  select p.status into v_pub_status from public.connect_publishers p where p.account_id = v_uid for no key update;
  if not found then
    raise exception 'connect:not_publisher';
  end if;
  if v_pub_status = 'suspended' then
    raise exception 'connect:suspended';
  end if;
  if v_pub_status <> 'verified' then
    raise exception 'connect:not_verified';
  end if;

  select q.status, q.deadline into v_q_status, v_q_deadline
    from public.connect_quests q
    where q.id = p_quest and q.publisher_id = v_uid
    for share;
  if not found then
    raise exception 'connect:quest_required';
  end if;
  if v_q_status <> 'published' or v_q_deadline is null or v_q_deadline < v_today then
    raise exception 'connect:quest_required';
  end if;

  -- v_student 只在函数里用来判断是不是调用者自己，从不返回。
  select s.account_id into v_student
    from public.connect_talent_settings s
    where s.share_handle = p_share_handle
    for share;
  if v_student = v_uid then
    raise exception 'connect:own_card';
  end if;
  if v_student is null then
    raise exception 'connect:nothing_shared';
  end if;
  if not exists (select 1 from public.connect_talent_cards c where c.share_handle = p_share_handle) then
    raise exception 'connect:nothing_shared';
  end if;
  if exists (select 1 from public.connect_blocks b where b.share_handle = p_share_handle and b.publisher_id = v_uid) then
    raise exception 'connect:nothing_shared';
  end if;

  if exists (
    select 1 from public.connect_invitations i
    where i.publisher_id = v_uid and i.share_handle = p_share_handle and i.quest_id = p_quest
  ) then
    raise exception 'connect:already_invited';
  end if;
  if exists (
    select 1 from public.connect_invitations i
    where i.publisher_id = v_uid and i.share_handle = p_share_handle and i.status = 'pending'
  ) then
    raise exception 'connect:pending_exists';
  end if;

  perform public.connect_bump_daily('invitation', public.connect_limit('invitations_per_day'));
  insert into public.connect_invitations (publisher_id, share_handle, quest_id)
  values (v_uid, p_share_handle, p_quest)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.connect_send_invitation(uuid, uuid) from public;
revoke all on function public.connect_send_invitation(uuid, uuid) from anon;
grant execute on function public.connect_send_invitation(uuid, uuid) to authenticated;

-- ───────── 发布者撤回邀请 ─────────
-- 只能撤回自己发出、还在待回应的邀请。
create or replace function public.connect_withdraw_invitation(p_invitation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
begin
  select i.status into v_status
    from public.connect_invitations i
    where i.id = p_invitation and i.publisher_id = v_uid
    for update;
  if not found then
    raise exception 'connect:not_found';
  end if;
  if v_status <> 'pending' then
    raise exception 'connect:bad_transition';
  end if;
  update public.connect_invitations set status = 'withdrawn' where id = p_invitation;
end;
$$;

revoke all on function public.connect_withdraw_invitation(uuid) from public;
revoke all on function public.connect_withdraw_invitation(uuid) from anon;
grant execute on function public.connect_withdraw_invitation(uuid) to authenticated;

-- ───────── 学生回应邀请 ─────────
-- 第一版没有联系方式交换：三种回应都不带联系方式。以前的三个参数的版本（带 p_contact）删除（不留重载）。
-- accept：只能接受待回应的邀请（bad_transition）；只有 18_plus 账号能接受（adults_only_accept）；
--         分享被审核锁定时不能接受（sharing_locked）；发布者仍已核实、任务仍已发布（no_longer_available）。
-- decline：待回应 / 已接受 → 已拒绝。
-- block：写入屏蔽；这个发布者发给本人的待回应 / 已接受 / 已拒绝的邀请全部改为已屏蔽。
-- 被审核锁定的学生：发给他的待回应邀请保持待回应（不改成 withdrawn，那会让发布者看出学生被处理过），
-- 但锁定期间不能接受（检查顺序 bad_transition → adults_only_accept → sharing_locked）；拒绝和屏蔽照常。
-- 加锁顺序（发布者 → 学生设置 → 邀请）：先不加锁读出这条（发给本人的）邀请的发布者，对发布者行加 for key share
-- （过程中它不会被删除；和别处的 for no key update 不冲突），发布者行不在了 → not_found；再锁设置行、再锁邀请。
drop function if exists public.connect_respond_invitation(uuid, text, text);

create or replace function public.connect_respond_invitation(p_invitation uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_handle uuid;
  v_locked boolean;
  v_status text;
  v_publisher uuid;
  v_quest uuid;
  v_band text;
  v_pub_status text;
  v_quest_status text;
begin
  if v_uid is null then
    raise exception 'connect:not_signed_in';
  end if;
  select i.publisher_id into v_publisher
    from public.connect_invitations i
    join public.connect_talent_settings s on s.share_handle = i.share_handle
    where i.id = p_invitation and s.account_id = v_uid;
  if not found then
    raise exception 'connect:not_found';
  end if;
  perform 1 from public.connect_publishers p where p.account_id = v_publisher for key share;
  if not found then
    raise exception 'connect:not_found';
  end if;
  select s.share_handle, s.locked_by_review into v_handle, v_locked
    from public.connect_talent_settings s
    where s.account_id = v_uid
    for update;
  if v_handle is null then
    raise exception 'connect:not_found';
  end if;
  select i.status, i.publisher_id, i.quest_id into v_status, v_publisher, v_quest
    from public.connect_invitations i
    where i.id = p_invitation and i.share_handle = v_handle
    for update;
  if not found or v_status = 'withdrawn' then
    raise exception 'connect:not_found';
  end if;
  if p_action is null or p_action not in ('accept', 'decline', 'block') then
    raise exception 'connect:bad_action';
  end if;

  if p_action = 'accept' then
    if v_status <> 'pending' then
      raise exception 'connect:bad_transition';
    end if;
    select a.age_band into v_band from public.accounts a where a.id = v_uid;
    if v_band is distinct from '18_plus' then
      raise exception 'connect:adults_only_accept';
    end if;
    if v_locked then
      raise exception 'connect:sharing_locked';
    end if;
    select p.status into v_pub_status from public.connect_publishers p where p.account_id = v_publisher;
    select q.status into v_quest_status from public.connect_quests q where q.id = v_quest;
    if v_pub_status is distinct from 'verified' or v_quest_status is distinct from 'published' then
      raise exception 'connect:no_longer_available';
    end if;
    update public.connect_invitations
      set status = 'accepted', responded_at = now()
      where id = p_invitation;
  elsif p_action = 'decline' then
    if v_status not in ('pending', 'accepted') then
      raise exception 'connect:bad_transition';
    end if;
    update public.connect_invitations
      set status = 'declined', responded_at = now()
      where id = p_invitation;
  else
    insert into public.connect_blocks (share_handle, publisher_id)
    values (v_handle, v_publisher)
    on conflict do nothing;
    update public.connect_invitations
      set status = 'blocked', responded_at = now()
      where publisher_id = v_publisher
        and share_handle = v_handle
        and status in ('pending', 'accepted', 'declined');
  end if;
end;
$$;

revoke all on function public.connect_respond_invitation(uuid, text) from public;
revoke all on function public.connect_respond_invitation(uuid, text) from anon;
grant execute on function public.connect_respond_invitation(uuid, text) to authenticated;

-- ───────── 解除屏蔽 ─────────
-- 删除本人对这个发布者的屏蔽；这个发布者发给本人、状态为已屏蔽的邀请改回已拒绝（不恢复成待回应）。
-- 没有设置行或没有屏蔽时什么都不做。
create or replace function public.connect_unblock_publisher(p_publisher uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_handle uuid;
begin
  select s.share_handle into v_handle
    from public.connect_talent_settings s
    where s.account_id = v_uid
    for update;
  if v_handle is null then
    return;
  end if;
  delete from public.connect_blocks
    where share_handle = v_handle and publisher_id = p_publisher;
  update public.connect_invitations
    set status = 'declined', responded_at = now()
    where share_handle = v_handle and publisher_id = p_publisher and status = 'blocked';
end;
$$;

revoke all on function public.connect_unblock_publisher(uuid) from public;
revoke all on function public.connect_unblock_publisher(uuid) from anon;
grant execute on function public.connect_unblock_publisher(uuid) to authenticated;

-- ───────── 学生的收件箱 ─────────
-- 本人收到的邀请（发布者撤回的除外），新的在前。任务和发布者的状态照实给；内容只给审核过、此刻仍然有效的：
-- 任务标题、截止日期、链接只在任务已发布且发布者已核实时给，否则为空（撤回成草稿后改过的文字、被停用的发布者
-- 写的文字都不会出现在收件箱里）；发布者名称和种类只在发布者已核实时给，否则为空。
-- 没有账号的会话没有设置行，所以什么都读不到。以前的版本多返回一列 student_contact：返回类型变了，先删掉再建。
drop function if exists public.connect_my_invitations();

create or replace function public.connect_my_invitations()
returns table (
  id uuid,
  status text,
  sent_at timestamptz,
  responded_at timestamptz,
  quest_id uuid,
  quest_title text,
  quest_deadline date,
  quest_source_url text,
  quest_status text,
  publisher_id uuid,
  publisher_name text,
  publisher_kind text,
  publisher_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.status, i.sent_at, i.responded_at,
         q.id,
         case when q.status = 'published' and p.status = 'verified' then q.title end,
         case when q.status = 'published' and p.status = 'verified' then q.deadline end,
         case when q.status = 'published' and p.status = 'verified' then q.source_url end,
         q.status,
         p.account_id,
         case when p.status = 'verified' then p.display_name end,
         case when p.status = 'verified' then p.kind end,
         p.status
  from public.connect_invitations i
  join public.connect_talent_settings s on s.share_handle = i.share_handle
  join public.connect_quests q on q.id = i.quest_id
  join public.connect_publishers p on p.account_id = i.publisher_id
  where s.account_id = auth.uid()
    and i.status <> 'withdrawn'
  order by i.sent_at desc, i.id;
$$;

revoke all on function public.connect_my_invitations() from public;
revoke all on function public.connect_my_invitations() from anon;
grant execute on function public.connect_my_invitations() to authenticated;

-- ───────── 发布者状态变化 → 邀请 ─────────
-- 发布者不再是已核实（降为未核实或被停用）：它的待回应邀请全部撤回。
-- （被停用时它已发布的任务退回审核中，见 connect_0001 的 connect_publishers_suspend_quests。）
-- 定义在这个文件里，所以 connect_0001 单独运行时不依赖邀请表。
create or replace function public.connect_publishers_status_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'verified' then
    update public.connect_invitations
      set status = 'withdrawn'
      where publisher_id = new.account_id and status = 'pending';
  end if;
  return null;
end;
$$;

drop trigger if exists connect_publishers_status_changed on public.connect_publishers;
create trigger connect_publishers_status_changed after update on public.connect_publishers
  for each row execute function public.connect_publishers_status_changed();

revoke all on function public.connect_publishers_status_changed() from public;
revoke all on function public.connect_publishers_status_changed() from anon;
revoke all on function public.connect_publishers_status_changed() from authenticated;

-- ───────── 任务状态变化 → 邀请 ─────────
-- 任务不再是已发布（撤回为草稿、被下架）：指向它的待回应邀请全部撤回。
create or replace function public.connect_quests_status_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'published' and new.status <> 'published' then
    update public.connect_invitations
      set status = 'withdrawn'
      where quest_id = new.id and status = 'pending';
  end if;
  return null;
end;
$$;

drop trigger if exists connect_quests_status_changed on public.connect_quests;
create trigger connect_quests_status_changed after update on public.connect_quests
  for each row execute function public.connect_quests_status_changed();

revoke all on function public.connect_quests_status_changed() from public;
revoke all on function public.connect_quests_status_changed() from anon;
revoke all on function public.connect_quests_status_changed() from authenticated;

-- ───────── 账号年龄段改为未成年 → 停用发布者、关掉分享、清掉说明 ─────────
-- 年龄段由 admin 用服务端密钥修改。只在年龄段真的改变、而且改成不是 18_plus 时执行（触发器的 when 条件），
-- 账号的其他修改不会碰分享设置：
-- - 这个账号如果是发布者、还没被停用 → 停用（发布者必须是成年账号），写一条审核记录（没有审核人）；
--   发布者状态触发器随即撤回它的待回应邀请，已发布的任务退回审核中。
-- - 分享关掉（要再打开得先确认和可信任的大人谈过），合作说明清空、share_note 关闭（卡片随即删除）。
-- - 本人已接受的邀请改为已拒绝：发布者看到的和普通的拒绝一样，看不出是年龄段更正。
-- 按加锁顺序先改发布者，再改学生设置和邀请。
create or replace function public.connect_accounts_minor_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.age_band is distinct from '18_plus' then
    update public.connect_publishers
      set status = 'suspended', suspended_at = now()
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

drop trigger if exists connect_accounts_minor_cleanup on public.accounts;
create trigger connect_accounts_minor_cleanup after update of age_band on public.accounts
  for each row
  when (old.age_band is distinct from new.age_band and new.age_band is distinct from '18_plus')
  execute function public.connect_accounts_minor_cleanup();

revoke all on function public.connect_accounts_minor_cleanup() from public;
revoke all on function public.connect_accounts_minor_cleanup() from anon;
revoke all on function public.connect_accounts_minor_cleanup() from authenticated;
