/**
 * 只给测试用（不是 *.test.ts，vitest 不把它当测试文件；不要从页面引用）：./client 的两种「Supabase」。
 *
 * - fakeSupabase(respond)：记录每次调用（表 / 函数、列、过滤、排序、范围、参数）的假客户端，respond 决定返回什么
 *   （client.test.ts 用；rangeOf 按 .range() 和 max_rows 切出一页，模拟很长的表）。
 * - restSupabase(db, uid, { maxRows })：PostgREST 的替身，把同样的调用变成 SQL，以 uid 的身份打到 ./test-db 的进程内数据库上
 *   （RLS、列权限、函数里的检查都照常生效；client.db.test.ts 用）：
 *   - rpc(name, args)：按参数名调用 public.<name>（参数名和函数对不上时，和 PostgREST 一样找不到函数：PGRST202）；
 *     void → null，返回表的函数 → 行的数组（可以再 .order / .range），其余 → 那个值；
 *   - from(t).select(cols) + eq / in / order / limit / range / single / maybeSingle；from(t).insert(row).select(cols).single()；
 *     from(t).update(row).eq(…).select(cols)（json_populate_record 转换类型，和 PostgREST 一样只写给出的列）；
 *   - 返回的数据由数据库转成 JSON（to_json / json_agg，同 PostgREST）：timestamptz 是带微秒的 ISO 字符串，
 *     date 是 YYYY-MM-DD，numeric 是数字。所以「看到的那一版」能原样传回去。
 *   - auth.getSession()：uid 为 null 时没有会话（不碰数据库），否则 { user: { id: uid } }。
 *   - maxRows：同 PostgREST 的 max_rows，每次读最多给这么多行、多的直接不给（不报错）；用很小的值模拟翻页，
 *     不用插几千行。
 * 全部是虚构数据。
 */
import type { ConnectSupabase } from './client';
import type { Row, TestDb } from './test-db';

export interface QueryCall {
  kind: 'rpc' | 'select' | 'insert' | 'update';
  /** 函数名或表名。 */
  target: string;
  /** rpc 的参数。 */
  args?: Record<string, unknown>;
  /** insert / update 写的值。 */
  values?: Record<string, unknown>;
  /** select 的列（insert / update 之后 .select(cols) 的返回列）。 */
  columns?: string;
  filters: { op: 'eq' | 'in'; column: string; value: unknown }[];
  order: { column: string; ascending: boolean }[];
  limit?: number;
  /** .range(from, to)：两头都包括在内（同 PostgREST）。 */
  range?: { from: number; to: number };
  single?: 'single' | 'maybe';
}

export type Answer = { data: unknown; error: { message: string; code?: string } | null };
export type Respond = (call: QueryCall) => Answer | Promise<Answer>;

/** PostgREST 的查询构造器的替身：记下每一步，被 await 时才执行。 */
function builder(call: QueryCall, exec: (call: QueryCall) => Promise<Answer>) {
  const b = {
    select(columns?: string) {
      call.columns = columns ?? '*';
      return b;
    },
    eq(column: string, value: unknown) {
      call.filters.push({ op: 'eq', column, value });
      return b;
    },
    in(column: string, value: unknown) {
      call.filters.push({ op: 'in', column, value });
      return b;
    },
    order(column: string, options?: { ascending?: boolean }) {
      call.order.push({ column, ascending: options?.ascending !== false });
      return b;
    },
    limit(n: number) {
      call.limit = n;
      return b;
    },
    range(from: number, to: number) {
      call.range = { from, to };
      return b;
    },
    single() {
      call.single = 'single';
      return b;
    },
    maybeSingle() {
      call.single = 'maybe';
      return b;
    },
    then<A, B = never>(resolve?: (v: Answer) => A | PromiseLike<A>, reject?: (e: unknown) => B | PromiseLike<B>) {
      return exec(call).then(resolve, reject);
    },
  };
  return b;
}

const newCall = (kind: QueryCall['kind'], target: string): QueryCall => ({ kind, target, filters: [], order: [] });

interface Transport {
  session: () => Promise<{ data: { session: { user: { id: string } } | null }; error: { message: string } | null }>;
  exec: (call: QueryCall) => Promise<Answer>;
  /** rpc / from 被调用时（还没执行）。 */
  record?: (call: QueryCall) => void;
  throws?: boolean;
}

function client(t: Transport): ConnectSupabase {
  const start = (call: QueryCall) => {
    if (t.throws) throw new Error('network down');
    t.record?.(call);
    return call;
  };
  const sb = {
    auth: {
      getSession: () => {
        if (t.throws) throw new Error('network down');
        return t.session();
      },
    },
    rpc(fn: string, args?: Record<string, unknown>) {
      const call = start({ ...newCall('rpc', fn), args });
      return builder(call, t.exec);
    },
    from(table: string) {
      return {
        select: (columns?: string) => builder(start({ ...newCall('select', table), columns: columns ?? '*' }), t.exec),
        insert: (values: Record<string, unknown>) => builder(start({ ...newCall('insert', table), values }), t.exec),
        update: (values: Record<string, unknown>) => builder(start({ ...newCall('update', table), values }), t.exec),
      };
    },
  };
  return sb as unknown as ConnectSupabase;
}

// ───────────────────────────── 记录调用的假客户端 ─────────────────────────────

export interface FakeOptions {
  /** getSession 里的用户 id；null（缺省）= 没登录。 */
  session?: string | null;
  /** getSession 报错。 */
  sessionError?: boolean;
  /** getSession 给的原始 data（形状不对的会话）。 */
  rawSession?: unknown;
  /** rpc / from / getSession 直接抛错（网络断开）。 */
  throws?: boolean;
}

export interface Fake {
  sb: ConnectSupabase;
  /** 发出的请求（rpc / from），按调用顺序。 */
  calls: QueryCall[];
  /** getSession 被调用的次数。 */
  sessionReads: () => number;
}

/**
 * PostgREST 对一次读的回答里的那几行：按 .range() 切出那一段，再按 max_rows 截短（PostgREST 截短时不报错）。
 * 没有 range 时从头开始。假客户端的 respond 用它模拟一个很长的表。
 */
export function rangeOf<T>(rows: readonly T[], call: QueryCall, maxRows = Number.POSITIVE_INFINITY): T[] {
  const from = call.range?.from ?? 0;
  const to = call.range?.to ?? rows.length - 1;
  return rows.slice(from, Math.min(to + 1, from + maxRows));
}

/** 记录每次调用的假 Supabase；respond(call) 决定返回什么（缺省：成功、没有数据）。respond 抛错 = 请求失败（reject）。 */
export function fakeSupabase(respond: Respond = () => ({ data: null, error: null }), options: FakeOptions = {}): Fake {
  const calls: QueryCall[] = [];
  let sessionReads = 0;
  const sb = client({
    throws: options.throws,
    record: (call) => calls.push(call),
    session: async () => {
      sessionReads += 1;
      if (options.sessionError) return { data: { session: null }, error: { message: 'session refresh failed' } };
      if (options.rawSession !== undefined) return { data: options.rawSession as { session: null }, error: null };
      const id = options.session ?? null;
      return { data: { session: id === null ? null : { user: { id } } }, error: null };
    },
    exec: async (call) => respond(call),
  });
  return { sb, calls, sessionReads: () => sessionReads };
}

// ───────────────────────────── PostgREST 的替身（打到测试数据库上） ─────────────────────────────

const IDENT_RE = /^[a-z_][a-z0-9_]*$/;

function ident(name: string): string {
  if (!IDENT_RE.test(name)) throw new Error(`test adapter: unexpected identifier ${JSON.stringify(name)}`);
  return name;
}

/** 'a, b, c' → ['a', 'b', 'c']（只认普通列名；'*' 原样）。 */
function columnList(columns: string | undefined): string[] {
  if (columns === undefined || columns.trim() === '*') return ['*'];
  return columns.split(',').map((c) => ident(c.trim()));
}

const failure = (e: unknown): Answer => ({
  data: null,
  error: {
    message: e instanceof Error ? e.message : String(e),
    code: typeof (e as { code?: unknown })?.code === 'string' ? (e as { code: string }).code : undefined,
  },
});

/** 参数按文字传，由数据库转换类型（同 PostgREST）；jsonb 先序列化。 */
function textParam(type: string, v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (type === 'jsonb' || type === 'json') return JSON.stringify(v);
  return String(v);
}

/** limit / offset：.range() 的那一段、.limit()、服务器的 max_rows 里最小的那个。 */
function windowOf(call: QueryCall, maxRows: number): string {
  const from = call.range?.from ?? 0;
  let n = call.range === undefined ? Number.POSITIVE_INFINITY : call.range.to - call.range.from + 1;
  if (call.limit !== undefined) n = Math.min(n, call.limit);
  n = Math.min(n, maxRows);
  return `${Number.isFinite(n) ? ` limit ${Math.max(0, Math.floor(n))}` : ''}${from > 0 ? ` offset ${Math.floor(from)}` : ''}`;
}

const orderOf = (call: QueryCall): string => call.order.map((o) => `${ident(o.column)} ${o.ascending ? 'asc' : 'desc'}`).join(', ');

/** 去掉排序用的 __rn。 */
function withoutRowNumber(v: unknown): Record<string, unknown> {
  const { __rn: _drop, ...rest } = fromJson(v) as Record<string, unknown>;
  void _drop;
  return rest;
}

async function execRpc(db: TestDb, uid: string | null, call: QueryCall, maxRows: number): Promise<Answer> {
  const name = ident(call.target);
  const args = call.args ?? {};
  const found = await db.admin<{ args: string; retset: boolean; ret: string }>(
    `select pg_get_function_identity_arguments(p.oid) as args, p.proretset as retset, p.prorettype::regtype::text as ret
     from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = $1`,
    [name],
  );
  const params =
    found.length === 1 && found[0].args !== ''
      ? found[0].args.split(', ').map((a) => {
          const [n, ...t] = a.split(' ');
          return { name: n, type: t.join(' ') };
        })
      : [];
  const given = Object.keys(args).sort();
  if (found.length !== 1 || given.join(',') !== params.map((p) => p.name).sort().join(',')) {
    return { data: null, error: { message: `Could not find the function public.${name}(${given.join(', ')}) in the schema cache`, code: 'PGRST202' } };
  }
  const named = params.map((p, i) => `${p.name} => $${i + 1}::text::${p.type}`).join(', ');
  const values = params.map((p) => textParam(p.type, args[p.name]));
  if (found[0].retset) {
    // 同 PostgREST：返回表的函数可以再排序、取一段（.order / .range），也受 max_rows 限制。
    const order = orderOf(call);
    const by = order === '' ? '' : ` order by ${order}`;
    const rows = await db.as<{ v: string }>(
      uid,
      `select to_json(t)::text as v, t.__rn from (select f.*, row_number() over (${by.trim()}) as __rn from public.${name}(${named}) f` +
        `${by}${windowOf(call, maxRows)}) t order by t.__rn`,
      values,
    );
    return { data: rows.map((r) => withoutRowNumber(r.v)), error: null };
  }
  if (found[0].ret === 'void') {
    await db.as(uid, `select public.${name}(${named})`, values);
    return { data: null, error: null };
  }
  const rows = await db.as<Row>(uid, `select to_json(public.${name}(${named}))::text as v`, values);
  return { data: fromJson(rows[0]?.v), error: null };
}

/** 数据库给的 JSON 文字 → 值（SQL 的 null → null）。 */
const fromJson = (v: unknown): unknown => (typeof v === 'string' ? JSON.parse(v) : null);

/** where 子句（列按文字比较：uuid、date、text 的文字写法都是固定的）。params 从 first 开始编号。 */
function whereClause(call: QueryCall, alias: string, first: number): { sql: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];
  for (const f of call.filters) {
    const col = `${alias}${ident(f.column)}`;
    params.push(f.op === 'in' ? (f.value as unknown[]).map(String) : String(f.value));
    parts.push(f.op === 'in' ? `${col}::text = any($${first + params.length - 1}::text[])` : `${col}::text = $${first + params.length - 1}`);
  }
  return { sql: parts.length === 0 ? 'true' : parts.join(' and '), params };
}

/** single / maybeSingle 的语义（同 PostgREST：行数不对 → PGRST116）。 */
function shape(call: QueryCall, rows: unknown[]): Answer {
  if (call.single === undefined) return { data: rows, error: null };
  if (rows.length === 1) return { data: rows[0], error: null };
  if (rows.length === 0 && call.single === 'maybe') return { data: null, error: null };
  return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' } };
}

async function execSelect(db: TestDb, uid: string | null, call: QueryCall, maxRows: number): Promise<Answer> {
  const table = ident(call.target);
  const cols = columnList(call.columns).join(', ');
  const where = whereClause(call, '', 1);
  const order = orderOf(call);
  const sql =
    `select to_json(t)::text as v, t.__rn from (` +
    `select ${cols}, row_number() over (${order === '' ? '' : `order by ${order}`}) as __rn from public.${table} where ${where.sql}` +
    `${order === '' ? '' : ` order by ${order}`}${windowOf(call, maxRows)}) t order by t.__rn`;
  const rows = await db.as<{ v: string }>(uid, sql, where.params);
  return shape(
    call,
    rows.map((r) => withoutRowNumber(r.v)),
  );
}

async function execWrite(db: TestDb, uid: string | null, call: QueryCall): Promise<Answer> {
  const table = ident(call.target);
  const values = call.values ?? {};
  const keys = Object.keys(values).map(ident);
  const returning = columnList(call.columns);
  let sql: string;
  let params: unknown[];
  if (call.kind === 'insert') {
    sql =
      `with r as (insert into public.${table} (${keys.join(', ')}) ` +
      `select ${keys.join(', ')} from json_populate_record(null::public.${table}, $1::json) ` +
      `returning ${returning.join(', ')}) select to_json(r)::text as v from r`;
    params = [JSON.stringify(values)];
  } else {
    const where = whereClause(call, 'x.', 2);
    sql =
      `with r as (update public.${table} as x set ${keys.map((k) => `${k} = s.${k}`).join(', ')} ` +
      `from json_populate_record(null::public.${table}, $1::json) as s where ${where.sql} ` +
      `returning ${returning.map((c) => (c === '*' ? 'x.*' : `x.${c}`)).join(', ')}) select to_json(r)::text as v from r`;
    params = [JSON.stringify(values), ...where.params];
  }
  const rows = await db.as<{ v: string }>(uid, sql, params);
  return shape(call, rows.map((r) => fromJson(r.v)));
}

/**
 * 同一个测试数据库上的请求一个接一个执行：test-db 的 as() 每次先设好会话里的用户、切换角色，结束时再恢复，
 * 几个请求交错（客户端有的地方同时发几个）会互相改掉对方的身份。
 */
const queues = new WeakMap<TestDb, Promise<unknown>>();

function serialized<T>(db: TestDb, run: () => Promise<T>): Promise<T> {
  const next = (queues.get(db) ?? Promise.resolve()).then(run, run);
  queues.set(
    db,
    next.catch(() => undefined),
  );
  return next;
}

export interface RestOptions {
  /** 同 PostgREST 的 max_rows：每次读最多给这么多行，多的不报错、直接不给（Supabase 默认 1000）。缺省不限。 */
  maxRows?: number;
  /** 每次请求（还没执行）时调用，测试用来数请求、看翻页。 */
  record?: (call: QueryCall) => void;
}

/** ./client 接到测试数据库上，以 uid（null = 未登录的 anon）的身份。 */
export function restSupabase(db: TestDb, uid: string | null, options: RestOptions = {}): ConnectSupabase {
  const maxRows = options.maxRows ?? Number.POSITIVE_INFINITY;
  return client({
    session: async () => ({ data: { session: uid === null ? null : { user: { id: uid } } }, error: null }),
    record: options.record,
    exec: (call) =>
      serialized(db, async () => {
        try {
          if (call.kind === 'rpc') return await execRpc(db, uid, call, maxRows);
          if (call.kind === 'select') return await execSelect(db, uid, call, maxRows);
          return await execWrite(db, uid, call);
        } catch (e) {
          return failure(e);
        }
      }),
  });
}
