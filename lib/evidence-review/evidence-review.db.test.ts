/**
 * evidence_review_0001 的数据库测试：在 PGlite 里真正执行迁移（lib/connect/cloud/test-db 的测试库，主导的三个 + Connect 的
 * 四个 + 本迁移），逐个函数检查规则和错误代码，并走契约要求的四条：
 * 1. 指纹：TS 与数据库在 emoji、中文、分隔符、空串、只在排序上能区分码位顺序和 UTF-16 顺序的 skills 上逐字节一致；
 * 2. 数据库允许的 kind = lib/types.ts 的 EvidenceKind；
 * 3. 删除账号：队列里看不到；行的 account_id 为空、withdrawn、快照为空；整张表里找不到快照里的任何文字；
 * 4. 审核人兼学生：直接读 connect_review_log 读不到 evidence_request 行；evidence_review_log() 读不到自己那条；
 *    队列里看不到自己的申请；直接决定返回 own_record。
 * 另外：权限（anon 什么都不能执行、表没有任何直接权限）、重复运行不改数据、停止分享 / 改成未成年时撤回、
 * 学生读得到自己的每日计数而 Connect 的每日计数不受影响、锁定 / 解锁卡片和保存设置不撤回、经由 ./client（PostgREST 的替身）走完整流程。全部是虚构数据。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fetchDailyCounts } from '@/lib/connect/cloud/client';
import { restSupabase } from '@/lib/connect/cloud/client-fixtures';
import { MISSING_ID, NO_USER, SHARE_ALL, newPublisher, newReviewer, newSharingStudent, saveSettings } from '@/lib/connect/cloud/db-fixtures';
import { BASE_MIGRATIONS, CONNECT_MIGRATIONS, createTestDb, migrationSql, type TestDb } from '@/lib/connect/cloud/test-db';
import { EVIDENCE_KINDS } from '@/lib/validation';
import * as client from './client';
import { evidenceFingerprint } from './fingerprint';
import {
  BLANK_CODE_POINTS,
  EVIDENCE_REVIEW_LIMITS,
  isBlankText,
  snapshotOf,
  snapshotProblems,
  firstSnapshotCode,
  urlProblem,
  type EvidenceSnapshot,
} from './rules';
import { EVIDENCE_REVIEW_MIGRATION, FINGERPRINT_VECTORS, GOOD_ITEM, GOOD_SNAPSHOT } from './test-fixtures';

const MIGRATIONS = [...BASE_MIGRATIONS, ...CONNECT_MIGRATIONS, EVIDENCE_REVIEW_MIGRATION];

const CLIENT_FUNCTIONS = [
  'evidence_review_decide(uuid, text, text, text, timestamp with time zone)',
  'evidence_review_limit(text)',
  'evidence_review_log()',
  'evidence_review_my_requests()',
  'evidence_review_queue()',
  'evidence_review_submit(text, jsonb)',
  'evidence_review_withdraw(uuid)',
  'evidence_review_withdraw_all()',
];

let db: TestDb;

beforeAll(async () => {
  db = await createTestDb(MIGRATIONS);
  await db.exec(`set timezone to 'UTC'`);
}, 120_000);
afterAll(async () => {
  await db?.close();
});

// ───────────────────────────── 工具 ─────────────────────────────

type Receipt = { id: string; fingerprint: string; status: string; submitted_at: string };

async function submit(uid: string | null, evidenceId: unknown, snapshot: unknown): Promise<Receipt> {
  const rows = await db.as<{ v: Receipt }>(uid, 'select public.evidence_review_submit($1, $2::jsonb) as v', [
    evidenceId,
    snapshot === undefined ? null : JSON.stringify(snapshot),
  ]);
  return rows[0].v;
}

/** 拒绝的代码（evidence_review:<code> 的 <code>；成功为 null；别的错误原样）。 */
async function refusal(uid: string | null, sql: string, params: unknown[] = []): Promise<string | null> {
  const msg = await db.refusal(uid, sql, params);
  if (msg === null) return null;
  const m = /evidence_review:([a-z_]+)/.exec(msg);
  return m ? m[1] : msg;
}

const submitRefused = (uid: string | null, evidenceId: unknown, snapshot: unknown) =>
  refusal(uid, 'select public.evidence_review_submit($1, $2::jsonb)', [evidenceId, snapshot === null ? null : JSON.stringify(snapshot)]);

/** 数据库里这一行（以表所有者身份读；submitted_at 是带微秒的文本）。 */
async function requestRow(id: string) {
  const rows = await db.admin<{
    account_id: string | null;
    status: string;
    snapshot: unknown;
    not_confirmed_reason: string | null;
    submitted_at: string;
    decided_at: string | null;
    fingerprint: string;
  }>(
    `select account_id, status, snapshot, not_confirmed_reason, submitted_at::text as submitted_at, decided_at::text as decided_at, fingerprint
     from public.evidence_review_requests where id = $1`,
    [id],
  );
  return rows[0];
}

async function seen(id: string): Promise<string> {
  return (await requestRow(id)).submitted_at;
}

function decide(uid: string, id: string, decision: string | null, reason: string | null, note: string | null, seenAt: string | null) {
  return refusal(uid, 'select public.evidence_review_decide($1, $2, $3, $4, $5::timestamptz)', [id, decision, reason, note, seenAt]);
}

/** 同一时刻加一微秒（文本）。测试库的 now() 只到毫秒，经过 Date 不一定会丢东西，所以直接造一个「差一点」的时刻。 */
async function plusMicro(ts: string): Promise<string> {
  return (await db.admin<{ t: string }>(`select ($1::timestamptz + interval '1 microsecond')::text as t`, [ts]))[0].t;
}

/** 把一条申请的提交时间往后挪几秒（测试库的 now() 只到毫秒，接连两次提交可能同一时刻）。 */
async function shiftSubmitted(id: string, seconds: number): Promise<void> {
  await db.admin(`update public.evidence_review_requests set submitted_at = submitted_at + make_interval(secs => $2) where id = $1`, [id, seconds]);
}

async function adult(): Promise<string> {
  return db.newAccount('18_plus');
}

let snapCounter = 0;
/** 每次不同的合格快照（同一个账号不会撞上已有的 reviewed）。 */
function freshSnapshot(over: Partial<EvidenceSnapshot> = {}): EvidenceSnapshot {
  snapCounter += 1;
  return { ...GOOD_SNAPSHOT, title: `${GOOD_SNAPSHOT.title} #${snapCounter}`, ...over };
}

async function sqlFingerprint(s: unknown): Promise<string> {
  const rows = await db.admin<{ f: string }>('select public.evidence_review_fingerprint($1::jsonb) as f', [JSON.stringify(s)]);
  return rows[0].f;
}

// ───────────────────────────── 1. 指纹 ─────────────────────────────

describe('fingerprint parity (TS = database)', () => {
  it('every vector gives the same fingerprint byte for byte', async () => {
    for (const [name, snap] of Object.entries(FINGERPRINT_VECTORS)) {
      expect(await sqlFingerprint(snap), name).toBe(await evidenceFingerprint(snap));
    }
  });

  it('the order-sensitive skills, separators and blank description behave the same on both sides', async () => {
    const v = FINGERPRINT_VECTORS;
    expect(await sqlFingerprint(v.order_sensitive)).toBe(await sqlFingerprint(v.order_sensitive_sorted));
    expect(await sqlFingerprint(v.separators_a)).not.toBe(await sqlFingerprint(v.separators_b));
    expect(await sqlFingerprint(v.blank_description)).toBe(await sqlFingerprint(v.null_description));
    expect(await sqlFingerprint(v.nfc)).not.toBe(await sqlFingerprint(v.nfd));
  });

  it('the fingerprint the server returns on submit equals evidenceFingerprint(snapshotOf(item))', async () => {
    const student = await adult();
    const item = { ...GOOD_ITEM, id: 'ev-parity', skills: ['\u{1F600}', '～', 'python', '\u{10000}', '\ue000', 'python'], description: '  ' };
    const receipt = await submit(student, item.id, snapshotOf(item));
    expect(receipt.fingerprint).toBe(await evidenceFingerprint(snapshotOf(item)));
    // 发的是没排序、没去重、description 是空白的版本，服务端规范化以后指纹不变，存下的快照是规范的。
    const raw = { ...snapshotOf(item), skills: item.skills, description: item.description };
    const other = await adult();
    expect((await submit(other, item.id, raw)).fingerprint).toBe(receipt.fingerprint);
    expect((await requestRow(receipt.id)).snapshot).toEqual(snapshotOf(item));
  });

  it('a client-sent fingerprint field is not accepted (the snapshot must have exactly five keys)', async () => {
    const student = await adult();
    expect(await submitRefused(student, 'ev-x', { ...GOOD_SNAPSHOT, fingerprint: 'f'.repeat(64) })).toBe('invalid_input');
  });

  it('blank text and url checks match the TS definitions', async () => {
    const samples = [
      '', ' ', 'a', ' a', '\u3000', '\u200b', '\u00ad', '\u0085', '\ufeff', '\t\n\v\f\r',
      ...BLANK_CODE_POINTS.map((c) => String.fromCodePoint(c)),
      ...BLANK_CODE_POINTS.map((c) => `x${String.fromCodePoint(c)}`),
    ];
    for (const s of samples) {
      const rows = await db.admin<{ b: boolean }>('select public.evidence_review_is_blank($1) as b', [s]);
      expect(rows[0].b, JSON.stringify(s)).toBe(isBlankText(s));
    }
    const urls = [
      'https://a', 'https://', 'http://a', 'HTTPS://a', 'https://a b', 'https://a\u3000b', 'https://a\u0001', 'https://a\u007f',
      'https://a\u00a0', 'https://例子.example/路径', 'https://a.example/😀', `https://${'a'.repeat(292)}`, `https://${'a'.repeat(293)}`,
      `https://${'中'.repeat(292)}`,
    ];
    for (const u of urls) {
      const rows = await db.admin<{ ok: boolean }>('select public.evidence_review_url_ok($1) as ok', [u]);
      expect(rows[0].ok, JSON.stringify(u)).toBe(urlProblem(u) === null);
    }
  });
});

// ───────────────────────────── 2. kind ─────────────────────────────

describe('kinds', () => {
  it('the table check allows exactly EvidenceKind', async () => {
    const rows = await db.admin<{ def: string }>(
      `select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'evidence_review_requests_kind_check'`,
    );
    const values = [...rows[0].def.matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1]).filter((v) => v !== 'kind'); // 'kind' 是取值的键
    expect([...values].sort()).toEqual([...EVIDENCE_KINDS].sort());
  });

  it('submit accepts every EvidenceKind and nothing else', async () => {
    for (const kind of EVIDENCE_KINDS) {
      const r = await submit(await adult(), `ev-kind-${kind}`, freshSnapshot({ kind }));
      expect(r.status, kind).toBe('pending');
    }
    const student = await adult();
    for (const kind of ['essay', 'Project', '', 'reviewed']) {
      expect(await submitRefused(student, 'ev-kind-bad', { ...GOOD_SNAPSHOT, kind }), kind).toBe('invalid_input');
    }
  });
});

// ───────────────────────────── 权限 ─────────────────────────────

describe('permissions', () => {
  it('anon cannot execute any evidence_review function; authenticated only the eight client functions', async () => {
    const rows = await db.admin<{ sig: string; anon: boolean; authed: boolean; pub: boolean; definer: boolean; config: string[] | null }>(
      `select p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as sig,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as authed,
              exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0) as pub,
              p.prosecdef as definer, p.proconfig as config
       from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'evidence\\_review\\_%' order by 1`,
    );
    expect(rows.length).toBeGreaterThan(CLIENT_FUNCTIONS.length);
    for (const r of rows) {
      expect(r.anon, r.sig).toBe(false);
      expect(r.pub, r.sig).toBe(false);
      expect(r.authed, r.sig).toBe(CLIENT_FUNCTIONS.map((f) => f.replace(/\(.*$/, '')).includes(r.sig.replace(/\(.*$/, '')));
      expect(r.config, r.sig).toContain('search_path=""');
    }
    const authed = rows.filter((r) => r.authed).map((r) => r.sig);
    expect(authed.sort()).toEqual([...CLIENT_FUNCTIONS].sort());
    for (const r of rows.filter((x) => x.authed)) expect(r.definer, r.sig).toBe(true);
  });

  it('the table: RLS on, no policies, no privileges for anon / authenticated / public', async () => {
    const t = await db.admin<{ rls: boolean; policies: number }>(
      `select c.relrowsecurity as rls, (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies
       from pg_class c where c.oid = 'public.evidence_review_requests'::regclass`,
    );
    expect(t[0]).toEqual({ rls: true, policies: 0 });
    for (const role of ['anon', 'authenticated']) {
      for (const priv of ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) {
        const rows = await db.admin<{ ok: boolean }>(`select has_table_privilege($1, 'public.evidence_review_requests', $2) as ok`, [role, priv]);
        expect(rows[0].ok, `${role} ${priv}`).toBe(false);
      }
    }
    const student = await adult();
    expect(await db.refusal(student, 'select * from public.evidence_review_requests')).toMatch(/permission denied/);
    expect(await db.refusal(null, 'select * from public.evidence_review_requests')).toMatch(/permission denied/);
  });

  it('anon gets permission denied on every client function', async () => {
    for (const sql of [
      `select public.evidence_review_limit('requests_per_day')`,
      `select public.evidence_review_submit('e', '{}'::jsonb)`,
      `select public.evidence_review_withdraw('${MISSING_ID}')`,
      'select public.evidence_review_withdraw_all()',
      'select * from public.evidence_review_my_requests()',
      'select * from public.evidence_review_queue()',
      `select public.evidence_review_decide('${MISSING_ID}', 'reviewed', null, null, now())`,
      'select * from public.evidence_review_log()',
    ]) {
      expect(await db.refusal(null, sql), sql).toMatch(/permission denied/);
    }
  });
});

// ───────────────────────────── 学生的函数 ─────────────────────────────

describe('evidence_review_limit', () => {
  it('requests_per_day = 5; anything else is invalid_input', async () => {
    const student = await adult();
    const rows = await db.as<{ n: number }>(student, `select public.evidence_review_limit('requests_per_day') as n`);
    expect(rows[0].n).toBe(EVIDENCE_REVIEW_LIMITS.requests_per_day);
    expect(await refusal(student, `select public.evidence_review_limit('reports_per_day')`)).toBe('invalid_input');
    expect(await refusal(student, 'select public.evidence_review_limit(null)')).toBe('invalid_input');
  });
});

describe('evidence_review_submit', () => {
  it('who: not_signed_in, no_account, adults_only', async () => {
    expect(await submitRefused(NO_USER, 'ev', GOOD_SNAPSHOT)).toBe('not_signed_in');
    expect(await submitRefused(await db.newSignIn(), 'ev', GOOD_SNAPSHOT)).toBe('no_account');
    const minor = await db.newAccount('13_17');
    expect(await submitRefused(minor, 'ev', GOOD_SNAPSHOT)).toBe('adults_only');
    // 年龄段先于输入检查：未成年账号发不合格的东西也是 adults_only。
    expect(await submitRefused(minor, '', null)).toBe('adults_only');
  });

  it('input: each rule gives the same code as the TS check', async () => {
    const student = await adult();
    const cases: [unknown, unknown][] = [
      ['', GOOD_SNAPSHOT],
      ['  ', GOOD_SNAPSHOT],
      ['x'.repeat(65), GOOD_SNAPSHOT],
      [null, GOOD_SNAPSHOT],
      ['ev', null],
      ['ev', []],
      ['ev', 'text'],
      ['ev', { ...GOOD_SNAPSHOT, extra: true }],
      ['ev', { title: 'x', kind: 'project', skills: [], url: null }],
      ['ev', { ...GOOD_SNAPSHOT, title: '' }],
      ['ev', { ...GOOD_SNAPSHOT, title: ' \u3000 ' }],
      ['ev', { ...GOOD_SNAPSHOT, title: 'x'.repeat(121) }],
      ['ev', { ...GOOD_SNAPSHOT, title: 5 }],
      ['ev', { ...GOOD_SNAPSHOT, skills: 'python' }],
      ['ev', { ...GOOD_SNAPSHOT, skills: ['ok', 1] }],
      ['ev', { ...GOOD_SNAPSHOT, skills: [null] }],
      ['ev', { ...GOOD_SNAPSHOT, skills: [''] }],
      ['ev', { ...GOOD_SNAPSHOT, skills: ['x'.repeat(61)] }],
      ['ev', { ...GOOD_SNAPSHOT, skills: Array.from({ length: 21 }, (_, i) => `s${i}`) }],
      ['ev', { ...GOOD_SNAPSHOT, url: 'http://x.example.org' }],
      ['ev', { ...GOOD_SNAPSHOT, url: '' }],
      ['ev', { ...GOOD_SNAPSHOT, url: 'https://a b' }],
      ['ev', { ...GOOD_SNAPSHOT, url: 5 }],
      ['ev', { ...GOOD_SNAPSHOT, description: 'x'.repeat(1001) }],
      ['ev', { ...GOOD_SNAPSHOT, description: false }],
      ['ev', { ...GOOD_SNAPSHOT, title: 'Mail me: jane@example.org' }],
      ['ev', { ...GOOD_SNAPSHOT, description: 'jane at gmail dot com' }],
      ['ev', { ...GOOD_SNAPSHOT, title: 'jane@example.org', description: 'jane@example.org' }],
      ['ev', { ...GOOD_SNAPSHOT, title: 'jane@example.org', kind: 'x' }],
    ];
    for (const [id, snap] of cases) {
      const expected =
        typeof id !== 'string' || id.trim() === '' || id.length > 64 ? 'invalid_input' : firstSnapshotCode(snapshotProblems(snap));
      expect(expected, JSON.stringify([id, snap])).not.toBeNull();
      expect(await submitRefused(student, id, snap), JSON.stringify([id, snap])).toBe(expected);
    }
    // 边界上的值都收；被拒绝的调用不计入当日次数（上面三十次被拒绝之后还能提交）。
    const r = await submit(student, 'x'.repeat(64), { ...GOOD_SNAPSHOT, title: '中'.repeat(120), description: '𝒜'.repeat(1000), skills: ['x'.repeat(60)] });
    expect(r.status).toBe('pending');
  });

  it('skills are not checked for contact details (ASP.NET, Socket.IO are accepted); a title with contact details is still refused', async () => {
    const student = await adult();
    const snap = freshSnapshot({ skills: ['ASP.NET', 'Socket.IO'] });
    expect(snapshotProblems(snap)).toEqual([]);
    const r = await submit(student, 'ev-skills-dots', snap);
    expect(r.status).toBe('pending');
    expect((await requestRow(r.id)).snapshot).toMatchObject({ skills: ['ASP.NET', 'Socket.IO'] });
    expect(r.fingerprint).toBe(await evidenceFingerprint(snap));
    const bad = freshSnapshot({ skills: ['ASP.NET'], title: 'Write to jane@example.org' });
    expect(firstSnapshotCode(snapshotProblems(bad))).toBe('contact_in_title');
    expect(await submitRefused(student, 'ev-skills-title', bad)).toBe('contact_in_title');
  });

  it('stores the normalized snapshot and returns { id, fingerprint, status, submitted_at }', async () => {
    const student = await adult();
    const r = await submit(student, 'ev-norm', { ...GOOD_SNAPSHOT, skills: ['b', 'a', 'b'], description: '\n\t ' });
    expect(Object.keys(r).sort()).toEqual(['fingerprint', 'id', 'status', 'submitted_at']);
    expect(r.status).toBe('pending');
    const row = await requestRow(r.id);
    expect(row.snapshot).toEqual({ ...GOOD_SNAPSHOT, skills: ['a', 'b'], description: null });
    expect(row.account_id).toBe(student);
    expect(row.fingerprint).toBe(r.fingerprint);
  });

  it('already_pending for the same evidence id (whatever the fingerprint); other evidence ids are fine', async () => {
    const student = await adult();
    await submit(student, 'ev-p', freshSnapshot());
    expect(await submitRefused(student, 'ev-p', freshSnapshot())).toBe('already_pending');
    expect((await submit(student, 'ev-q', freshSnapshot())).status).toBe('pending');
  });

  it('a reviewed request with the same fingerprint is returned as is: no new row, no daily count', async () => {
    const student = await adult();
    const reviewer = await newReviewer(db);
    const snap = freshSnapshot();
    const first = await submit(student, 'ev-r1', snap);
    expect(await decide(reviewer, first.id, 'reviewed', null, null, await seen(first.id))).toBeNull();
    const before = await db.admin<{ n: number }>(
      `select (select count(*)::int from public.evidence_review_requests where account_id = $1) +
              coalesce((select n from public.connect_daily_counts where account_id = $1 and kind = 'evidence_review'), 0) * 1000 as n`,
      [student],
    );
    // 同样的内容，换一个 evidence_id 也一样（reviewed 不看 evidence_id）。
    const again = await submit(student, 'ev-r2', snap);
    expect(again).toEqual({ ...first, status: 'reviewed' });
    const after = await db.admin<{ n: number }>(
      `select (select count(*)::int from public.evidence_review_requests where account_id = $1) +
              coalesce((select n from public.connect_daily_counts where account_id = $1 and kind = 'evidence_review'), 0) * 1000 as n`,
      [student],
    );
    expect(after[0].n).toBe(before[0].n);
    // 别的账号提交同样的内容：不是它的审核，照常新建。
    const other = await adult();
    expect((await submit(other, 'ev-r1', snap)).status).toBe('pending');
  });

  it('limit_reached after five a day (UTC); the refused call is rolled back', async () => {
    const student = await adult();
    for (let i = 0; i < EVIDENCE_REVIEW_LIMITS.requests_per_day; i += 1) await submit(student, `ev-l${i}`, freshSnapshot());
    expect(await submitRefused(student, 'ev-l-extra', freshSnapshot())).toBe('limit_reached');
    const rows = await db.admin<{ n: number; c: number }>(
      `select (select n from public.connect_daily_counts where account_id = $1 and kind = 'evidence_review') as n,
              (select count(*)::int from public.evidence_review_requests where account_id = $1) as c`,
      [student],
    );
    expect(rows[0]).toEqual({ n: 5, c: 5 });
    // 撤回不退还次数。
    await db.as(student, 'select public.evidence_review_withdraw_all()');
    expect(await submitRefused(student, 'ev-l-extra', freshSnapshot())).toBe('limit_reached');
  });
});

describe('evidence_review_withdraw / withdraw_all / my_requests', () => {
  it('withdraw: not_signed_in, not_found (missing or not mine), bad_transition; clears the snapshot', async () => {
    const student = await adult();
    const other = await adult();
    const r = await submit(student, 'ev-w', freshSnapshot());
    const w = (uid: string, id: string | null) => refusal(uid, 'select public.evidence_review_withdraw($1)', [id]);
    expect(await w(NO_USER, r.id)).toBe('not_signed_in');
    expect(await w(student, MISSING_ID)).toBe('not_found');
    expect(await w(student, null)).toBe('not_found');
    expect(await w(other, r.id)).toBe('not_found');
    expect(await w(student, r.id)).toBeNull();
    expect(await requestRow(r.id)).toMatchObject({ status: 'withdrawn', snapshot: null, decided_at: null });
    expect(await w(student, r.id)).toBe('bad_transition');
  });

  it('withdraw_all: every pending of mine only; decided ones keep status and fingerprint', async () => {
    const student = await adult();
    const other = await adult();
    const reviewer = await newReviewer(db);
    const decided = await submit(student, 'ev-a0', freshSnapshot());
    await decide(reviewer, decided.id, 'not_confirmed', 'link_unavailable', null, await seen(decided.id));
    const a = await submit(student, 'ev-a1', freshSnapshot());
    const b = await submit(student, 'ev-a2', freshSnapshot());
    const theirs = await submit(other, 'ev-a1', freshSnapshot());
    expect(await refusal(NO_USER, 'select public.evidence_review_withdraw_all()')).toBe('not_signed_in');
    expect(await refusal(await db.newSignIn(), 'select public.evidence_review_withdraw_all()')).toBe('no_account');
    const n = await db.as<{ n: number }>(student, 'select public.evidence_review_withdraw_all() as n');
    expect(n[0].n).toBe(2);
    for (const id of [a.id, b.id]) expect(await requestRow(id)).toMatchObject({ status: 'withdrawn', snapshot: null });
    expect(await requestRow(decided.id)).toMatchObject({ status: 'not_confirmed', fingerprint: decided.fingerprint });
    expect((await requestRow(theirs.id)).status).toBe('pending');
    expect((await db.as<{ n: number }>(student, 'select public.evidence_review_withdraw_all() as n'))[0].n).toBe(0);
  });

  it('my_requests: only mine, newest first, no snapshot / note / reviewer', async () => {
    const student = await adult();
    const other = await adult();
    const reviewer = await newReviewer(db);
    const one = await submit(student, 'ev-m1', freshSnapshot());
    await decide(reviewer, one.id, 'reviewed', null, 'Private note for reviewers.', await seen(one.id));
    const two = await submit(student, 'ev-m2', freshSnapshot());
    await shiftSubmitted(two.id, 5);
    await submit(other, 'ev-m1', freshSnapshot());
    expect(await refusal(NO_USER, 'select * from public.evidence_review_my_requests()')).toBe('not_signed_in');
    expect(await refusal(await db.newSignIn(), 'select * from public.evidence_review_my_requests()')).toBe('no_account');
    const rows = await db.as<Record<string, unknown>>(student, 'select * from public.evidence_review_my_requests()');
    expect(rows.map((r) => r.id)).toEqual([two.id, one.id]);
    expect(Object.keys(rows[0]).sort()).toEqual(['decided_at', 'evidence_id', 'fingerprint', 'id', 'not_confirmed_reason', 'status', 'submitted_at']);
    expect(JSON.stringify(rows)).not.toContain('Private note');
    expect(JSON.stringify(rows)).not.toContain(reviewer);
  });
});

// ───────────────────────────── 审核人的函数 ─────────────────────────────

describe('evidence_review_queue / decide / log', () => {
  it('only reviewers: students, minors, publishers get not_reviewer', async () => {
    const student = await adult();
    const minorReviewer = await db.newAccount('13_17', ['student', 'reviewer']);
    for (const uid of [student, minorReviewer, NO_USER]) {
      expect(await refusal(uid, 'select * from public.evidence_review_queue()')).toBe('not_reviewer');
      expect(await refusal(uid, 'select * from public.evidence_review_log()')).toBe('not_reviewer');
      expect(await decide(uid, MISSING_ID, 'reviewed', null, null, null)).toBe('not_reviewer');
    }
  });

  it('queue: pending only, oldest first, no account id or evidence id', async () => {
    const reviewer = await newReviewer(db);
    const s1 = await adult();
    const s2 = await adult();
    const a = await submit(s1, 'ev-q1', freshSnapshot());
    const b = await submit(s2, 'ev-q2', freshSnapshot());
    await shiftSubmitted(b.id, 5);
    const c = await submit(s2, 'ev-q3', freshSnapshot());
    await db.as(s2, 'select public.evidence_review_withdraw($1)', [c.id]);
    const rows = await db.as<Record<string, unknown>>(reviewer, 'select * from public.evidence_review_queue()');
    expect(Object.keys(rows[0]).sort()).toEqual(['id', 'snapshot', 'submitted_at']);
    const ids = rows.map((r) => r.id);
    expect(ids).toContain(a.id);
    expect(ids).toContain(b.id);
    expect(ids).not.toContain(c.id);
    expect(ids.indexOf(a.id)).toBeLessThan(ids.indexOf(b.id));
    const text = JSON.stringify(rows);
    for (const secret of [s1, s2, 'ev-q1', 'ev-q2']) expect(text).not.toContain(secret);
  });

  it('decide: the order of refusals and what a decision writes', async () => {
    const reviewer = await newReviewer(db);
    const student = await adult();
    const r = await submit(student, 'ev-d', freshSnapshot());
    const at = await seen(r.id);
    expect(await decide(reviewer, MISSING_ID, 'reviewed', null, null, at)).toBe('not_found');
    expect(await decide(reviewer, r.id, 'reviewed', null, null, null)).toBe('stale');
    // 差一微秒（经过 JS Date 丢掉微秒就是这样）：stale。
    expect(await decide(reviewer, r.id, 'reviewed', null, null, await plusMicro(at))).toBe('stale');
    expect(await decide(reviewer, r.id, 'approve', null, null, at)).toBe('invalid_input');
    expect(await decide(reviewer, r.id, null, null, null, at)).toBe('invalid_input');
    expect(await decide(reviewer, r.id, 'reviewed', 'link_unavailable', null, at)).toBe('invalid_input');
    expect(await decide(reviewer, r.id, 'not_confirmed', null, null, at)).toBe('reason_required');
    expect(await decide(reviewer, r.id, 'not_confirmed', 'other', null, at)).toBe('reason_required');
    expect(await decide(reviewer, r.id, 'not_confirmed', 'content_mismatch', 'x'.repeat(1001), at)).toBe('invalid_input');
    expect((await requestRow(r.id)).status).toBe('pending');
    expect(await decide(reviewer, r.id, 'not_confirmed', 'content_mismatch', '  The page shows a different project.  ', at)).toBeNull();
    const row = await requestRow(r.id);
    expect(row).toMatchObject({ status: 'not_confirmed', not_confirmed_reason: 'content_mismatch', snapshot: null, account_id: student });
    expect(row.decided_at).not.toBeNull();
    expect(await decide(reviewer, r.id, 'reviewed', null, null, at)).toBe('bad_transition');
    const log = await db.admin<Record<string, unknown>>(
      `select reviewer_id, action, target_kind, target_id, note from public.connect_review_log where target_id = $1`,
      [r.id],
    );
    expect(log).toEqual([
      { reviewer_id: reviewer, action: 'review_evidence', target_kind: 'evidence_request', target_id: r.id, note: 'The page shows a different project.' },
    ]);
  });

  it('log: newest first, decision and reason from the request, note and reviewer only here', async () => {
    const reviewer = await newReviewer(db);
    const student = await adult();
    const a = await submit(student, 'ev-g1', freshSnapshot());
    await decide(reviewer, a.id, 'reviewed', null, null, await seen(a.id));
    const b = await submit(student, 'ev-g2', freshSnapshot());
    await decide(reviewer, b.id, 'not_confirmed', 'content_unavailable', 'Login wall.', await seen(b.id));
    const rows = await db.as<Record<string, unknown>>(reviewer, 'select * from public.evidence_review_log()');
    const mine = rows.filter((r) => r.request_id === a.id || r.request_id === b.id);
    expect(mine.map((r) => [r.request_id, r.decision, r.reason, r.note, r.reviewer_id])).toEqual([
      [b.id, 'not_confirmed', 'content_unavailable', 'Login wall.', reviewer],
      [a.id, 'reviewed', null, null, reviewer],
    ]);
  });
});

// ───────────────────────────── 3. 删除账号 ─────────────────────────────

describe('account deletion', () => {
  it('withdraws pending requests and leaves no text behind', async () => {
    const reviewer = await newReviewer(db);
    const student = await adult();
    const words = { title: 'Kelp forest sonar mapping zq7x', description: 'Glider transects of the kelp canopy wq3v.', skills: ['sonar_zz9k'] };
    const pending = await submit(student, 'ev-del1', freshSnapshot({ ...words, skills: [...words.skills] }));
    const decided = await submit(student, 'ev-del2', freshSnapshot());
    await decide(reviewer, decided.id, 'reviewed', null, null, await seen(decided.id));
    const queueBefore = await db.as<{ id: string }>(reviewer, 'select id from public.evidence_review_queue()');
    expect(queueBefore.map((r) => r.id)).toContain(pending.id);

    await db.admin('delete from auth.users where id = $1', [student]);

    const queueAfter = await db.as<{ id: string }>(reviewer, 'select id from public.evidence_review_queue()');
    expect(queueAfter.map((r) => r.id)).not.toContain(pending.id);
    expect(await requestRow(pending.id)).toMatchObject({ account_id: null, status: 'withdrawn', snapshot: null, fingerprint: pending.fingerprint });
    expect(await requestRow(decided.id)).toMatchObject({ account_id: null, status: 'reviewed', snapshot: null });
    const all = await db.admin<{ t: string }>(`select coalesce(string_agg(x::text, '|'), '') as t from public.evidence_review_requests x`);
    for (const w of ['Kelp', 'zq7x', 'Glider', 'wq3v', 'sonar_zz9k']) expect(all[0].t).not.toContain(w);
    // 决定不了已删除账号的申请。
    expect(await decide(reviewer, pending.id, 'reviewed', null, null, await seen(pending.id))).toBe('not_found');
  });
});

// ───────────────────────────── 4. 审核人兼学生 ─────────────────────────────

describe('a reviewer who also submits evidence', () => {
  it('cannot see who reviewed them, cannot see or decide their own request', async () => {
    const reviewerStudent = await newReviewer(db);
    const otherReviewer = await newReviewer(db);
    const student = await adult();
    const own = await submit(reviewerStudent, 'ev-own', freshSnapshot());
    const theirs = await submit(student, 'ev-theirs', freshSnapshot());

    const queue = await db.as<{ id: string }>(reviewerStudent, 'select id from public.evidence_review_queue()');
    expect(queue.map((r) => r.id)).not.toContain(own.id);
    expect(queue.map((r) => r.id)).toContain(theirs.id);
    expect(await decide(reviewerStudent, own.id, 'reviewed', null, null, await seen(own.id))).toBe('own_record');

    await decide(otherReviewer, own.id, 'not_confirmed', 'link_unavailable', 'Note about the reviewer-student.', await seen(own.id));
    await decide(reviewerStudent, theirs.id, 'reviewed', null, 'Looks fine.', await seen(theirs.id));

    // 直接读审核记录表：任何 evidence_request 行都读不到（自己写的那条也读不到）。
    const direct = await db.as<{ n: number }>(reviewerStudent, `select count(*)::int as n from public.connect_review_log where target_kind = 'evidence_request'`);
    expect(direct[0].n).toBe(0);
    const directOther = await db.as<{ n: number }>(otherReviewer, `select count(*)::int as n from public.connect_review_log where target_kind = 'evidence_request'`);
    expect(directOther[0].n).toBe(0);
    // 经由函数：读不到自己那条申请的行，读得到别人的。
    const log = await db.as<{ request_id: string; note: string | null; reviewer_id: string }>(reviewerStudent, 'select * from public.evidence_review_log()');
    expect(log.map((r) => r.request_id)).not.toContain(own.id);
    expect(JSON.stringify(log)).not.toContain('Note about the reviewer-student.');
    expect(log.map((r) => r.request_id)).toContain(theirs.id);
    // 另一位审核人读得到这两条。
    const log2 = await db.as<{ request_id: string }>(otherReviewer, 'select * from public.evidence_review_log()');
    expect(log2.map((r) => r.request_id)).toEqual(expect.arrayContaining([own.id, theirs.id]));
    // 学生端：只有状态、原因、时间。
    const mine = await db.as<Record<string, unknown>>(reviewerStudent, 'select * from public.evidence_review_my_requests()');
    expect(mine.find((r) => r.id === own.id)).toMatchObject({ status: 'not_confirmed', not_confirmed_reason: 'link_unavailable' });
    expect(JSON.stringify(mine)).not.toContain(otherReviewer);
  });

  it('other review log rows are still readable by reviewers (the Connect log is unchanged)', async () => {
    const reviewer = await newReviewer(db);
    await db.admin(
      `insert into public.connect_review_log (reviewer_id, action, target_kind, target_id, note) values ($1, 'lock_talent', 'talent', $2, 'test row')`,
      [reviewer, MISSING_ID],
    );
    const rows = await db.as<{ n: number }>(reviewer, `select count(*)::int as n from public.connect_review_log where note = 'test row'`);
    expect(rows[0].n).toBe(1);
  });
});

// ───────────────────────────── 停止分享、改成未成年 ─────────────────────────────

describe('withdraw triggers', () => {
  it('stopping or clearing Talent Board sharing withdraws pending requests (decided ones unchanged)', async () => {
    const reviewer = await newReviewer(db);
    for (const fn of ['connect_stop_sharing', 'connect_delete_talent_settings']) {
      const student = await adult();
      expect(await saveSettings(db, student, SHARE_ALL)).toBeNull();
      const pending = await submit(student, 'ev-s1', freshSnapshot());
      const decided = await submit(student, 'ev-s2', freshSnapshot());
      await decide(reviewer, decided.id, 'reviewed', null, null, await seen(decided.id));
      await db.as(student, `select public.${fn}()`);
      expect(await requestRow(pending.id), fn).toMatchObject({ status: 'withdrawn', snapshot: null });
      expect((await requestRow(decided.id)).status, fn).toBe('reviewed');
    }
  });

  it('clearing settings withdraws even when sharing was already off; stopping again while off does not', async () => {
    const student = await adult();
    expect(await saveSettings(db, student, SHARE_ALL)).toBeNull();
    await db.as(student, 'select public.connect_stop_sharing()');
    const a = await submit(student, 'ev-s5', freshSnapshot());
    await db.as(student, 'select public.connect_stop_sharing()'); // 本来就关着：没有停止任何东西
    expect((await requestRow(a.id)).status).toBe('pending');
    await db.as(student, 'select public.connect_delete_talent_settings()'); // 清空设置：一律撤回
    expect((await requestRow(a.id)).status).toBe('withdrawn');
  });

  it('turning sharing on, editing while it is on, or saving while it is off does not withdraw', async () => {
    const student = await adult();
    const pending = await submit(student, 'ev-s4', freshSnapshot());
    expect(await saveSettings(db, student, SHARE_ALL)).toBeNull();
    expect(await saveSettings(db, student, { ...SHARE_ALL, collaboration_note: 'Free on Sundays.' })).toBeNull();
    expect((await requestRow(pending.id)).status).toBe('pending');

    const offStudent = await adult();
    expect(await saveSettings(db, offStudent, { ...SHARE_ALL, sharing_on: false })).toBeNull(); // 第一次保存是 insert
    const off = await submit(offStudent, 'ev-s6', freshSnapshot());
    expect(await saveSettings(db, offStudent, { ...SHARE_ALL, sharing_on: false, collaboration_note: 'Weekends only.' })).toBeNull();
    expect((await requestRow(off.id)).status).toBe('pending');
  });

  it('a reviewer locking the card (upheld card report) or unlocking it does not withdraw', async () => {
    const reviewer = await newReviewer(db);
    const publisher = await newPublisher(db, reviewer);
    const student = await newSharingStudent(db, '18_plus');
    const pending = await submit(student.id, 'ev-lock', freshSnapshot());
    const [report] = await db.as<{ id: string }>(publisher, `select public.connect_file_report('talent_card', $1, 'inappropriate', null) as id`, [
      student.handle,
    ]);
    await db.as(reviewer, `select public.connect_handle_report($1, 'uphold', 'Card text was inappropriate.')`, [report.id]);
    const locked = await db.admin<{ sharing_on: boolean; locked_by_review: boolean }>(
      'select sharing_on, locked_by_review from public.connect_talent_settings where account_id = $1',
      [student.id],
    );
    expect(locked[0]).toEqual({ sharing_on: false, locked_by_review: true });
    expect((await requestRow(pending.id)).status).toBe('pending');
    await db.as(reviewer, `select public.connect_unlock_talent($1, 'Student removed the text.')`, [student.handle]);
    expect((await db.admin<{ l: boolean }>('select locked_by_review as l from public.connect_talent_settings where account_id = $1', [student.id]))[0].l).toBe(false);
    expect((await requestRow(pending.id)).status).toBe('pending');
  });

  it('re-running connect_0002 (its old-status data fix) does not withdraw', async () => {
    const fresh = await createTestDb(MIGRATIONS);
    try {
      const student = await fresh.newAccount('18_plus');
      await fresh.as(student, 'select public.connect_save_talent_settings($1::jsonb, true)', [JSON.stringify({ ...SHARE_ALL, sharing_on: false })]);
      // 模拟以前的版本存下的旧状态，让 connect_0002 末尾的修正真的改到这一行。
      await fresh.admin(
        `update public.connect_talent_settings set evidence = '[{"kind":"project","status":"reviewed","skills":["python"]}]'::jsonb where account_id = $1`,
        [student],
      );
      const rows = await fresh.as<{ v: Receipt }>(student, 'select public.evidence_review_submit($1, $2::jsonb) as v', ['ev', JSON.stringify(GOOD_SNAPSHOT)]);
      await fresh.exec(migrationSql('connect_0002_talent_and_invitations.sql'));
      const ev = await fresh.admin<{ e: unknown }>('select evidence as e from public.connect_talent_settings where account_id = $1', [student]);
      expect(JSON.stringify(ev[0].e)).toContain('self_reported');
      const st = await fresh.admin<{ s: string }>('select status as s from public.evidence_review_requests where id = $1', [rows[0].v.id]);
      expect(st[0].s).toBe('pending');
    } finally {
      await fresh.close();
    }
  }, 60_000);

  it('an account changed to 13_17 has its pending requests withdrawn and cannot submit', async () => {
    const student = await adult();
    const pending = await submit(student, 'ev-minor', freshSnapshot());
    await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [student]);
    expect(await requestRow(pending.id)).toMatchObject({ status: 'withdrawn', snapshot: null });
    expect(await submitRefused(student, 'ev-minor2', freshSnapshot())).toBe('adults_only');
  });
});

// ───────────────────────────── 每日计数 ─────────────────────────────

describe('daily counts', () => {
  it('the student reads their own evidence_review count (fetchUsedToday); Connect fetchDailyCounts ignores it', async () => {
    const student = await adult();
    const other = await adult();
    const today = (await db.admin<{ d: string }>(`select ((now() at time zone 'utc')::date)::text as d`))[0].d;
    expect(await client.fetchUsedToday(restSupabase(db, student), today)).toEqual({ ok: true, value: 0 });
    await submit(student, 'ev-c1', freshSnapshot());
    await submit(student, 'ev-c2', freshSnapshot());
    await submit(other, 'ev-c1', freshSnapshot());
    await db.as(student, 'select public.evidence_review_withdraw_all()');
    expect(await client.fetchUsedToday(restSupabase(db, student), today)).toEqual({ ok: true, value: 2 }); // 撤回不退还
    expect(await client.fetchUsedToday(restSupabase(db, other), today)).toEqual({ ok: true, value: 1 });
    expect(await client.fetchUsedToday(restSupabase(db, student))).toEqual({ ok: true, value: 2 }); // 缺省 = 本机的 UTC 日期
    const direct = await db.as<{ kind: string }>(student, 'select kind from public.connect_daily_counts');
    expect(direct.map((r) => r.kind)).toContain('evidence_review');
    // Connect 的每日计数只读它认识的三类：有 evidence_review 这一行也照常工作。
    const r = await fetchDailyCounts(restSupabase(db, student), today);
    expect(r).toEqual({ ok: true, value: { questSubmissions: 0, invitations: 0, reports: 0 } });
  });
});

// ───────────────────────────── 重复运行 ─────────────────────────────

describe('re-running', () => {
  it('re-running this file on a database with data changes nothing', async () => {
    const before = await db.admin<{ s: string }>(
      `select count(*)::text || ':' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '') as s from public.evidence_review_requests x`,
    );
    await db.exec(migrationSql(EVIDENCE_REVIEW_MIGRATION));
    const after = await db.admin<{ s: string }>(
      `select count(*)::text || ':' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '') as s from public.evidence_review_requests x`,
    );
    expect(after[0].s).toBe(before[0].s);
  });

  it('after re-running connect_0001 (old permissive log policy is back) evidence rows still cannot be read directly', async () => {
    const fresh = await createTestDb(MIGRATIONS);
    try {
      const reviewer = await fresh.newAccount('18_plus', ['student', 'reviewer']);
      const student = await fresh.newAccount('18_plus');
      const rows = await fresh.as<{ v: Receipt }>(student, 'select public.evidence_review_submit($1, $2::jsonb) as v', ['ev', JSON.stringify(GOOD_SNAPSHOT)]);
      const id = rows[0].v.id;
      const at = (await fresh.admin<{ t: string }>('select submitted_at::text as t from public.evidence_review_requests where id = $1', [id]))[0].t;
      await fresh.as(reviewer, `select public.evidence_review_decide($1, 'reviewed', null, 'n', $2::timestamptz)`, [id, at]);
      await fresh.exec(migrationSql('connect_0001_publishers_and_quests.sql'));
      const direct = await fresh.as<{ n: number }>(reviewer, `select count(*)::int as n from public.connect_review_log where target_kind = 'evidence_request'`);
      expect(direct[0].n).toBe(0);
    } finally {
      await fresh.close();
    }
  }, 60_000);
});

// ───────────────────────────── 经由客户端 ─────────────────────────────

describe('the client against the database', () => {
  it('student submits, reviewer decides, the student sees Reviewed only while the content matches', async () => {
    const studentId = await adult();
    const reviewerId = await newReviewer(db);
    const student = restSupabase(db, studentId);
    const reviewer = restSupabase(db, reviewerId);
    const item = { ...GOOD_ITEM, id: 'ev-client', title: 'Client flow robot arm' };

    expect(await client.fetchLimits(student)).toEqual({ ok: true, value: { requests_per_day: 5 } });
    const sent = await client.submitRequest(student, item.id, snapshotOf(item));
    if (!sent.ok) throw new Error(sent.code);
    const local = await evidenceFingerprint(snapshotOf(item));
    expect(sent.value.fingerprint).toBe(local);

    let mine = await client.fetchMyRequests(student);
    if (!mine.ok) throw new Error(mine.code);
    const { reviewStateOf } = await import('./rules');
    expect(reviewStateOf(local, item.id, mine.value)).toEqual({ state: 'pending', requestId: sent.value.id });
    expect(await client.submitRequest(student, item.id, snapshotOf(item))).toEqual({ ok: false, code: 'already_pending' });

    const queue = await client.fetchQueue(reviewer);
    if (!queue.ok) throw new Error(queue.code);
    const entry = queue.value.find((q) => q.id === sent.value.id);
    expect(entry?.snapshot).toEqual(snapshotOf(item));
    // 差一微秒：stale；原样传回：成功。
    expect(
      await client.decideRequest(reviewer, { requestId: entry!.id, decision: 'reviewed', reason: null, note: null, seenSubmittedAt: await plusMicro(entry!.submitted_at) }),
    ).toEqual({ ok: false, code: 'stale' });
    expect(await client.decideRequest(reviewer, { requestId: entry!.id, decision: 'reviewed', reason: null, note: 'Matches.', seenSubmittedAt: entry!.submitted_at })).toEqual({
      ok: true,
      value: null,
    });

    mine = await client.fetchMyRequests(student);
    if (!mine.ok) throw new Error(mine.code);
    const state = reviewStateOf(local, item.id, mine.value);
    expect(state.state).toBe('reviewed');
    // 改一个字符：不再是 Reviewed。
    const edited = await evidenceFingerprint(snapshotOf({ ...item, title: `${item.title}!` }));
    expect(reviewStateOf(edited, item.id, mine.value)).toEqual({ state: 'none' });

    const log = await client.fetchEvidenceLog(reviewer);
    if (!log.ok) throw new Error(log.code);
    expect(log.value.find((r) => r.request_id === sent.value.id)).toMatchObject({ decision: 'reviewed', reason: null, note: 'Matches.', reviewer_id: reviewerId });
    expect(await client.fetchEvidenceLog(student)).toEqual({ ok: false, code: 'not_reviewer' });
    expect(await client.fetchQueue(student)).toEqual({ ok: false, code: 'not_reviewer' });

    // 撤回：一条、全部。
    const s2 = await client.submitRequest(student, 'ev-client-2', snapshotOf({ ...item, title: 'Second client item' }));
    if (!s2.ok) throw new Error(s2.code);
    expect(await client.withdrawRequest(student, s2.value.id)).toEqual({ ok: true, value: null });
    expect(await client.withdrawRequest(student, s2.value.id)).toEqual({ ok: false, code: 'bad_transition' });
    await client.submitRequest(student, 'ev-client-3', snapshotOf({ ...item, title: 'Third client item' }));
    expect(await client.withdrawAllRequests(student)).toEqual({ ok: true, value: 1 });
  });

  it('a minor gets adults_only and anon gets an error', async () => {
    const minor = restSupabase(db, await db.newAccount('13_17'));
    expect(await client.submitRequest(minor, 'ev', GOOD_SNAPSHOT)).toEqual({ ok: false, code: 'adults_only' });
    const anon = restSupabase(db, null);
    expect(await client.submitRequest(anon, 'ev', GOOD_SNAPSHOT)).toEqual({ ok: false, code: 'error' });
  });
});
