import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { bindAccount, syncAll, upload } from './client';
import { readJSON } from '../store';

/** 一个只有 student_store 一张表的假 Supabase：按 eq 条件过滤，写入时像数据库触发器一样发新 revision。 */
function fakeStore(initial: { key: string; data: unknown; revision: number }[]) {
  const rows = initial.map((r) => ({ account_id: 'acc', ...r }));
  let seq = Math.max(0, ...rows.map((r) => r.revision));
  function query(op: 'select' | 'insert' | 'update' | 'delete', payload?: Record<string, unknown>) {
    const filters: [string, unknown][] = [];
    const run = () => {
      const match = (r: Record<string, unknown>) => filters.every(([c, v]) => r[c] === v);
      if (op === 'insert') {
        if (rows.some((r) => r.account_id === payload!.account_id && r.key === payload!.key)) {
          return { data: null, error: { code: '23505', message: 'duplicate key' } };
        }
        const row = { ...(payload as { account_id: string; key: string; data: unknown }), revision: ++seq };
        rows.push(row);
        return { data: { revision: row.revision }, error: null };
      }
      const hit = rows.filter(match);
      if (op === 'select') return { data: hit.map((r) => ({ key: r.key, data: r.data, revision: r.revision })), error: null };
      if (op === 'update') for (const r of hit) Object.assign(r, payload, { revision: ++seq });
      if (op === 'delete') for (const r of hit) rows.splice(rows.indexOf(r), 1);
      return { data: hit.map((r) => ({ revision: r.revision })), error: null };
    };
    const builder = {
      eq(col: string, val: unknown) { filters.push([col, val]); return builder; },
      select() { return builder; },
      single() { return Promise.resolve(run()); },
      then(resolve: (v: unknown) => void) { resolve(run()); },
    };
    return builder;
  }
  const sb = {
    from: () => ({
      select: () => query('select'),
      insert: (p: Record<string, unknown>) => query('insert', p),
      update: (p: Record<string, unknown>) => query('update', p),
      delete: () => query('delete'),
    }),
  } as unknown as SupabaseClient;
  return { sb, rows };
}

describe('upload only writes over the revision it expects (review: two devices writing at once)', () => {
  it('updates when the cloud is still at the expected revision and returns the new revision', async () => {
    const { sb, rows } = fakeStore([{ key: 'journal', data: [1], revision: 5 }]);
    expect(await upload(sb, 'acc', 'journal', [1, 2], 5)).toEqual({ ok: true, revision: 6 });
    expect(rows[0].data).toEqual([1, 2]);
  });
  it('does not overwrite when another device wrote in between (A read 5, B wrote 6, A uploads)', async () => {
    const { sb, rows } = fakeStore([{ key: 'journal', data: ['B'], revision: 6 }]);
    expect(await upload(sb, 'acc', 'journal', ['A'], 5)).toEqual({ ok: false });
    expect(rows[0].data).toEqual(['B']);
  });
  it('a first upload does not overwrite a row another device just created', async () => {
    const { sb, rows } = fakeStore([{ key: 'profile', data: { id: 'B' }, revision: 3 }]);
    expect(await upload(sb, 'acc', 'profile', { id: 'A' }, null)).toEqual({ ok: false });
    expect(rows[0].data).toEqual({ id: 'B' });
    const empty = fakeStore([]);
    expect(await upload(empty.sb, 'acc', 'profile', { id: 'A' }, null)).toEqual({ ok: true, revision: 1 });
  });
  it('a deletion only removes the expected revision', async () => {
    const stale = fakeStore([{ key: 'materials', data: [1, 2], revision: 8 }]);
    expect(await upload(stale.sb, 'acc', 'materials', [], 7)).toEqual({ ok: false });
    expect(stale.rows).toHaveLength(1);
    const fresh = fakeStore([{ key: 'materials', data: [1], revision: 7 }]);
    expect(await upload(fresh.sb, 'acc', 'materials', null, 7)).toEqual({ ok: true, revision: null });
    expect(fresh.rows).toHaveLength(0);
    expect(await upload(fakeStore([]).sb, 'acc', 'materials', [], null)).toEqual({ ok: true, revision: null });
  });
});

describe('a key this browser only downloaded is not treated as edited here (found by the real-database L2 test)', () => {
  class MemoryStorage {
    private map = new Map<string, string>();
    getItem(k: string) { return this.map.get(k) ?? null; }
    setItem(k: string, v: string) { this.map.set(k, String(v)); }
    removeItem(k: string) { this.map.delete(k); }
  }
  const g = globalThis as unknown as { window?: { localStorage: unknown } };
  const later = () => new Promise((r) => setTimeout(r, 15));

  it('a later change or deletion on the other device is downloaded, not reported as a conflict', async () => {
    g.window = { localStorage: new MemoryStorage() };
    try {
      const { sb, rows } = fakeStore([{ key: 'journal', data: [1], revision: 5 }]);
      bindAccount('acc', 'replace');
      await syncAll(sb, 'acc', false); // downloads the journal; this browser never edits it
      expect(readJSON('journal', null)).toEqual([1]);
      await later();
      // The other device changes it (new revision)...
      Object.assign(rows[0], { data: [1, 2], revision: 6 });
      const changed = await syncAll(sb, 'acc', false);
      expect(changed.conflicts).toEqual([]);
      expect(readJSON('journal', null)).toEqual([1, 2]);
      await later();
      // ...and then deletes it.
      rows.splice(0, 1);
      const deleted = await syncAll(sb, 'acc', false);
      expect(deleted.conflicts).toEqual([]);
      expect(readJSON('journal', null)).toBeNull();
    } finally {
      delete g.window;
    }
  });
});
