/**
 * 主办方账号与云端汇总（C6）的规则，与 supabase/migrations/organizer_0001_teams_and_summaries.sql、
 * organizer_0002_outcome_stats.sql 一一对应（migration.test.ts 比对清单和上限，*.db.test.ts 在真的数据库里比对拒绝代码）。
 * 页面用它们在发请求之前给出同样的结论；数据库是最后的把关，这里不替代它。
 *
 * - 错误代码：数据库 `raise exception 'organizer:<code>'`，organizerErrorCode 从错误信息里取出代码（ORGANIZER_ERROR_CODES）。
 * - 谁是主办方：角色里有 organizer，而且年龄段确切是 18_plus（isOrganizerAccount；拿不准一律不是）。
 * - 上限：ORGANIZER_LIMITS（每个账号 50 份汇总、5 个团队，每个团队 20 人）。
 * - 文字：团队名去首尾空格后 2–80 个字符，汇总标题 1–80 个字符（按码点数，与 Postgres 的 char_length 相同；
 *   去掉的只是空格，与 Postgres 的 btrim 相同）；不能有控制字符和看不见的字符，组合附加符号不能连着超过 3 个，
 *   至少 2 个字母或数字（与 SQL 的 organizer_text_problem 相同，码点范围 TEXT_FORBIDDEN_RANGES、TEXT_COMBINING_RANGES、
 *   TEXT_LETTER_RANGES 两边一字不差）。挡不住的见 TEXT_LETTER_RANGES 的说明（别的文字里长得一样的字母等）。
 *   标题和团队名是主办方自己打的自由文字（团队名队友读得到；标题只有主人读得到，数据库不给别人这一列）；这些规则挡不住
 *   有人在那里打学生的名字，页面要提醒。
 * - 离开团队、删除自己的汇总只要求登录、有账号（accountRefusal），不要求主办方角色；其余都要求主办方（callerRefusal）。
 * - 结果统计只按已经结束的自然月给（closedOutcomePeriod）：月份必须早于「UTC 现在减 14 小时」所在的月份，
 *   也就是这个月在所有时区都结束了、学生不能再提交。没有自定义时间段、没有筛选（合同：防止两次查询相减）。
 * - 拒绝的镜像函数（createTeamRefusal、joinTeamRefusal、saveSummaryRefusal、shareSummaryRefusal、leaveTeamRefusal、
 *   removeMemberRefusal、ownerActionRefusal、deleteSummaryRefusal）按 SQL 的检查顺序给出第一个拒绝代码；事实不确定时按拒绝处理
 *   （布尔事实只有显式的 true / false 才算数）。
 * - isOutcomeMonthAggregate：检查 organizer_outcome_month 返回的 JSON 是不是 aggregateOutcomeSummaries 真的能给出的结果
 *   （形状对、每个数字都是档位或压制、没有不可能的档位，例如给出的格子是「fewer than 10」），不是就不交给页面。
 *
 * 纯函数：不读时钟（现在的时间由调用方传入）、不修改输入；返回代码，不返回句子（页面自己写文字）。
 */
import { BAND_WIDTH } from '../joint/bands';
import {
  OUTCOME_CELL_CAP,
  OUTCOME_MIN_GROUP_SIZE,
  type BandedCount,
  type OutcomeAggregate,
} from '../outcomes';
import { OUTCOME_STAGES } from '../types';
import { OPPORTUNITY_CATEGORIES } from '../validation';
import { summaryProblem } from './summary';

// ───────────────────────────── 错误代码 ─────────────────────────────

/** 数据库会抛的全部代码（`organizer:<code>`）。 */
export const ORGANIZER_ERROR_CODES = [
  'not_signed_in',
  'no_account',
  'not_organizer',
  'invalid_input',
  'not_summary',
  'list_too_small',
  'limit_reached',
  'not_found',
  'not_member',
  'not_owner',
  'team_full',
  'already_member',
  'owner_cannot_leave',
  'bad_period',
  'period_not_closed',
] as const;

export type OrganizerErrorCode = (typeof ORGANIZER_ERROR_CODES)[number];

const ERROR_CODE_RE = /organizer:([a-z0-9_]+)/g;

function isOneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === 'string' && (list as readonly string[]).includes(v);
}

/**
 * 从数据库的错误信息里取出代码：信息里任何位置的 `organizer:<code>` 都认（有几个时取第一个认识的）；
 * 不是字符串、没有这个前缀、或代码不在 ORGANIZER_ERROR_CODES 里时为 'unknown'。
 */
export function organizerErrorCode(message: unknown): OrganizerErrorCode | 'unknown' {
  if (typeof message !== 'string') return 'unknown';
  for (const m of message.matchAll(ERROR_CODE_RE)) {
    if (isOneOf(ORGANIZER_ERROR_CODES, m[1])) return m[1];
  }
  return 'unknown';
}

// ───────────────────────────── 上限与清单 ─────────────────────────────

/** 与 SQL 的 organizer_limit(p_name) 相同。 */
export const ORGANIZER_LIMITS = {
  summaries_per_account: 50,
  teams_per_account: 5,
  members_per_team: 20,
} as const;

export type OrganizerLimitName = keyof typeof ORGANIZER_LIMITS;

/** 团队里的角色（organizer_team_members.role）。 */
export const TEAM_ROLES = ['owner', 'member'] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

/** 文字长度（去首尾空格后，按码点数）。 */
export const ORGANIZER_TEXT = {
  team_name_min: 2,
  team_name_max: 80,
  title_min: 1,
  title_max: 80,
} as const;

// ───────────────────────────── 账号 ─────────────────────────────

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * 是不是主办方账号：roles 里有 'organizer'（由管理员用服务端密钥设置），而且 age_band 确切是 '18_plus'。
 * 与 SQL 的 organizer_is_organizer() 相同。账号缺、roles 不是数组、年龄段是别的值：都不是。
 */
export function isOrganizerAccount(account: unknown): boolean {
  if (!isRecord(account)) return false;
  return account.age_band === '18_plus' && Array.isArray(account.roles) && account.roles.includes('organizer');
}

/** 调用者：是否登录，以及账号（没有账号时为 null）。 */
export interface OrganizerCaller {
  signedIn: boolean;
  account: { age_band: unknown; roles: unknown } | null;
}

/**
 * 离开团队、删除自己的汇总开头的两项检查（SQL 的 organizer_account_caller）：not_signed_in → no_account。
 * 不看角色：不再是主办方的人也能把自己的东西拿出来。
 */
export function accountRefusal(caller: OrganizerCaller): 'not_signed_in' | 'no_account' | null {
  if (!isRecord(caller) || caller.signedIn !== true) return 'not_signed_in';
  if (!isRecord(caller.account)) return 'no_account';
  return null;
}

/** 其余函数开头的三项检查（SQL 的 organizer_caller）：not_signed_in → no_account → not_organizer。 */
export function callerRefusal(caller: OrganizerCaller): 'not_signed_in' | 'no_account' | 'not_organizer' | null {
  const who = accountRefusal(caller);
  if (who !== null) return who;
  if (!isOrganizerAccount(caller.account)) return 'not_organizer';
  return null;
}

// ───────────────────────────── 文字 ─────────────────────────────

/** Postgres 的 btrim(text)：只去首尾的空格（U+0020），不去制表符、换行。 */
export function btrim(s: string): string {
  return s.replace(/^ +| +$/g, '');
}

/** 码点数（与 Postgres 的 char_length 相同）。 */
const charLength = (s: string) => [...s].length;

/** 码点范围 [起, 止]（含两端）。 */
export type CodePointRange = readonly [number, number];

/**
 * 不允许出现在团队名和标题里的字符（看不见、或者显示成空白）：Unicode 17 的 Cc、Cf（零宽字符、双向控制符、BOM 等）、
 * Zl、Zp，U+0020 以外的 Zs（不换行空格、全角空格等），所有已分配的 Default_Ignorable_Code_Point（组合字形连接符 U+034F、
 * 谚文填充符 U+115F U+1160 U+3164 U+FFA0、高棉文固有元音 U+17B4–U+17B5、蒙古文自由变体选择符 U+180B–U+180F、
 * 变体选择符 U+FE00–U+FE0F U+E0100–U+E01EF 等），再加上盲文空白 U+2800 和音乐符号空符头 U+1D159。
 * 与 SQL 的 organizer_text_problem 的第一个正则一字不差（migration.test.ts 比对），写死成范围、不用 \p{…}：
 * 数据库不能随 Node 的 Unicode 版本变（rules.test.ts 检查它正好是上面这些）。
 */
export const TEXT_FORBIDDEN_RANGES: readonly CodePointRange[] = [
  [0x0000, 0x001f],
  [0x007f, 0x00a0],
  [0x00ad, 0x00ad],
  [0x034f, 0x034f],
  [0x0600, 0x0605],
  [0x061c, 0x061c],
  [0x06dd, 0x06dd],
  [0x070f, 0x070f],
  [0x0890, 0x0891],
  [0x08e2, 0x08e2],
  [0x115f, 0x1160],
  [0x1680, 0x1680],
  [0x17b4, 0x17b5],
  [0x180b, 0x180f],
  [0x2000, 0x200f],
  [0x2028, 0x202f],
  [0x205f, 0x2064],
  [0x2066, 0x206f],
  [0x2800, 0x2800],
  [0x3000, 0x3000],
  [0x3164, 0x3164],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
  [0xffa0, 0xffa0],
  [0xfff9, 0xfffb],
  [0x110bd, 0x110bd],
  [0x110cd, 0x110cd],
  [0x13430, 0x1343f],
  [0x1bca0, 0x1bca3],
  [0x1d159, 0x1d159],
  [0x1d173, 0x1d17a],
  [0xe0001, 0xe0001],
  [0xe0020, 0xe007f],
  [0xe0100, 0xe01ef],
];

/**
 * 组合附加符号（叠在前一个字符上显示）：通用的五个组合符号区——U+0300–U+036F、U+1AB0–U+1AFF、U+1DC0–U+1DFF、
 * U+20D0–U+20FF、U+FE20–U+FE2F（可以叠在任何字母上，「Zalgo」乱码就是用它们堆出来的）——加上西里尔文的组合符号
 * U+0483–U+0489、希伯来文的点和吟诵符号（U+0591–U+05BD U+05BF U+05C1–U+05C2 U+05C4–U+05C5 U+05C7）、
 * 阿拉伯文的元音符号和小字母（U+0610–U+061A U+064B–U+065F U+0670 U+06D6–U+06DC U+06DF–U+06E4 U+06E7–U+06E8
 * U+06EA–U+06ED）。这三种文字的这些符号都是可写可不写的标注，字母本身另有码点。
 * 印度系等文字的元音符号是音节必需的部分，不在这里（仍算字母）。
 * 这些符号不算字母或数字；连着超过 TEXT_MAX_COMBINING_RUN 个 → bad_characters。
 */
export const TEXT_COMBINING_RANGES: readonly CodePointRange[] = [
  [0x0300, 0x036f],
  [0x0483, 0x0489],
  [0x0591, 0x05bd],
  [0x05bf, 0x05bf],
  [0x05c1, 0x05c2],
  [0x05c4, 0x05c5],
  [0x05c7, 0x05c7],
  [0x0610, 0x061a],
  [0x064b, 0x065f],
  [0x0670, 0x0670],
  [0x06d6, 0x06dc],
  [0x06df, 0x06e4],
  [0x06e7, 0x06e8],
  [0x06ea, 0x06ed],
  [0x1ab0, 0x1aff],
  [0x1dc0, 0x1dff],
  [0x20d0, 0x20ff],
  [0xfe20, 0xfe2f],
];

/** 组合附加符号最多连着这么多个（越南文一个字母上最多两个，希伯来文的点加吟诵符号通常不超过三个）。 */
export const TEXT_MAX_COMBINING_RUN = 3;

/**
 * 算作「字母或数字」的字符（按块近似，不逐字查 Unicode 类别）：ASCII 的 0-9 A-Z a-z，加上 U+00C0 起的字符，
 * 但不算 TEXT_FORBIDDEN_RANGES、TEXT_COMBINING_RANGES、× ÷、标点和符号 U+2000–U+2BFF、补充标点 U+2E00–U+2E7F、
 * 中日韩标点 U+3000–U+3004 U+3008–U+3020 U+3030 U+303D–U+303F、代理区和私用区 U+D800–U+F8FF、
 * 变体选择符和竖排 / 小写标点 U+FE00–U+FE6F、全角标点和符号 U+FF01–U+FF0F U+FF1A–U+FF20 U+FF3B–U+FF40 U+FF5B–U+FF65
 * U+FFE0–U+FFFF、表情和符号 U+1F000–U+1FBFF、标签和变体选择符补充 U+E0000–U+E0FFF、补充私用区 U+F0000–U+10FFFF
 * （rules.test.ts 从这段说明重新算出这些范围）。与 SQL 的 organizer_text_problem 的第三个正则一字不差。
 * 它拦住只有空白、标点、符号、表情或组合符号的名字；各种文字的字母、汉字、假名都算。
 *
 * 这些规则挡不住的（照实写下）：
 * - 别的文字里长得一样的字母（例如西里尔文的 а、о 冒充拉丁文的 a、o）：它们本来就是字母；
 * - 文字区块里还没有分配的码点（例如 U+0378）：按块近似，算作字母，通常显示成方框；
 * - 很宽的字形（例如 U+FDFD 一个字就很长）：长度按码点数算，80 个这样的字可以很宽；
 * - 印度系等文字的元音符号、标点和符号区以外零散的符号：按块近似，算作字母；
 * - 当然也挡不住在名字里打学生的名字（见文件头）。
 */
export const TEXT_LETTER_RANGES: readonly CodePointRange[] = [
  [0x0030, 0x0039],
  [0x0041, 0x005a],
  [0x0061, 0x007a],
  [0x00c0, 0x00d6],
  [0x00d8, 0x00f6],
  [0x00f8, 0x02ff],
  [0x0370, 0x0482],
  [0x048a, 0x0590],
  [0x05be, 0x05be],
  [0x05c0, 0x05c0],
  [0x05c3, 0x05c3],
  [0x05c6, 0x05c6],
  [0x05c8, 0x05ff],
  [0x0606, 0x060f],
  [0x061b, 0x061b],
  [0x061d, 0x064a],
  [0x0660, 0x066f],
  [0x0671, 0x06d5],
  [0x06de, 0x06de],
  [0x06e5, 0x06e6],
  [0x06e9, 0x06e9],
  [0x06ee, 0x070e],
  [0x0710, 0x088f],
  [0x0892, 0x08e1],
  [0x08e3, 0x115e],
  [0x1161, 0x167f],
  [0x1681, 0x17b3],
  [0x17b6, 0x180a],
  [0x1810, 0x1aaf],
  [0x1b00, 0x1dbf],
  [0x1e00, 0x1fff],
  [0x2c00, 0x2dff],
  [0x2e80, 0x2fff],
  [0x3005, 0x3007],
  [0x3021, 0x302f],
  [0x3031, 0x303c],
  [0x3040, 0x3163],
  [0x3165, 0xd7ff],
  [0xf900, 0xfdff],
  [0xfe70, 0xfefe],
  [0xff00, 0xff00],
  [0xff10, 0xff19],
  [0xff21, 0xff3a],
  [0xff41, 0xff5a],
  [0xff66, 0xff9f],
  [0xffa1, 0xffdf],
  [0x10000, 0x110bc],
  [0x110be, 0x110cc],
  [0x110ce, 0x1342f],
  [0x13440, 0x1bc9f],
  [0x1bca4, 0x1d158],
  [0x1d15a, 0x1d172],
  [0x1d17b, 0x1efff],
  [0x1fc00, 0xdffff],
  [0xe1000, 0xeffff],
];

/** 团队名和标题里至少要有这么多个「字母或数字」。 */
export const TEXT_MIN_LETTERS = 2;

const hexCp = (n: number) => `\\u{${n.toString(16)}}`;
const charClass = (ranges: readonly CodePointRange[]) => ranges.map(([a, b]) => (a === b ? hexCp(a) : `${hexCp(a)}-${hexCp(b)}`)).join('');
/** 不允许的字符，加上落单的代理项（JS 字符串里才有；Postgres 的文字放不下它们，请求根本发不出去）。 */
const FORBIDDEN_RE = new RegExp(`[${charClass(TEXT_FORBIDDEN_RANGES)}\\u{d800}-\\u{dfff}]`, 'u');
const LETTER_RE = new RegExp(`[${charClass(TEXT_LETTER_RANGES)}]`, 'gu');
const COMBINING_RUN_RE = new RegExp(`[${charClass(TEXT_COMBINING_RANGES)}]{${TEXT_MAX_COMBINING_RUN + 1}}`, 'u');

export type TextProblem = 'missing' | 'too_short' | 'too_long' | 'bad_characters';

/**
 * 与 SQL 的 organizer_text_problem(p_text, p_min, p_max) 相同的顺序：missing → too_short → too_long →
 * bad_characters（不允许的字符 → 组合符号连着超过 3 个 → 字母或数字少于 2 个）。
 */
function textProblem(v: unknown, min: number, max: number): TextProblem | null {
  if (typeof v !== 'string') return 'missing';
  const n = charLength(btrim(v));
  if (n < min) return 'too_short';
  if (n > max) return 'too_long';
  if (FORBIDDEN_RE.test(v)) return 'bad_characters';
  if (COMBINING_RUN_RE.test(v)) return 'bad_characters';
  if ((v.match(LETTER_RE) ?? []).length < TEXT_MIN_LETTERS) return 'bad_characters';
  return null;
}

/**
 * 汇总标题：去首尾空格后 1–80 个字符；没有控制字符和看不见的字符；组合符号不连着超过 3 个；至少 2 个字母或数字。
 * 不是字符串 → missing；空白 → too_short；太长 → too_long；字符不对（包括只有 1 个字母，比如 'A'）→ bad_characters。
 * 数据库存去掉空格后的标题。
 */
export function titleProblem(title: unknown): TextProblem | null {
  return textProblem(title, ORGANIZER_TEXT.title_min, ORGANIZER_TEXT.title_max);
}

/** 团队名：去首尾空格后 2–80 个字符；其余同 titleProblem。 */
export function teamNameProblem(name: unknown): TextProblem | null {
  return textProblem(name, ORGANIZER_TEXT.team_name_min, ORGANIZER_TEXT.team_name_max);
}

// ───────────────────────────── 拒绝的镜像（按 SQL 的检查顺序） ─────────────────────────────

/** 计数：不是非负整数时按「已经到上限」处理。 */
const atLimit = (count: unknown, limit: number) => !(typeof count === 'number' && Number.isInteger(count) && count >= 0 && count < limit);

/** organizer_create_team：调用者 → invalid_input（团队名）→ limit_reached（已经属于 teams_per_account 个团队）。 */
export function createTeamRefusal(facts: { caller: OrganizerCaller; name: unknown; teamCount: number }): OrganizerErrorCode | null {
  const f = isRecord(facts) ? facts : ({} as Record<string, unknown>);
  const who = callerRefusal(f.caller as OrganizerCaller);
  if (who !== null) return who;
  if (teamNameProblem(f.name) !== null) return 'invalid_input';
  if (atLimit(f.teamCount, ORGANIZER_LIMITS.teams_per_account)) return 'limit_reached';
  return null;
}

/**
 * organizer_join_team：调用者 → not_found（没有这个邀请码）→ already_member → team_full（已有 members_per_team 人）
 * → limit_reached（调用者已经属于 teams_per_account 个团队）。
 */
export function joinTeamRefusal(facts: {
  caller: OrganizerCaller;
  codeFound: boolean;
  alreadyMember: boolean;
  memberCount: number;
  teamCount: number;
}): OrganizerErrorCode | null {
  const f = isRecord(facts) ? facts : ({} as Record<string, unknown>);
  const who = callerRefusal(f.caller as OrganizerCaller);
  if (who !== null) return who;
  if (f.codeFound !== true) return 'not_found';
  if (f.alreadyMember !== false) return 'already_member';
  if (atLimit(f.memberCount, ORGANIZER_LIMITS.members_per_team)) return 'team_full';
  if (atLimit(f.teamCount, ORGANIZER_LIMITS.teams_per_account)) return 'limit_reached';
  return null;
}

/**
 * organizer_save_summary：调用者 → invalid_input（标题）→ not_summary / list_too_small（汇总，见 ./summary 的 summaryProblem）
 * → not_member（给了团队、调用者不在里面）→ limit_reached（已有 summaries_per_account 份自己的汇总）。
 * teamMember：没有给团队时为 null；给了团队时是「调用者是不是成员」。
 */
export function saveSummaryRefusal(facts: {
  caller: OrganizerCaller;
  title: unknown;
  summary: unknown;
  teamMember: boolean | null;
  ownSummaries: number;
}): OrganizerErrorCode | null {
  const f = isRecord(facts) ? facts : ({} as Record<string, unknown>);
  const who = callerRefusal(f.caller as OrganizerCaller);
  if (who !== null) return who;
  if (titleProblem(f.title) !== null) return 'invalid_input';
  const shape = summaryProblem(f.summary);
  if (shape !== null) return shape;
  if (f.teamMember !== null && f.teamMember !== true) return 'not_member';
  if (atLimit(f.ownSummaries, ORGANIZER_LIMITS.summaries_per_account)) return 'limit_reached';
  return null;
}

/**
 * organizer_share_summary：调用者 → not_found（不是自己的汇总，或不存在）→ not_member（给了团队、调用者不在里面；
 * 团队为 null = 停止分享，不检查）。
 */
export function shareSummaryRefusal(facts: { caller: OrganizerCaller; ownSummary: boolean; teamMember: boolean | null }): OrganizerErrorCode | null {
  const f = isRecord(facts) ? facts : ({} as Record<string, unknown>);
  const who = callerRefusal(f.caller as OrganizerCaller);
  if (who !== null) return who;
  if (f.ownSummary !== true) return 'not_found';
  if (f.teamMember !== null && f.teamMember !== true) return 'not_member';
  return null;
}

/** 调用者在团队里的角色；不是成员（或团队不存在）时为 null。 */
type RoleFact = TeamRole | null;

/**
 * 只有团队所有者能做的事（organizer_team_code、organizer_reset_team_code、organizer_delete_team）：
 * 调用者 → not_found（不是成员，或团队不存在）→ not_owner。
 */
export function ownerActionRefusal(facts: { caller: OrganizerCaller; role: RoleFact }): OrganizerErrorCode | null {
  const f = isRecord(facts) ? facts : ({} as Record<string, unknown>);
  const who = callerRefusal(f.caller as OrganizerCaller);
  if (who !== null) return who;
  if (!isOneOf(TEAM_ROLES, f.role)) return 'not_found';
  if (f.role !== 'owner') return 'not_owner';
  return null;
}

/**
 * organizer_leave_team：调用者（只看登录和账号，不看主办方角色：accountRefusal）→ not_member → owner_cannot_leave
 * （所有者要删除团队）。离开的成员可以用同一个邀请码再加入；所有者要防止这一点，就换一个邀请码。
 */
export function leaveTeamRefusal(facts: { caller: OrganizerCaller; role: RoleFact }): OrganizerErrorCode | null {
  const f = isRecord(facts) ? facts : ({} as Record<string, unknown>);
  const who = accountRefusal(f.caller as OrganizerCaller);
  if (who !== null) return who;
  if (!isOneOf(TEAM_ROLES, f.role)) return 'not_member';
  if (f.role !== 'member') return 'owner_cannot_leave';
  return null;
}

/** organizer_delete_summary：调用者（只看登录和账号，不看主办方角色：accountRefusal）→ not_found（不是自己的汇总，或不存在）。 */
export function deleteSummaryRefusal(facts: { caller: OrganizerCaller; ownSummary: boolean }): OrganizerErrorCode | null {
  const f = isRecord(facts) ? facts : ({} as Record<string, unknown>);
  const who = accountRefusal(f.caller as OrganizerCaller);
  if (who !== null) return who;
  if (f.ownSummary !== true) return 'not_found';
  return null;
}

/**
 * organizer_remove_member：调用者 → not_found / not_owner（同 ownerActionRefusal）→ owner_cannot_leave（要移除的是自己）
 * → not_member（要移除的人不在团队里）。targetRole：要移除的人的角色，不是成员时为 null。
 */
export function removeMemberRefusal(facts: {
  caller: OrganizerCaller;
  role: RoleFact;
  targetIsSelf: boolean;
  targetRole: RoleFact;
}): OrganizerErrorCode | null {
  const f = isRecord(facts) ? facts : ({} as Record<string, unknown>);
  const owner = ownerActionRefusal({ caller: f.caller as OrganizerCaller, role: f.role as RoleFact });
  if (owner !== null) return owner;
  if (f.targetIsSelf !== false) return 'owner_cannot_leave';
  if (!isOneOf(TEAM_ROLES, f.targetRole)) return 'not_member';
  return null;
}

// ───────────────────────────── 结果统计的月份 ─────────────────────────────

const PERIOD_RE = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
const NOW_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}(?::?\d{2})?)$/;
const HOUR_MS = 3_600_000;

/** 合法的月份写法 `YYYY-MM`（与 SQL 的 bad_period 检查相同）。 */
export function isOutcomePeriod(v: unknown): v is string {
  return typeof v === 'string' && PERIOD_RE.test(v);
}

/** ISO 时间戳（带时区：Z 或 ±HH:MM）→ 自 1970 起的毫秒；写法不对或日期不存在时为 null。不读时钟。 */
function parseInstant(iso: unknown): number | null {
  const m = typeof iso === 'string' ? NOW_RE.exec(iso) : null;
  if (!m) return null;
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate() || h > 23 || mi > 59 || s > 59) return null;
  let offsetMin = 0;
  if (m[7] !== 'Z') {
    const sign = m[7][0] === '-' ? -1 : 1;
    const digits = m[7].slice(1).replace(':', '');
    const oh = Number(digits.slice(0, 2));
    const om = digits.length > 2 ? Number(digits.slice(2, 4)) : 0;
    if (oh > 15 || om > 59) return null;
    offsetMin = sign * (oh * 60 + om);
  }
  const t = Date.UTC(y, mo - 1, d, h, mi, s) - offsetMin * 60_000;
  return Number.isFinite(t) ? t : null;
}

/** 「UTC 现在减 14 小时」所在的月份 `YYYY-MM`：早于它的月份都已经结束（SQL 的 to_char(... - interval '14 hours', 'YYYY-MM')）。 */
function openMonth(nowUtcIso: string): string | null {
  const t = parseInstant(nowUtcIso);
  if (t === null) return null;
  const d = new Date(t - 14 * HOUR_MS);
  const y = d.getUTCFullYear();
  if (y < 1 || y > 9999) return null;
  return `${String(y).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * 这个月份的结果统计能不能给（organizer_outcome_month 的规则）：写法合法，而且早于「UTC 现在减 14 小时」所在的月份。
 * nowUtcIso 由调用方传（例如服务器给的时间）；写法不对时按不能给处理。
 */
export function closedOutcomePeriod(period: unknown, nowUtcIso: string): boolean {
  return outcomePeriodRefusal(period, nowUtcIso) === null;
}

/** organizer_outcome_month 在调用者检查之后的两项：bad_period → period_not_closed（现在的时间写法不对也算没结束）。 */
export function outcomePeriodRefusal(period: unknown, nowUtcIso: string): 'bad_period' | 'period_not_closed' | null {
  if (!isOutcomePeriod(period)) return 'bad_period';
  const open = openMonth(nowUtcIso);
  if (open === null || !(period < open)) return 'period_not_closed';
  return null;
}

/** 最近一个已经结束的月份（页面的默认选择）；现在的时间写法不对时为 null。 */
export function latestClosedOutcomePeriod(nowUtcIso: string): string | null {
  const open = openMonth(nowUtcIso);
  if (open === null) return null;
  const [y, m] = open.split('-').map(Number);
  const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
  if (prev.y < 1) return null;
  return `${String(prev.y).padStart(4, '0')}-${String(prev.m).padStart(2, '0')}`;
}

// ───────────────────────────── 结果统计的形状 ─────────────────────────────

const AGGREGATE_KEYS = 'categories,min_group_size,period_from,period_to,record_count,rejected,stages,suppressed';
const keysOf = (v: Record<string, unknown>) => Object.keys(v).sort().join(',');
const sameKeys = (v: Record<string, unknown>, keys: readonly string[]) => keysOf(v) === [...keys].sort().join(',');

const isSuppressedValue = (v: unknown) => isRecord(v) && keysOf(v) === 'suppressed' && v.suppressed === true;
const isZeroBand = (v: unknown) => isRecord(v) && keysOf(v) === 'kind' && v.kind === 'zero';
const isFewerBand = (v: unknown) => isRecord(v) && keysOf(v) === 'kind,limit' && v.kind === 'fewer_than' && v.limit === BAND_WIDTH;
/** 宽度 10 的一档：low 是 10 的正整数倍，high = low + 9。 */
const isRangeBand = (v: unknown): v is { kind: 'range'; low: number; high: number } =>
  isRecord(v) &&
  keysOf(v) === 'high,kind,low' &&
  v.kind === 'range' &&
  typeof v.low === 'number' &&
  Number.isSafeInteger(v.low) &&
  v.low >= BAND_WIDTH &&
  v.low % BAND_WIDTH === 0 &&
  v.high === v.low + BAND_WIDTH - 1;
const isBanded = (v: unknown): v is BandedCount => isSuppressedValue(v) || isZeroBand(v) || isFewerBand(v) || isRangeBand(v);

/**
 * organizer_outcome_month 的返回值是不是 aggregateOutcomeSummaries 真的能给出的结果（OutcomeAggregate）。
 * 不可能出现的值一律不交给页面（fetchOutcomeMonth 返回 bad_response）：
 * - 每一层的键正好是这些（阶段 = OUTCOME_STAGES，类别 = OPPORTUNITY_CATEGORIES，来源 self_reported / simulated 分开）；
 * - 每个数字正好是 { suppressed: true } 或一个档位（{ kind: 'zero' }、{ kind: 'fewer_than', limit: 10 }、
 *   { kind: 'range', low: 10 的倍数, high: low + 9 }），没有确切值；verified 一律为 null；
 *   min_group_size 正好是 OUTCOME_MIN_GROUP_SIZE（10，数据库和页面都用这个值）；
 * - suppressed 为 true 时所有数字（含记录数、rejected）都被压制、没有月份范围；为 false 时记录数是一档（不少于 10），
 *   rejected 是档位；
 * - 没有被压制的格子：0 档（没有人报）或者 low 在 [min_group_size, 记录数档的上界 × OUTCOME_CELL_CAP] 之内的一档——给出的
 *   格子至少有 min_group_size 名贡献者、每人计 1 到 OUTCOME_CELL_CAP（5），所以「fewer than 10」不可能出现；
 * - 月份范围两端同时为 null 或同时是 `YYYY-MM`；给了 period 时两端只能是这个月份。
 */
export function isOutcomeMonthAggregate(v: unknown, period?: string): v is OutcomeAggregate {
  if (!isRecord(v) || keysOf(v) !== AGGREGATE_KEYS) return false;
  if (typeof v.suppressed !== 'boolean') return false;
  if (v.min_group_size !== OUTCOME_MIN_GROUP_SIZE) return false;
  if (!isBanded(v.record_count) || !isBanded(v.rejected)) return false;

  const cells: unknown[] = [];
  const stages = v.stages;
  if (!isRecord(stages) || !sameKeys(stages, OUTCOME_STAGES)) return false;
  for (const stage of OUTCOME_STAGES) {
    const s = stages[stage];
    if (!isRecord(s) || keysOf(s) !== 'self_reported,simulated,verified' || s.verified !== null) return false;
    cells.push(s.self_reported, s.simulated);
  }
  const categories = v.categories;
  if (!isRecord(categories) || keysOf(categories) !== 'self_reported,simulated') return false;
  for (const source of ['self_reported', 'simulated'] as const) {
    const c = categories[source];
    if (!isRecord(c) || !sameKeys(c, OPPORTUNITY_CATEGORIES)) return false;
    for (const cat of OPPORTUNITY_CATEGORIES) cells.push(c[cat]);
  }
  if (!cells.every(isBanded)) return false;

  const from = v.period_from;
  const to = v.period_to;
  if ((from === null) !== (to === null)) return false;
  if (from !== null && (!isOutcomePeriod(from) || !isOutcomePeriod(to) || from > (to as string))) return false;
  if (period !== undefined && from !== null && (from !== period || to !== period)) return false;

  if (v.suppressed) {
    return from === null && isSuppressedValue(v.record_count) && isSuppressedValue(v.rejected) && cells.every(isSuppressedValue);
  }
  const count = v.record_count;
  if (!isRangeBand(count) || count.low < OUTCOME_MIN_GROUP_SIZE || isSuppressedValue(v.rejected)) return false;
  const max = count.high * OUTCOME_CELL_CAP;
  return cells.every((c) => isSuppressedValue(c) || isZeroBand(c) || (isRangeBand(c) && c.low >= OUTCOME_MIN_GROUP_SIZE && c.low <= max));
}
