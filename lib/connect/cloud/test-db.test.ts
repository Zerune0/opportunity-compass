/**
 * 测试支架自己的检查：主导的三个迁移能在进程内的 Postgres 里跑通，并且 RLS 真的生效
 * （否则后面 Connect 的 RLS 测试全部通过也说明不了什么）。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BASE_MIGRATIONS, createTestDb, type TestDb } from './test-db';

describe('test database: the existing migrations run and row-level security is enforced', () => {
  let db: TestDb;
  let minor: string;
  let adult: string;

  beforeAll(async () => {
    db = await createTestDb(BASE_MIGRATIONS);
    minor = await db.newAccount('13_17');
    adult = await db.newAccount('18_plus');
  }, 60_000);

  afterAll(async () => {
    await db.close();
  });

  it('an account reads only its own row', async () => {
    expect(await db.as(minor, 'select id, age_band from public.accounts')).toEqual([{ id: minor, age_band: '13_17' }]);
    expect(await db.as(adult, 'select id, age_band from public.accounts')).toEqual([{ id: adult, age_band: '18_plus' }]);
  });

  it('the owner connection (service key) sees every row, so the difference above comes from the policies', async () => {
    expect(await db.admin('select count(*)::int as n from public.accounts')).toEqual([{ n: 2 }]);
  });

  it('an account cannot change its own age band or roles', async () => {
    expect(await db.refusal(minor, `update public.accounts set age_band = '18_plus'`)).toMatch(/permission denied/);
    expect(await db.refusal(minor, `update public.accounts set roles = array['reviewer']`)).toMatch(/permission denied/);
  });

  it('a signed-out visitor reads nothing and cannot create an account', async () => {
    expect(await db.refusal(null, 'select * from public.accounts')).toMatch(/permission denied/);
    expect(await db.refusal(null, `select public.create_my_account('18_plus', 't', 'p')`)).toMatch(/permission denied/);
  });

  it('a refused statement leaves the connection usable and signed out again', async () => {
    await db.refusal(minor, 'select 1/0');
    expect(await db.admin(`select current_user::text as u, current_setting('request.jwt.claim.sub', true) as sub`)).toEqual([
      { u: 'postgres', sub: '' },
    ]);
  });
});
