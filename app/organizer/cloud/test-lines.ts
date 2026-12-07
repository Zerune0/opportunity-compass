/**
 * 只给测试用（不是 *.test.ts；页面不要 import）：主办方云端页（C6）的呈现层能产生的每一种有参数的文字，各一个例子，
 * 与 ../imported/test-lines 的 importedReportLines、../blind-spots/test-lines 的 blindSpotReportLines 同一个用法
 * （../import/present.test.ts 的目录检查把它们并进 corpus：参数正好填满占位符、类型与 messages.meta 的示例一致）。
 * t 会被调用（经 t 嵌进句子的文字由调用方记下）。全部是虚构的值。
 */
import { ORGANIZER_ERROR_CODES, type TextProblem } from '@/lib/organizer-cloud/rules';
import type { OrganizerClientCode, OrganizerSummaryListItem, OrganizerTeam } from '@/lib/organizer-cloud/client';
import type { OrganizerCloudSummary } from '@/lib/organizer-cloud/summary';
import { aggregateOutcomeSummaries, SUPPRESSED } from '@/lib/outcomes';
import type { ImportLine } from '../import/present';
import type { ImportText } from '../import/text';
import {
  autoTitleLine,
  bandNoteLine,
  capNoteLine,
  codeLine,
  codeResetLine,
  confirmLines,
  deleteConfirmLine,
  errorLine,
  hiddenLine,
  leftoverItems,
  leftTeamLine,
  listChangedLine,
  memberCountLine,
  memberLine,
  memberRemovedLine,
  monthCaptionLine,
  monthCountLine,
  monthLoadingLine,
  noMonthsLine,
  openHeadingLine,
  outcomeCellText,
  removeLabelLine,
  savedDoneLine,
  savedOnLine,
  savePreviewLines,
  sharedLine,
  summaryDeletedLine,
  summaryItems,
  teamCreatedLine,
  teamDeletedLine,
  teamNameProblemLine,
  teamView,
  titleHintLine,
  titleProblemLine,
  tooSmallLine,
  unsharedLine,
  type CloudAction,
  type CloudMember,
} from './present';

const ME = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const TEAM = '11111111-1111-4111-8111-111111111111';

const ACTIONS: CloudAction[] = [
  'save',
  'list',
  'open',
  'share',
  'delete_summary',
  'teams',
  'create_team',
  'join_team',
  'team_code',
  'reset_code',
  'remove_member',
  'leave_team',
  'delete_team',
  'months',
  'month',
];
const CODES: OrganizerClientCode[] = [...ORGANIZER_ERROR_CODES, 'error', 'bad_response'];
const PROBLEMS: TextProblem[] = ['missing', 'too_short', 'too_long', 'bad_characters'];

/** 一份形状像样的云端汇总（只用来产生「会保存什么」的句子，不检查格子）。 */
const SUMMARY = {
  schema_version: 1,
  kind: 'imported_barrier_summary',
  evaluation_date: '2026-12-01',
  band_width: 10,
  list: { students: 42, opportunities: 3, pairs: 126 },
  cells: [{ key: 'example', band: { kind: 'zero' } }],
} as unknown as OrganizerCloudSummary;

const TEAMS: OrganizerTeam[] = [
  {
    id: TEAM,
    name: 'Spring mentors',
    created_at: '2026-11-02T10:00:00Z',
    my_role: 'owner',
    members: [
      { account_id: ME, role: 'owner', joined_at: '2026-11-02T10:00:00Z' },
      { account_id: OTHER, role: 'member', joined_at: '2026-11-05T10:00:00Z' },
    ],
  },
];
const LIST: OrganizerSummaryListItem[] = [
  { id: 'a', team_id: null, title: 'Draft', label: { evaluation_date: '2026-12-02', students: 25 }, created_at: '2026-12-02T10:00:00Z', mine: true },
  { id: 'b', team_id: TEAM, title: 'Fall list', label: { evaluation_date: '2026-12-01', students: 40 }, created_at: '2026-12-01T10:00:00Z', mine: true },
  // 别人的汇总：数据库不给标题（title 为 null），页面显示标签。
  { id: 'c', team_id: TEAM, title: null, label: { evaluation_date: '2026-11-30', students: 31 }, created_at: '2026-11-30T10:00:00Z', mine: false },
  { id: 'd', team_id: 'gone', title: null, label: { evaluation_date: null, students: null }, created_at: '2026-11-29T10:00:00Z', mine: false },
];

/** 成员的四种写法：所有者且是自己 / 所有者 / 自己 / 都不是。 */
const MEMBERS: CloudMember[] = [
  { n: 1, joinedOn: '2026-11-02', you: true, owner: true },
  { n: 1, joinedOn: '2026-11-02', you: false, owner: true },
  { n: 2, joinedOn: '2026-11-05', you: true, owner: false },
  { n: 3, joinedOn: '2026-11-20', you: false, owner: false },
];

export function cloudPageLines(t: ImportText): ImportLine[] {
  const team = teamView(TEAMS[0], ME, '3f2b8c1e-7d4a-4c55-9e0b-2a6f1d8c9b47');
  outcomeCellText(t, SUPPRESSED);
  outcomeCellText(t, { kind: 'range', low: 10, high: 19 });
  outcomeCellText(t, { kind: 'zero' });
  return [
    tooSmallLine(),
    titleHintLine(),
    ...savePreviewLines(SUMMARY),
    ...PROBLEMS.flatMap((p) => [titleProblemLine(p), teamNameProblemLine(p)]),
    ...ACTIONS.flatMap((a) => CODES.map((c) => errorLine(a, c))),
    listChangedLine(),
    ...summaryItems(LIST, TEAMS).flatMap((item) => [item.whose, savedOnLine(item.savedOn), autoTitleLine(item.label)]),
    ...leftoverItems(LIST).map((item) => savedOnLine(item.savedOn)),
    deleteConfirmLine('Fall list'),
    openHeadingLine({ title: 'Fall list', label: { date: '2026-12-01', students: 40 } }),
    openHeadingLine({ title: null, label: { date: '2026-11-30', students: 31 } }),
    memberCountLine(team.members.length),
    ...team.members.map(memberLine),
    ...MEMBERS.flatMap((m) => [memberLine(m), removeLabelLine(m)]),
    codeLine(team.code ?? ''),
    ...(['remove_member', 'leave_team', 'delete_team'] as const).map(
      (kind) => confirmLines(kind === 'remove_member' ? { kind, teamId: TEAM, n: 2 } : { kind, teamId: TEAM }, team.name).question,
    ),
    savedDoneLine('Fall list'),
    sharedLine('Fall list', 'Spring mentors'),
    unsharedLine('Fall list'),
    summaryDeletedLine('Fall list'),
    teamCreatedLine('Spring mentors'),
    codeResetLine('Spring mentors'),
    memberRemovedLine(2, 'Spring mentors'),
    leftTeamLine('Spring mentors'),
    teamDeletedLine('Spring mentors'),
    noMonthsLine(),
    monthLoadingLine('2026-11'),
    monthCaptionLine('2026-11'),
    monthCountLine(t, '2026-11', { ...aggregateOutcomeSummaries([]), suppressed: false, record_count: { kind: 'range', low: 20, high: 29 } }),
    monthCountLine(t, '2026-11', aggregateOutcomeSummaries([])),
    hiddenLine(),
    capNoteLine(),
    bandNoteLine(),
  ];
}
