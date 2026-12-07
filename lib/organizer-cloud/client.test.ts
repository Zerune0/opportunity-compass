/**
 * ./client 的单元测试，用记录调用的假 Supabase（同 lib/outcomes/cloud.test.ts 的写法）：
 * 每个函数调哪个数据库函数、传什么参数；本机能判断的问题不发请求；数据库的代码原样交回；
 * 读回来的数据先检查形状（不对的汇总 → null，不对的结果统计 → bad_response）；
 * 汇总的清单只取元数据（不取汇总本身、不把别人的账号 id 交出去），打开时才读一份。
 */
import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { aggregateOutcomeSummaries } from '../outcomes';
import { summarizeImportedBarriers } from '../joint/barrier-report-imported';
import { SCENARIOS } from '../joint/scenarios';
import { importRows, variedRow } from '../joint/testing/imported-fixtures';
import { rosterToScenario } from '../organizer-import/convert';
import {
  createTeam,
  deleteSummary,
  deleteTeam,
  fetchMyTeams,
  fetchOutcomeMonth,
  fetchOutcomeMonths,
  fetchSummaries,
  fetchSummary,
  joinTeam,
  leaveTeam,
  removeMember,
  resetTeamCode,
  saveSummary,
  shareSummary,
  teamCode,
} from './client';
import { buildCloudSummary, type OrganizerCloudSummary } from './summary';
import { randomOutcomeSummaries } from './test-fixtures';

const ME = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const TEAM = '11111111-1111-4111-8111-111111111111';
const TEAM2 = '22222222-2222-4222-8222-222222222222';
const SUMMARY_ID = '33333333-3333-4333-8333-333333333333';
const CODE = '44444444-4444-4444-8444-444444444444';

function validSummary(): OrganizerCloudSummary {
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

type Call = { kind: 'rpc' | 'select'; target: string; args?: unknown; columns?: string; order?: unknown; eq?: unknown; single?: true };
type Result = { data?: unknown; error: { message: string; code?: string } | null };

/** 记录每次调用的假 Supabase。respond(call) 决定返回什么（默认成功、没有数据）；throwOn 时 rpc / from 直接抛错。 */
function fakeClient(respond: (call: Call) => Result = () => ({ data: null, error: null }), throwOn = false) {
  const calls: Call[] = [];
  const thenable = (call: Call) => ({
    then(resolve: (v: unknown) => void, reject?: (e: unknown) => void) {
      try {
        resolve(respond(call));
      } catch (e) {
        reject?.(e);
      }
    },
  });
  const sb = {
    rpc(fn: string, args?: unknown) {
      if (throwOn) throw new Error('network down');
      const call: Call = { kind: 'rpc', target: fn, args };
      calls.push(call);
      return thenable(call);
    },
    from(table: string) {
      if (throwOn) throw new Error('network down');
      return {
        select(columns: string) {
          const call: Call = { kind: 'select', target: table, columns };
          calls.push(call);
          const b = {
            order(col: string, opts: unknown) {
              call.order = [col, opts];
              return b;
            },
            eq(col: string, value: unknown) {
              call.eq = [col, value];
              return b;
            },
            maybeSingle() {
              call.single = true;
              return thenable(call);
            },
            ...thenable(call),
          };
          return b;
        },
      };
    },
  } as unknown as SupabaseClient;
  return { sb, calls };
}

const dbError = (code: string) => () => ({ error: { message: `organizer:${code}`, code: 'P0001' } });

describe('teams', () => {
  it('createTeam calls organizer_create_team and returns the id; a bad name is refused without a request', async () => {
    const ok = fakeClient(() => ({ data: TEAM, error: null }));
    expect(await createTeam(ok.sb, 'Spring cohort')).toEqual({ ok: true, teamId: TEAM });
    expect(ok.calls).toEqual([{ kind: 'rpc', target: 'organizer_create_team', args: { p_name: 'Spring cohort' } }]);
    const none = fakeClient();
    for (const name of ['', ' A ', 'x'.repeat(81)]) expect(await createTeam(none.sb, name)).toEqual({ ok: false, code: 'invalid_input' });
    expect(none.calls).toHaveLength(0);
    expect(await createTeam(fakeClient(dbError('limit_reached')).sb, 'Spring cohort')).toEqual({ ok: false, code: 'limit_reached' });
    expect(await createTeam(fakeClient(() => ({ data: 'not-a-uuid', error: null })).sb, 'Spring cohort')).toEqual({ ok: false, code: 'bad_response' });
  });

  it('teamCode / resetTeamCode / joinTeam', async () => {
    const codes = fakeClient(() => ({ data: CODE, error: null }));
    expect(await teamCode(codes.sb, TEAM)).toEqual({ ok: true, code: CODE });
    expect(await resetTeamCode(codes.sb, TEAM)).toEqual({ ok: true, code: CODE });
    expect(codes.calls.map((c) => [c.target, c.args])).toEqual([
      ['organizer_team_code', { p_team: TEAM }],
      ['organizer_reset_team_code', { p_team: TEAM }],
    ]);
    expect(await teamCode(fakeClient(dbError('not_owner')).sb, TEAM)).toEqual({ ok: false, code: 'not_owner' });

    const join = fakeClient(() => ({ data: TEAM, error: null }));
    expect(await joinTeam(join.sb, `  ${CODE.toUpperCase()}\n`)).toEqual({ ok: true, teamId: TEAM });
    expect(join.calls[0]).toEqual({ kind: 'rpc', target: 'organizer_join_team', args: { p_code: CODE } });
    const none = fakeClient();
    for (const code of ['', 'ABC-123', `${CODE}x`, null]) expect(await joinTeam(none.sb, code as string)).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toHaveLength(0);
    for (const code of ['already_member', 'team_full', 'limit_reached', 'not_found']) {
      expect(await joinTeam(fakeClient(dbError(code)).sb, CODE)).toEqual({ ok: false, code });
    }
  });

  it('leaveTeam / removeMember / deleteTeam pass the ids and map the codes', async () => {
    const { sb, calls } = fakeClient();
    expect(await leaveTeam(sb, TEAM)).toEqual({ ok: true });
    expect(await removeMember(sb, TEAM, OTHER)).toEqual({ ok: true });
    expect(await deleteTeam(sb, TEAM)).toEqual({ ok: true });
    expect(calls.map((c) => [c.target, c.args])).toEqual([
      ['organizer_leave_team', { p_team: TEAM }],
      ['organizer_remove_member', { p_team: TEAM, p_account: OTHER }],
      ['organizer_delete_team', { p_team: TEAM }],
    ]);
    expect(await leaveTeam(fakeClient(dbError('owner_cannot_leave')).sb, TEAM)).toEqual({ ok: false, code: 'owner_cannot_leave' });
    expect(await removeMember(fakeClient(dbError('not_member')).sb, TEAM, OTHER)).toEqual({ ok: false, code: 'not_member' });
    expect(await deleteTeam(fakeClient(() => ({ error: { message: 'permission denied for function organizer_delete_team' } })).sb, TEAM)).toEqual({
      ok: false,
      code: 'error',
    });
    expect(await deleteTeam(fakeClient(undefined, true).sb, TEAM)).toEqual({ ok: false, code: 'error' });
  });

  it('fetchMyTeams reads teams and members, marks my role, puts the owner first', async () => {
    const teams = [
      { id: TEAM, name: 'Spring cohort', created_at: '2026-12-01T10:00:00Z' },
      { id: TEAM2, name: 'Mentors', created_at: '2026-12-02T10:00:00Z' },
    ];
    const members = [
      { team_id: TEAM, account_id: OTHER, role: 'member', joined_at: '2026-12-01T11:00:00Z' },
      { team_id: TEAM, account_id: ME, role: 'owner', joined_at: '2026-12-01T12:00:00Z' },
      { team_id: TEAM2, account_id: OTHER, role: 'owner', joined_at: '2026-12-02T10:00:00Z' },
      { team_id: TEAM2, account_id: ME, role: 'member', joined_at: '2026-12-02T11:00:00Z' },
    ];
    const { sb, calls } = fakeClient((c) => ({ data: c.target === 'organizer_teams' ? teams : members, error: null }));
    const r = await fetchMyTeams(sb, ME);
    expect(r).toEqual({
      ok: true,
      teams: [
        { ...teams[0], my_role: 'owner', members: [{ account_id: ME, role: 'owner', joined_at: '2026-12-01T12:00:00Z' }, { account_id: OTHER, role: 'member', joined_at: '2026-12-01T11:00:00Z' }] },
        { ...teams[1], my_role: 'member', members: [{ account_id: OTHER, role: 'owner', joined_at: '2026-12-02T10:00:00Z' }, { account_id: ME, role: 'member', joined_at: '2026-12-02T11:00:00Z' }] },
      ],
    });
    expect(calls.map((c) => [c.target, c.columns])).toEqual([
      ['organizer_teams', 'id, name, created_at'],
      ['organizer_team_members', 'team_id, account_id, role, joined_at'],
    ]);
  });

  it('fetchMyTeams: errors, malformed rows, teams I am not in', async () => {
    expect(await fetchMyTeams(fakeClient(dbError('not_organizer')).sb, ME)).toEqual({ ok: false, code: 'not_organizer' });
    expect(await fetchMyTeams(fakeClient(undefined, true).sb, ME)).toEqual({ ok: false, code: 'error' });
    const T = '2026-12-01T10:00:00Z';
    const badRole = fakeClient((c) => ({
      data: c.target === 'organizer_teams' ? [{ id: TEAM, name: 'x', created_at: T }] : [{ team_id: TEAM, account_id: ME, role: 'admin', joined_at: T }],
      error: null,
    }));
    expect(await fetchMyTeams(badRole.sb, ME)).toEqual({ ok: false, code: 'bad_response' });
    // A timestamp that does not start with a date is malformed too (the page shows only the date part).
    for (const [teamAt, joinedAt] of [['t', T], [T, 't'], [T, 5], ['01/12/2026', T], [T, '2026-12-1']]) {
      const badTime = fakeClient((c) => ({
        data: c.target === 'organizer_teams' ? [{ id: TEAM, name: 'x', created_at: teamAt }] : [{ team_id: TEAM, account_id: ME, role: 'owner', joined_at: joinedAt }],
        error: null,
      }));
      expect(await fetchMyTeams(badTime.sb, ME), `${teamAt} ${joinedAt}`).toEqual({ ok: false, code: 'bad_response' });
    }
    // Postgres text form (space instead of T) and a bare date are accepted.
    const spaced = fakeClient((c) => ({
      data: c.target === 'organizer_teams' ? [{ id: TEAM, name: 'x', created_at: '2026-12-01 10:00:00.123+00' }] : [{ team_id: TEAM, account_id: ME, role: 'owner', joined_at: '2026-12-01' }],
      error: null,
    }));
    expect(await fetchMyTeams(spaced.sb, ME)).toMatchObject({ ok: true, teams: [{ id: TEAM }] });
    const notMine = fakeClient((c) => ({
      data: c.target === 'organizer_teams' ? [{ id: TEAM, name: 'x', created_at: T }] : [{ team_id: TEAM, account_id: OTHER, role: 'owner', joined_at: T }],
      error: null,
    }));
    expect(await fetchMyTeams(notMine.sb, ME)).toEqual({ ok: true, teams: [] });
    expect(await fetchMyTeams(fakeClient(() => ({ data: null, error: null })).sb, ME)).toEqual({ ok: true, teams: [] });
  });
});

describe('summaries', () => {
  it('saveSummary uploads exactly the summary object (same reference) with the title and team', async () => {
    const { sb, calls } = fakeClient(() => ({ data: SUMMARY_ID, error: null }));
    const summary = validSummary();
    expect(await saveSummary(sb, { title: 'Spring cohort', summary, teamId: TEAM })).toEqual({ ok: true, id: SUMMARY_ID });
    expect(calls).toHaveLength(1);
    expect(calls[0].target).toBe('organizer_save_summary');
    const args = calls[0].args as Record<string, unknown>;
    expect(Object.keys(args).sort()).toEqual(['p_summary', 'p_team', 'p_title']);
    expect(args.p_summary).toBe(summary);
    expect(args.p_team).toBe(TEAM);
    expect(await saveSummary(sb, { title: 'Spring cohort', summary, teamId: null })).toEqual({ ok: true, id: SUMMARY_ID });
    expect((calls[1].args as Record<string, unknown>).p_team).toBeNull();
  });

  it('saveSummary never sends anything that is not a valid summary, or a bad title', async () => {
    const { sb, calls } = fakeClient(() => ({ data: SUMMARY_ID, error: null }));
    const summary = validSummary();
    const withRows = { ...summary, rows: [{ row: 2, grade: '10' }] } as unknown as OrganizerCloudSummary;
    const small = { ...summary, list: { ...summary.list, students: 9, pairs: 9 * summary.list.opportunities } };
    const exact = { ...summary, cells: summary.cells.map((c, i) => (i === 0 ? { key: c.key, band: { kind: 'exact', n: 4 } } : c)) } as unknown as OrganizerCloudSummary;
    expect(await saveSummary(sb, { title: 'Spring list', summary: withRows, teamId: null })).toEqual({ ok: false, code: 'not_summary' });
    expect(await saveSummary(sb, { title: 'Spring list', summary: exact, teamId: null })).toEqual({ ok: false, code: 'not_summary' });
    expect(await saveSummary(sb, { title: 'Spring list', summary: small, teamId: null })).toEqual({ ok: false, code: 'list_too_small' });
    expect(await saveSummary(sb, { title: '  ', summary, teamId: null })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await saveSummary(sb, { title: 'Spring list', summary, teamId: 'my team' })).toEqual({ ok: false, code: 'not_member' });
    expect(await saveSummary(sb, null as unknown as Parameters<typeof saveSummary>[1])).toEqual({ ok: false, code: 'invalid_input' });
    expect(calls).toHaveLength(0);
    for (const code of ['not_member', 'limit_reached', 'not_organizer', 'list_too_small']) {
      expect(await saveSummary(fakeClient(dbError(code)).sb, { title: 'Spring list', summary, teamId: null })).toEqual({ ok: false, code });
    }
  });

  it('fetchSummaries: metadata only, newest first; mine is worked out from the owner, whose id is not handed on', async () => {
    const rows = [
      { id: SUMMARY_ID, owner_id: ME, team_id: TEAM, created_at: '2026-12-02T10:00:00Z', evaluation_date: '2026-12-01', students: 25 },
      { id: CODE, owner_id: OTHER, team_id: TEAM, created_at: '2026-12-01T10:00:00Z', evaluation_date: '2026-11-30', students: 31 },
    ];
    const titles = [{ id: SUMMARY_ID, title: 'Spring' }];
    const answer = (call: Call): Result => ({ data: call.kind === 'rpc' ? titles : rows, error: null });
    const { sb, calls } = fakeClient(answer);
    const r = await fetchSummaries(sb, ME);
    expect(r).toEqual({
      ok: true,
      summaries: [
        { id: SUMMARY_ID, team_id: TEAM, title: 'Spring', label: { evaluation_date: '2026-12-01', students: 25 }, created_at: '2026-12-02T10:00:00Z', mine: true },
        // Someone else's summary: no title (the database does not give it), only the fixed fields for a label.
        { id: CODE, team_id: TEAM, title: null, label: { evaluation_date: '2026-11-30', students: 31 }, created_at: '2026-12-01T10:00:00Z', mine: false },
      ],
    });
    // No summary body and no title column in the list call (only two values from inside the summary); own titles come from a function.
    expect(calls).toEqual([
      {
        kind: 'select',
        target: 'organizer_summaries',
        columns: 'id, owner_id, team_id, created_at, evaluation_date:summary->>evaluation_date, students:summary->list->students',
        order: ['created_at', { ascending: false }],
      },
      { kind: 'rpc', target: 'organizer_my_summary_titles', args: undefined },
    ]);
    expect(calls[0].columns).not.toMatch(/\btitle\b|summary,|summary$/);
    expect(JSON.stringify(r)).not.toContain(OTHER);
    expect(JSON.stringify(r)).not.toContain(ME);
    // Viewed by the other owner: their summary is theirs, and a title for a row that is not yours is never used.
    const other = await fetchSummaries(
      fakeClient((call) => ({ data: call.kind === 'rpc' ? [{ id: CODE, title: 'Coaches' }, { id: SUMMARY_ID, title: 'Spring' }] : rows, error: null })).sb,
      OTHER,
    );
    expect(other).toMatchObject({ summaries: [{ mine: false, title: null }, { mine: true, title: 'Coaches' }] });
    // Only teammates' summaries: no title request at all.
    const theirs = fakeClient(() => ({ data: [rows[1]], error: null }));
    expect(await fetchSummaries(theirs.sb, ME)).toMatchObject({ ok: true, summaries: [{ title: null }] });
    expect(theirs.calls.map((c) => c.kind)).toEqual(['select']);
    expect(await fetchSummaries(fakeClient(() => ({ data: null, error: null })).sb, ME)).toEqual({ ok: true, summaries: [] });
  });

  it('fetchSummaries: label fields that cannot be read become null (the page shows "?"); they never fail the list', async () => {
    const row = { id: CODE, owner_id: OTHER, team_id: TEAM, created_at: '2026-12-01T10:00:00Z' };
    for (const [evaluation_date, students] of [[null, null], ['2026-02-31', -1], ['yesterday', 2.5], [7, '25']] as const) {
      const r = await fetchSummaries(fakeClient(() => ({ data: [{ ...row, evaluation_date, students }], error: null })).sb, ME);
      expect(r).toMatchObject({ ok: true, summaries: [{ label: { evaluation_date: null, students: null } }] });
    }
  });

  it('fetchSummaries: a malformed row or answer fails the read; errors are passed on', async () => {
    const row = { id: SUMMARY_ID, owner_id: ME, team_id: null, created_at: '2026-12-02T10:00:00Z', evaluation_date: '2026-12-01', students: 25 };
    const titles = (call: Call, data: unknown[]): Result => ({ data: call.kind === 'rpc' ? [{ id: SUMMARY_ID, title: 'Spring' }] : data, error: null });
    for (const bad of [{ ...row, id: 7 }, { ...row, owner_id: 'me' }, { ...row, team_id: 'team' }, { ...row, created_at: 5 }, { ...row, created_at: 'yesterday' }, { ...row, created_at: '2026-12-0' }]) {
      expect(await fetchSummaries(fakeClient((c) => titles(c, [bad])).sb, ME)).toEqual({ ok: false, code: 'bad_response' });
    }
    expect(await fetchSummaries(fakeClient(() => ({ data: { rows: [row] }, error: null })).sb, ME)).toEqual({ ok: false, code: 'bad_response' });
    // A malformed title answer fails the read too.
    for (const bad of [{ rows: [] }, [{ id: SUMMARY_ID, title: null }], [{ id: 'x', title: 'Spring' }]]) {
      expect(await fetchSummaries(fakeClient((c) => ({ data: c.kind === 'rpc' ? bad : [row], error: null })).sb, ME)).toEqual({ ok: false, code: 'bad_response' });
    }
    expect(await fetchSummaries(fakeClient((c) => (c.kind === 'rpc' ? dbError('no_account')() : { data: [row], error: null })).sb, ME)).toEqual({ ok: false, code: 'no_account' });
    expect(await fetchSummaries(fakeClient(dbError('not_organizer')).sb, ME)).toEqual({ ok: false, code: 'not_organizer' });
    expect(await fetchSummaries(fakeClient(() => ({ error: { message: 'boom' } })).sb, ME)).toEqual({ ok: false, code: 'error' });
    expect(await fetchSummaries(fakeClient(undefined, true).sb, ME)).toEqual({ ok: false, code: 'error' });
  });

  it('fetchSummary reads one body by id; an invalid stored summary comes back as null', async () => {
    const summary = validSummary();
    const one = fakeClient(() => ({ data: { id: SUMMARY_ID, summary }, error: null }));
    expect(await fetchSummary(one.sb, SUMMARY_ID)).toEqual({ ok: true, summary });
    expect(one.calls).toEqual([{ kind: 'select', target: 'organizer_summaries', columns: 'id, summary', eq: ['id', SUMMARY_ID], single: true }]);
    for (const stored of [{ ...summary, extra: 1 }, { ...summary, rows: [] }, null, 'text']) {
      const r = fakeClient(() => ({ data: { id: SUMMARY_ID, summary: stored }, error: null }));
      expect(await fetchSummary(r.sb, SUMMARY_ID)).toEqual({ ok: true, summary: null });
    }
  });

  it('fetchSummary: a bad id is refused without a request; a missing row is not_found; a wrong row is bad_response', async () => {
    const none = fakeClient();
    for (const id of ['', 'abc', `${SUMMARY_ID}x`, null]) expect(await fetchSummary(none.sb, id as string)).toEqual({ ok: false, code: 'not_found' });
    expect(none.calls).toHaveLength(0);
    expect(await fetchSummary(fakeClient(() => ({ data: null, error: null })).sb, SUMMARY_ID)).toEqual({ ok: false, code: 'not_found' });
    expect(await fetchSummary(fakeClient(() => ({ data: { id: CODE, summary: null }, error: null })).sb, SUMMARY_ID)).toEqual({ ok: false, code: 'bad_response' });
    expect(await fetchSummary(fakeClient(() => ({ data: [{ id: SUMMARY_ID }], error: null })).sb, SUMMARY_ID)).toEqual({ ok: false, code: 'bad_response' });
    expect(await fetchSummary(fakeClient(dbError('not_organizer')).sb, SUMMARY_ID)).toEqual({ ok: false, code: 'not_organizer' });
    expect(await fetchSummary(fakeClient(undefined, true).sb, SUMMARY_ID)).toEqual({ ok: false, code: 'error' });
  });

  it('shareSummary / deleteSummary', async () => {
    const { sb, calls } = fakeClient();
    expect(await shareSummary(sb, SUMMARY_ID, TEAM)).toEqual({ ok: true });
    expect(await shareSummary(sb, SUMMARY_ID, null)).toEqual({ ok: true });
    expect(await deleteSummary(sb, SUMMARY_ID)).toEqual({ ok: true });
    expect(calls.map((c) => [c.target, c.args])).toEqual([
      ['organizer_share_summary', { p_summary: SUMMARY_ID, p_team: TEAM }],
      ['organizer_share_summary', { p_summary: SUMMARY_ID, p_team: null }],
      ['organizer_delete_summary', { p_summary: SUMMARY_ID }],
    ]);
    expect(await shareSummary(fakeClient(dbError('not_member')).sb, SUMMARY_ID, TEAM)).toEqual({ ok: false, code: 'not_member' });
    expect(await deleteSummary(fakeClient(dbError('not_found')).sb, SUMMARY_ID)).toEqual({ ok: false, code: 'not_found' });
  });
});

describe('outcome statistics', () => {
  it('fetchOutcomeMonths returns the periods in the order given; a malformed row fails the read', async () => {
    const { sb, calls } = fakeClient(() => ({ data: [{ period: '2026-11' }, { period: '2026-09' }], error: null }));
    expect(await fetchOutcomeMonths(sb)).toEqual({ ok: true, periods: ['2026-11', '2026-09'] });
    expect(calls).toEqual([{ kind: 'rpc', target: 'organizer_outcome_months', args: undefined }]);
    expect(await fetchOutcomeMonths(fakeClient(() => ({ data: [], error: null })).sb)).toEqual({ ok: true, periods: [] });
    expect(await fetchOutcomeMonths(fakeClient(() => ({ data: [{ period: '2026-13' }], error: null })).sb)).toEqual({ ok: false, code: 'bad_response' });
    expect(await fetchOutcomeMonths(fakeClient(() => ({ data: '2026-11', error: null })).sb)).toEqual({ ok: false, code: 'bad_response' });
    expect(await fetchOutcomeMonths(fakeClient(dbError('not_organizer')).sb)).toEqual({ ok: false, code: 'not_organizer' });
  });

  it('fetchOutcomeMonth validates the aggregate before handing it on', async () => {
    const aggregate = JSON.parse(JSON.stringify(aggregateOutcomeSummaries(randomOutcomeSummaries(7, 12, '2026-11'))));
    const { sb, calls } = fakeClient(() => ({ data: aggregate, error: null }));
    expect(await fetchOutcomeMonth(sb, '2026-11')).toEqual({ ok: true, aggregate });
    expect(calls).toEqual([{ kind: 'rpc', target: 'organizer_outcome_month', args: { p_period: '2026-11' } }]);
    const wrongMonth = fakeClient(() => ({ data: { ...aggregate, period_from: '2026-10', period_to: '2026-10' }, error: null }));
    expect(await fetchOutcomeMonth(wrongMonth.sb, '2026-11')).toEqual({ ok: false, code: 'bad_response' });
    const withRows = fakeClient(() => ({ data: { ...aggregate, rows: [] }, error: null }));
    expect(await fetchOutcomeMonth(withRows.sb, '2026-11')).toEqual({ ok: false, code: 'bad_response' });
    for (const code of ['period_not_closed', 'bad_period', 'not_organizer']) {
      expect(await fetchOutcomeMonth(fakeClient(dbError(code)).sb, '2026-11')).toEqual({ ok: false, code });
    }
  });

  it('fetchOutcomeMonth: a malformed period is refused without a request', async () => {
    const { sb, calls } = fakeClient();
    for (const p of ['2026-13', '2026-11-01', '', 'last 30 days']) expect(await fetchOutcomeMonth(sb, p)).toEqual({ ok: false, code: 'bad_period' });
    expect(calls).toHaveLength(0);
  });
});
