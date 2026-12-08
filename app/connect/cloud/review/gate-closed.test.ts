/**
 * 审核页面（/connect/cloud/review）在开关关着（默认）时：元数据和页面都是 ConnectUnavailable，不调用 getSupabase、
 * lib/connect/cloud/client 的任何函数，也不设计时器。做法同 ../quests/gate-closed.test.ts：React 的 useEffect 换成
 * 「记下来」，渲染完在一个假的 window 里手动运行 effect 和计时器。
 * 对照：
 * - 开关开着、身份还没准备好：挂载之后只去确认登录状态，不读任何审核数据。
 * - 开关开着、身份准备好（../use-identity 换成固定的身份）：审核人在挂载之后（计时器里）才读，读五样；
 *   不是审核人的账号什么都不读（这个页面它用不了）。
 */
import { createElement, type EffectCallback, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IdentityState } from '../use-identity';

const spy = vi.hoisted(() => {
  const effects: EffectCallback[] = [];
  const timers: (() => void)[] = [];
  return { effects, timers, calls: [] as string[], identity: null as IdentityState | null };
});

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

vi.mock('@/lib/connect/cloud/client', () => {
  const record = (name: string) => (_sb: unknown, arg?: unknown) => {
    spy.calls.push(typeof arg === 'string' ? `${name}:${arg}` : name);
    return new Promise(() => {});
  };
  const names = [
    'fetchIdentity',
    'fetchPublishersForReview',
    'reviewPublisher',
    'fetchQuestsForReview',
    'reviewQuest',
    'fetchOpenReports',
    'fetchReportSnapshot',
    'handleReport',
    'fetchReviewLog',
    'fetchLockedHandles',
    'unlockTalent',
    'fetchTalentCards',
  ];
  return Object.fromEntries(names.map((n) => [n, record(n)]));
});

// With spy.identity set, the container gets that identity; otherwise the real hook runs.
vi.mock('../use-identity', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../use-identity')>();
  return {
    ...actual,
    useIdentity: () => (spy.identity === null ? actual.useIdentity() : { identity: spy.identity, retry: () => {}, refresh: () => {} }),
  };
});

afterEach(() => {
  spy.effects.length = 0;
  spy.timers.length = 0;
  spy.calls.length = 0;
  spy.identity = null;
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
  const container = (await import('./review-page')).default;
  const { CONNECT_UNAVAILABLE_METADATA, ConnectUnavailable } = await import('../../unavailable');
  return { page, container, CONNECT_UNAVAILABLE_METADATA, unavailable: renderToStaticMarkup(createElement(ConnectUnavailable) as ReactElement) };
}

async function mountEffects(): Promise<{ effects: number; timers: number; callsBeforeTimers: string[] }> {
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
  const callsBeforeTimers = [...spy.calls];
  const timers = spy.timers.splice(0);
  for (const timer of timers) timer();
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { effects: effects.length, timers: timers.length, callsBeforeTimers };
}

const OPEN: Env = { configured: true, flag: '1', demo: '0' };
const CLOSED_ENVS: [string, Env][] = [
  ['nothing set (the default)', { configured: false, flag: undefined, demo: undefined }],
  ['cloud configured, flag not set', { configured: true, flag: undefined, demo: undefined }],
  ['cloud configured, flag "true"', { configured: true, flag: 'true', demo: '1' }],
  ['flag "1", cloud not configured', { configured: false, flag: '1', demo: '1' }],
  ['production mode, cloud configured, flag not set', { configured: true, flag: undefined, demo: '0' }],
];

describe('gate closed: /connect/cloud/review makes no Supabase request and sets no timer', () => {
  for (const [name, env] of CLOSED_ENVS) {
    it(name, async () => {
      const { page, container, CONNECT_UNAVAILABLE_METADATA, unavailable } = await load(env);
      expect(page.metadata).toBe(CONNECT_UNAVAILABLE_METADATA);
      const html = renderToStaticMarkup(page.default() as ReactElement);
      expect(html).toBe(unavailable);
      expect(spy.effects).toHaveLength(0);

      // Even if the container were rendered, it shows the same and its effects do nothing.
      expect(renderToStaticMarkup(createElement(container))).toBe(unavailable);
      const ran = await mountEffects();
      // useIdentity's two effects and the five reads of the page.
      expect(ran.effects).toBe(7);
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

describe('control: gate open, /connect/cloud/review', () => {
  it('the page renders the container; after mount only the session is checked until the identity is ready', async () => {
    const { page, container, CONNECT_UNAVAILABLE_METADATA, unavailable } = await load(OPEN);
    expect(page.metadata).not.toBe(CONNECT_UNAVAILABLE_METADATA);
    expect(page.metadata.title).toBe('Review · Opportunity Compass');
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
    expect(spy.calls.filter((c) => /^(fetch|review|handle|unlock)/.test(c) || c === 'from' || c === 'rpc')).toEqual([]);
  });

  it('a reviewer: the five reads start only after mount, inside the timers', async () => {
    const { REVIEWER } = await import('../fixtures');
    spy.identity = { kind: 'ready', identity: REVIEWER };
    const { container } = await load(OPEN);
    await loadClientLikeUseIdentity();
    const html = renderToStaticMarkup(createElement(container));
    expect(html).toContain('Publishers waiting for an identity check');
    expect(spy.calls).toEqual([]);
    const ran = await mountEffects();
    // Five reads, each in its own timer; no client call before it (the containers take the client already loaded).
    expect(ran.timers).toBe(5);
    expect(ran.callsBeforeTimers).toEqual([]);
    expect(spy.calls.filter((c) => c !== 'getSupabase').sort()).toEqual(
      [
        'fetchPublishersForReview:unverified',
        'fetchPublishersForReview:verified',
        'fetchPublishersForReview:suspended',
        'fetchQuestsForReview:in_review',
        'fetchQuestsForReview:published',
        'fetchOpenReports',
        'fetchLockedHandles',
        'fetchReviewLog',
      ].sort(),
    );
    // Nothing is written, no snapshot or card is read until the reviewer asks for it.
    expect(spy.calls.filter((c) => /^(review|handle|unlock)|Snapshot|TalentCards/.test(c))).toEqual([]);
  });

  it('an account that is not a reviewer: nothing is read', async () => {
    const { PUBLISHER_VERIFIED, REVIEWER_ROLE_ONLY } = await import('../fixtures');
    for (const identity of [PUBLISHER_VERIFIED, REVIEWER_ROLE_ONLY]) {
      spy.identity = { kind: 'ready', identity };
      const { container } = await load(OPEN);
      expect(renderToStaticMarkup(createElement(container))).toContain('Your account cannot use this page.');
      const ran = await mountEffects();
      expect(ran.timers).toBe(0);
      expect(spy.calls).toEqual([]);
    }
  });
});
