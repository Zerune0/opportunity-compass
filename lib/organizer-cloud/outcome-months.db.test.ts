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
  insertOutcomeRows,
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

  it('both functions are stable security definer functions with a single fixed signature', async () => {
    const rows = await db.admin(
      `select p.proname, p.pronargs, p.proargtypes::oid[]::regtype[]::text[] as args, p.provolatile, p.prosecdef,
              pg_get_function_result(p.oid) as result
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('organizer_outcome_month', 'organizer_outcome_months')
       order by 1`,
    );
    expect(rows).toEqual([
      { proname: 'organizer_outcome_month', pronargs: 1, args: ['text'], provolatile: 's', prosecdef: true, result: 'jsonb' },
      { proname: 'organizer_outcome_months', pronargs: 0, args: [], provolatile: 's', prosecdef: true, result: 'TABLE(period text)' },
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
    expect(cells[1]).toBe(30);
    expect(cells[2]).toBe(75);
    expect(cells.slice(3)).toEqual(Array(OUTCOME_CELL_COUNT - 3).fill(0));
    expect(got.record_count).toBe(15);
    expect(got.rejected).toBe(0);
    expect([got.period_from, got.period_to]).toEqual([month, month]);
  });

  it('each row counts at most 5 in each cell', async () => {
    const month = freshMonth();
    const got = await compare(Array.from({ length: 12 }, () => outcomeSummary(month, () => 9999)), month);
    expect(cellsOf(got)).toEqual(Array(OUTCOME_CELL_COUNT).fill(60));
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
    for (const stage of OUTCOME_STAGES) expect(got.stages[stage]).toEqual({ self_reported: 0, simulated: 20, verified: null });
    for (const c of OPPORTUNITY_CATEGORIES) {
      expect(got.categories.self_reported[c]).toBe(0);
      expect(got.categories.simulated[c]).toBe(20);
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
    expect(shown.rejected).toBe(invalid.length);
    expect(shown.record_count).toBe(12);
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

  it('known limit 1a: in a month of exactly 10, one withdrawal suppresses everything and the month leaves the list', async () => {
    const month = addMonths(open, -1);
    const before = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month]);
    expect(before.record_count).toBe(10);
    // 学生撤回 share_outcomes 同意：0003 的触发器删除他的全部提交，包括已经结束的月份。
    const student = students[0];
    await db.as(student, `insert into public.consents (account_id, document, version) values ($1, 'share_outcomes', 'test')`, [student]);
    await db.as(student, `update public.consents set withdrawn_on = current_date where account_id = $1 and document = 'share_outcomes'`, [student]);
    const after = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month]);
    expect(after.suppressed).toBe(true);
    expect(after.record_count).toEqual(SUPPRESSED);
    expect(await months()).not.toContain(month);
  });

  it('known limit 1b: with 11 rows, the difference before and after one deletion is that student’s counts, capped at 5', async () => {
    const month = addMonths(open, -7);
    const target = students[11];
    const others = students.slice(1, 11);
    // 其余 10 名学生每格都是 1；被减掉的这名学生每格都是 7。
    await insertOutcomeRows(db, [
      ...rowsFor(others, month, Array.from({ length: 10 }, () => outcomeSummary(month, () => 1))),
      { account: target, period: month, summary: outcomeSummary(month, () => 7) },
    ]);
    const before = cellsOf(await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month])) as number[];
    // 学生直接删除自己在已结束月份的提交（0003 的 delete own 策略允许）。
    await db.as(target, 'delete from public.outcome_submissions where period = $1', [month]);
    const after = cellsOf(await one<Aggregate>(db, organizer, SQL.outcomeMonth, [month])) as number[];
    expect(before.map((n, i) => n - after[i])).toEqual(Array(OUTCOME_CELL_COUNT).fill(5));
  });

  it('known limit 4: a shown cell total next to the record count can tell what individual students reported (the contract’s rule, same in TypeScript)', async () => {
    // 11 条记录：10 名学生每格报 1，1 名每格报 0 → 每格合计 10、记录数 11：只能是 10 人各报 1、1 人报 0。
    const m1 = addMonths(open, -8);
    const eleven = Array.from({ length: 11 }, (_, i) => outcomeSummary(m1, () => (i === 10 ? 0 : 1)));
    // 10 条记录、每人每格报 1 → 合计等于贡献者人数：每个人都正好报了 1。
    const m2 = addMonths(open, -9);
    const ten = Array.from({ length: 10 }, () => outcomeSummary(m2, () => 1));
    await insertOutcomeRows(db, [...rowsFor(students.slice(1), m1, eleven), ...rowsFor(students.slice(1), m2, ten)]);

    const a1 = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [m1]);
    expect(a1.record_count).toBe(11);
    expect(cellsOf(a1)).toEqual(Array(OUTCOME_CELL_COUNT).fill(10));
    expect(a1).toEqual(expected(eleven));

    const a2 = await one<Aggregate>(db, organizer, SQL.outcomeMonth, [m2]);
    expect(a2.record_count).toBe(10);
    expect(cellsOf(a2)).toEqual(Array(OUTCOME_CELL_COUNT).fill(10));
    expect(a2).toEqual(expected(ten));
  });
});
