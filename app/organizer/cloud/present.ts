/**
 * 主办方云端页（C6，/organizer/cloud）的呈现层：页面状态的类型（./cloud-view 只吃这些普通对象）与纯函数。
 * 不读浏览器、不读时钟、不碰 Supabase 和 lib/store；返回 { key, values }（../import/present 的 ImportLine），文字在
 * ../import/messages.en.ts 的 import.cloud.* 键。
 *
 * - 错误：每个代码（数据库的 organizer:<code>、'error'、'bad_response'）一句话；保存、建团队、加入团队有几句更具体的
 *   （errorLine）。
 * - 成员不显示账号：按团队成员的顺序（所有者在前，其余按加入时间）叫「Member 1、2……」，加上加入日期、是不是自己、
 *   是不是所有者（teamView）；交给页面的团队对象里没有任何账号 id，移除成员时由容器按编号找回账号。
 * - 汇总清单只有元数据（lib/organizer-cloud/client 的 fetchSummaries），「谁的」写成「你的」或团队名，不写别人是谁。
 *   标题只有主人看得到（数据库不给别人）：别人的汇总用固定字段生成的标签（autoTitleLine：评估日期、名单学生数）。
 * - 日期：时间戳取前 10 个字符（数据库给的 UTC 日期；client 只接受以 YYYY-MM-DD 开头的时间戳），不用 Date
 *   （不读时钟，结果与时区无关）。
 * - 用户打的字（汇总标题、团队名）嵌进句子时一律经 isolate 包上 U+2068 … U+2069（FSI … PDI），从右往左的文字不会把
 *   周围的词和数字的顺序打乱（属性里也有效）；只用于显示，保存和建团队时发出去的是原样打的字。
 * - 语言标记（lang）：本页自己的键（import.cloud.*）全部翻译之前整页标 lang="en"，复用的、已经翻译的键单独标站点语言；
 *   全部翻译之后整页是站点语言。每个键都按自己是否已翻译标（keyLang），译者分批并入时也对（见 ./cloud-view 的 useCloudText）。
 */
import type { OrganizerClientCode, OrganizerSummaryListItem, OrganizerTeam } from '@/lib/organizer-cloud/client';
import { ORGANIZER_LIMITS, ORGANIZER_TEXT, titleProblem, type TeamRole, type TextProblem } from '@/lib/organizer-cloud/rules';
import { ORGANIZER_SUMMARY_MIN_STUDENTS, type OrganizerCloudSummary } from '@/lib/organizer-cloud/summary';
import type { ProtectedBarrierSummary } from '@/lib/joint/barrier-report-imported';
import { BAND_WIDTH } from '@/lib/joint/bands';
import { isSuppressed, OUTCOME_CELL_CAP, OUTCOME_MIN_GROUP_SIZE, type BandedCount, type OutcomeAggregate } from '@/lib/outcomes';
import type { OutcomeStage } from '@/lib/types';
import type { Locale } from '@/messages/catalog';
import { bandLine, importLine, renderLine, type ImportLine } from '../import/present';
import { IMPORT_MESSAGES, type ImportMessageKey } from '../import/messages.en';
import { isImportKeyTranslated, type ImportText } from '../import/text';

// ───────────────────────────── 语言与双向文字 ─────────────────────────────

/** 本页自己的键（目录里的 import.cloud.*）。 */
export const CLOUD_KEYS: readonly ImportMessageKey[] = (Object.keys(IMPORT_MESSAGES) as ImportMessageKey[]).filter((k) =>
  k.startsWith('import.cloud.'),
);

/** 一个键是否已经翻译（默认是 ../import/text 的 isImportKeyTranslated；测试可以换成别的，模拟译文并入之后）。 */
export type Translated = (key: ImportMessageKey) => boolean;

/** 这个键在这种语言下显示的文字是什么语言：已翻译的是站点语言，其余是英文源。 */
export function keyLang(locale: Locale, key: ImportMessageKey, translated: Translated = isImportKeyTranslated): Locale {
  return locale !== 'en' && translated(key) ? locale : 'en';
}

/** 整页的 lang：本页自己的键全部已翻译时是站点语言，否则是英文（复用的已翻译的键由界面单独标）。 */
export function pageLang(locale: Locale, translated: Translated = isImportKeyTranslated): Locale {
  return CLOUD_KEYS.every((k) => keyLang(locale, k, translated) === locale) ? locale : 'en';
}

const FSI = '⁨';
const PDI = '⁩';

/** 用户打的字（标题、团队名）嵌进句子或属性时用：前后加 FSI / PDI，方向由它自己的第一个强方向字符决定，不影响周围。 */
export const isolate = (text: string): string => `${FSI}${text}${PDI}`;

// ───────────────────────────── 页面状态 ─────────────────────────────

/** 一份要从云端读的东西。 */
export type Loadable<T> = { status: 'loading' } | { status: 'failed'; code: OrganizerClientCode } | { status: 'ready'; value: T };

export const LOADING = { status: 'loading' } as const;
export const ready = <T>(value: T): Loadable<T> => ({ status: 'ready', value });
export const failed = <T>(code: OrganizerClientCode): Loadable<T> => ({ status: 'failed', code });

/** 每个小节的状态行（role="status"）：做成了什么，或出了什么问题（问题前面有「Problem:」，不只靠颜色）。 */
export type Notice = { tone: 'done' | 'problem'; line: ImportLine } | null;

/** 「保存这台设备上的名单的汇总」小节。 */
export type SavePanel =
  | { kind: 'checking' }
  | { kind: 'no_list' }
  | { kind: 'list_problem'; lines: ImportLine[]; reimport: boolean }
  | { kind: 'no_settings'; edited: boolean; step1Href: string }
  | { kind: 'computing' }
  | { kind: 'too_small' }
  | { kind: 'cannot_build' }
  /** cloud = buildCloudSummary 的结果，保存的就是它（没有别的）。 */
  | { kind: 'ready'; cloud: OrganizerCloudSummary };

/** 别人的汇总（或读不到标题时）显示的标签用的固定字段；读不出的为 null（显示「?」）。 */
export interface SummaryLabel {
  date: string | null;
  students: number | null;
}

/** 汇总清单的一项（只有元数据）。 */
export interface CloudSummaryItem {
  id: string;
  /** 自己打的标题（只有自己的汇总有）；为 null 时显示 autoTitleLine(label)。 */
  title: string | null;
  label: SummaryLabel;
  savedOn: string;
  mine: boolean;
  /** 分享给的团队；没有分享时为 null。 */
  teamId: string | null;
  /** 「你的，没有分享」「你的，分享给 X」「X 里另一名成员保存的」。 */
  whose: ImportLine;
}

/** 打开的一份汇总：body 为 null = 存下来的形状不对（无法显示）。 */
export interface OpenSummary {
  id: string;
  /** 自己的标题；别人的汇总为 null（标题行用 label）。 */
  title: string | null;
  label: SummaryLabel;
  body: Loadable<OrganizerCloudSummary | null>;
}

/** 团队成员：没有账号 id，只有编号。 */
export interface CloudMember {
  n: number;
  joinedOn: string;
  you: boolean;
  owner: boolean;
}

export interface CloudTeam {
  id: string;
  name: string;
  myRole: TeamRole;
  members: CloudMember[];
  /** 所有者要求显示的邀请码；没显示时为 null。 */
  code: string | null;
}

/** 团队上要先确认的操作（成员用编号表示）。 */
export type TeamConfirm =
  | { kind: 'remove_member'; teamId: string; n: number }
  | { kind: 'leave_team'; teamId: string }
  | { kind: 'delete_team'; teamId: string };

export interface OrganizerView {
  /** 有请求在进行时为 true（按钮暂不可用，防止重复提交）。 */
  busy: boolean;
  /** 表单成功提交后加一（表单按它重新挂载，清空输入）。 */
  formsVersion: number;
  save: { panel: SavePanel; notice: Notice };
  summaries: { list: Loadable<CloudSummaryItem[]>; open: OpenSummary | null; confirmDelete: string | null; notice: Notice };
  teams: { list: Loadable<CloudTeam[]>; confirm: TeamConfirm | null; notice: Notice };
  outcomes: { months: Loadable<string[]>; month: { period: string; data: Loadable<OutcomeAggregate> } | null };
}

/**
 * 不再是主办方的账号自己以前存的汇总（数据库只给自己的、没有分享的）：只能删除，不能打开、分享。
 * items 为空且没有状态行时界面什么都不多显示。
 */
export interface LeftoverView {
  items: CloudSummaryItem[];
  confirmDelete: string | null;
  busy: boolean;
  notice: Notice;
}

/** 整页的状态：没配置云端、正在查登录、没登录、读账号失败、不是主办方（leftover：读到的旧汇总，没读到为 null）、主办方。 */
export type CloudViewState =
  | { kind: 'not_configured' }
  | { kind: 'checking' }
  | { kind: 'signed_out' }
  | { kind: 'account_error' }
  | { kind: 'not_organizer'; leftover: LeftoverView | null }
  | { kind: 'organizer'; organizer: OrganizerView };

/** 页面上的操作（容器实现；渲染测试用 IDLE_ACTIONS）。 */
export interface CloudActions {
  retryAccount(): void;
  reload(section: 'summaries' | 'teams' | 'months'): void;
  save(title: string, teamId: string | null): void;
  openSummary(id: string): void;
  closeSummary(): void;
  shareSummary(id: string, teamId: string | null): void;
  askDeleteSummary(id: string): void;
  deleteSummary(id: string): void;
  createTeam(name: string): void;
  joinTeam(code: string): void;
  showCode(teamId: string): void;
  hideCode(teamId: string): void;
  resetCode(teamId: string): void;
  askTeam(confirm: TeamConfirm): void;
  confirmTeam(confirm: TeamConfirm): void;
  cancel(): void;
  showMonth(period: string): void;
}

const noop = () => undefined;

/** 什么都不做的操作（只显示说明的状态、渲染测试）。 */
export const IDLE_ACTIONS: CloudActions = {
  retryAccount: noop,
  reload: noop,
  save: noop,
  openSummary: noop,
  closeSummary: noop,
  shareSummary: noop,
  askDeleteSummary: noop,
  deleteSummary: noop,
  createTeam: noop,
  joinTeam: noop,
  showCode: noop,
  hideCode: noop,
  resetCode: noop,
  askTeam: noop,
  confirmTeam: noop,
  cancel: noop,
  showMonth: noop,
};

// ───────────────────────────── 保存小节 ─────────────────────────────

/**
 * 保存小节显示什么。顺序：还在读名单 → 没有名单 → 名单本身不能用 → 不到 10 人（不用等 What-if 的设置）→
 * 没有 What-if 第 1 步的设置 → 正在算 → 汇总做不出来（不到 10 人，或别的原因）→ 可以保存。
 */
export function savePanelOf(input: {
  saved: 'checking' | 'none' | 'saved';
  rows: number;
  listProblems: ImportLine[];
  reimport: boolean;
  settingsEdited: boolean;
  hasScenario: boolean;
  step1Href: string;
  summary: ProtectedBarrierSummary | null;
  cloud: OrganizerCloudSummary | null;
}): SavePanel {
  if (input.saved === 'checking') return { kind: 'checking' };
  if (input.saved === 'none') return { kind: 'no_list' };
  if (input.listProblems.length > 0) return { kind: 'list_problem', lines: input.listProblems, reimport: input.reimport };
  if (input.rows < ORGANIZER_SUMMARY_MIN_STUDENTS) return { kind: 'too_small' };
  if (!input.hasScenario) return { kind: 'no_settings', edited: input.settingsEdited, step1Href: input.step1Href };
  if (input.summary === null) return { kind: 'computing' };
  if (input.cloud === null) {
    return input.summary.small_list || input.summary.student_count < ORGANIZER_SUMMARY_MIN_STUDENTS ? { kind: 'too_small' } : { kind: 'cannot_build' };
  }
  return { kind: 'ready', cloud: input.cloud };
}

/** 「会保存什么」：名单大小、评估日期、分档计数的个数（不列任何格子的值，也没有文件里的任何文字）。 */
export function savePreviewLines(cloud: OrganizerCloudSummary): ImportLine[] {
  return [
    importLine('import.cloud.save.what.students', { count: cloud.list.students }),
    importLine('import.cloud.save.what.opportunities', { count: cloud.list.opportunities }),
    importLine('import.cloud.save.what.pairs', { count: cloud.list.pairs }),
    importLine('import.cloud.save.what.date', { date: cloud.evaluation_date }),
    importLine('import.cloud.save.what.counts', { count: cloud.cells.length }),
  ];
}

/**
 * 下拉框里选的团队：还在团队清单里就用它，不在了（离开、删除、被移除之后清单重读）就用 fallback
 * （保存表单是 '' =「不分享」，分享控件是第一个团队）。下拉框显示的和按钮发出的都用这个值。
 */
export function effectiveTeamId(teams: readonly { id: string }[], chosen: string, fallback = ''): string {
  return chosen !== '' && teams.some((team) => team.id === chosen) ? chosen : fallback;
}

/** 保存表单提交时：标题有问题就只给问题；否则给原样的标题（不加 isolate）和仍然有效的团队（没有 = null）。 */
export function saveRequestOf(
  title: string,
  teams: readonly { id: string }[],
  chosen: string,
): { problem: TextProblem } | { problem: null; title: string; teamId: string | null } {
  const problem = titleProblem(title);
  if (problem !== null) return { problem };
  const teamId = effectiveTeamId(teams, chosen);
  return { problem: null, title, teamId: teamId === '' ? null : teamId };
}

/** 名单不到 10 人：不能保存。 */
export const tooSmallLine = (): ImportLine => importLine('import.cloud.save.too_small', { min: ORGANIZER_SUMMARY_MIN_STUDENTS });

/** 标题框下的长度说明。 */
export const titleHintLine = (): ImportLine => importLine('import.cloud.save.title_hint', { max: ORGANIZER_TEXT.title_max });

/** 标题的问题（lib/organizer-cloud/rules 的 titleProblem）。认不出的结果用通用的一句（以后加的结果也能编译）。 */
export function titleProblemLine(problem: TextProblem): ImportLine {
  switch (problem) {
    case 'missing':
    case 'too_short':
      return importLine('import.cloud.title.empty');
    case 'too_long':
      return importLine('import.cloud.title.too_long', { max: ORGANIZER_TEXT.title_max });
    default:
      return (problem as string) === 'bad_characters' ? importLine('import.cloud.title.bad_characters') : importLine('import.cloud.title.check');
  }
}

/** 团队名的问题（teamNameProblem）。 */
export function teamNameProblemLine(problem: TextProblem): ImportLine {
  switch (problem) {
    case 'missing':
    case 'too_short':
      return importLine('import.cloud.team_name.too_short', { min: ORGANIZER_TEXT.team_name_min });
    case 'too_long':
      return importLine('import.cloud.team_name.too_long', { max: ORGANIZER_TEXT.team_name_max });
    default:
      return (problem as string) === 'bad_characters'
        ? importLine('import.cloud.team_name.bad_characters')
        : importLine('import.cloud.team_name.check');
  }
}

// ───────────────────────────── 错误 ─────────────────────────────

/** 页面上会失败的操作。 */
export type CloudAction =
  | 'save'
  | 'list'
  | 'open'
  | 'share'
  | 'delete_summary'
  | 'teams'
  | 'create_team'
  | 'join_team'
  | 'team_code'
  | 'reset_code'
  | 'remove_member'
  | 'leave_team'
  | 'delete_team'
  | 'months'
  | 'month';

/** 每个代码一句（没有更具体的句子时用）。 */
export const ERROR_KEY: Readonly<Record<OrganizerClientCode, ImportMessageKey>> = {
  not_signed_in: 'import.cloud.error.not_signed_in',
  no_account: 'import.cloud.error.no_account',
  not_organizer: 'import.cloud.error.not_organizer',
  invalid_input: 'import.cloud.error.invalid_input',
  not_summary: 'import.cloud.error.not_summary',
  list_too_small: 'import.cloud.error.list_too_small',
  limit_reached: 'import.cloud.error.limit_reached',
  not_found: 'import.cloud.error.not_found',
  not_member: 'import.cloud.error.not_member',
  not_owner: 'import.cloud.error.not_owner',
  team_full: 'import.cloud.error.team_full',
  already_member: 'import.cloud.error.already_member',
  owner_cannot_leave: 'import.cloud.error.owner_cannot_leave',
  bad_period: 'import.cloud.error.bad_period',
  period_not_closed: 'import.cloud.error.period_not_closed',
  error: 'import.cloud.error.error',
  bad_response: 'import.cloud.error.bad_response',
};

function genericErrorLine(code: OrganizerClientCode): ImportLine {
  if (code === 'list_too_small') return importLine(ERROR_KEY.list_too_small, { min: ORGANIZER_SUMMARY_MIN_STUDENTS });
  if (code === 'team_full') return importLine(ERROR_KEY.team_full, { max: ORGANIZER_LIMITS.members_per_team });
  return importLine(ERROR_KEY[code] ?? ERROR_KEY.error);
}

/** 会改动云端的操作：返回的东西读不懂（bad_response）时不知道做没做成，句子不同（页面随后重读清单）。 */
export const WRITE_ACTIONS: ReadonlySet<CloudAction> = new Set<CloudAction>([
  'save',
  'share',
  'delete_summary',
  'create_team',
  'join_team',
  'reset_code',
  'remove_member',
  'leave_team',
  'delete_team',
]);

/**
 * 一个操作失败时的句子：先看这个操作有没有更具体的一句，没有时用这个代码的通用句（ERROR_KEY）。
 * 每一对（操作，代码）的结果见 ./present.test.ts 的表。
 */
export function errorLine(action: CloudAction, code: OrganizerClientCode): ImportLine {
  if (action === 'save') {
    if (code === 'limit_reached') return importLine('import.cloud.save.error.limit_reached', { max: ORGANIZER_LIMITS.summaries_per_account });
    if (code === 'not_member') return importLine('import.cloud.save.error.not_member');
    if (code === 'invalid_input') return importLine('import.cloud.title.check');
  }
  if ((action === 'create_team' || action === 'join_team') && code === 'limit_reached') {
    return importLine('import.cloud.teams.error.limit_reached', { max: ORGANIZER_LIMITS.teams_per_account });
  }
  if (action === 'create_team' && code === 'invalid_input') return importLine('import.cloud.team_name.check');
  if (action === 'join_team' && code === 'not_found') return importLine('import.cloud.teams.error.join_not_found');
  // 移除成员时的 not_member 说的是被移除的那个人，不是自己。
  if (action === 'remove_member' && code === 'not_member') return importLine('import.cloud.teams.error.member_gone');
  if (code === 'bad_response' && WRITE_ACTIONS.has(action)) return importLine('import.cloud.error.bad_response_write');
  return genericErrorLine(code);
}

/** 确认期间团队清单变了（或要确认的东西已经对不上），确认被关掉时的状态行。 */
export const listChangedLine = (): ImportLine => importLine('import.cloud.teams.list_changed');

// ───────────────────────────── 清单与团队 ─────────────────────────────

/**
 * 时间戳的日期部分（YYYY-MM-DD）。lib/organizer-cloud/client 只把以这个写法开头的时间戳交给页面（数据库给的都是），
 * 所以这里不需要别的写法。
 */
export function dateOf(timestamp: string): string {
  return timestamp.slice(0, 10);
}

/** 汇总清单的每一项：「谁的」用团队名表示（isolate），不写别人是谁。 */
export function summaryItems(list: readonly OrganizerSummaryListItem[], teams: readonly { id: string; name: string }[]): CloudSummaryItem[] {
  const names = new Map(teams.map((t) => [t.id, t.name]));
  return list.map((s) => {
    const team = s.team_id === null ? undefined : names.get(s.team_id);
    let whose: ImportLine;
    if (s.team_id === null) whose = importLine('import.cloud.list.mine');
    else if (team === undefined) whose = importLine('import.cloud.list.shared_unknown');
    else whose = importLine(s.mine ? 'import.cloud.list.mine_shared' : 'import.cloud.list.team', { team: isolate(team) });
    return {
      id: s.id,
      title: s.mine ? s.title : null,
      label: { date: s.label.evaluation_date, students: s.label.students },
      savedOn: dateOf(s.created_at),
      mine: s.mine,
      teamId: s.team_id,
      whose,
    };
  });
}

/** 不再是主办方的账号能看到的旧汇总：只留自己的（数据库也只给自己的）。 */
export function leftoverItems(list: readonly OrganizerSummaryListItem[]): CloudSummaryItem[] {
  return summaryItems(
    list.filter((s) => s.mine),
    [],
  );
}

export const savedOnLine = (date: string): ImportLine => importLine('import.cloud.list.saved_on', { date });
export const deleteConfirmLine = (title: string): ImportLine => importLine('import.cloud.list.delete_confirm', { title: isolate(title) });
/** 标签的两个值（读不出的写「?」）。 */
const labelValues = (label: SummaryLabel) => ({ date: label.date ?? '?', students: label.students === null ? '?' : String(label.students) });

/** 没有标题可显示时（别人的汇总）的标签：「Shared summary · 2026-11-30 · 25 students」，只用固定字段。 */
export const autoTitleLine = (label: SummaryLabel): ImportLine =>
  importLine('import.cloud.list.auto_title', labelValues(label));
/** 自己的汇总的标题（确认、状态行里用）；万一读不到标题时为空字符串。 */
export const ownTitle = (item: { title: string | null }): string => item.title ?? '';
/** 打开的汇总的标题行：自己的用标题，别人的用标签。 */
export const openHeadingLine = (open: { title: string | null; label: SummaryLabel }): ImportLine =>
  open.title !== null
    ? importLine('import.cloud.open.heading', { title: isolate(open.title) })
    : importLine('import.cloud.open.heading_auto', labelValues(open.label));
export const memberCountLine = (count: number): ImportLine => importLine('import.cloud.teams.member_count', { count });
export const codeLine = (code: string): ImportLine => importLine('import.cloud.teams.code', { code });

/** 一个团队交给页面的样子：成员按 members 的顺序编号（所有者在前，其余按加入时间），没有账号 id。 */
export function teamView(team: OrganizerTeam, myAccountId: string, code: string | null): CloudTeam {
  return {
    id: team.id,
    name: team.name,
    myRole: team.my_role,
    members: team.members.map((m, i) => ({ n: i + 1, joinedOn: dateOf(m.joined_at), you: m.account_id === myAccountId, owner: m.role === 'owner' })),
    code,
  };
}

/** 团队成员的一行（「Member 2, joined 2026-12-01」，所有者、自己各一个整句，括号和逗号都在目录里）。 */
export function memberLine(m: CloudMember): ImportLine {
  const values = { n: m.n, date: m.joinedOn };
  if (m.owner && m.you) return importLine('import.cloud.teams.member_owner_you', values);
  if (m.owner) return importLine('import.cloud.teams.member_owner', values);
  if (m.you) return importLine('import.cloud.teams.member_you', values);
  return importLine('import.cloud.teams.member', values);
}

/** 移除按钮给读屏的完整名称（「Remove: Member 2, joined 2026-12-01」）。 */
export function removeLabelLine(m: CloudMember): ImportLine {
  return importLine('import.cloud.teams.remove_label', { n: m.n, date: m.joinedOn });
}

/** 两个确认是不是同一件事（确认框按下时，和容器记下的比）。 */
export function sameConfirm(a: TeamConfirm, b: TeamConfirm): boolean {
  if (a.kind !== b.kind || a.teamId !== b.teamId) return false;
  return a.kind !== 'remove_member' || (b.kind === 'remove_member' && a.n === b.n);
}

/**
 * 要求确认之后团队清单重读了：确认还对得上吗？团队还在；移除成员时，那个编号上还是要求确认那一刻记下的账号
 * （memberAccountId 只在容器里，不交给界面）。
 */
export function confirmStillHolds(confirm: TeamConfirm, memberAccountId: string | null, teams: readonly OrganizerTeam[]): boolean {
  const team = teams.find((t) => t.id === confirm.teamId);
  if (team === undefined) return false;
  if (confirm.kind !== 'remove_member') return true;
  return memberAccountId !== null && team.members[confirm.n - 1]?.account_id === memberAccountId;
}

// 操作做成之后状态行的句子（标题、团队名都经 isolate）。
export const savedDoneLine = (title: string): ImportLine => importLine('import.cloud.save.done', { title: isolate(title) });
export const sharedLine = (title: string, team: string): ImportLine =>
  importLine('import.cloud.list.shared', { title: isolate(title), team: isolate(team) });
export const unsharedLine = (title: string): ImportLine => importLine('import.cloud.list.unshared', { title: isolate(title) });
export const summaryDeletedLine = (title: string): ImportLine => importLine('import.cloud.list.deleted', { title: isolate(title) });
export const teamCreatedLine = (team: string): ImportLine => importLine('import.cloud.teams.created', { team: isolate(team) });
export const codeResetLine = (team: string): ImportLine => importLine('import.cloud.teams.code_reset', { team: isolate(team) });
export const memberRemovedLine = (n: number, team: string): ImportLine => importLine('import.cloud.teams.removed', { n, team: isolate(team) });
export const leftTeamLine = (team: string): ImportLine => importLine('import.cloud.teams.left', { team: isolate(team) });
export const teamDeletedLine = (team: string): ImportLine => importLine('import.cloud.teams.deleted', { team: isolate(team) });

/** 确认操作的句子与确认按钮。 */
export function confirmLines(c: TeamConfirm, teamName: string): { question: ImportLine; yes: ImportMessageKey } {
  const team = isolate(teamName);
  switch (c.kind) {
    case 'remove_member':
      return { question: importLine('import.cloud.teams.remove_confirm', { n: c.n, team }), yes: 'import.cloud.teams.remove_yes' };
    case 'leave_team':
      return { question: importLine('import.cloud.teams.leave_confirm', { team }), yes: 'import.cloud.teams.leave_yes' };
    case 'delete_team':
      return { question: importLine('import.cloud.teams.delete_confirm', { team }), yes: 'import.cloud.teams.delete_yes' };
  }
}

// ───────────────────────────── 学生自述的结果 ─────────────────────────────

export const STAGE_KEY: Readonly<Record<OutcomeStage, ImportMessageKey>> = {
  discovered_new: 'import.cloud.outcomes.stage.discovered_new',
  understood_eligibility: 'import.cloud.outcomes.stage.understood_eligibility',
  prepared_materials: 'import.cloud.outcomes.stage.prepared_materials',
  applied: 'import.cloud.outcomes.stage.applied',
  participated: 'import.cloud.outcomes.stage.participated',
};

/** 还没有可以查看的月份。 */
export const noMonthsLine = (): ImportLine => importLine('import.cloud.outcomes.none', { min: OUTCOME_MIN_GROUP_SIZE });
export const monthLoadingLine = (month: string): ImportLine => importLine('import.cloud.outcomes.month_loading', { month });
export const monthCaptionLine = (month: string): ImportLine => importLine('import.cloud.outcomes.caption', { month });

/** 被压制的格子的句子（与其他地方一样写「fewer than 10」，不给数字）。 */
export const hiddenLine = (): ImportLine => importLine('import.cloud.outcomes.hidden', { min: OUTCOME_MIN_GROUP_SIZE });

/** 一个格子的文字：档位照导入名单的写法（0、10–19……，bandLine）；被压制的写「hidden: fewer than 10 students」。 */
export function outcomeCellText(t: ImportText, v: BandedCount): string {
  return isSuppressed(v) ? renderLine(t, hiddenLine()) : renderLine(t, bandLine(v));
}

export const capNoteLine = (): ImportLine => importLine('import.cloud.outcomes.cap_note', { cap: OUTCOME_CELL_CAP });
/** 分档、互补规则、只算一次、只计入月初之前的账号和同意的说明（阶段表下）。 */
export const bandNoteLine = (): ImportLine => importLine('import.cloud.outcomes.band_note', { width: BAND_WIDTH, max: OUTCOME_MIN_GROUP_SIZE - 1 });

/** 整个月被压制（分享的学生少于 10 名）：不给任何数字，也不画表。 */
export const monthAllHidden = (aggregate: OutcomeAggregate): boolean => aggregate.suppressed || isSuppressed(aggregate.record_count);

/** 一个月的人数行（人数是档位，如 10–19，t 把它写成文字）；整个月被压制时是另一句。 */
export function monthCountLine(t: ImportText, period: string, aggregate: OutcomeAggregate): ImportLine {
  const count = aggregate.record_count;
  if (aggregate.suppressed || isSuppressed(count)) {
    return importLine('import.cloud.outcomes.all_hidden', { min: OUTCOME_MIN_GROUP_SIZE, month: period });
  }
  return importLine('import.cloud.outcomes.records', { month: period, count: renderLine(t, bandLine(count)) });
}
