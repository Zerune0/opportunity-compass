/**
 * ./rules 的单元测试：错误代码、上限、主办方账号、文字长度、拒绝的镜像（检查顺序、事实不确定时拒绝）、
 * 已经结束的月份（UTC − 14 小时）、结果统计的形状检查（用 aggregateOutcomeSummaries 的真实输出）。
 * 与数据库的对照在 acceptance.db.test.ts 和 outcome-stats.db.test.ts。
 */
import { describe, expect, it } from 'vitest';
import { OUTCOME_CELL_CAP, OUTCOME_MIN_GROUP_SIZE, SUPPRESSED, aggregateOutcomeSummaries } from '../outcomes';
import { OUTCOME_STAGES } from '../types';
import { OPPORTUNITY_CATEGORIES } from '../validation';
import {
  ORGANIZER_ERROR_CODES,
  ORGANIZER_LIMITS,
  TEXT_COMBINING_RANGES,
  TEXT_FORBIDDEN_RANGES,
  TEXT_LETTER_RANGES,
  TEXT_MAX_COMBINING_RUN,
  accountRefusal,
  btrim,
  callerRefusal,
  closedOutcomePeriod,
  createTeamRefusal,
  deleteSummaryRefusal,
  isOrganizerAccount,
  isOutcomeMonthAggregate,
  isOutcomePeriod,
  joinTeamRefusal,
  latestClosedOutcomePeriod,
  leaveTeamRefusal,
  organizerErrorCode,
  outcomePeriodRefusal,
  ownerActionRefusal,
  removeMemberRefusal,
  saveSummaryRefusal,
  shareSummaryRefusal,
  teamNameProblem,
  titleProblem,
  type OrganizerCaller,
} from './rules';
import { ORGANIZER_ACCOUNT, outcomeSummary, randomOutcomeSummaries } from './test-fixtures';
import { buildCloudSummary } from './summary';
import { summarizeImportedBarriers } from '../joint/barrier-report-imported';
import { SCENARIOS } from '../joint/scenarios';
import { importRows, variedRow } from '../joint/testing/imported-fixtures';
import { rosterToScenario } from '../organizer-import/convert';

const bad = <T,>(v: unknown): T => v as T;
const ORGANIZER: OrganizerCaller = { signedIn: true, account: ORGANIZER_ACCOUNT };

function validCloudSummary() {
  const base = SCENARIOS[0].scenario;
  const s = rosterToScenario(importRows(Array.from({ length: 12 }, (_, k) => variedRow(k))), {
    id: 'x',
    title: 'x',
    evaluation_date: base.evaluation_date,
    opportunities: base.opportunities,
    interventions: base.interventions,
    budget_usd: base.budget_usd,
  });
  return buildCloudSummary(summarizeImportedBarriers(s), base.evaluation_date)!;
}

describe('error codes and limits', () => {
  it('ORGANIZER_ERROR_CODES is exactly the spec list', () => {
    expect([...ORGANIZER_ERROR_CODES]).toEqual([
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
    ]);
  });

  it.each([
    ['organizer:not_member', 'not_member'],
    ['ERROR: organizer:team_full', 'team_full'],
    ['organizer:list_too_small (SQLSTATE P0001)', 'list_too_small'],
    ['organizer:nope then organizer:bad_period', 'bad_period'],
    ['organizer:Not_member', 'unknown'],
    ['organizer:not_memberx', 'unknown'],
    ['connect:not_found', 'unknown'],
    ['not_member', 'unknown'],
    ['', 'unknown'],
    [null, 'unknown'],
    [42, 'unknown'],
  ])('organizerErrorCode(%j) = %s', (message, code) => {
    expect(organizerErrorCode(message)).toBe(code);
  });

  it('every code round-trips through organizerErrorCode', () => {
    for (const c of ORGANIZER_ERROR_CODES) expect(organizerErrorCode(`organizer:${c}`)).toBe(c);
  });

  it('ORGANIZER_LIMITS', () => {
    expect(ORGANIZER_LIMITS).toEqual({ summaries_per_account: 50, teams_per_account: 5, members_per_team: 20 });
  });
});

describe('who is an organizer', () => {
  it.each([
    [{ age_band: '18_plus', roles: ['organizer'] }, true],
    [{ age_band: '18_plus', roles: ['student', 'organizer', 'reviewer'] }, true],
    [{ age_band: '13_17', roles: ['organizer'] }, false],
    [{ age_band: 'under_13', roles: ['organizer'] }, false],
    [{ age_band: null, roles: ['organizer'] }, false],
    [{ roles: ['organizer'] }, false],
    [{ age_band: '18_plus', roles: ['student'] }, false],
    [{ age_band: '18_plus', roles: ['Organizer'] }, false],
    [{ age_band: '18_plus', roles: 'organizer' }, false],
    [{ age_band: '18_plus' }, false],
    [{ age_band: '18_PLUS', roles: ['organizer'] }, false],
    [null, false],
    [undefined, false],
    ['organizer', false],
  ])('isOrganizerAccount(%j) = %s', (account, expected) => {
    expect(isOrganizerAccount(account)).toBe(expected);
  });

  it('callerRefusal: not_signed_in → no_account → not_organizer', () => {
    expect(callerRefusal({ signedIn: false, account: ORGANIZER_ACCOUNT })).toBe('not_signed_in');
    expect(callerRefusal(bad({ signedIn: 'yes', account: ORGANIZER_ACCOUNT }))).toBe('not_signed_in');
    expect(callerRefusal(bad(null))).toBe('not_signed_in');
    expect(callerRefusal({ signedIn: true, account: null })).toBe('no_account');
    expect(callerRefusal({ signedIn: true, account: { age_band: '13_17', roles: ['organizer'] } })).toBe('not_organizer');
    expect(callerRefusal(ORGANIZER)).toBeNull();
  });

  it('accountRefusal: not_signed_in → no_account; the role does not matter', () => {
    expect(accountRefusal({ signedIn: false, account: ORGANIZER_ACCOUNT })).toBe('not_signed_in');
    expect(accountRefusal(bad({ signedIn: 'yes', account: ORGANIZER_ACCOUNT }))).toBe('not_signed_in');
    expect(accountRefusal(bad(null))).toBe('not_signed_in');
    expect(accountRefusal({ signedIn: true, account: null })).toBe('no_account');
    expect(accountRefusal({ signedIn: true, account: { age_band: '13_17', roles: ['organizer'] } })).toBeNull();
    expect(accountRefusal({ signedIn: true, account: { age_band: '18_plus', roles: ['student'] } })).toBeNull();
    expect(accountRefusal(ORGANIZER)).toBeNull();
  });
});

describe('text rules (btrim: spaces only; char_length: code points; no control or invisible characters; 2 letters or digits)', () => {
  const EMOJI = '\u{1F600}';
  it.each([
    ['A', 'bad_characters', 'too_short'],
    ['AB', null, null],
    ['', 'too_short', 'too_short'],
    ['   ', 'too_short', 'too_short'],
    ['  AB  ', null, null],
    ['A B', null, null],
    ['A  B', null, null],
    ['\tAB', 'bad_characters', 'bad_characters'],
    ['AB\n', 'bad_characters', 'bad_characters'],
    ['A\u{A0}B', 'bad_characters', 'bad_characters'],
    ['A\u{200B}B', 'bad_characters', 'bad_characters'],
    ['AB\u{202E}', 'bad_characters', 'bad_characters'],
    ['\u{FEFF}AB', 'bad_characters', 'bad_characters'],
    ['A\u{3000}B', 'bad_characters', 'bad_characters'],
    ['A\u{0}B', 'bad_characters', 'bad_characters'],
    ['A\u{D800}B', 'bad_characters', 'bad_characters'],
    ['A'.repeat(80), null, null],
    ['A'.repeat(81), 'too_long', 'too_long'],
    [` ${'A'.repeat(80)} `, null, null],
    [EMOJI.repeat(80), 'bad_characters', 'bad_characters'],
    [`${EMOJI.repeat(78)}AB`, null, null],
    [EMOJI.repeat(81), 'too_long', 'too_long'],
    ['--', 'bad_characters', 'bad_characters'],
    ['A-', 'bad_characters', 'bad_characters'],
    ['9-', 'bad_characters', 'bad_characters'],
    ['42', null, null],
    ['春季', null, null],
    ['春', 'bad_characters', 'too_short'],
    ['。。', 'bad_characters', 'bad_characters'],
    ['Équipe', null, null],
    ['Команда', null, null],
    ['فريق', null, null],
    ['टीम', null, null],
    ['チーム', null, null],
    ['팀원', null, null],
    ['２０２６', null, null],
    ['！！', 'bad_characters', 'bad_characters'],
    // 看不见、或者显示成空白的字符（审查第 2 轮 a2 的例子）。
    ['\u{3164}\u{3164}', 'bad_characters', 'bad_characters'],
    ['\u{115F}\u{1160}', 'bad_characters', 'bad_characters'],
    ['\u{FFA0}\u{FFA0}', 'bad_characters', 'bad_characters'],
    ['\u{17B4}\u{17B5}', 'bad_characters', 'bad_characters'],
    ['\u{180B}\u{180C}', 'bad_characters', 'bad_characters'],
    ['\u{1D159}\u{1D159}', 'bad_characters', 'bad_characters'],
    ['\u{2800}\u{2800}', 'bad_characters', 'bad_characters'],
    [`Fall list${'\u{3164}'.repeat(60)}`, 'bad_characters', 'bad_characters'],
    ['A\u{34F}B', 'bad_characters', 'bad_characters'],
    ['AB\u{FE0F}', 'bad_characters', 'bad_characters'],
    ['AB\u{E0100}', 'bad_characters', 'bad_characters'],
    // 组合附加符号：不算字母；连着最多 3 个。
    ['\u{488}\u{489}', 'bad_characters', 'bad_characters'],
    ['\u{301}\u{301}', 'bad_characters', 'bad_characters'],
    [`a${'\u{301}'.repeat(39)}b${'\u{336}'.repeat(39)}`, 'bad_characters', 'bad_characters'],
    [`e${'\u{301}'.repeat(3)}x`, null, null],
    [`e${'\u{301}'.repeat(4)}x`, 'bad_characters', 'bad_characters'],
    [`ex${'\u{20DD}'.repeat(4)}`, 'bad_characters', 'bad_characters'],
    ['Vie\u{323}\u{302}t Nam', null, null],
    ['\u{5E9}\u{5C1}\u{5B8}\u{5DC}\u{5D5}\u{5B9}\u{5DD}', null, null],
    ['\u{645}\u{64E}\u{631}\u{652}\u{62D}\u{64E}\u{628}\u{64B}\u{627}', null, null],
    ['\u{5D0}\u{5B8}\u{5BC}\u{591}\u{5BD}', 'bad_characters', 'bad_characters'],
    ['\u{5E6}\u{5D5}\u{5D5}\u{5EA} 7', null, null],
    // 挡不住的（照实写在 TEXT_LETTER_RANGES 的说明里）：长得一样的字母、没分配的码点、很宽的字形。
    ['H\u{430}rb\u{43E}r te\u{430}m', null, null],
    ['\u{378}\u{379}', null, null],
    ['\u{FDFD}'.repeat(80), null, null],
    [null, 'missing', 'missing'],
    [undefined, 'missing', 'missing'],
    [12, 'missing', 'missing'],
  ])('%j: title %s, team name %s', (text, title, team) => {
    expect(titleProblem(text)).toBe(title);
    expect(teamNameProblem(text)).toBe(team);
  });

  it('btrim only removes spaces', () => {
    expect(btrim('  a b  ')).toBe('a b');
    expect(btrim('\ta\n')).toBe('\ta\n');
    expect(btrim('\u{A0}a')).toBe('\u{A0}a');
  });

  /** 一组码点 → 范围（相邻的并成一段）。 */
  function toRanges(cps: Iterable<number>): [number, number][] {
    const out: [number, number][] = [];
    for (const cp of cps) {
      const last = out[out.length - 1];
      if (last && last[1] === cp - 1) last[1] = cp;
      else out.push([cp, cp]);
    }
    return out;
  }
  const inRanges = (ranges: readonly (readonly [number, number])[], cp: number) => ranges.some(([a, b]) => cp >= a && cp <= b);
  const ALL_CODE_POINTS = Array.from({ length: 0x110000 }, (_, cp) => cp).filter((cp) => cp < 0xd800 || cp > 0xdfff);

  it('the ranges are sorted, do not overlap, avoid the surrogates, and the letters share no code point with the other two lists', () => {
    for (const list of [TEXT_FORBIDDEN_RANGES, TEXT_COMBINING_RANGES, TEXT_LETTER_RANGES]) {
      for (let i = 0; i < list.length; i++) {
        const [a, b] = list[i];
        expect(a).toBeLessThanOrEqual(b);
        expect(b).toBeLessThanOrEqual(0x10ffff);
        expect(b < 0xd800 || a > 0xdfff).toBe(true);
        if (i > 0) expect(a).toBeGreaterThan(list[i - 1][1] + 1);
      }
    }
    for (const [a, b] of [...TEXT_FORBIDDEN_RANGES, ...TEXT_COMBINING_RANGES]) {
      for (let cp = a; cp <= b; cp++) expect(inRanges(TEXT_LETTER_RANGES, cp)).toBe(false);
    }
  });

  // Node 换了 Unicode 版本、这几个类别多了字符时这里会失败：那时要看新字符要不要加，加就要写新的迁移（两边一起改）。
  it(`the forbidden ranges are exactly Cc, Cf, Zl, Zp, Zs other than U+0020, the assigned Default_Ignorable_Code_Point, U+2800 and U+1D159 (Unicode ${process.versions.unicode})`, () => {
    const re = /^(?:[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|(?! )\p{Zs}|(?!\p{Cn})\p{Default_Ignorable_Code_Point}|[\u{2800}\u{1D159}])$/u;
    expect(toRanges(ALL_CODE_POINTS.filter((cp) => re.test(String.fromCodePoint(cp))))).toEqual(TEXT_FORBIDDEN_RANGES);
  });

  it('the combining ranges are combining marks (or not yet assigned), and include the five generic combining blocks', () => {
    const markOrUnassigned = /^[\p{M}\p{Cn}]$/u;
    for (const [a, b] of TEXT_COMBINING_RANGES) {
      for (let cp = a; cp <= b; cp++) expect(markOrUnassigned.test(String.fromCodePoint(cp)), cp.toString(16)).toBe(true);
    }
    for (const [a, b] of [
      [0x0300, 0x036f],
      [0x1ab0, 0x1aff],
      [0x1dc0, 0x1dff],
      [0x20d0, 0x20ff],
      [0xfe20, 0xfe2f],
    ]) {
      expect(TEXT_COMBINING_RANGES).toContainEqual([a, b]);
    }
    expect(TEXT_MAX_COMBINING_RUN).toBe(3);
  });

  it('the letter ranges are exactly the definition in the doc comment', () => {
    const NOT_LETTERS: (readonly [number, number])[] = [
      ...TEXT_COMBINING_RANGES,
      [0x00d7, 0x00d7],
      [0x00f7, 0x00f7],
      [0x2000, 0x2bff],
      [0x2e00, 0x2e7f],
      [0x3000, 0x3004],
      [0x3008, 0x3020],
      [0x3030, 0x3030],
      [0x303d, 0x303f],
      [0xd800, 0xf8ff],
      [0xfe00, 0xfe6f],
      [0xff01, 0xff0f],
      [0xff1a, 0xff20],
      [0xff3b, 0xff40],
      [0xff5b, 0xff65],
      [0xffe0, 0xffff],
      [0x1f000, 0x1fbff],
      [0xe0000, 0xe0fff],
      [0xf0000, 0x10ffff],
    ];
    const ascii = (cp: number) => (cp >= 0x30 && cp <= 0x39) || (cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a);
    const letter = (cp: number) => ascii(cp) || (cp >= 0xc0 && !inRanges(TEXT_FORBIDDEN_RANGES, cp) && !inRanges(NOT_LETTERS, cp));
    expect(toRanges(ALL_CODE_POINTS.filter(letter))).toEqual(TEXT_LETTER_RANGES);
  });

  it('the approximation: up to U+00FF it is Unicode L/N except the Latin-1 ª ² ³ µ ¹ º ¼ ½ ¾ (not counted)', () => {
    const ln = /^[\p{L}\p{N}]$/u;
    const differ = [];
    for (let cp = 0; cp <= 0xff; cp++) if (ln.test(String.fromCodePoint(cp)) !== inRanges(TEXT_LETTER_RANGES, cp)) differ.push(cp);
    expect(String.fromCodePoint(...differ)).toBe('ª²³µ¹º¼½¾');
  });
});

describe('refusal mirrors (SQL check order; uncertain facts refuse)', () => {
  const NOT_ORGANIZER: OrganizerCaller = { signedIn: true, account: { age_band: '18_plus', roles: ['student'] } };

  it('createTeamRefusal', () => {
    const ok = { caller: ORGANIZER, name: 'Spring cohort', teamCount: 4 };
    expect(createTeamRefusal(ok)).toBeNull();
    expect(createTeamRefusal({ ...ok, caller: NOT_ORGANIZER, name: '' })).toBe('not_organizer');
    expect(createTeamRefusal({ ...ok, name: 'X', teamCount: 5 })).toBe('invalid_input');
    expect(createTeamRefusal({ ...ok, teamCount: 5 })).toBe('limit_reached');
    for (const n of [-1, 1.5, NaN, null, '0']) expect(createTeamRefusal({ ...ok, teamCount: bad(n) })).toBe('limit_reached');
  });

  it('joinTeamRefusal', () => {
    const ok = { caller: ORGANIZER, codeFound: true, alreadyMember: false, memberCount: 19, teamCount: 4 };
    expect(joinTeamRefusal(ok)).toBeNull();
    expect(joinTeamRefusal({ ...ok, caller: { signedIn: false, account: null }, codeFound: false })).toBe('not_signed_in');
    expect(joinTeamRefusal({ ...ok, codeFound: false, alreadyMember: true })).toBe('not_found');
    expect(joinTeamRefusal({ ...ok, codeFound: bad(1) })).toBe('not_found');
    expect(joinTeamRefusal({ ...ok, alreadyMember: true, memberCount: 20 })).toBe('already_member');
    expect(joinTeamRefusal({ ...ok, alreadyMember: bad(null) })).toBe('already_member');
    expect(joinTeamRefusal({ ...ok, memberCount: 20, teamCount: 5 })).toBe('team_full');
    expect(joinTeamRefusal({ ...ok, teamCount: 5 })).toBe('limit_reached');
  });

  it('saveSummaryRefusal', () => {
    const summary = validCloudSummary();
    const ok = { caller: ORGANIZER, title: 'Spring cohort', summary, teamMember: null, ownSummaries: 49 };
    expect(saveSummaryRefusal(ok)).toBeNull();
    expect(saveSummaryRefusal({ ...ok, teamMember: true })).toBeNull();
    expect(saveSummaryRefusal({ ...ok, caller: { signedIn: true, account: null } })).toBe('no_account');
    expect(saveSummaryRefusal({ ...ok, title: ' ', summary: bad({ rows: [] }) })).toBe('invalid_input');
    expect(saveSummaryRefusal({ ...ok, summary: bad({ rows: [] }), teamMember: false })).toBe('not_summary');
    const nine = { students: 9, opportunities: summary.list.opportunities, pairs: 9 * summary.list.opportunities };
    expect(saveSummaryRefusal({ ...ok, summary: { ...summary, list: nine }, teamMember: false })).toBe('list_too_small');
    expect(saveSummaryRefusal({ ...ok, title: 'A' })).toBe('invalid_input');
    expect(saveSummaryRefusal({ ...ok, title: 'AB\u{200B}' })).toBe('invalid_input');
    expect(saveSummaryRefusal({ ...ok, teamMember: false, ownSummaries: 50 })).toBe('not_member');
    expect(saveSummaryRefusal({ ...ok, teamMember: bad(undefined) })).toBe('not_member');
    expect(saveSummaryRefusal({ ...ok, ownSummaries: 50 })).toBe('limit_reached');
  });

  it('shareSummaryRefusal', () => {
    const ok = { caller: ORGANIZER, ownSummary: true, teamMember: true };
    expect(shareSummaryRefusal(ok)).toBeNull();
    expect(shareSummaryRefusal({ ...ok, teamMember: null })).toBeNull();
    expect(shareSummaryRefusal({ ...ok, caller: NOT_ORGANIZER, ownSummary: false })).toBe('not_organizer');
    expect(shareSummaryRefusal({ ...ok, ownSummary: false, teamMember: false })).toBe('not_found');
    expect(shareSummaryRefusal({ ...ok, teamMember: false })).toBe('not_member');
  });

  it('ownerActionRefusal, leaveTeamRefusal, removeMemberRefusal', () => {
    expect(ownerActionRefusal({ caller: ORGANIZER, role: 'owner' })).toBeNull();
    expect(ownerActionRefusal({ caller: ORGANIZER, role: 'member' })).toBe('not_owner');
    expect(ownerActionRefusal({ caller: ORGANIZER, role: null })).toBe('not_found');
    expect(ownerActionRefusal({ caller: ORGANIZER, role: bad('admin') })).toBe('not_found');
    expect(ownerActionRefusal({ caller: NOT_ORGANIZER, role: 'owner' })).toBe('not_organizer');

    expect(leaveTeamRefusal({ caller: ORGANIZER, role: 'member' })).toBeNull();
    expect(leaveTeamRefusal({ caller: ORGANIZER, role: 'owner' })).toBe('owner_cannot_leave');
    expect(leaveTeamRefusal({ caller: ORGANIZER, role: null })).toBe('not_member');
    // 离开不要求主办方角色：不再是主办方的人也能离开。
    expect(leaveTeamRefusal({ caller: NOT_ORGANIZER, role: 'member' })).toBeNull();
    expect(leaveTeamRefusal({ caller: NOT_ORGANIZER, role: null })).toBe('not_member');
    expect(leaveTeamRefusal({ caller: { signedIn: true, account: null }, role: 'member' })).toBe('no_account');
    expect(leaveTeamRefusal({ caller: { signedIn: false, account: null }, role: 'member' })).toBe('not_signed_in');

    const ok = { caller: ORGANIZER, role: 'owner' as const, targetIsSelf: false, targetRole: 'member' as const };
    expect(removeMemberRefusal(ok)).toBeNull();
    expect(removeMemberRefusal({ ...ok, role: null, targetRole: null })).toBe('not_found');
    expect(removeMemberRefusal({ ...ok, role: 'member', targetIsSelf: true })).toBe('not_owner');
    expect(removeMemberRefusal({ ...ok, targetIsSelf: true, targetRole: 'owner' })).toBe('owner_cannot_leave');
    expect(removeMemberRefusal({ ...ok, targetIsSelf: bad(undefined) })).toBe('owner_cannot_leave');
    expect(removeMemberRefusal({ ...ok, targetRole: null })).toBe('not_member');
  });

  it('deleteSummaryRefusal: signed in with an account (any role) → not_found unless it is their own', () => {
    expect(deleteSummaryRefusal({ caller: ORGANIZER, ownSummary: true })).toBeNull();
    expect(deleteSummaryRefusal({ caller: NOT_ORGANIZER, ownSummary: true })).toBeNull();
    expect(deleteSummaryRefusal({ caller: { signedIn: true, account: { age_band: '13_17', roles: ['organizer'] } }, ownSummary: true })).toBeNull();
    expect(deleteSummaryRefusal({ caller: ORGANIZER, ownSummary: false })).toBe('not_found');
    expect(deleteSummaryRefusal({ caller: ORGANIZER, ownSummary: bad(null) })).toBe('not_found');
    expect(deleteSummaryRefusal({ caller: { signedIn: true, account: null }, ownSummary: false })).toBe('no_account');
    expect(deleteSummaryRefusal({ caller: { signedIn: false, account: null }, ownSummary: true })).toBe('not_signed_in');
  });

  it('the mirrors never throw on garbage', () => {
    for (const f of [null, undefined, 'x', 1, []]) {
      expect(createTeamRefusal(bad(f))).toBe('not_signed_in');
      expect(joinTeamRefusal(bad(f))).toBe('not_signed_in');
      expect(saveSummaryRefusal(bad(f))).toBe('not_signed_in');
      expect(shareSummaryRefusal(bad(f))).toBe('not_signed_in');
      expect(ownerActionRefusal(bad(f))).toBe('not_signed_in');
      expect(leaveTeamRefusal(bad(f))).toBe('not_signed_in');
      expect(removeMemberRefusal(bad(f))).toBe('not_signed_in');
      expect(deleteSummaryRefusal(bad(f))).toBe('not_signed_in');
    }
  });
});

describe('closed outcome months (period < the UTC month of now − 14 hours)', () => {
  it.each([
    // [now, period, closed]
    ['2026-12-05T10:00:00Z', '2026-11', true],
    ['2026-12-05T10:00:00Z', '2026-12', false],
    ['2026-12-05T10:00:00Z', '2027-01', false],
    ['2026-12-05T10:00:00Z', '2024-02', true],
    ['2026-12-01T13:59:59Z', '2026-11', false],
    ['2026-12-01T13:59:59Z', '2026-10', true],
    ['2026-12-01T14:00:00Z', '2026-11', true],
    ['2026-12-01T14:00:00.000001Z', '2026-11', true],
    ['2026-12-01T13:59:59.999999Z', '2026-11', false],
    ['2026-12-01T16:00:00+02:00', '2026-11', true],
    ['2026-12-01T15:59:59+02:00', '2026-11', false],
    ['2026-12-01T04:00:00-10:00', '2026-11', true],
    ['2026-12-01 14:00:00+00', '2026-11', true],
    ['2027-01-01T13:59:59Z', '2026-12', false],
    ['2027-01-01T14:00:00Z', '2026-12', true],
  ])('now %s: %s closed = %s', (now, period, closed) => {
    expect(closedOutcomePeriod(period, now)).toBe(closed);
    expect(outcomePeriodRefusal(period, now)).toBe(closed ? null : 'period_not_closed');
  });

  it.each(['2026-13', '2026-00', '2026-1', '2026-11-01', '26-11', ' 2026-11', '', null, 202611])('period %j → bad_period', (period) => {
    expect(isOutcomePeriod(period)).toBe(false);
    expect(outcomePeriodRefusal(period, '2026-12-05T10:00:00Z')).toBe('bad_period');
    expect(closedOutcomePeriod(period, '2026-12-05T10:00:00Z')).toBe(false);
  });

  it.each(['yesterday', '2026-12-05', '2026-12-05T10:00:00', '2026-02-30T10:00:00Z', '2026-12-05T24:00:00Z', '', bad<string>(null)])(
    'a now that is not a timestamp with a zone (%j): not closed',
    (now) => {
      expect(outcomePeriodRefusal('2020-01', now)).toBe('period_not_closed');
      expect(latestClosedOutcomePeriod(now)).toBeNull();
    },
  );

  it('latestClosedOutcomePeriod', () => {
    expect(latestClosedOutcomePeriod('2026-12-05T10:00:00Z')).toBe('2026-11');
    expect(latestClosedOutcomePeriod('2026-12-01T13:59:59Z')).toBe('2026-10');
    expect(latestClosedOutcomePeriod('2027-01-01T14:00:00Z')).toBe('2026-12');
    expect(latestClosedOutcomePeriod('2027-01-15T00:00:00Z')).toBe('2026-12');
    expect(latestClosedOutcomePeriod('2027-02-01T13:00:00Z')).toBe('2026-12');
  });
});

describe('isOutcomeMonthAggregate accepts what aggregateOutcomeSummaries returns, and nothing else', () => {
  const P = '2026-11';
  const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  const real = [0, 9, 10, 11, 30].map((n) => json(aggregateOutcomeSummaries(randomOutcomeSummaries(n + 1, n, P, { maxValue: 9 }))));

  it('real outputs (0, 9, 10, 11, 30 rows) pass, also with the period', () => {
    expect(real.map((a) => a.suppressed)).toEqual([true, true, false, false, false]);
    for (const a of real) {
      expect(isOutcomeMonthAggregate(a)).toBe(true);
      expect(isOutcomeMonthAggregate(a, P)).toBe(true);
    }
    expect(isOutcomeMonthAggregate(real[4], '2026-10')).toBe(false);
  });

  const unsuppressed = () => json(real[4]) as unknown as Record<string, Record<string, unknown>> & Record<string, unknown>;
  const suppressed = () => json(real[1]) as unknown as Record<string, Record<string, unknown>> & Record<string, unknown>;
  const BAD: [string, () => unknown][] = [
    ['null', () => null],
    ['an extra key', () => ({ ...unsuppressed(), rows: [] })],
    ['a missing key', () => { const v = unsuppressed(); delete v.rejected; return v; }],
    ['verified 0', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).verified = 0; return v; }],
    ['a stage missing', () => { const v = unsuppressed(); delete v.stages.applied; return v; }],
    ['an extra category', () => { const v = unsuppressed(); (v.categories.self_reported as Record<string, unknown>).sports = 0; return v; }],
    ['self_reported and simulated merged', () => { const v = unsuppressed(); v.categories = { all: v.categories.self_reported }; return v; }],
    ['a negative count', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = -1; return v; }],
    ['a fractional count', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = 1.5; return v; }],
    ['a count as a string', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = '3'; return v; }],
    ['suppressed: false', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = { suppressed: false }; return v; }],
    ['suppressed with a count', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = { suppressed: true, n: 3 }; return v; }],
    ['a cell above the record count band × 5', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = { kind: 'range', low: 200, high: 209 }; return v; }],
    ['record_count below 10 while not suppressed', () => ({ ...unsuppressed(), record_count: { kind: 'fewer_than', limit: 10 } })],
    ['an exact record_count', () => ({ ...unsuppressed(), record_count: 30 })],
    ['an exact rejected count', () => ({ ...unsuppressed(), rejected: 0 })],
    ['rejected suppressed while not suppressed', () => ({ ...unsuppressed(), rejected: SUPPRESSED })],
    ['an exact shown cell', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = 37; return v; }],
    ['an exact 0 instead of the zero band', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = 0; return v; }],
    ['a band that does not start at a multiple of 10', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = { kind: 'range', low: 15, high: 24 }; return v; }],
    ['a band wider than 10', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = { kind: 'range', low: 10, high: 29 }; return v; }],
    ['a band with an extra key', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = { kind: 'range', low: 10, high: 19, n: 12 }; return v; }],
    ['a shown cell "fewer than 10"', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = { kind: 'fewer_than', limit: 10 }; return v; }],
    ['a zero band with an extra key', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = { kind: 'zero', n: 0 }; return v; }],
    ['record_count suppressed while not suppressed', () => ({ ...unsuppressed(), record_count: SUPPRESSED })],
    ['min_group_size 5', () => ({ ...unsuppressed(), min_group_size: 5 })],
    ['min_group_size 12 (a real result with a larger group size: the database always uses 10)', () =>
      json(aggregateOutcomeSummaries(randomOutcomeSummaries(7, 30, P), { minGroupSize: 12 }))],
    ['min_group_size 12 while suppressed', () => ({ ...suppressed(), min_group_size: 12 })],
    ['a shown stage cell of 3', () => { const v = unsuppressed(); (v.stages.applied as Record<string, unknown>).self_reported = 3; return v; }],
    ['a shown category cell of 9', () => { const v = unsuppressed(); (v.categories.simulated as Record<string, unknown>)[OPPORTUNITY_CATEGORIES[0]] = 9; return v; }],
    ['a shown cell of 1', () => { const v = unsuppressed(); (v.categories.self_reported as Record<string, unknown>)[OPPORTUNITY_CATEGORIES[9]] = 1; return v; }],
    ['suppressed but a number shows', () => { const v = suppressed(); (v.stages.applied as Record<string, unknown>).simulated = { kind: 'zero' }; return v; }],
    ['suppressed but record_count shows', () => ({ ...suppressed(), record_count: { kind: 'fewer_than', limit: 10 } })],
    ['suppressed with a period range', () => ({ ...suppressed(), period_from: P, period_to: P })],
    ['suppressed not a boolean', () => ({ ...unsuppressed(), suppressed: 'false' })],
    ['only one end of the period range', () => ({ ...unsuppressed(), period_from: P, period_to: null })],
    ['a period that is not a month', () => ({ ...unsuppressed(), period_from: '2026-11-01', period_to: '2026-11-01' })],
    ['a period range in the wrong order', () => ({ ...unsuppressed(), period_from: '2026-12', period_to: '2026-11' })],
  ];

  it.each(BAD)('%s → false', (_, make) => {
    expect(isOutcomeMonthAggregate(make())).toBe(false);
  });

  it('the validator is written for a group size of 10 and a cap of 5', () => {
    expect(OUTCOME_MIN_GROUP_SIZE).toBe(10);
    expect(OUTCOME_CELL_CAP).toBe(5);
  });

  // 每个格子的「改值」函数（阶段 × 来源、类别 × 来源），给下面的性质测试用。
  type Aggregate = Record<string, Record<string, Record<string, unknown>>>;
  const cellSetters = (a: Aggregate): ((n: unknown) => void)[] => [
    ...OUTCOME_STAGES.flatMap((s) => (['self_reported', 'simulated'] as const).map((src) => (n: unknown) => { a.stages[s][src] = n; })),
    ...(['self_reported', 'simulated'] as const).flatMap((src) =>
      OPPORTUNITY_CATEGORIES.map((c) => (n: unknown) => { a.categories[src][c] = n; })),
  ];
  const cellsOf = (a: Aggregate): unknown[] => [
    ...OUTCOME_STAGES.flatMap((s) => [a.stages[s].self_reported, a.stages[s].simulated]),
    ...(['self_reported', 'simulated'] as const).flatMap((src) => OPPORTUNITY_CATEGORIES.map((c) => a.categories[src][c])),
  ];
  const randomResults = () => {
    const out: { label: string; a: Aggregate }[] = [];
    for (const seed of [1, 2, 3, 4]) {
      for (const n of [0, 1, 9, 10, 11, 12, 30, 57]) {
        for (const options of [{}, { maxValue: 1 }, { maxValue: 3, zeroRate: 0.2 }, { maxValue: 9, zeroRate: 0.8 }, { zeroRate: 0 }]) {
          const a = json(aggregateOutcomeSummaries(randomOutcomeSummaries(seed * 100 + n, n, P, options))) as unknown as Aggregate;
          out.push({ label: `seed ${seed}, ${n} rows, ${JSON.stringify(options)}`, a });
        }
      }
    }
    return out;
  };

  it('property: every result of aggregateOutcomeSummaries on random inputs passes', () => {
    const results = randomResults();
    // 随机输入真的覆盖到了三种格子：0 档、压制、给出的档位。
    const all = results.flatMap(({ a }) => cellsOf(a)) as Record<string, unknown>[];
    expect(all.some((c) => c.kind === 'zero')).toBe(true);
    expect(all.some((c) => c.suppressed === true)).toBe(true);
    expect(all.some((c) => c.kind === 'range')).toBe(true);
    for (const { label, a } of results) expect(isOutcomeMonthAggregate(a, P), label).toBe(true);
  });

  it('property: changing any cell of a real result to an exact number or to "fewer than 10" fails', () => {
    for (const { label, a } of randomResults()) {
      cellSetters(a).forEach((set, i) => {
        const before = cellsOf(a)[i];
        for (const n of [0, 1, 9, 10, 25, { kind: 'fewer_than', limit: 10 }]) {
          set(n);
          expect(isOutcomeMonthAggregate(a, P), `${label}, cell ${i} = ${JSON.stringify(n)}`).toBe(false);
        }
        set(before);
      });
      expect(isOutcomeMonthAggregate(a, P), label).toBe(true);
    }
  });

  it('property: a shown cell may be any band from 10–19 up to the one containing (record band top) × 5, and nothing above', () => {
    let checked = 0;
    for (const { label, a } of randomResults()) {
      const records = (a as unknown as { record_count: { kind?: string; high?: number } }).record_count;
      if (records.kind !== 'range') continue;
      const top = Math.floor((records.high! * 5) / 10) * 10;
      cellSetters(a).forEach((set, i) => {
        const before = cellsOf(a)[i];
        for (const [low, ok] of [[10, true], [top, true], [top + 10, false]] as const) {
          set({ kind: 'range', low, high: low + 9 });
          expect(isOutcomeMonthAggregate(a, P), `${label}, cell ${i} = ${low}`).toBe(ok);
        }
        set(before);
        checked += 1;
      });
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('a single-month aggregate with its own period range, and simulated and self-reported kept apart', () => {
    const rows = Array.from({ length: 12 }, () => outcomeSummary(P, (cell) => (cell === 0 ? 2 : cell === 1 ? 4 : 0)));
    const a = json(aggregateOutcomeSummaries(rows));
    expect(isOutcomeMonthAggregate(a, P)).toBe(true);
    expect(a.period_from).toBe(P);
    expect(a.stages[OUTCOME_STAGES[0]]).toEqual({
      self_reported: { kind: 'range', low: 20, high: 29 },
      simulated: { kind: 'range', low: 40, high: 49 },
      verified: null,
    });
  });
});
