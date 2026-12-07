/**
 * organizer_0002（学生自愿分享的结果统计）的数据库测试：在 PGlite 里真正执行迁移，
 * 把 organizer_outcome_month 的结果和 lib/outcomes 的 aggregateOutcomeSummaries 逐键比对，并检查月份规则、
 * 谁能调用、行不外泄，以及文件头写下的已知局限（删除会改变已关闭的月份；格子合计和记录数放在一起能推出个别学生报了什么）。
 * 已经结束的月份不能正常提交，测试数据用 db-fixtures 的 insertOutcomeRows 以表所有者身份写入（触发器暂停），迁移本身不放宽。
 * 全部是虚构数据。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@/lib/connect/cloud/test-db';
import { aggregateOutcomeSummaries, type AnonymizedOutcomeSummary } from '@/lib/outcomes';
import { OUTCOME_STAGES } from '@/lib/types';
import { OPPORTUNITY_CATEGORIES } from '@/lib/validation';
import {
  OUTCOME_CELL_COUNT,
  PERMISSION_DENIED,
  SOURCES,
  SQL,
  WITH_CONNECT,
  WITHOUT_CONNECT,
  addMonths,
  countRows,
  insertOutcomeRows,
  makeCounted,
  newOrganizer,
  newOutsiders,
  newStudents,
  one,
  openMonth,
  outcomeSummary,
  randomOutcomeSummaries,
  refused,
  rowsFor,
} from './db-fixtures';

/** aggregateOutcomeSummaries 的结果按 JSON 序列化之后的样子（数据库返回的就是 JSON）。 */
const expected = (summaries: readonly unknown[]) => JSON.parse(JSON.stringify(aggregateOutcomeSummaries(summaries)));

const SUPPRESSED = { suppressed: true };
const ZERO = { kind: 'zero' };
const AGGREGATE_KEYS = ['categories', 'min_group_size', 'period_from', 'period_to', 'record_count', 'rejected', 'stages', 'suppressed'];

type Aggregate = {
  record_count: unknown;
  suppressed: boolean;
  period_from: string | null;
  period_to: string | null;
  stages: Record<string, Record<string, unknown>>;
  categories: Record<string, Record<string, unknown>>;
  rejected: unknown;
};

/** 结果里的全部格子，按 outcomeSummary 的编号顺序。 */
function cellsOf(a: Aggregate): unknown[] {
  const cells: unknown[] = [];
  for (const stage of OUTCOME_STAGES) for (const source of SOURCES) cells.push(a.stages[stage][source]);
  for (const source of SOURCES) for (const c of OPPORTUNITY_CATEGORIES) cells.push(a.categories[source][c]);
  return cells;
}

// ───────────────────────────── 谁能调用、哪些月份 ─────────────────────────────

describe('organizer_outcome_month and organizer_outcome_months: callers and months', () => {
  let db: TestDb;
  let organizer: string;
  let open: string;
  beforeAll(async () => {
    db = await createTestDb(WITHOUT_CONNECT);
    organizer = await newOrganizer(db);
    open = await openMonth(db);
  });
  afterAll(async () => {
    await db.close();
  });

  it('non-organizers are refused by both functions, before the period is looked at', async () => {
    for (const o of await newOutsiders(db)) {
      for (const [sql, params] of [
        [SQL.outcomeMonth, [addMonths(open, -1)]],
        [SQL.outcomeMonth, ['not a month']],
        [SQL.outcomeMonth, [open]],
        [SQL.outcomeMonths, []],
      ] as const) {
        const message = await db.refusal(o.uid, sql, [...params]);
        if (typeof o.expected === 'string') expect(message, `${o.label}: ${params}`).toBe(o.expected);
        else expect(message, `${o.label}: ${params}`).toMatch(o.expected);
      }
    }
  });

  it('bad_period for anything but YYYY-MM with a month from 01 to 12', async () => {
    const bad = [
      null,
      '',
      '2026',
      '2026-1',
      '2026-00',
      '2026-13',
      '26-01',
      '2026-01-01',
      ' 2026-01',
      '2026-01 ',
      '2026-01\n',
      '2026/01',
      '２０２６-01',
      "2026-01' or '1'='1",
      '10000-01',
      '2026-01,2026-02',
      '2026-%',
    ];
    for (const p of bad) expect(await db.refusal(organizer, SQL.outcomeMonth, [p]), JSON.stringify(p)).toBe(refused('bad_period'));
  });

  it('period_not_closed for the month that is still open somewhere on Earth, the next month and the far future', async () => {
    for (const p of [open, addMonths(open, 1), addMonths(open, 2), '9999-12']) {
      expect(await db.refusal(organizer, SQL.outcomeMonth, [p]), p).toBe(refused('period_not_closed'));
    }
    // 开放月份 = UTC 现在减 14 小时所在的月份：UTC 现在所在的月份（月初的头 14 个小时里是下一个月）不早于它。
    const [{ utcMonth }] = await db.admin<{ utcMonth: string }>(`select to_char(now() at time zone 'utc', 'YYYY-MM') as "utcMonth"`);
    expect(await db.refusal(organizer, SQL.outcomeMonth, [utcMonth])).toBe(refused('period_not_closed'));
  });

  it('a closed month is accepted: the month before the open one, and any month long ago', async () => {
    for (const p of [addMonths(open, -1), '2001-01', '0001-01']) {
      expect(await one(db, organizer, SQL.outcomeMonth, [p]), p).toStrictEqual(expected([]));
    }
  });

  it('both functions are volatile (the first look at a closed month stores it) security definer functions with a single fixed signature', async () => {
    const rows = await db.admin(
      `select p.proname, p.pronargs, p.proargtypes::oid[]::regtype[]::text[] as args, p.provolatile, p.prosecdef,
              pg_get_function_result(p.oid) as result
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('organizer_outcome_month', 'organizer_outcome_months')
       order by 1`,
    );
    expect(rows).toEqual([
      { proname: 'organizer_outcome_month', pronargs: 1, args: ['text'], provolatile: 'v', prosecdef: true, result: 'jsonb' },
      { proname: 'organizer_outcome_months', pronargs: 0, args: [], provolatile: 'v', prosecdef: true, result: 'TABLE(period text)' },
    ]);
  });
});

// ───────────────────────────── 与 TypeScript 逐键一致 ─────────────────────────────

describe('organizer_outcome_month returns exactly what aggregateOutcomeSummaries returns', () => {
  let db: TestDb;
  let organizer: string;
  let students: string[];
  let next = 0;
  /** 每组数据放进一个单独的、很早以前的月份。 */
  const freshMonth = () => addMonths('2001-01', next++);

  /** 把 summaries 写进一个新月份，取数据库的结果，和 TypeScript 的结果逐键比对。 */
  async function compare(summaries: readonly unknown[], period = freshMonth()): Promise<Aggregate> {
    await insertOutcomeRows(db, rowsFor(students, period, summaries));
    const got = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [period]);
    expect(got).toStrictEqual(expected(summaries));
    expect(Object.keys(got as object).sort()).toEqual(AGGREGATE_KEYS);
    return got;
  }

  beforeAll(async () => {
    db = await createTestDb(WITH_CONNECT);
    organizer = await newOrganizer(db);
    students = await newStudents(db, 40);
  });
  afterAll(async () => {
    await db.close();
  });

  it.each([0, 9, 10, 11, 30])('%i rows: many generated sets, values up to the 0003 maximum (above the cap of 5)', async (count) => {
    let seed = count * 1000;
    for (const zeroRate of [0, 0.3, 0.6, 0.9, 1]) {
      for (const maxValue of [1, 5, 8, 9999]) {
        seed += 1;
        const month = freshMonth();
        const got = await compare(randomOutcomeSummaries(seed, count, month, { zeroRate, maxValue }), month);
        expect(got.suppressed).toBe(count < 10);
      }
    }
  });

  it('a cell with 9 contributing rows is suppressed, one with 10 is shown, one with none is 0', async () => {
    const month = freshMonth();
    // 15 行：格子 0 有 9 行非零，格子 1 有 10 行非零，格子 2 每行都是 7（截断到 5），其余都是 0。
    const summaries = Array.from({ length: 15 }, (_, row) => outcomeSummary(month, (cell) => (cell === 0 ? (row < 9 ? 2 : 0) : cell === 1 ? (row < 10 ? 3 : 0) : cell === 2 ? 7 : 0)));
    const got = await compare(summaries, month);
    const cells = cellsOf(got);
    expect(cells[0]).toEqual(SUPPRESSED);
    // 格子 1：10 行贡献、5 行没有（1–9 行没贡献 → 互补规则压制）。
    expect(cells[1]).toEqual(SUPPRESSED);
    expect(cells[2]).toEqual({ kind: 'range', low: 70, high: 79 });
    expect(cells.slice(3)).toEqual(Array(OUTCOME_CELL_COUNT - 3).fill(ZERO));
    expect(got.record_count).toEqual({ kind: 'range', low: 10, high: 19 });
    expect(got.rejected).toEqual(ZERO);
    expect([got.period_from, got.period_to]).toEqual([month, month]);
  });

  it('each row counts at most 5 in each cell', async () => {
    const month = freshMonth();
    const got = await compare(Array.from({ length: 12 }, () => outcomeSummary(month, () => 9999)), month);
    expect(cellsOf(got)).toEqual(Array(OUTCOME_CELL_COUNT).fill({ kind: 'range', low: 60, high: 69 }));
  });

  it('fewer than 10 rows: every number is suppressed, including record_count and rejected, and there is no period', async () => {
    const month = freshMonth();
    const got = await compare(Array.from({ length: 9 }, () => outcomeSummary(month, () => 3)), month);
    expect(got.suppressed).toBe(true);
    expect(got.record_count).toEqual(SUPPRESSED);
    expect(got.rejected).toEqual(SUPPRESSED);
    expect([got.period_from, got.period_to]).toEqual([null, null]);
    expect(cellsOf(got)).toEqual(Array(OUTCOME_CELL_COUNT).fill(SUPPRESSED));
    for (const stage of OUTCOME_STAGES) expect(got.stages[stage].verified).toBeNull();
  });

  it('simulated and self-reported counts stay in separate keys', async () => {
    const month = freshMonth();
    const onlySimulated = (s: AnonymizedOutcomeSummary): AnonymizedOutcomeSummary => {
      for (const stage of OUTCOME_STAGES) s.stages[stage].self_reported = 0;
      for (const c of OPPORTUNITY_CATEGORIES) s.categories.self_reported[c] = 0;
      return s;
    };
    const got = await compare(Array.from({ length: 10 }, () => onlySimulated(outcomeSummary(month, () => 2))), month);
    for (const stage of OUTCOME_STAGES) expect(got.stages[stage]).toEqual({ self_reported: ZERO, simulated: { kind: 'range', low: 20, high: 29 }, verified: null });
    for (const c of OPPORTUNITY_CATEGORIES) {
      expect(got.categories.self_reported[c]).toEqual(ZERO);
      expect(got.categories.simulated[c]).toEqual({ kind: 'range', low: 20, high: 29 });
    }
  });

  it('rows that are not valid summaries (possible only through a server-key write) count as rejected and are left out', async () => {
    const month = freshMonth();
    const valid = (n: number) => Array.from({ length: n }, () => outcomeSummary(month, () => 1));
    const invalid: unknown[] = [
      { ...outcomeSummary(month, () => 1), student: 'Ana Lee' },
      outcomeSummary(month, (cell) => (cell === 0 ? -1 : 1)),
      outcomeSummary(month, (cell) => (cell === 0 ? 1.5 : 1)),
      JSON.parse(JSON.stringify(outcomeSummary(month, () => 1)).replace('"applied":{"self_reported":1', '"applied":{"self_reported":"1"')),
      { ...outcomeSummary(month, () => 1), schema_version: 2 },
      { ...outcomeSummary(month, () => 1), period: '2001-13' },
      'a string',
      [],
    ];
    const shown = await compare([...valid(12), ...invalid]);
    expect(shown.rejected).toEqual({ kind: 'fewer_than', limit: 10 });
    expect(shown.record_count).toEqual({ kind: 'range', low: 10, high: 19 });
    const hidden = await compare([...valid(9), ...invalid]);
    expect(hidden.suppressed).toBe(true);
  });

  it('the period range follows the summaries’ own period fields, like the TypeScript (server-key rows only)', async () => {
    const month = freshMonth();
    const withNull = await compare(
      [...Array.from({ length: 10 }, () => outcomeSummary(month, () => 1)), ...Array.from({ length: 4 }, () => outcomeSummary(null, () => 1))],
      month,
    );
    expect([withNull.period_from, withNull.period_to]).toEqual([month, month]);
    const month2 = freshMonth();
    const mixed = await compare(
      [...Array.from({ length: 10 }, () => outcomeSummary(month2, () => 1)), ...Array.from({ length: 3 }, () => outcomeSummary(addMonths(month2, 1), () => 1))],
      month2,
    );
    expect([mixed.period_from, mixed.period_to]).toEqual([null, null]);
  });

  it('neighbouring months never mix in', async () => {
    const month = addMonths(freshMonth(), 1);
    next += 2;
    await insertOutcomeRows(db, rowsFor(students, addMonths(month, -1), randomOutcomeSummaries(7, 30, addMonths(month, -1))));
    await insertOutcomeRows(db, rowsFor(students, addMonths(month, 1), randomOutcomeSummaries(8, 30, addMonths(month, 1))));
    await compare(randomOutcomeSummaries(9, 12, month), month);
  });

  it('every organizer gets the same result, including one who submitted a row for that month', async () => {
    const month = freshMonth();
    const submitter = await newOrganizer(db);
    const summaries = randomOutcomeSummaries(11, 10, month);
    await insertOutcomeRows(db, [...rowsFor(students, month, summaries), { account: submitter, period: month, summary: outcomeSummary(month, () => 4) }]);
    const a = await one(db, organizer, SQL.outcomeMonth, [month]);
    const b = await one(db, submitter, SQL.outcomeMonth, [month]);
    expect(b).toStrictEqual(a);
    expect(a).toStrictEqual(expected([...summaries, outcomeSummary(month, () => 4)]));
  });

  it('the result carries no account id and no row; organizers still read no other student’s submissions', async () => {
    const month = freshMonth();
    await insertOutcomeRows(db, rowsFor(students, month, randomOutcomeSummaries(12, 20, month)));
    const text = JSON.stringify(await one(db, organizer, SQL.outcomeMonth, [month]));
    for (const id of students) expect(text).not.toContain(id);
    expect(await db.as(organizer, 'select * from public.outcome_submissions')).toEqual([]);
    expect(await db.as(organizer, 'select count(*)::int as n from public.outcome_submissions')).toEqual([{ n: 0 }]);
    expect(await db.refusal(null, 'select * from public.outcome_submissions')).toMatch(PERMISSION_DENIED);
    // 自己也提交了的主办方只读到自己的那一行。
    const submitter = await newOrganizer(db);
    await insertOutcomeRows(db, [{ account: submitter, period: month, summary: outcomeSummary(month, () => 1) }]);
    expect(await db.as(submitter, 'select account_id from public.outcome_submissions')).toEqual([{ account_id: submitter }]);
  });
});

// ───────────────────────────── 可以查看的月份、已知局限 ─────────────────────────────

describe('organizer_outcome_months and the known limits', () => {
  let db: TestDb;
  let organizer: string;
  let students: string[];
  let open: string;
  const months = async () => (await db.as<{ period: string }>(organizer, SQL.outcomeMonths)).map((r) => r.period);

  beforeAll(async () => {
    db = await createTestDb(WITH_CONNECT);
    organizer = await newOrganizer(db);
    students = await newStudents(db, 12);
    open = await openMonth(db);
    const valid = (month: string, n: number) => rowsFor(students, month, Array.from({ length: n }, () => outcomeSummary(month, () => 1)));
    await insertOutcomeRows(db, [
      ...valid(addMonths(open, 1), 10), // 未来（只可能来自服务端密钥）
      ...valid(open, 12), // 还没结束
      ...valid(addMonths(open, -1), 10),
      ...valid(addMonths(open, -2), 9), // 不到 10 条
      ...valid(addMonths(open, -3), 9),
      { account: students[9], period: addMonths(open, -3), summary: { not: 'a summary' } }, // 10 行，合法的只有 9 条
      ...valid(addMonths(open, -5), 12),
      ...rowsFor(students, addMonths(open, -6), Array.from({ length: 10 }, (_, i) => outcomeSummary(addMonths(open, -6), (cell) => (cell === 0 ? i + 1 : 1)))),
      ...valid(addMonths(open, -24), 10), // 最近 24 个已结束月份里最早的一个
      ...valid(addMonths(open, -25), 10), // 超出 24 个月
    ]);
  });
  afterAll(async () => {
    await db.close();
  });

  it('lists the closed months among the last 24 that have at least 10 valid submissions, newest first', async () => {
    expect(await months()).toEqual([addMonths(open, -1), addMonths(open, -5), addMonths(open, -6), addMonths(open, -24)]);
  });

  it('every listed month gives a result that is not suppressed; the others are suppressed or refused', async () => {
    for (const m of await months()) {
      const got = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [m]);
      expect(got.suppressed, m).toBe(false);
      expect([got.period_from, got.period_to]).toEqual([m, m]);
    }
    for (const m of [addMonths(open, -2), addMonths(open, -3)]) expect((await one<Aggregate>(db, organizer, SQL.outcomeMonth, [m])).suppressed, m).toBe(true);
    // 25 个月以前的月份不在清单里，但仍然可以查（清单只是给页面的选择）。
    expect((await one<Aggregate>(db, organizer, SQL.outcomeMonth, [addMonths(open, -25)])).suppressed).toBe(false);
    for (const m of [open, addMonths(open, 1)]) expect(await db.refusal(organizer, SQL.outcomeMonth, [m])).toBe(refused('period_not_closed'));
  });

  it('a published month does not change: one withdrawal in a month of exactly 10 leaves the result and the list as they were', async () => {
    const month = addMonths(open, -1);
    const before = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month]);
    expect(before.record_count).toEqual({ kind: 'range', low: 10, high: 19 });
    // 学生撤回 share_outcomes 同意：0003 的触发器删除他的全部提交，包括已经结束的月份。
    const student = students[0];
    await db.as(student, `insert into public.consents (account_id, document, version) values ($1, 'share_outcomes', 'test')`, [student]);
    await db.as(student, `update public.consents set withdrawn_on = current_date where account_id = $1 and document = 'share_outcomes'`, [student]);
    expect(await countRows(db, 'public.outcome_submissions', 'account_id = $1', [student])).toBe(0);
    expect(await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month])).toStrictEqual(before);
    expect(await months()).toContain(month);
  });

  it('nothing reaches the snapshots table from a client, and a snapshot cannot be changed or deleted', async () => {
    const month = addMonths(open, -1);
    for (const uid of [null, organizer, students[1]]) {
      expect(await db.refusal(uid, 'select * from public.organizer_outcome_month_snapshots')).toMatch(PERMISSION_DENIED);
    }
    expect(await db.refusal(organizer, `insert into public.organizer_outcome_month_snapshots (period, result) values ('2001-01', '{}')`)).toMatch(PERMISSION_DENIED);
    // Even the table owner cannot change or delete a published month (the trigger refuses).
    await expect(db.admin(`update public.organizer_outcome_month_snapshots set result = '{}' where period = $1`, [month])).rejects.toThrow(refused('invalid_input'));
    await expect(db.admin(`delete from public.organizer_outcome_month_snapshots where period = $1`, [month])).rejects.toThrow(refused('invalid_input'));
    for (const internal of ['organizer_outcome_frozen($1)', 'organizer_outcome_aggregate($1)', 'organizer_outcome_counted($1)']) {
      expect(await db.refusal(organizer, `select public.${internal}`, [month]), internal).toMatch(PERMISSION_DENIED);
    }
  });
});

// ───────────────────────────── 审查时演示的泄露，现在都推不出来 ─────────────────────────────

describe('the leaks shown in review no longer work', () => {
  let db: TestDb;
  let organizer: string;
  let students: string[];
  let open: string;

  beforeAll(async () => {
    db = await createTestDb(WITH_CONNECT);
    organizer = await newOrganizer(db);
    students = await newStudents(db, 20);
    open = await openMonth(db);
  });
  afterAll(async () => {
    await db.close();
  });

  it('(i) 11 rows, ten reported 1 and one reported 0: no exact count, and the cell is hidden (1 non-contributor)', async () => {
    const month = addMonths(open, -2);
    const eleven = Array.from({ length: 11 }, (_, i) => outcomeSummary(month, () => (i === 10 ? 0 : 1)));
    await insertOutcomeRows(db, rowsFor(students, month, eleven));
    const got = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month]);
    expect(got).toStrictEqual(expected(eleven));
    expect(got.suppressed).toBe(false);
    // Before: record_count 11 and every cell 10 → exactly one student reported 0. Now: a band, and every cell hidden.
    expect(got.record_count).toEqual({ kind: 'range', low: 10, high: 19 });
    expect(cellsOf(got)).toEqual(Array(OUTCOME_CELL_COUNT).fill(SUPPRESSED));
    // No key carries a bare number except the band bounds and the fixed group size.
    expect(JSON.stringify(got)).not.toMatch(/"(?!low"|high"|limit"|min_group_size")\w+":\d/);
    // 10 rows, each reported 1: a band, not "every contributor reported exactly 1".
    const month10 = addMonths(open, -3);
    const ten = Array.from({ length: 10 }, () => outcomeSummary(month10, () => 1));
    await insertOutcomeRows(db, rowsFor(students, month10, ten));
    const got10 = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month10]);
    expect(got10).toStrictEqual(expected(ten));
    expect(cellsOf(got10)).toEqual(Array(OUTCOME_CELL_COUNT).fill({ kind: 'range', low: 10, high: 19 }));
  });

  it('(ii) 15 students; one withdraws after the month is published: the second query is identical, though the rows are gone', async () => {
    const month = addMonths(open, -4);
    const target = students[14];
    const summaries = Array.from({ length: 15 }, (_, i) => outcomeSummary(month, () => (i === 14 ? 7 : 1)));
    await insertOutcomeRows(db, rowsFor(students, month, summaries));
    const first = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month]);
    expect(first).toStrictEqual(expected(summaries));
    expect(first.suppressed).toBe(false);
    // The student withdraws consent: 0003 deletes every submission of theirs, including this month's.
    await db.as(target, `insert into public.consents (account_id, document, version) values ($1, 'share_outcomes', 'test')`, [target]);
    await db.as(target, `update public.consents set withdrawn_on = current_date where account_id = $1 and document = 'share_outcomes'`, [target]);
    expect(await countRows(db, 'public.outcome_submissions', 'account_id = $1', [target])).toBe(0);
    expect(await countRows(db, 'public.outcome_submissions', 'period = $1', [month])).toBe(14);
    const second = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month]);
    expect(second).toStrictEqual(first);
    // Another organizer, and the month list, see the same published month.
    expect(await one<Aggregate>(db, await newOrganizer(db), SQL.outcomeMonth, [month])).toStrictEqual(first);
    expect((await db.as<{ period: string }>(organizer, SQL.outcomeMonths)).map((r) => r.period)).toContain(month);
    // Deleting a row directly does not change it either.
    await db.as(students[0], 'delete from public.outcome_submissions where period = $1', [month]);
    expect(await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month])).toStrictEqual(first);
  });

  it('(ii-b) before a month is published, a withdrawal is simply not counted (nobody has seen a number yet)', async () => {
    const month = addMonths(open, -5);
    const summaries = Array.from({ length: 11 }, () => outcomeSummary(month, () => 1));
    await insertOutcomeRows(db, rowsFor(students, month, summaries));
    await db.as(students[10], 'delete from public.outcome_submissions where period = $1', [month]);
    expect(await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month])).toStrictEqual(expected(summaries.slice(0, 10)));
  });

  it('(iii) 9 accounts created this month plus 1 real student: the month is suppressed and not listed', async () => {
    const month = addMonths(open, -6);
    const real = students[0];
    const fakes = await newStudents(db, 9);
    // The real student: account and consent long before the month. The 9 others: created today (after the month began),
    // each with a share_outcomes consent given today, rows written straight into the closed month.
    await makeCounted(db, [real]);
    for (const f of fakes) await db.as(f, `insert into public.consents (account_id, document, version) values ($1, 'share_outcomes', 'test')`, [f]);
    const summaries = Array.from({ length: 10 }, (_, i) => outcomeSummary(month, () => (i === 0 ? 3 : 1)));
    await insertOutcomeRows(db, rowsFor([real, ...fakes], month, summaries), { counted: false });
    const got = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month]);
    expect(got.suppressed).toBe(true);
    expect(got).toStrictEqual(expected([summaries[0]]));
    expect((await db.as<{ period: string }>(organizer, SQL.outcomeMonths)).map((r) => r.period)).not.toContain(month);
  });

  it('(iii-b) an old account whose consent was given only after the month began is not counted either; both conditions are needed', async () => {
    const month = addMonths(open, -7);
    const ten = students.slice(0, 10);
    const summaries = Array.from({ length: 10 }, () => outcomeSummary(month, () => 1));
    await insertOutcomeRows(db, rowsFor(ten, month, summaries));
    // Account 0: created long ago, but its only consent is withdrawn and a new one is given today.
    const late = await newStudents(db, 1);
    await db.exec('set session_replication_role = replica');
    try {
      await db.admin(`update public.accounts set created_at = '2000-01-01T00:00:00Z' where id = $1`, [late[0]]);
    } finally {
      await db.exec('set session_replication_role = origin');
    }
    await db.as(late[0], `insert into public.consents (account_id, document, version) values ($1, 'share_outcomes', 'test')`, [late[0]]);
    // An account created today with a consent dated long ago (only the service key could write that).
    const fresh = await newStudents(db, 1);
    await db.exec('set session_replication_role = replica');
    try {
      await db.admin(`insert into public.consents (account_id, document, version, accepted_on) values ($1, 'share_outcomes', 'test', '2000-01-01')`, [fresh[0]]);
    } finally {
      await db.exec('set session_replication_role = origin');
    }
    const extra = [outcomeSummary(month, () => 4), outcomeSummary(month, () => 4)];
    await insertOutcomeRows(db, rowsFor([late[0], fresh[0]], month, extra), { counted: false });
    // Only the 10 counted rows: the two extra rows change nothing.
    expect(await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month])).toStrictEqual(expected(summaries));
  });
});
