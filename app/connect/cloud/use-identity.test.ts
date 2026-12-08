/**
 * ./use-identity 的 hook 本身（用 ./review/container-harness 的小运行时跑真的 hook，没有 DOM）：
 * Supabase 客户端没加载成（./supabase-client 的 loadSupabase 给 null）时不会一直「loading」，而是 error（code 'error'），
 * 「再试一次」重新加载、重新读会话；这次加载成了就走到 ready。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STUDENT_18_PLUS } from './fixtures';
import { identityStateOf, type UseIdentity } from './use-identity';

const h = vi.hoisted(() => ({
  rt: null as unknown as import('./review/container-harness').Runtime,
  /** What each loadSupabase() call gives, in order (the last one repeats). */
  loads: [] as unknown[],
  loadCalls: 0,
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  const { makeHooks } = await import('./review/container-harness');
  return { ...actual, ...makeHooks(() => h.rt) };
});
vi.mock('@/lib/connect/cloud/gate', () => ({ connectCloudOpen: () => true }));
vi.mock('./supabase-client', () => ({
  loadSupabase: async () => h.loads[Math.min(h.loadCalls++, h.loads.length - 1)],
  getSupabase: () => null,
}));
vi.mock('@/lib/connect/cloud/client', async () => {
  const { STUDENT_18_PLUS: me } = await import('./fixtures');
  return { fetchIdentity: async () => ({ ok: true, value: me }) };
});

const { useIdentity } = await import('./use-identity');
const { newRuntime, runEffects, settle } = await import('./review/container-harness');

const SESSION = { data: { session: { user: { id: STUDENT_18_PLUS.accountId } } } };
const client = {
  auth: {
    getSession: async () => SESSION,
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  },
};

/** A component that only calls the hook (the harness runs it like a render). */
const HookHost = (): UseIdentity => useIdentity();

function render(): UseIdentity {
  h.rt.i = 0;
  const out = HookHost();
  runEffects(h.rt);
  return out;
}
async function settled(): Promise<UseIdentity> {
  for (let k = 0; k < 4; k++) {
    render();
    await settle(h.rt);
  }
  return render();
}

afterEach(() => {
  vi.unstubAllGlobals();
  h.loads = [];
  h.loadCalls = 0;
});

function start() {
  h.rt = newRuntime();
  vi.stubGlobal('window', { setTimeout: (fn: () => void) => h.rt.timers.push(fn), clearTimeout: () => {} });
}

describe('the Supabase client could not be loaded', () => {
  it('is an error with Try again, not "loading" forever; Try again loads again and reaches ready', async () => {
    start();
    h.loads = [null, client];
    expect(render().identity).toEqual({ kind: 'loading' });
    const failed = await settled();
    expect(failed.identity).toEqual({ kind: 'error', code: 'error' });
    expect(h.loadCalls).toBe(1);

    failed.retry();
    expect(render().identity).toEqual({ kind: 'loading' });
    const after = await settled();
    expect(h.loadCalls).toBeGreaterThan(1);
    expect(after.identity).toEqual({ kind: 'ready', identity: STUDENT_18_PLUS });
  });

  it('control: when it loads the first time, the identity is ready', async () => {
    start();
    h.loads = [client];
    expect((await settled()).identity).toEqual({ kind: 'ready', identity: STUDENT_18_PLUS });
  });

  it('identityStateOf: a failed client is an error only while the gate is open', () => {
    expect(identityStateOf(true, undefined, null, true)).toEqual({ kind: 'error', code: 'error' });
    expect(identityStateOf(false, undefined, null, true)).toEqual({ kind: 'closed' });
    expect(identityStateOf(true, undefined, null)).toEqual({ kind: 'loading' });
  });
});
