/**
 * 只给测试用：在进程内的 Postgres（PGlite，开发依赖）里真正执行 `supabase/migrations/` 的迁移文件，
 * 用来证明行级权限（RLS）和数据库函数的规则。不连任何外部服务，`npm test` 和 CI 里都会跑。
 *
 * 它模拟 Supabase 提供的三样东西：
 * - 角色 `anon`（未登录）和 `authenticated`（已登录）。测试里用 `set role` 切换；切换后 RLS 生效
 *   （表的所有者，也就是建表的超级用户，不受 RLS 限制，相当于服务端密钥）。
 * - `auth.users` 表和 `auth.uid()`（读会话变量 `request.jwt.claim.sub`，和 Supabase 的做法一样）。
 * - 「新表自动开放 API 权限」勾上时的默认授权：新表、新函数、新序列默认把全部权限给 anon 和 authenticated。
 *   这是最宽松的起点，迁移文件必须自己收回，测试才有意义。
 *
 * 和真实 Supabase 的差别：这里没有 PostgREST、没有登录流程，只检查数据库这一层。
 * 上线前仍要在 Supabase 测试项目里按 docs/backend-setup.md 的做法再查一遍。
 *
 * 不是 `*.test.ts`，所以 vitest 不会把它当测试文件；也不要从页面或别的非测试代码里引用。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS_DIR = join(__dirname, '../../../supabase/migrations');

/** 主导的三个迁移（账号、同意记录、学生数据、结果提交），Connect 的迁移在它们之后运行。 */
export const BASE_MIGRATIONS: readonly string[] = [
  '0001_accounts_and_student_store.sql',
  '0002_explicit_grants.sql',
  '0003_outcome_submissions.sql',
];

/** C5 的迁移，按运行顺序。 */
export const CONNECT_MIGRATIONS: readonly string[] = [
  'connect_0001_publishers_and_quests.sql',
  'connect_0002_talent_and_invitations.sql',
  'connect_0003_reports.sql',
  'connect_0004_reasons_and_guards.sql',
];

export function migrationSql(file: string): string {
  return readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
}

const SUPABASE_STANDINS = `
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
`;

/**
 * 空库模板：同一个测试文件里第一次建库时，把「刚初始化、加好 Supabase 替身、还没跑任何迁移」的库存一份
 * （PGlite 的 dumpDataDir），之后的库从这份载入（loadDataDir）。省下的是每个库几百毫秒的 initdb；
 * 迁移文件照样每次都真正执行，每个库仍是独立的 PGlite 实例，互不影响。只在这个模块里（也就是一个测试文件里）有效。
 */
let emptyTemplate: Promise<Blob> | null = null;

async function emptyDb(): Promise<PGlite> {
  if (emptyTemplate !== null) return new PGlite({ loadDataDir: await emptyTemplate });
  const db = new PGlite();
  const template = db.exec(SUPABASE_STANDINS).then(() => db.dumpDataDir('none'));
  emptyTemplate = template;
  try {
    await template;
  } catch (e) {
    emptyTemplate = null;
    throw e;
  }
  return db;
}

export type Row = Record<string, unknown>;
export type AgeBandInDb = '13_17' | '18_plus';

export interface TestDb {
  /** 以表所有者的身份执行（不受 RLS 限制，相当于服务端密钥）；可以一次写多条语句，不返回行。 */
  exec(sql: string): Promise<void>;
  /** 以表所有者的身份查询。 */
  admin<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  /** 以某个登录用户的身份查询；`uid` 为 null = 未登录（anon）。出错时抛出数据库的错误。 */
  as<T extends Row = Row>(uid: string | null, sql: string, params?: unknown[]): Promise<T[]>;
  /** 同 `as`，但返回错误信息（成功返回 null）。用来断言「被拒绝，且理由是这个」。 */
  refusal(uid: string | null, sql: string, params?: unknown[]): Promise<string | null>;
  /** 新建一个登录用户和账号（走 create_my_account），再由「管理员」设置角色。返回用户 id。 */
  newAccount(ageBand: AgeBandInDb, roles?: readonly string[]): Promise<string>;
  /** 新建一个只有登录记录、还没建账号的用户。 */
  newSignIn(): Promise<string>;
  close(): Promise<void>;
}

/** 建一个空数据库并依次执行给定的迁移文件（缺省 = 主导的三个 + Connect 的全部，见 CONNECT_MIGRATIONS）。 */
export async function createTestDb(
  migrations: readonly string[] = [...BASE_MIGRATIONS, ...CONNECT_MIGRATIONS],
): Promise<TestDb> {
  const db = await emptyDb();
  for (const file of migrations) {
    try {
      await db.exec(migrationSql(file));
    } catch (e) {
      throw new Error(`${file}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  let counter = 0;

  async function withRole<T>(uid: string | null, run: () => Promise<T>): Promise<T> {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
    await db.exec(uid === null ? 'set role anon' : 'set role authenticated');
    try {
      return await run();
    } finally {
      await db.exec('reset role');
      await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
    }
  }

  const self: TestDb = {
    async exec(sql) {
      await db.exec(sql);
    },
    async admin<T extends Row = Row>(sql: string, params: unknown[] = []) {
      return (await db.query<T>(sql, params)).rows;
    },
    async as<T extends Row = Row>(uid: string | null, sql: string, params: unknown[] = []) {
      return withRole(uid, async () => (await db.query<T>(sql, params)).rows);
    },
    async refusal(uid, sql, params = []) {
      try {
        await self.as(uid, sql, params);
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
    },
    async newSignIn() {
      counter += 1;
      const id = `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
      await db.query('insert into auth.users (id) values ($1)', [id]);
      return id;
    },
    async newAccount(ageBand, roles = ['student']) {
      const id = await self.newSignIn();
      await self.as(id, `select public.create_my_account($1, 'test-terms', 'test-privacy')`, [ageBand]);
      await db.query('update public.accounts set roles = $2 where id = $1', [id, [...roles]]);
      return id;
    },
    async close() {
      await db.close();
    },
  };
  return self;
}
