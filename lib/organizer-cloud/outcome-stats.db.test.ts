/**
 * 结果统计（organizer_0002）与 lib/outcomes、./rules 的一致性（在进程内的 Postgres 里真正执行迁移，有 / 没有 Connect 各一遍）：
 * 1. organizer_outcome_month 的结果与 aggregateOutcomeSummaries 在同样的行上逐键相同：0、9、10、11、30 行；
 *    9 个和 10 个贡献者的格子；超过每格上限 5 的值（到 9999，以及只可能来自服务端密钥的更大的值）；不合法的行
 *    （计入 rejected、不参与合并）；summary 里的月份和行的月份不同；以及许多随机生成的月份。
 *    每个结果都通过 isOutcomeMonthAggregate（./client 交给页面之前的检查）。
 * 2. 只给已经结束的月份：当前月份、下个月 → period_not_closed，写法不对 → bad_period，与 ./rules 的 outcomePeriodRefusal
 *    （用数据库的 now()）相同；「UTC 现在 − 14 小时」所在的月份在许多时刻（月初、年初、闰年、各种时区写法）上与 TS 相同。
 * 3. organizer_outcome_months 与按同样规则在 TS 里算出的清单相同（已经结束、最近 24 个月、至少 10 条合法提交、新的在前），
 *    列出的月份取到的统计都不是整份压制。
 * 4. 主办方仍然读不到别人的 outcome_submissions（只读得到自己的）；内部函数不能直接调用；simulated 与 self_reported 分开。
 * 已经结束的月份不能正常提交（0003 的触发器只收当前月份），所以测试数据以表所有者的身份、在
 * session_replication_role = replica（触发器不运行）下写入，写完立刻恢复 origin。迁移本身不为测试放宽任何东西。
 * 全部是虚构数据。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BASE_MIGRATIONS, CONNECT_MIGRATIONS, createTestDb, type Row, type TestDb } from '@/lib/connect/cloud/test-db';
import { lcg } from '../joint/testing/fixtures';
import { aggregateOutcomeSummaries, isAnonymizedOutcomeSummary, type AnonymizedOutcomeSummary, type OutcomeAggregate } from '../outcomes';
import { OUTCOME_STAGES } from '../types';
import { OPPORTUNITY_CATEGORIES } from '../validation';
import { closedOutcomePeriod, isOutcomeMonthAggregate, latestClosedOutcomePeriod, organizerErrorCode, outcomePeriodRefusal } from './rules';
import { makeCounted } from './db-fixtures';
import { OUTCOME_CELLS, outcomeSummary, randomOutcomeSummaries } from './test-fixtures';

const ORGANIZER_MIGRATIONS = ['organizer_0001_teams_and_summaries.sql', 'organizer_0002_outcome_stats.sql'];
const SETUPS: [string, readonly string[]][] = [
  ['after the Connect migrations', [...BASE_MIGRATIONS, ...CONNECT_MIGRATIONS, ...ORGANIZER_MIGRATIONS]],
  ['without the Connect migrations', [...BASE_MIGRATIONS, ...ORGANIZER_MIGRATIONS]],
];

/** 一个月里最多放这么多行（每个账号每月一行）。 */
const ACCOUNTS = 30;

/** 'YYYY-MM' 加 k 个月（k 可以为负）。 */
function addMonths(period: string, k: number): string {
  const [y, m] = period.split('-').map(Number);
  const index = y * 12 + (m - 1) + k;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** 经过 JSON（数据库存的就是这个）。 */
const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** 以表所有者的身份、触发器不运行时写入一个月的行（summaries[i] 给 accounts[i]），账号先 makeCounted。 */
async function insertMonth(db: TestDb, accounts: readonly string[], period: string, summaries: readonly unknown[]): Promise<void> {
  if (summaries.length === 0) return;
  if (summaries.length > accounts.length) throw new Error(`need ${summaries.length} accounts`);
  // 账号和 share_outcomes 同意都早于这个月（organizer_0002 只计入这样的提交）。
  await makeCounted(db, accounts.slice(0, summaries.length));
  const payload = JSON.stringify(summaries.map((summary, i) => ({ account_id: accounts[i], period, summary })));
  await db.exec('set session_replication_role = replica');
  try {
    await db.admin(
      `insert into public.outcome_submissions (account_id, period, summary)
       select x.account_id, x.period, x.summary from jsonb_to_recordset($1::text::jsonb) as x(account_id uuid, period text, summary jsonb)`,
      [payload],
    );
  } finally {
    await db.exec('set session_replication_role = origin');
  }
}

type Outcome = { ok: true; value: unknown } | { ok: false; code: string };

async function outcomeMonth(db: TestDb, uid: string | null, period: unknown): Promise<Outcome> {
  try {
    const rows = await db.as<Row>(uid, 'select public.organizer_outcome_month($1::text) as v', [period]);
    return { ok: true, value: rows[0].v };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const code = organizerErrorCode(message);
    return { ok: false, code: code === 'unknown' ? message : code };
  }
}

async function aggregateOf(db: TestDb, uid: string, period: string): Promise<OutcomeAggregate> {
  const o = await outcomeMonth(db, uid, period);
  if (!o.ok) throw new Error(`organizer_outcome_month(${period}): ${o.code}`);
  return o.value as OutcomeAggregate;
}

/** 数据库的「现在」（UTC，ISO 写法，带微秒）。 */
async function dbNow(db: TestDb): Promise<string> {
  return (await db.admin<{ t: string }>(`select to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as t`))[0].t;
}

/** 数据库认为还没结束的最早月份。 */
async function openMonth(db: TestDb): Promise<string> {
  return (await db.admin<{ m: string }>(`select to_char((now() at time zone 'utc') - interval '14 hours', 'YYYY-MM') as m`))[0].m;
}

// ───────────────────────────── 生成的月份 ─────────────────────────────

/** 格子编号 → 属于哪个来源（outcomeSummary 的编号：先 阶段 × 来源 交替，再 来源 × 类别）。 */
function sourceOfCell(cell: number): 'self_reported' | 'simulated' {
  const stageCells = OUTCOME_STAGES.length * 2;
  if (cell < stageCells) return cell % 2 === 0 ? 'self_reported' : 'simulated';
  return cell - stageCells < OPPORTUNITY_CATEGORIES.length ? 'self_reported' : 'simulated';
}

/** 第 i 行在格子 c 上的值由 value(i, c) 给出。 */
function rows(n: number, period: string | null, value: (row: number, cell: number) => number): AnonymizedOutcomeSummary[] {
  return Array.from({ length: n }, (_, i) => outcomeSummary(period, (c) => value(i, c)));
}

/** 不合法的汇总（只可能来自服务端密钥的直接写入）：都是 isAnonymizedOutcomeSummary 不认的。 */
function invalidSummaries(period: string): unknown[] {
  const base = () => wire(outcomeSummary(period, () => 1)) as unknown as Record<string, unknown> & {
    stages: Record<string, Record<string, unknown>>;
    categories: Record<string, Record<string, unknown>>;
  };
  const change = (f: (s: ReturnType<typeof base>) => void) => {
    const s = base();
    f(s);
    return s;
  };
  return [
    change((s) => void (s.name = 'Student A')),
    change((s) => void (s.stages.applied.self_reported = -1)),
    change((s) => void (s.stages.applied.simulated = 2.5)),
    change((s) => void delete s.categories.simulated.research),
    change((s) => void (s.stages.participated.verified = 1)),
    change((s) => void (s.schema_version = 2)),
    change((s) => void (s.period = '2001-13')),
    change((s) => void (s.period = 200101)),
    change((s) => void (s.categories.self_reported.other = '3')),
    ['not', 'a', 'summary'],
  ];
}

interface MonthCase {
  label: string;
  summaries: unknown[];
}

function monthCases(period: string): MonthCase[] {
  const next = addMonths(period, 1);
  return [
    { label: 'no rows', summaries: [] },
    { label: '9 rows', summaries: randomOutcomeSummaries(1, 9, period) },
    { label: '10 rows', summaries: randomOutcomeSummaries(2, 10, period) },
    { label: '11 rows', summaries: randomOutcomeSummaries(3, 11, period) },
    { label: '30 rows', summaries: randomOutcomeSummaries(4, 30, period) },
    {
      // 格子 0：9 个贡献者；格子 1：10 个；格子 2：全部 20 个、值 9999；格子 3：10 个、值 6（超过上限）；其余为 0。
      label: '9 vs 10 contributors, and values above the cap',
      summaries: rows(20, period, (i, c) => (c === 0 && i < 9 ? 1 : c === 1 && i < 10 ? 2 : c === 2 ? 9999 : c === 3 && i % 2 === 0 ? 6 : 0)),
    },
    { label: 'every value up to 9999', summaries: randomOutcomeSummaries(5, 12, period, { maxValue: 9999, zeroRate: 0.3 }) },
    {
      label: 'values far above 9999 (only possible with the service key)',
      summaries: rows(10, period, (i, c) => (c % 3 === 0 ? 10 ** (6 + (i % 10)) : i)),
    },
    { label: 'only simulated counts', summaries: rows(12, period, (i, c) => (sourceOfCell(c) === 'simulated' ? 1 + ((i + c) % 4) : 0)) },
    { label: 'only self-reported counts', summaries: rows(12, period, (i, c) => (sourceOfCell(c) === 'self_reported' ? 1 + ((i * c) % 7) : 0)) },
    { label: '10 valid rows and 10 invalid ones', summaries: [...randomOutcomeSummaries(6, 10, period), ...invalidSummaries(period)] },
    { label: '9 valid rows and 10 invalid ones', summaries: [...randomOutcomeSummaries(7, 9, period), ...invalidSummaries(period)] },
    { label: 'only invalid rows', summaries: invalidSummaries(period) },
    {
      label: 'summary periods of two months, 10 each',
      summaries: [...randomOutcomeSummaries(8, 10, period), ...randomOutcomeSummaries(9, 10, next)],
    },
    {
      label: 'summary periods of two months, 10 and 9',
      summaries: [...randomOutcomeSummaries(10, 10, period), ...randomOutcomeSummaries(11, 9, next)],
    },
    {
      label: '10 with this month, 9 without a month',
      summaries: [...randomOutcomeSummaries(12, 10, period), ...randomOutcomeSummaries(13, 9, null)],
    },
    { label: 'no summary has a month', summaries: randomOutcomeSummaries(14, 12, null) },
  ];
}

/** 随机的月份：0–30 行，值的上限和 0 的比例各不相同（固定种子）。 */
function randomMonths(seed: number, count: number, period: (i: number) => string): MonthCase[] {
  const rnd = lcg(seed);
  return Array.from({ length: count }, (_, i) => {
    const n = Math.floor(rnd() * (ACCOUNTS + 1));
    const maxValue = [1, 4, 5, 6, 8, 9999][Math.floor(rnd() * 6)];
    const zeroRate = 0.05 + rnd() * 0.9;
    return { label: `random month ${i}: ${n} rows, values up to ${maxValue}, zero rate ${zeroRate.toFixed(2)}`, summaries: randomOutcomeSummaries(seed + i, n, period(i), { maxValue, zeroRate }) };
  });
}

// ───────────────────────────── 测试 ─────────────────────────────

describe.each(SETUPS)('organizer outcome statistics, %s', (_, migrations) => {
  let db: TestDb;
  let students: string[];
  let organizer: string;
  let otherOrganizer: string;

  beforeAll(async () => {
    db = await createTestDb(migrations);
    students = [];
    for (let i = 0; i < ACCOUNTS; i += 1) students.push(await db.newAccount(i % 2 === 0 ? '13_17' : '18_plus', ['student']));
    organizer = await db.newAccount('18_plus', ['student', 'organizer']);
    otherOrganizer = await db.newAccount('18_plus', ['organizer']);
  }, 120_000);
  afterAll(async () => {
    await db?.close();
  });

  describe('organizer_outcome_month equals aggregateOutcomeSummaries on the same rows', () => {
    // 远在 24 个月之前的月份，每个情形一个月份，互不干扰（也不进 organizer_outcome_months 的清单）；
    // 每个情形的汇总按它自己的月份生成。
    const CASES = monthCases('2001-01').map((_, i) => {
      const period = addMonths('2001-01', i);
      return { ...monthCases(period)[i], period };
    });
    const RANDOM = randomMonths(20261205, 30, (i) => addMonths('2005-01', i)).map((c, i) => ({ ...c, period: addMonths('2005-01', i) }));

    beforeAll(async () => {
      for (const c of [...CASES, ...RANDOM]) await insertMonth(db, students, c.period, c.summaries);
    });

    it.each([...CASES, ...RANDOM].map((c) => [c.label, c] as const))('%s', async (_, c) => {
      const got = await aggregateOf(db, organizer, c.period);
      expect(got).toEqual(aggregateOutcomeSummaries(wire(c.summaries)));
      // ./client 的检查接受它；summary 里的月份都是这个月时，连「月份范围只能是这个月」也满足。
      expect(isOutcomeMonthAggregate(got)).toBe(true);
      const ownMonthOnly = c.summaries.every((s) => !isAnonymizedOutcomeSummary(s) || s.period === c.period || s.period === null);
      if (ownMonthOnly) expect(isOutcomeMonthAggregate(got, c.period)).toBe(true);
      else expect(isOutcomeMonthAggregate(got, c.period)).toBe(got.period_from === null);
    });

    it('the generated months cover every kind of result', async () => {
      const results = await Promise.all([...CASES, ...RANDOM].map((c) => aggregateOf(db, organizer, c.period)));
      const numbers = results.flatMap((r) => [
        ...OUTCOME_STAGES.flatMap((s) => [r.stages[s].self_reported, r.stages[s].simulated]),
        ...(['self_reported', 'simulated'] as const).flatMap((src) => OPPORTUNITY_CATEGORIES.map((cat) => r.categories[src][cat])),
      ]);
      expect(results.some((r) => r.suppressed)).toBe(true);
      expect(results.some((r) => !r.suppressed)).toBe(true);
      expect(results.some((r) => r.period_from !== null)).toBe(true);
      expect(results.some((r) => !r.suppressed && r.period_from === null)).toBe(true);
      const kind = (n: unknown) => (n as { kind?: string }).kind;
      expect(results.some((r) => kind(r.rejected) === 'fewer_than' || kind(r.rejected) === 'range')).toBe(true);
      expect(numbers.some((n) => kind(n) === 'zero')).toBe(true);
      expect(numbers.some((n) => (n as { suppressed?: boolean }).suppressed === true)).toBe(true);
      expect(numbers.some((n) => kind(n) === 'range')).toBe(true);
      // 没有一个确切的数字。
      expect([...numbers, ...results.flatMap((r) => [r.record_count, r.rejected])].some((n) => typeof n === 'number')).toBe(false);
      expect(results.filter((r) => !r.suppressed).length).toBeGreaterThan(10);
      expect(numbers).toHaveLength(results.length * OUTCOME_CELLS);
    });

    it('9 contributors are suppressed, 10 are shown; each row counts at most 5 in a cell', async () => {
      const c = CASES.find((x) => x.label.startsWith('9 vs 10'))!;
      const got = await aggregateOf(db, organizer, c.period);
      const [first, second] = OUTCOME_STAGES;
      expect(got.stages[first].self_reported).toEqual({ suppressed: true }); // 格子 0
      expect(got.stages[first].simulated).toEqual({ kind: 'range', low: 20, high: 29 }); // 格子 1：10 × 2（另外 10 条没贡献：不是 1–9）
      expect(got.stages[second].self_reported).toEqual({ kind: 'range', low: 100, high: 109 }); // 格子 2：20 × min(9999, 5)
      expect(got.stages[second].simulated).toEqual({ kind: 'range', low: 50, high: 59 }); // 格子 3：10 × min(6, 5)
    });

    it('simulated and self-reported stay apart', async () => {
      const sim = await aggregateOf(db, organizer, CASES.find((x) => x.label === 'only simulated counts')!.period);
      const self = await aggregateOf(db, organizer, CASES.find((x) => x.label === 'only self-reported counts')!.period);
      for (const s of OUTCOME_STAGES) {
        expect(sim.stages[s].self_reported).toEqual({ kind: 'zero' });
        expect(sim.stages[s].simulated).not.toEqual({ kind: 'zero' });
        expect(self.stages[s].simulated).toEqual({ kind: 'zero' });
        expect(self.stages[s].self_reported).not.toEqual({ kind: 'zero' });
        expect(sim.stages[s].verified).toBeNull();
      }
      for (const cat of OPPORTUNITY_CATEGORIES) {
        expect(sim.categories.self_reported[cat]).toEqual({ kind: 'zero' });
        expect(self.categories.simulated[cat]).toEqual({ kind: 'zero' });
      }
    });

    it('every organizer gets the same numbers for the same month (nothing depends on the caller)', async () => {
      for (const c of CASES.slice(0, 6)) expect(await aggregateOf(db, otherOrganizer, c.period)).toEqual(await aggregateOf(db, organizer, c.period));
    });
  });

  describe('only closed months', () => {
    it('the open month and later are refused, earlier months are given; same as outcomePeriodRefusal with the database clock', async () => {
      const open = await openMonth(db);
      const now = await dbNow(db);
      const periods = [addMonths(open, -1), open, addMonths(open, 1), addMonths(open, 2), addMonths(open, -30), '9999-12', '0000-01'];
      for (const p of periods) {
        const expected = outcomePeriodRefusal(p, now);
        expect(codeOf(await outcomeMonth(db, organizer, p)), p).toBe(expected);
      }
      expect(outcomePeriodRefusal(open, now)).toBe('period_not_closed');
      expect(outcomePeriodRefusal(addMonths(open, 1), now)).toBe('period_not_closed');
      expect(outcomePeriodRefusal(addMonths(open, -1), now)).toBeNull();
      expect(latestClosedOutcomePeriod(now)).toBe(addMonths(open, -1));
    });

    it('bad periods are refused as bad_period, same as outcomePeriodRefusal', async () => {
      const now = await dbNow(db);
      const bad = ['2026-13', '2026-00', '2026-1', '26-01', '', ' 2026-01', '2026-01 ', '2026/01', '2026-01-01', '２０２６-01', '2026-01\n', 'abcd-ef', null];
      for (const p of bad) {
        expect(outcomePeriodRefusal(p, now)).toBe('bad_period');
        expect(codeOf(await outcomeMonth(db, organizer, p)), JSON.stringify(p)).toBe('bad_period');
      }
    });

    it('the month of (UTC now − 14 hours) is the same in SQL and TS at many instants', async () => {
      const instants: string[] = [];
      for (const day of ['2026-12-01', '2027-01-01', '2024-03-01', '2024-02-29', '2025-03-01', '2026-11-30', '2000-01-01']) {
        for (const time of ['00:00:00', '13:59:59', '13:59:59.999999', '14:00:00', '14:00:01', '23:59:59']) {
          for (const zone of ['Z', '+00:00', '+14:00', '-12:00', '+05:30', '-0930', '+01']) instants.push(`${day}T${time}${zone}`);
        }
        instants.push(`${day} 14:00:00Z`);
      }
      for (const t of instants) {
        const [{ m }] = await db.admin<{ m: string }>(`select to_char(($1::text::timestamptz at time zone 'utc') - interval '14 hours', 'YYYY-MM') as m`, [t]);
        expect(closedOutcomePeriod(m, t), t).toBe(false);
        expect(closedOutcomePeriod(addMonths(m, -1), t), t).toBe(true);
        expect(latestClosedOutcomePeriod(t), t).toBe(addMonths(m, -1));
      }
    });
  });

  describe('organizer_outcome_months', () => {
    let open: string;
    beforeAll(async () => {
      open = await openMonth(db);
      const valid = (seed: number, n: number, p: string) => randomOutcomeSummaries(seed, n, p, { zeroRate: 0.3 });
      const months: [number, unknown[]][] = [
        [-1, valid(101, 10, addMonths(open, -1))],
        [-2, valid(102, 9, addMonths(open, -2))],
        [-3, [...valid(103, 9, addMonths(open, -3)), ...invalidSummaries(addMonths(open, -3)).slice(0, 3)]],
        [-4, [...valid(104, 12, addMonths(open, -4)), ...invalidSummaries(addMonths(open, -4)).slice(0, 2)]],
        [-12, valid(112, 30, addMonths(open, -12))],
        [-24, valid(124, 10, addMonths(open, -24))],
        [-25, valid(125, 10, addMonths(open, -25))],
        [0, valid(100, 10, open)],
        [1, valid(99, 10, addMonths(open, 1))],
      ];
      for (const [k, summaries] of months) await insertMonth(db, students, addMonths(open, k), summaries);
    });

    /** 按同样的规则在 TS 里算：已经结束、不早于 24 个月前、至少 10 条合法提交，新的在前。 */
    async function expectedMonths(): Promise<string[]> {
      const all = await db.admin<{ period: string; summary: unknown }>('select period, summary from public.outcome_submissions');
      const valid = new Map<string, number>();
      for (const r of all) if (isAnonymizedOutcomeSummary(r.summary)) valid.set(r.period, (valid.get(r.period) ?? 0) + 1);
      const oldest = addMonths(open, -24);
      return [...valid.entries()]
        .filter(([p, n]) => n >= 10 && p < open && p >= oldest)
        .map(([p]) => p)
        .sort()
        .reverse();
    }

    it('equals the list computed in TypeScript, newest first', async () => {
      const got = (await db.as<{ period: string }>(organizer, 'select m.period from public.organizer_outcome_months() as m')).map((r) => r.period);
      const expected = await expectedMonths();
      expect(got).toEqual(expected);
      expect(got).toEqual([addMonths(open, -1), addMonths(open, -4), addMonths(open, -12), addMonths(open, -24)]);
    });

    it('every listed month gives numbers (not fully suppressed) that pass isOutcomeMonthAggregate', async () => {
      for (const p of await expectedMonths()) {
        const got = await aggregateOf(db, organizer, p);
        expect(got.suppressed, p).toBe(false);
        expect(isOutcomeMonthAggregate(got, p)).toBe(true);
      }
    });

    it('a month that is not listed is still answered, fully suppressed when it has fewer than 10 valid rows', async () => {
      for (const k of [-2, -3]) {
        const p = addMonths(open, k);
        const got = await aggregateOf(db, organizer, p);
        expect(got.suppressed).toBe(true);
        expect(got).toEqual(aggregateOutcomeSummaries(wire((await db.admin<{ summary: unknown }>('select summary from public.outcome_submissions where period = $1', [p])).map((r) => r.summary))));
      }
    });
  });

  describe('the rows themselves stay private', () => {
    it('an organizer reads only their own submissions, never anyone else’s', async () => {
      const total = (await db.admin<{ n: number }>('select count(*)::int as n from public.outcome_submissions'))[0].n;
      expect(total).toBeGreaterThan(100);
      expect(await db.as(organizer, 'select * from public.outcome_submissions')).toEqual([]);
      await insertMonth(db, [organizer], '2000-06', [outcomeSummary('2000-06', () => 1)]);
      const own = await db.as<{ account_id: string }>(organizer, 'select account_id from public.outcome_submissions');
      expect(own.map((r) => r.account_id)).toEqual([organizer]);
      expect(await db.refusal(null, 'select * from public.outcome_submissions')).toMatch(/permission denied/);
    });

    it('the internal helpers cannot be called by clients', async () => {
      for (const sql of [
        'select public.organizer_outcome_keys()',
        `select public.organizer_outcome_summary_ok('{}'::jsonb)`,
        'select public.organizer_caller()',
        `select public.organizer_summary_guard('{}'::jsonb)`,
      ]) {
        expect(await db.refusal(organizer, sql), sql).toMatch(/permission denied for function/);
        expect(await db.refusal(null, sql), sql).toMatch(/permission denied for function/);
      }
    });

    it('callers who are not organizers get the caller code before anything about the period', async () => {
      const student = students[1];
      const minorOrganizer = await db.newAccount('13_17', ['student', 'organizer']);
      for (const p of ['2001-01', '2026-13', null]) {
        expect(codeOf(await outcomeMonth(db, student, p))).toBe('not_organizer');
        expect(codeOf(await outcomeMonth(db, minorOrganizer, p))).toBe('not_organizer');
        expect(codeOf(await outcomeMonth(db, '', p))).toBe('not_signed_in');
        expect(codeOf(await outcomeMonth(db, null, p))).toMatch(/permission denied for function/);
      }
      expect(await db.refusal(student, 'select * from public.organizer_outcome_months()')).toMatch(/organizer:not_organizer/);
    });
  });
});

function codeOf(o: Outcome): string | null {
  return o.ok ? null : o.code;
}
