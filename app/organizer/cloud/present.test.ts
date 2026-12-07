/**
 * 主办方云端页（C6）的纯函数与源码守卫（node 环境）：
 * - 保存的唯一出口（./save 的 saveCloudSummary）：发出之前做一个 JSON 副本，用 isOrganizerCloudSummary 查这个副本，
 *   带名单行的对象、多一个字段的汇总、原型上 toJSON 会加行的对象、标题不合法都不调用 send；合法时 send 只收到
 *   原样的标题、查过的副本和团队 id 三样。
 * - 每个错误代码在每个操作里都有一句（不剩占位符）；整张（操作，代码）表写在测试里；保存、建团队、加入团队的每个代码
 *   各是不同的一句；说「页面已经显示当前清单」的句子只用在容器会重读清单的代码上。
 * - 表单里选的团队不在清单里了：保存表单显示并发出「不分享」；团队清单变了时确认被关掉并有一句状态行。
 * - 用户打的标题、团队名嵌进句子时都包了 FSI … PDI；保存发出去的标题是原样的。
 * - 语言：本页的键全部翻译之前整页是英文，每个键按自己是否已翻译标。
 * - 标题 / 团队名的每种问题一句（包括以后的 bad_characters）。
 * - 成员只有编号（Member n）、加入日期、是不是自己、是不是所有者，没有账号 id；汇总清单的「谁的」不写别人是谁。
 * - 保存小节的顺序（不到 10 人不用等 What-if 的设置）。
 * - 学生自述的说明与合同里的 OUTCOME_AGGREGATE_DISCLAIMER 一字不差；被压制的格子不给数字。
 * - 目录里每个 import.cloud.* 键都用得上（../import/present.test.ts 的「每个键都用得上」只读它列出的文件）。
 * - 源码守卫：界面与呈现层不碰 Supabase、lib/store、浏览器存储和时钟；容器不读时钟、不用 window.confirm；
 *   saveSummary 只出现一次，而且只经 saveCloudSummary 交出 buildCloudSummary 的结果。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { summarizeImportedBarriers } from '@/lib/joint/barrier-report-imported';
import type { OrganizerClientCode, OrganizerSummaryListItem, OrganizerTeam } from '@/lib/organizer-cloud/client';
import { ORGANIZER_ERROR_CODES, type TextProblem } from '@/lib/organizer-cloud/rules';
import { buildCloudSummary, type OrganizerCloudSummary } from '@/lib/organizer-cloud/summary';
import { aggregateOutcomeSummaries, OUTCOME_AGGREGATE_DISCLAIMER, SUPPRESSED } from '@/lib/outcomes';
import { IMPORT_MESSAGES, type ImportMessageKey } from '../import/messages.en';
import { IMPORT_MESSAGE_META } from '../import/messages.meta';
import type { ImportLine } from '../import/present';
import { formatImportMessage } from '../import/text';
import { resolveSettings } from '../imported/settings';
import { EVAL_DATE, fullSettings, recordOf } from '../imported/test-lines';
import {
  autoTitleLine,
  CLOUD_KEYS,
  codeResetLine,
  confirmLines,
  confirmStillHolds,
  dateOf,
  deleteConfirmLine,
  effectiveTeamId,
  ERROR_KEY,
  errorLine,
  isolate,
  keyLang,
  leftoverItems,
  leftTeamLine,
  memberLine,
  memberRemovedLine,
  monthAllHidden,
  monthCountLine,
  openHeadingLine,
  outcomeCellText,
  pageLang,
  removeLabelLine,
  sameConfirm,
  savedDoneLine,
  savePanelOf,
  savePreviewLines,
  saveRequestOf,
  sharedLine,
  STAGE_KEY,
  summaryDeletedLine,
  summaryItems,
  teamCreatedLine,
  teamDeletedLine,
  teamNameProblemLine,
  teamView,
  titleProblemLine,
  unsharedLine,
  type CloudAction,
} from './present';
import { saveCloudSummary, type SendSummary } from './save';
import { cloudPageLines } from './test-lines';

const say = (line: ImportLine) => formatImportMessage(line.key, line.values);
const source = (name: string) => readFileSync(fileURLToPath(new URL(name, import.meta.url)), 'utf8');
/** 去掉注释后的源码。 */
const code = (name: string) => source(name).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

const ME = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const THIRD = '00000000-0000-4000-8000-0000000000c3';
const TEAM = '11111111-1111-4111-8111-111111111111';
const TEAM2 = '22222222-2222-4222-8222-222222222222';

const ALL_CODES: OrganizerClientCode[] = [...ORGANIZER_ERROR_CODES, 'error', 'bad_response'];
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

/**
 * n 名虚构学生的受保护汇总与云端汇总。不到 10 人时不设年级范围（同 ../imported/render.test.ts：年级范围只留下不到
 * 10 名学生时这次查询不给结果）。
 */
function cloudOf(n: number) {
  const record = recordOf(n);
  const settings = fullSettings();
  const resolved = resolveSettings(
    n < 10 ? { ...settings, program: { ...settings.program, gradeMin: '', gradeMax: '' } } : settings,
    record.rows,
    EVAL_DATE,
    [],
  );
  if (resolved.scenario === null) throw new Error('settings did not resolve');
  const summary = summarizeImportedBarriers(resolved.scenario);
  return { record, summary, cloud: buildCloudSummary(summary, EVAL_DATE) };
}

describe('saveCloudSummary: the only way the page calls saveSummary', () => {
  const { record, cloud } = cloudOf(50);

  it('a valid summary goes out as a checked plain copy, with only the title and the team', async () => {
    expect(cloud).not.toBeNull();
    const send = vi.fn<SendSummary>(async () => ({ ok: true, id: TEAM }));
    expect(await saveCloudSummary(send, 'Spring list', cloud!, TEAM)).toEqual({ ok: true, id: TEAM });
    expect(send).toHaveBeenCalledTimes(1);
    const input = send.mock.calls[0][0];
    expect(Object.keys(input).sort()).toEqual(['summary', 'teamId', 'title']);
    // A copy (not the object handed in), equal to it field by field, and a plain object.
    expect(input.summary).not.toBe(cloud);
    expect(input).toEqual({ title: 'Spring list', summary: cloud, teamId: TEAM });
    expect(Object.getPrototypeOf(input.summary)).toBe(Object.prototype);
    expect(JSON.stringify(input.summary)).toBe(JSON.stringify(cloud));
    await saveCloudSummary(send, 'Spring list', cloud!, null);
    expect(send.mock.calls[1][0].teamId).toBeNull();
  });

  it('an object whose prototype toJSON adds rows, a getter or a cycle never reaches send', async () => {
    const send = vi.fn<SendSummary>(async () => ({ ok: true, id: TEAM }));
    // The reviewer's example: every own field is right, but serializing it would add the rows.
    const sneaky = Object.assign(
      Object.create({
        toJSON() {
          return { ...cloud!, rows: [{ name: 'Maria' }] };
        },
      }) as object,
      cloud!,
    ) as OrganizerCloudSummary;
    expect(await saveCloudSummary(send, 'Fall list', sneaky, null)).toEqual({ ok: false, code: 'not_summary' });
    const cyclic = { ...cloud! } as Record<string, unknown>;
    cyclic.self = cyclic;
    expect(await saveCloudSummary(send, 'Fall list', cyclic as unknown as OrganizerCloudSummary, null)).toEqual({ ok: false, code: 'not_summary' });
    expect(send).not.toHaveBeenCalled();
    // A getter that would answer differently later: it is read once, into the copy, and the copy is what was checked and sent.
    let reads = 0;
    const shifty = { ...cloud! } as Record<string, unknown>;
    Object.defineProperty(shifty, 'band_width', { enumerable: true, get: () => (reads++ === 0 ? 10 : 7) });
    expect(await saveCloudSummary(send, 'Fall list', shifty as unknown as OrganizerCloudSummary, null)).toEqual({ ok: true, id: TEAM });
    expect(reads).toBe(1);
    const sent = send.mock.calls[0][0].summary;
    expect(sent.band_width).toBe(10);
    expect(Object.getOwnPropertyDescriptor(sent, 'band_width')?.get).toBeUndefined();
  });

  it('the title goes out exactly as typed: right-to-left text and digits, no isolate marks added', async () => {
    const send = vi.fn<SendSummary>(async () => ({ ok: true, id: TEAM }));
    const typed = 'צוות 7 – רשימה 2026';
    expect(await saveCloudSummary(send, typed, cloud!, null)).toEqual({ ok: true, id: TEAM });
    expect(send.mock.calls[0][0].title).toBe(typed);
    expect(send.mock.calls[0][0].title).not.toMatch(/[⁦-⁩]/);
    // The form hands the typed title on unchanged too.
    expect(saveRequestOf(typed, [], '')).toEqual({ problem: null, title: typed, teamId: null });
  });

  it('a rows-shaped object, a summary carrying rows or an extra field, or a bad title never reaches send', async () => {
    const send = vi.fn<SendSummary>(async () => ({ ok: true, id: TEAM }));
    const rowsShaped = record as unknown as OrganizerCloudSummary;
    const withRows = { ...cloud!, rows: record.rows } as unknown as OrganizerCloudSummary;
    const extra = { ...cloud!, note: 'Room 12' } as unknown as OrganizerCloudSummary;
    const rowInCell = { ...cloud!, cells: [...cloud!.cells, { key: 'row.2', band: record.rows[0] }] } as unknown as OrganizerCloudSummary;
    for (const bad of [rowsShaped, withRows, extra, rowInCell, null as unknown as OrganizerCloudSummary, [] as unknown as OrganizerCloudSummary]) {
      expect(await saveCloudSummary(send, 'Spring list', bad, null)).toEqual({ ok: false, code: 'not_summary' });
    }
    for (const title of ['', '   ', 'x'.repeat(81)]) {
      expect(await saveCloudSummary(send, title, cloud!, null)).toEqual({ ok: false, code: 'invalid_input' });
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('the result of send is passed on unchanged (database codes included)', async () => {
    for (const c of ['limit_reached', 'not_member', 'not_summary', 'list_too_small', 'error', 'bad_response'] as const) {
      expect(await saveCloudSummary(async () => ({ ok: false, code: c }), 'Spring list', cloud!, null)).toEqual({ ok: false, code: c });
    }
  });
});

describe('errors: one sentence for every code', () => {
  it('every action and every code gives a catalog sentence with no placeholder left', () => {
    for (const action of ACTIONS) {
      for (const c of ALL_CODES) {
        const line = errorLine(action, c);
        expect(Object.prototype.hasOwnProperty.call(IMPORT_MESSAGES, line.key), `${action} ${c}`).toBe(true);
        expect(line.key.startsWith('import.cloud.'), `${action} ${c}`).toBe(true);
        expect(say(line), `${action} ${c}`).not.toMatch(/\{\w+\}/);
      }
    }
  });

  it('the whole table: each (action, code) pair gives the sentence listed here, every other pair the general one for its code', () => {
    const WRITE: CloudAction[] = ['save', 'share', 'delete_summary', 'create_team', 'join_team', 'reset_code', 'remove_member', 'leave_team', 'delete_team'];
    const READ: CloudAction[] = ['list', 'open', 'teams', 'team_code', 'months', 'month'];
    expect([...WRITE, ...READ].sort()).toEqual([...ACTIONS].sort());
    /** The pairs with their own sentence. Reading the sentence for every other pair found nothing wrong for its action. */
    const SPECIFIC: Partial<Record<CloudAction, Partial<Record<OrganizerClientCode, ImportMessageKey>>>> = {
      save: {
        limit_reached: 'import.cloud.save.error.limit_reached',
        not_member: 'import.cloud.save.error.not_member',
        invalid_input: 'import.cloud.title.check',
      },
      create_team: { limit_reached: 'import.cloud.teams.error.limit_reached', invalid_input: 'import.cloud.team_name.check' },
      join_team: { limit_reached: 'import.cloud.teams.error.limit_reached', not_found: 'import.cloud.teams.error.join_not_found' },
      // not_member here is about the person being removed, not about the caller.
      remove_member: { not_member: 'import.cloud.teams.error.member_gone' },
    };
    for (const action of ACTIONS) {
      for (const c of ALL_CODES) {
        // An unreadable answer to a write: it is not known whether it was done ("nothing from it is shown" would be wrong).
        const expected =
          SPECIFIC[action]?.[c] ?? (c === 'bad_response' && WRITE.includes(action) ? 'import.cloud.error.bad_response_write' : ERROR_KEY[c]);
        expect(errorLine(action, c).key, `${action} ${c}`).toBe(expected);
      }
    }
    expect(say(errorLine('remove_member', 'not_member'))).toBe('That person is no longer in the team. The page now shows the current lists.');
    expect(say(errorLine('leave_team', 'not_member'))).toBe('You are not a member of that team.');
    expect(say(errorLine('save', 'bad_response'))).toMatch(/not clear whether this was done/);
    expect(say(errorLine('list', 'bad_response'))).toMatch(/nothing from it is shown/);
  });

  it('a sentence that says the page now shows the current lists is only used for codes after which the page reloads them', () => {
    const reloads = ['not_found', 'not_member', 'not_owner', 'bad_response'];
    expect(code('./cloud-page.tsx')).toMatch(/RELOAD_CODES[^=]*= new Set<OrganizerClientCode>\(\["not_found", "not_member", "not_owner", "bad_response"\]\)/);
    for (const action of ACTIONS) {
      for (const c of ALL_CODES) {
        if (say(errorLine(action, c)).includes('The page now shows the current lists')) expect(reloads, `${action} ${c}`).toContain(c);
      }
    }
  });

  it('each code has its own sentence, in saving and in the team forms', () => {
    expect(new Set(Object.values(ERROR_KEY)).size).toBe(ALL_CODES.length);
    for (const action of ['save', 'create_team', 'join_team', 'share', 'remove_member'] as const) {
      const sentences = ALL_CODES.map((c) => say(errorLine(action, c)));
      expect(new Set(sentences).size, action).toBe(ALL_CODES.length);
    }
  });

  it('saving: the codes the brief names each get their own sentence, with the limits', () => {
    expect(say(errorLine('save', 'limit_reached'))).toBe(
      'You already have 50 saved summaries, the most one account can keep. Delete one to save another.',
    );
    expect(say(errorLine('save', 'not_member'))).toMatch(/not a member of the team you picked/);
    expect(say(errorLine('save', 'not_summary'))).toBe('The summary is not in the form the site accepts, so it was not saved.');
    expect(say(errorLine('save', 'list_too_small'))).toBe('A list with fewer than 10 students cannot be saved.');
    expect(say(errorLine('save', 'error'))).toMatch(/talking to the server/);
    expect(say(errorLine('save', 'bad_response'))).toMatch(/cannot read/);
    expect(say(errorLine('join_team', 'not_found'))).toMatch(/No team has this join code/);
    expect(say(errorLine('create_team', 'limit_reached'))).toMatch(/already in 5 teams/);
    expect(say(errorLine('join_team', 'team_full'))).toMatch(/already has 20 members/);
  });

  it('title and team name problems, including bad_characters (added to the rules later)', () => {
    const bad = 'bad_characters' as string as TextProblem;
    expect(say(titleProblemLine('missing'))).toBe('Enter a title.');
    expect(say(titleProblemLine('too_short'))).toBe('Enter a title.');
    expect(say(titleProblemLine('too_long'))).toBe('The title is too long: use at most 80 characters.');
    expect(titleProblemLine(bad).key).toBe('import.cloud.title.bad_characters');
    expect(titleProblemLine('something_else' as string as TextProblem).key).toBe('import.cloud.title.check');
    expect(say(teamNameProblemLine('too_short'))).toBe('Enter a team name of at least 2 characters.');
    expect(say(teamNameProblemLine('too_long'))).toBe('The team name is too long: use at most 80 characters.');
    expect(teamNameProblemLine(bad).key).toBe('import.cloud.team_name.bad_characters');
    expect(teamNameProblemLine('something_else' as string as TextProblem).key).toBe('import.cloud.team_name.check');
  });
});

describe('teams and summaries without account ids', () => {
  const team: OrganizerTeam = {
    id: TEAM,
    name: 'Spring mentors',
    created_at: '2026-11-02T10:00:00Z',
    my_role: 'member',
    members: [
      { account_id: OTHER, role: 'owner', joined_at: '2026-11-02T10:00:00Z' },
      { account_id: ME, role: 'member', joined_at: '2026-11-05T09:00:00+00:00' },
      { account_id: THIRD, role: 'member', joined_at: '2026-11-20T18:30:00.123456+00:00' },
    ],
  };

  it('members are numbered in the team order with the joined date, you and owner; no account id is kept', () => {
    const v = teamView(team, ME, null);
    expect(v).toEqual({
      id: TEAM,
      name: 'Spring mentors',
      myRole: 'member',
      code: null,
      members: [
        { n: 1, joinedOn: '2026-11-02', you: false, owner: true },
        { n: 2, joinedOn: '2026-11-05', you: true, owner: false },
        { n: 3, joinedOn: '2026-11-20', you: false, owner: false },
      ],
    });
    const json = JSON.stringify(v);
    for (const id of [ME, OTHER, THIRD]) expect(json).not.toContain(id);
  });

  it('the summary list says whose it is by team name only (isolated)', () => {
    const list: OrganizerSummaryListItem[] = [
      { id: 'a', team_id: null, title: 'Draft', label: { evaluation_date: '2026-12-02', students: 25 }, created_at: '2026-12-02T10:00:00Z', mine: true },
      { id: 'b', team_id: TEAM, title: 'Fall', label: { evaluation_date: '2026-12-01', students: 40 }, created_at: '2026-12-01T10:00:00Z', mine: true },
      { id: 'c', team_id: TEAM, title: null, label: { evaluation_date: '2026-11-30', students: 31 }, created_at: '2026-11-30T10:00:00Z', mine: false },
      { id: 'd', team_id: TEAM2, title: null, label: { evaluation_date: null, students: null }, created_at: '2026-11-29 08:00:00+00', mine: false },
    ];
    const items = summaryItems(list, [{ id: TEAM, name: 'Spring mentors' }]);
    expect(items.map((i) => [i.savedOn, say(i.whose), i.mine, i.teamId])).toEqual([
      ['2026-12-02', 'Yours, not shared', true, null],
      ['2026-12-01', 'Yours, shared with ⁨Spring mentors⁩', true, TEAM],
      ['2026-11-30', 'Saved by another member of ⁨Spring mentors⁩', false, TEAM],
      ['2026-11-29', 'Shared with one of your teams', false, TEAM2],
    ]);
  });

  it('only your own summaries have a title; others show a label made of the evaluation date and the list size', () => {
    const list: OrganizerSummaryListItem[] = [
      { id: 'a', team_id: TEAM, title: 'Draft', label: { evaluation_date: '2026-12-02', students: 25 }, created_at: '2026-12-02T10:00:00Z', mine: true },
      // Even if a title somehow came with someone else's row, it is not shown.
      { id: 'b', team_id: TEAM, title: 'Ana Lee list', label: { evaluation_date: '2026-11-30', students: 31 }, created_at: '2026-11-30T10:00:00Z', mine: false },
      { id: 'c', team_id: TEAM, title: null, label: { evaluation_date: null, students: null }, created_at: '2026-11-29T10:00:00Z', mine: false },
    ];
    const items = summaryItems(list, [{ id: TEAM, name: 'Spring mentors' }]);
    expect(items.map((i) => i.title)).toEqual(['Draft', null, null]);
    expect(say(autoTitleLine(items[1].label))).toBe('Shared summary · 2026-11-30 · 31 students');
    expect(say(autoTitleLine(items[2].label))).toBe('Shared summary · ? · ? students');
    expect(say(openHeadingLine({ title: null, label: items[1].label }))).toBe('Simulated results: shared summary · 2026-11-30 · 31 students');
    expect(JSON.stringify(items)).not.toContain('Ana Lee');
  });

  it('dateOf takes the date part (the client only hands on timestamps that start with one); no fallback text', () => {
    expect(dateOf('2026-12-01T23:59:59+00:00')).toBe('2026-12-01');
    expect(dateOf('2026-12-01 23:59:59+00')).toBe('2026-12-01');
    expect(dateOf('2026-12-01')).toBe('2026-12-01');
    expect(code('./present.ts')).not.toMatch(/'—'|"—"/);
  });

  it('member lines: owner and you are whole catalog sentences (no punctuation built on the page); the remove label too', () => {
    const lines = [
      { n: 1, joinedOn: '2026-11-02', you: true, owner: true },
      { n: 1, joinedOn: '2026-11-02', you: false, owner: true },
      { n: 2, joinedOn: '2026-11-05', you: true, owner: false },
      { n: 3, joinedOn: '2026-11-20', you: false, owner: false },
    ].map((m) => say(memberLine(m)));
    expect(lines).toEqual([
      'Member 1, joined 2026-11-02 (owner, you)',
      'Member 1, joined 2026-11-02 (owner)',
      'Member 2, joined 2026-11-05 (you)',
      'Member 3, joined 2026-11-20',
    ]);
    expect(say(removeLabelLine({ n: 3, joinedOn: '2026-11-20', you: false, owner: false }))).toBe('Remove: Member 3, joined 2026-11-20');
    // The view builds no text of its own from pieces: no joins, no template literals around catalog text.
    const view = code('./cloud-view.tsx');
    expect(view).not.toMatch(/\.join\(", "\)|` \(\$\{|\$\{t\(|\$\{renderLine\(|\$\{tx\(|\$\{ln\(/);
  });

  it('a former organizer sees only their own stored summaries, with the saved date', () => {
    const list: OrganizerSummaryListItem[] = [
      { id: 'a', team_id: null, title: 'Draft', label: { evaluation_date: '2026-12-02', students: 25 }, created_at: '2026-12-02T10:00:00Z', mine: true },
      { id: 'b', team_id: TEAM, title: null, label: { evaluation_date: '2026-12-01', students: 30 }, created_at: '2026-12-01T10:00:00Z', mine: false },
    ];
    expect(leftoverItems(list).map((i) => [i.id, i.title, i.savedOn])).toEqual([['a', 'Draft', '2026-12-02']]);
  });
});

describe('a team picked in a form that is no longer in the list', () => {
  const A = { id: TEAM };
  const B = { id: TEAM2 };

  it('the save form shows and sends "no team" once team A is gone (left or deleted)', () => {
    // Picked A while it was there.
    expect(effectiveTeamId([A, B], TEAM)).toBe(TEAM);
    expect(saveRequestOf('Fall list', [A, B], TEAM)).toEqual({ problem: null, title: 'Fall list', teamId: TEAM });
    // A was left or deleted: the select shows "No team", and Save sends no team (not the stale A).
    expect(effectiveTeamId([B], TEAM)).toBe('');
    expect(saveRequestOf('Fall list', [B], TEAM)).toEqual({ problem: null, title: 'Fall list', teamId: null });
    expect(saveRequestOf('Fall list', [], TEAM)).toEqual({ problem: null, title: 'Fall list', teamId: null });
    expect(saveRequestOf('Fall list', [A], '')).toEqual({ problem: null, title: 'Fall list', teamId: null });
    const blank = saveRequestOf('  ', [A], TEAM);
    expect(blank.problem).not.toBeNull();
    expect(Object.keys(blank)).toEqual(['problem']);
  });

  it('the share control falls back to the first team that is still there', () => {
    expect(effectiveTeamId([B], TEAM, TEAM2)).toBe(TEAM2);
    expect(effectiveTeamId([], TEAM, '')).toBe('');
  });

  it('the view uses the same value for what the select shows and what the button sends', () => {
    const view = code('./cloud-view.tsx');
    const form = view.slice(view.indexOf('function SaveForm('), view.indexOf('function SummariesSection('));
    expect(form).toMatch(/const shownTeam = effectiveTeamId\(teams, teamId\);/);
    expect(form).toMatch(/value=\{shownTeam\}/);
    expect(form).toMatch(/const request = saveRequestOf\(title, teams, teamId\);/);
    expect(form).toMatch(/onSave\(request\.title, request\.teamId\)/);
    expect(form).not.toMatch(/onSave\(title/);
    const share = view.slice(view.indexOf('function SummaryItem('), view.indexOf('function OpenSummaryRegion('));
    expect(share).toMatch(/const target = effectiveTeamId\(teams, shareTo, teams\[0\]\?\.id \?\? ""\);/);
  });
});

describe('confirmations when the teams list changes', () => {
  const teams: OrganizerTeam[] = [
    {
      id: TEAM,
      name: 'Spring mentors',
      created_at: '2026-11-02T10:00:00Z',
      my_role: 'owner',
      members: [
        { account_id: ME, role: 'owner', joined_at: '2026-11-02T10:00:00Z' },
        { account_id: OTHER, role: 'member', joined_at: '2026-11-05T10:00:00Z' },
        { account_id: THIRD, role: 'member', joined_at: '2026-11-06T10:00:00Z' },
      ],
    },
  ];
  const remove2 = { kind: 'remove_member' as const, teamId: TEAM, n: 2 };

  it('remove Member 2: holds while Member 2 is still the captured account; not after the numbering shifted or the team went', () => {
    expect(confirmStillHolds(remove2, OTHER, teams)).toBe(true);
    // OTHER left: THIRD is now Member 2.
    const shifted = [{ ...teams[0], members: [teams[0].members[0], teams[0].members[2]] }];
    expect(confirmStillHolds(remove2, OTHER, shifted)).toBe(false);
    expect(confirmStillHolds(remove2, null, teams)).toBe(false);
    expect(confirmStillHolds(remove2, OTHER, [])).toBe(false);
    expect(confirmStillHolds({ kind: 'leave_team', teamId: TEAM }, null, teams)).toBe(true);
    expect(confirmStillHolds({ kind: 'delete_team', teamId: TEAM }, null, [])).toBe(false);
  });

  it('the confirm pressed must be the one that was asked', () => {
    expect(sameConfirm(remove2, { ...remove2 })).toBe(true);
    expect(sameConfirm(remove2, { ...remove2, n: 3 })).toBe(false);
    expect(sameConfirm(remove2, { kind: 'delete_team', teamId: TEAM })).toBe(false);
    expect(sameConfirm({ kind: 'leave_team', teamId: TEAM }, { kind: 'leave_team', teamId: TEAM2 })).toBe(false);
  });

  it('the container drops a stale confirmation with a status line, never silently, and applies only the newest list response', () => {
    const src = code('./cloud-page.tsx');
    // Teams reload: a confirmation that no longer holds is closed, and the list-changed line is shown.
    expect(src).toMatch(
      /if \(r\.ok && pending !== null && !confirmStillHolds\(pending\.confirm, pending\.accountId, r\.teams\)\) \{\s*setPending\(null\);\s*setNotice\("teams", \{ tone: "problem", line: listChangedLine\(\) \}\);/,
    );
    // confirmTeam: every early way out goes through dropConfirm (status line), none returns silently.
    const start = src.indexOf('confirmTeam: (asked) =>');
    const confirmTeam = src.slice(start, src.indexOf('cancel: () =>', start));
    expect(confirmTeam).toMatch(/dropConfirm\(\);\s*return;/);
    expect(confirmTeam.match(/\breturn;/g)).toHaveLength(1);
    expect(confirmTeam).toMatch(/pending\.accountId === null \|\| pending\.accountId === accountId/);
    // Every list read has a sequence number and drops answers that are not the newest.
    for (const list of ['teams', 'summaries', 'months', 'month', 'open']) {
      expect(src, list).toMatch(new RegExp(`const mine = \\+\\+seq\\.current\\.${list};`));
      expect(src, list).toMatch(new RegExp(`mine !== seq\\.current\\.${list}|mine === seq\\.current\\.${list}`));
    }
  });
});

describe('bidirectional text: user-typed titles and team names are isolated wherever they are put into a sentence', () => {
  const HEBREW = 'צוות-7';
  const FSI = '⁨';
  const PDI = '⁩';

  it('every sentence with a title or a team name wraps it in FSI … PDI, so the words and numbers around it keep their order', () => {
    const team: OrganizerTeam = { id: TEAM, name: HEBREW, created_at: '2026-11-02T10:00:00Z', my_role: 'owner', members: [] };
    const lines: ImportLine[] = [
      deleteConfirmLine(HEBREW),
      openHeadingLine({ title: HEBREW, label: { date: '2026-12-01', students: 25 } }),
      savedDoneLine(HEBREW),
      sharedLine(HEBREW, HEBREW),
      unsharedLine(HEBREW),
      summaryDeletedLine(HEBREW),
      teamCreatedLine(HEBREW),
      codeResetLine(HEBREW),
      memberRemovedLine(12, HEBREW),
      leftTeamLine(HEBREW),
      teamDeletedLine(HEBREW),
      confirmLines({ kind: 'remove_member', teamId: TEAM, n: 12 }, HEBREW).question,
      confirmLines({ kind: 'leave_team', teamId: TEAM }, HEBREW).question,
      confirmLines({ kind: 'delete_team', teamId: TEAM }, HEBREW).question,
      ...summaryItems([{ id: 'a', team_id: TEAM, title: null, label: { evaluation_date: '2026-12-01', students: 20 }, created_at: '2026-12-01T00:00:00Z', mine: false }], [team]).map((i) => i.whose),
    ];
    for (const line of lines) {
      const values = Object.entries(line.values).filter(([name]) => name === 'title' || name === 'team');
      expect(values.length, line.key).toBeGreaterThan(0);
      for (const [name, value] of values) expect(value, `${line.key} ${name}`).toBe(`${FSI}${HEBREW}${PDI}`);
    }
    // The member number stays outside the isolated name and in place.
    expect(say(memberRemovedLine(12, HEBREW))).toBe(`Removed Member 12 from "${FSI}${HEBREW}${PDI}". The join code was reset.`);
    expect(isolate(HEBREW)).toBe(`${FSI}${HEBREW}${PDI}`);
  });

  it('every title or team value in the corpus of this page is isolated', () => {
    const nested: ImportLine[] = [];
    const t = (key: ImportMessageKey, values: Record<string, string | number> = {}) => {
      nested.push({ key, values });
      return formatImportMessage(key, values);
    };
    for (const line of [...cloudPageLines(t), ...nested]) {
      for (const name of ['title', 'team']) {
        const value = line.values[name];
        if (value !== undefined) expect(String(value), `${line.key} ${name}`).toMatch(/^⁨[^⁨⁩]*⁩$/);
      }
    }
  });
});

describe('language marking', () => {
  const allTranslated = () => true;
  const noneTranslated = () => false;

  it('a key is in the site language only when it is translated; English pages are English', () => {
    // Every key of this page is in messages/ now: the real dictionaries mark it in the site language.
    expect(keyLang('zh', 'import.cloud.heading')).toBe('zh');
    expect(keyLang('es', 'import.cloud.heading')).toBe('es');
    expect(keyLang('zh', 'import.form.problem')).toBe('zh');
    expect(keyLang('es', 'import.saved.checking')).toBe('es');
    expect(keyLang('en', 'import.form.problem')).toBe('en');
    expect(keyLang('zh', 'import.cloud.heading', allTranslated)).toBe('zh');
    expect(keyLang('zh', 'import.form.problem', noneTranslated)).toBe('en');
  });

  it('the page is English until every key of this page is translated, then it is the site language', () => {
    // With the real dictionaries every key of this page is translated.
    expect(pageLang('zh')).toBe('zh');
    expect(pageLang('es')).toBe('es');
    expect(pageLang('en')).toBe('en');
    expect(pageLang('zh', noneTranslated)).toBe('en');
    expect(pageLang('zh', allTranslated)).toBe('zh');
    // Part of the keys merged: still English at the root (the merged ones are marked one by one in the view).
    const half = new Set(CLOUD_KEYS.slice(0, 40));
    expect(pageLang('zh', (k) => half.has(k))).toBe('en');
    expect(CLOUD_KEYS).toHaveLength(154);
  });
});

describe('the save section', () => {
  const base = {
    saved: 'saved' as const,
    rows: 50,
    listProblems: [] as ImportLine[],
    reimport: false,
    settingsEdited: true,
    hasScenario: true,
    step1Href: '/organizer?source=imported',
    summary: null,
    cloud: null,
  };
  const { summary, cloud } = cloudOf(50);

  it('goes through the steps in order', () => {
    expect(savePanelOf({ ...base, saved: 'checking' }).kind).toBe('checking');
    expect(savePanelOf({ ...base, saved: 'none' }).kind).toBe('no_list');
    expect(savePanelOf({ ...base, listProblems: [{ key: 'import.saved.reimport_link', values: {} }], reimport: true })).toEqual({
      kind: 'list_problem',
      lines: [{ key: 'import.saved.reimport_link', values: {} }],
      reimport: true,
    });
    expect(savePanelOf({ ...base, hasScenario: false, settingsEdited: false })).toEqual({
      kind: 'no_settings',
      edited: false,
      step1Href: '/organizer?source=imported',
    });
    expect(savePanelOf(base).kind).toBe('computing');
    expect(savePanelOf({ ...base, summary, cloud })).toEqual({ kind: 'ready', cloud });
    expect(savePanelOf({ ...base, summary, cloud: null }).kind).toBe('cannot_build');
  });

  it('fewer than 10 students: too small, before any What-if setting is needed, and when the summary cannot be built', () => {
    expect(savePanelOf({ ...base, rows: 9, hasScenario: false }).kind).toBe('too_small');
    const small = cloudOf(8).summary;
    expect(small.small_list).toBe(true);
    expect(buildCloudSummary(small, EVAL_DATE)).toBeNull();
    expect(savePanelOf({ ...base, rows: 12, summary: small, cloud: null }).kind).toBe('too_small');
  });

  it('what will be saved: the size of the list, the evaluation date and the number of grouped counts, nothing from a row', () => {
    const lines = savePreviewLines(cloud!).map(say);
    expect(lines).toEqual([
      'Students in the list: 50',
      `Programs and opportunities: ${cloud!.list.opportunities}`,
      `(Student, opportunity) pairs: ${cloud!.list.pairs}`,
      `Evaluation date: ${EVAL_DATE}`,
      `${cloud!.cells.length} grouped counts from the barrier summary, each only as a band of 10 (0, fewer than 10, 10–19 and so on)`,
    ]);
  });
});

describe('what students reported', () => {
  it('the disclaimer is the contract wording, word for word, under a self-reported, not-causal label', () => {
    expect(IMPORT_MESSAGES['import.cloud.outcomes.disclaimer']).toBe(OUTCOME_AGGREGATE_DISCLAIMER);
    expect(IMPORT_MESSAGES['import.cloud.outcomes.label']).toMatch(/students themselves/);
    expect(IMPORT_MESSAGES['import.cloud.outcomes.label']).toMatch(/not verified/);
    expect(IMPORT_MESSAGES['import.cloud.outcomes.label']).toMatch(/not evidence that any program caused/);
  });

  it('a hidden cell says "fewer than 10" and never gives a number', () => {
    expect(outcomeCellText(formatImportMessage, SUPPRESSED)).toBe('hidden: fewer than 10 students');
    expect(outcomeCellText(formatImportMessage, { kind: 'zero' })).toBe('0');
    expect(outcomeCellText(formatImportMessage, { kind: 'range', low: 30, high: 39 })).toBe('30–39');
    const empty = aggregateOutcomeSummaries([]);
    expect(monthAllHidden(empty)).toBe(true);
    expect(say(monthCountLine(formatImportMessage, '2026-11', empty))).toBe('Fewer than 10 students shared results for 2026-11, so no numbers are shown.');
    const shown = { ...empty, suppressed: false, record_count: { kind: 'range' as const, low: 20, high: 29 } };
    expect(say(monthCountLine(formatImportMessage, '2026-11', shown))).toBe('Students who shared results for 2026-11: 20–29');
  });

  it('every stage has a label', () => {
    for (const key of Object.values(STAGE_KEY)) expect(Object.prototype.hasOwnProperty.call(IMPORT_MESSAGES, key)).toBe(true);
  });
});

describe('the catalog keys of this page', () => {
  const CLOUD_FILES = ['./present.ts', './cloud-view.tsx', './cloud-page.tsx', './entry-link.tsx', './page.tsx'];
  const placeholdersOf = (template: string) => [...new Set([...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
  /** cloudPageLines 的全部行，加上经 t 嵌进句子的（同 ../import/present.test.ts 的 corpus）。 */
  function corpus(): ImportLine[] {
    const nested: ImportLine[] = [];
    const t = (key: ImportMessageKey, values: Record<string, string | number> = {}) => {
      nested.push({ key, values });
      return formatImportMessage(key, values);
    };
    return [...cloudPageLines(t), ...nested];
  }

  it('every line fills exactly the placeholders, with the types of the samples in messages.meta', () => {
    const lines = corpus();
    expect(lines.length).toBeGreaterThan(100);
    for (const line of lines) {
      expect(Object.keys(line.values).sort(), line.key).toEqual(placeholdersOf(IMPORT_MESSAGES[line.key]));
      const sample = IMPORT_MESSAGE_META[line.key].sample;
      for (const [name, value] of Object.entries(line.values)) expect(typeof value, `${line.key} ${name}`).toBe(typeof sample[name]);
      expect(say(line), line.key).not.toMatch(/\{\w+\}/);
    }
  });

  it('every import.cloud.* key with a placeholder is produced by the presentation functions (no hand-built values on the page)', () => {
    const produced = new Set(corpus().map((l) => l.key));
    expect(CLOUD_KEYS.filter((k) => placeholdersOf(IMPORT_MESSAGES[k]).length > 0 && !produced.has(k))).toEqual([]);
    for (const f of ['./cloud-view.tsx', './cloud-page.tsx']) {
      // In the page files, catalog keys are only ever used without values.
      expect(code(f), f).not.toMatch(/\bt\("import\.[a-z0-9_.]+",\s*\{|importLine\("import\.[a-z0-9_.]+",\s*\{/);
    }
  });

  it('every import.cloud.* key is produced by the presentation functions or named in the page sources', () => {
    const sources = CLOUD_FILES.map(source).join('\n');
    const produced = new Set<string>(corpus().map((l) => l.key));
    expect(CLOUD_KEYS.length).toBe(154);
    expect(CLOUD_KEYS).toEqual((Object.keys(IMPORT_MESSAGES) as ImportMessageKey[]).filter((k) => k.startsWith('import.cloud.')));
    const unused = CLOUD_KEYS.filter((k) => !produced.has(k) && !sources.includes(`"${k}"`) && !sources.includes(`'${k}'`));
    expect(unused).toEqual([]);
  });
});

describe('source guards', () => {
  const files = readdirSync(fileURLToPath(new URL('.', import.meta.url))).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));

  it('the view, the presentation functions and the save guard touch no Supabase, storage, network or clock', () => {
    for (const f of ['./cloud-view.tsx', './present.ts', './save.ts']) {
      const src = code(f);
      expect(src, f).not.toMatch(/@\/lib\/auth|@supabase|@\/lib\/store|localStorage|sessionStorage|\bfetch\(|Date\.now|new Date|Math\.random/);
      // Only types come from the client module (no runtime import of the Supabase wrapper).
      for (const m of src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+["']@\/lib\/organizer-cloud\/client["']/gm)) expect(m[1], f).toBe('type ');
    }
  });

  it('no file reads the clock, uses window.confirm, or logs', () => {
    for (const f of files) {
      const src = code(`./${f}`);
      expect(src, f).not.toMatch(/Date\.now|new Date|performance\.now|window\.confirm|\bconfirm\(|console\./);
      expect(src, f).not.toMatch(/localStorage|sessionStorage/);
    }
  });

  it('saveSummary is called once, through saveCloudSummary, with the buildCloudSummary result held by the save panel', () => {
    const src = code('./cloud-page.tsx');
    expect(src.match(/\bsaveSummary\(/g)).toHaveLength(1);
    expect(src).toMatch(/saveCloudSummary\(\(input\) => saveSummary\(sb, input\), title, summaryToSave, teamId\)/);
    expect(src).toMatch(/const summaryToSave = panel\.cloud;/);
    expect(src.match(/\bbuildCloudSummary\(/g)).toHaveLength(1);
    expect(src).toMatch(/buildCloudSummary\(summary, today\)/);
    // The save panel only carries the cloud summary (./present savePanelOf).
    expect(code('./present.ts')).toMatch(/return \{ kind: 'ready', cloud: input\.cloud \};/);
  });

  it('reads happen after mount: every browser or network read in the container is inside a setTimeout or an event handler', () => {
    const src = code('./cloud-page.tsx');
    expect(src).toMatch(/window\.setTimeout\(\(\) => \{\s*sb\.auth\.getSession\(\)/);
    expect(src).toMatch(/window\.setTimeout\(async \(\) => \{[\s\S]*?from\("accounts"\)/);
    expect(src).toMatch(/window\.setTimeout\(\(\) => \{\s*void loadTeams\(sb\);\s*void loadSummaries\(sb\);\s*void loadMonths\(sb\);/);
    expect(src).not.toMatch(/searchParams|useSearchParams/);
  });

  it('the server page only gives metadata and props; the container is a client file and the rest are not', () => {
    const isClient = (f: string) => /^\s*["']use client["']/.test(source(f));
    expect(isClient('./cloud-page.tsx')).toBe(true);
    for (const f of ['./page.tsx', './cloud-view.tsx', './present.ts', './save.ts', './entry-link.tsx']) expect(isClient(f), f).toBe(false);
    expect(code('./page.tsx')).not.toMatch(/useImportText|SCENARIOS|lib\/joint\/scenarios/);
  });
});
