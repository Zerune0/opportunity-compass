/**
 * 开关关着（默认）时不发任何 Supabase 请求：getSupabase 和 lib/connect/cloud/client 的函数一次都不调用。
 *
 * node 环境没有 DOM，renderToStaticMarkup 不运行 effect。所以这里把 React 的 useEffect 换成「记下来」，渲染完再在一个
 * 假的 window（只有 setTimeout / clearTimeout，计时器也记下来）里手动运行这些 effect 和计时器——容器挂载之后在浏览器里
 * 会做的事都在这里做一遍。开关用真的 lib/connect/cloud/gate（环境变量 stubEnv + resetModules）。
 * 对照：开关开着时同一套做法确实会调用 getSupabase、getSession 和 onAuthStateChange（说明这个测试真的会发现调用）。
 */
import { createElement, type EffectCallback, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const spy = vi.hoisted(() => {
  const effects: EffectCallback[] = [];
  const timers: (() => void)[] = [];
  const getSession = (): Promise<unknown> => Promise.resolve({ data: { session: null } });
  const onAuthStateChange = () => ({ data: { subscription: { unsubscribe: () => {} } } });
  return {
    effects,
    timers,
    sb: { auth: { getSession, onAuthStateChange } },
    calls: [] as string[],
  };
});

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, useEffect: (effect: EffectCallback) => void spy.effects.push(effect) };
});

// cloudConfigured: the same rule as lib/auth/supabase, read when called (the real module reads the variables once when it
// is first loaded, and importOriginal keeps that first copy across resetModules).
// The gate reads cloudConfigured from lib/auth/cloud-config: the same rule, read when called (the real module reads the
// variables once when it is first loaded).
vi.mock('@/lib/auth/cloud-config', () => {
  const set = (v: string | undefined) => typeof v === 'string' && v !== '';
  return { cloudConfigured: () => set(process.env.NEXT_PUBLIC_SUPABASE_URL) && set(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) };
});

vi.mock('@/lib/auth/supabase', () => {
  const sb = {
    auth: {
      getSession: () => {
        spy.calls.push('auth.getSession');
        return spy.sb.auth.getSession();
      },
      onAuthStateChange: () => {
        spy.calls.push('auth.onAuthStateChange');
        return spy.sb.auth.onAuthStateChange();
      },
    },
    from: () => {
      spy.calls.push('from');
      throw new Error('no table reads in this test');
    },
    rpc: () => {
      spy.calls.push('rpc');
      throw new Error('no rpc in this test');
    },
  };
  const set = (v: string | undefined) => typeof v === 'string' && v !== '';
  return {
    cloudConfigured: () => set(process.env.NEXT_PUBLIC_SUPABASE_URL) && set(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    getSupabase: () => {
      spy.calls.push('getSupabase');
      return sb;
    },
  };
});

vi.mock('@/lib/connect/cloud/client', () => {
  const record = (name: string) => () => {
    spy.calls.push(name);
    return new Promise(() => {});
  };
  return { fetchIdentity: record('fetchIdentity') };
});

afterEach(() => {
  spy.effects.length = 0;
  spy.timers.length = 0;
  spy.calls.length = 0;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

interface Env {
  configured: boolean;
  flag: string | undefined;
  demo: string | undefined;
}

async function load(env: Env) {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', env.configured ? 'https://example.supabase.co' : '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', env.configured ? 'public-anon-key' : '');
  vi.stubEnv('NEXT_PUBLIC_CONNECT_CLOUD', env.flag);
  vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', env.demo);
  vi.resetModules();
  const page = await import('./page');
  const container = (await import('./hub-page')).default;
  const { CONNECT_UNAVAILABLE_METADATA, ConnectUnavailable } = await import('../unavailable');
  return {
    page,
    container,
    CONNECT_UNAVAILABLE_METADATA,
    unavailable: renderToStaticMarkup(createElement(ConnectUnavailable) as ReactElement),
  };
}

/** 运行渲染时记下的 effect（像挂载之后一样），再运行它们排的计时器；返回 effect 和计时器的个数。 */
async function mountEffects(): Promise<{ effects: number; timers: number }> {
  vi.stubGlobal('window', {
    setTimeout: (fn: () => void) => spy.timers.push(fn),
    clearTimeout: () => {},
    // ../step-flow listens for Back / Forward and reads the hash after mount (no timer, no request).
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { hash: '' },
  });
  const effects = spy.effects.splice(0);
  for (const effect of effects) effect();
  const timers = spy.timers.splice(0);
  for (const timer of timers) timer();
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { effects: effects.length, timers: timers.length };
}

const CLOSED_ENVS: [string, Env][] = [
  ['nothing set (the default)', { configured: false, flag: undefined, demo: undefined }],
  ['cloud configured, flag not set', { configured: true, flag: undefined, demo: undefined }],
  ['cloud configured, flag "true"', { configured: true, flag: 'true', demo: '1' }],
  ['flag "1", cloud not configured', { configured: false, flag: '1', demo: '1' }],
  ['production mode, cloud configured, flag not set', { configured: true, flag: undefined, demo: '0' }],
  ['production mode, flag "1", cloud not configured', { configured: false, flag: '1', demo: '0' }],
];

describe('gate closed: the hub makes no Supabase request', () => {
  for (const [name, env] of CLOSED_ENVS) {
    it(`${name}: page and metadata say "not available yet"; nothing is called`, async () => {
      const { page, container, CONNECT_UNAVAILABLE_METADATA, unavailable } = await load(env);
      expect(page.metadata).toBe(CONNECT_UNAVAILABLE_METADATA);

      // The server page renders ConnectUnavailable and never the client container (no hooks, no effects).
      const html = renderToStaticMarkup(page.default() as ReactElement);
      expect(html).toBe(unavailable);
      expect(spy.effects).toHaveLength(0);

      // Even if the container were rendered, it shows the same and its effects do nothing.
      expect(renderToStaticMarkup(createElement(container))).toBe(unavailable);
      const ran = await mountEffects();
      expect(ran.effects).toBeGreaterThan(0);
      expect(ran.timers).toBe(0);
      expect(spy.calls).toEqual([]);
    });
  }
});

describe('control: gate open', () => {
  it('the page renders the container, which checks the session after mount (and only then)', async () => {
    const { page, container, CONNECT_UNAVAILABLE_METADATA, unavailable } = await load({ configured: true, flag: '1', demo: '0' });
    expect(page.metadata).not.toBe(CONNECT_UNAVAILABLE_METADATA);
    expect(page.metadata.title).toBe('Connect · Opportunity Compass');
    expect(String(page.metadata.description)).toMatch(/not officially verified by Opportunity Compass/);

    const element = page.default() as ReactElement;
    expect(element.type).toBe(container);
    const html = renderToStaticMarkup(element);
    expect(html).not.toBe(unavailable);
    expect(html).toContain('Checking whether you are signed in…');
    expect(spy.calls).toEqual([]);

    const ran = await mountEffects();
    expect(ran.timers).toBeGreaterThan(0);
    expect(spy.calls).toContain('getSupabase');
    expect(spy.calls).toContain('auth.getSession');
    expect(spy.calls).toContain('auth.onAuthStateChange');
    // No table read, no rpc and no identity read before the session is known.
    expect(spy.calls).not.toContain('from');
    expect(spy.calls).not.toContain('rpc');
    expect(spy.calls).not.toContain('fetchIdentity');
  });
});
