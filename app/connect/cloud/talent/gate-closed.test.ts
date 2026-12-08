/**
 * /connect/cloud/talent：开关关着（默认）时不发任何 Supabase 请求——getSupabase 和 lib/connect/cloud/client 的函数一次都不调用，
 * 页面和元数据都是「还没开放」（ConnectUnavailable / CONNECT_UNAVAILABLE_METADATA），也不排任何计时器。
 *
 * 做法同 ../gate-closed.test.ts：把 React 的 useEffect 换成「记下来」，渲染完再在一个假的 window（只有 setTimeout /
 * clearTimeout，计时器也记下来）里手动运行这些 effect 和计时器。开关用真的 lib/connect/cloud/gate（stubEnv + resetModules）。
 * 对照：开关开着时同一套做法会调用 getSupabase 和读会话；有效的发布者，页面的数据在挂载之后的计时器里才读。
 */
import { createElement, type EffectCallback, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PUBLISHER_UNVERIFIED, PUBLISHER_VERIFIED } from '../fixtures';

const spy = vi.hoisted(() => ({
  effects: [] as EffectCallback[],
  timers: [] as (() => void)[],
  calls: [] as string[],
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, useEffect: (effect: EffectCallback) => void spy.effects.push(effect) };
});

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
        return Promise.resolve({ data: { session: null } });
      },
      onAuthStateChange: () => {
        spy.calls.push('auth.onAuthStateChange');
        return { data: { subscription: { unsubscribe: () => {} } } };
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

// Every client function the containers import: each call is recorded and never settles.
vi.mock('@/lib/connect/cloud/client', () => {
  const record = (name: string) => () => {
    spy.calls.push(name);
    return new Promise(() => {});
  };
  const names = [
    'fetchIdentity',
    'fetchTalentCards',
    'fetchSentInvitations',
    'fetchMyQuests',
    'fetchMyReports',
    'fetchLimits',
    'fetchDailyCounts',
    'sendInvitation',
    'withdrawInvitation',
    'fileReport',
  ];
  return Object.fromEntries(names.map((name) => [name, record(name)]));
});

afterEach(() => {
  spy.effects.length = 0;
  spy.timers.length = 0;
  spy.calls.length = 0;
  vi.doUnmock('../use-identity');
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
  const container = (await import('./talent-page')).default;
  const { CONNECT_UNAVAILABLE_METADATA, ConnectUnavailable } = await import('../../unavailable');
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
const OPEN: Env = { configured: true, flag: '1', demo: '0' };

describe('gate closed: the talent page makes no Supabase request', () => {
  for (const [name, env] of CLOSED_ENVS) {
    it(`${name}: page and metadata say "not available yet"; no timer; nothing is called`, async () => {
      const { page, container, CONNECT_UNAVAILABLE_METADATA, unavailable } = await load(env);
      expect(page.metadata).toBe(CONNECT_UNAVAILABLE_METADATA);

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

/**
 * The identity is ready only after ../use-identity loaded the Supabase client on demand (../supabase-client.loadSupabase);
 * with use-identity replaced by a fixed identity, load it the same way here. The containers then read that loaded client.
 */
async function loadClientLikeUseIdentity() {
  await (await import('../supabase-client')).loadSupabase();
  expect(spy.calls).toEqual(['getSupabase']);
  spy.calls.length = 0;
}

describe('control: gate open', () => {
  it('the page renders the container, which checks the session after mount and reads no page data before the identity is ready', async () => {
    const { page, container, CONNECT_UNAVAILABLE_METADATA, unavailable } = await load(OPEN);
    expect(page.metadata).not.toBe(CONNECT_UNAVAILABLE_METADATA);
    expect(page.metadata.title).toBe('Talent cards · Connect · Opportunity Compass');
    const element = page.default() as ReactElement;
    expect(element.type).toBe(container);
    const html = renderToStaticMarkup(element);
    expect(html).not.toBe(unavailable);
    expect(html).toContain('Checking whether you are signed in…');
    expect(spy.calls).toEqual([]);

    const ran = await mountEffects();
    expect(ran.timers).toBeGreaterThan(0);
    expect(spy.calls).toContain('auth.getSession');
    expect(spy.calls.filter((c) => /^fetch|Invitation|Report/.test(c))).toEqual([]);
  });

  it('an active publisher: the cards, sent invitations, own quests, own reports, limits and counts are read after mount, in one timer', async () => {
    vi.doMock('../use-identity', () => ({
      useIdentity: () => ({ identity: { kind: 'ready', identity: PUBLISHER_VERIFIED }, retry: () => {} }),
    }));
    const { container } = await load(OPEN);
    await loadClientLikeUseIdentity();
    const html = renderToStaticMarkup(createElement(container));
    expect(html).toContain('Loading talent cards…');
    expect(spy.calls).toEqual([]);
    const ran = await mountEffects();
    expect(ran.timers).toBe(1);
    expect(spy.calls).toEqual([
      'fetchTalentCards',
      'fetchSentInvitations',
      'fetchMyQuests',
      'fetchMyReports',
      'fetchLimits',
      'fetchDailyCounts',
    ]);
  });

  it('a publisher who is not verified: the page is not for them, and nothing is read', async () => {
    vi.doMock('../use-identity', () => ({
      useIdentity: () => ({ identity: { kind: 'ready', identity: PUBLISHER_UNVERIFIED }, retry: () => {} }),
    }));
    const { container } = await load(OPEN);
    expect(renderToStaticMarkup(createElement(container))).toContain('Your account cannot use this page.');
    const ran = await mountEffects();
    expect(ran.timers).toBe(0);
    expect(spy.calls).toEqual([]);
  });
});
