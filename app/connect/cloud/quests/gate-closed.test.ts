/**
 * 两个学生页面（/connect/cloud/quests 与 /connect/cloud/sharing）在开关关着（默认）时：元数据和页面都是 ConnectUnavailable，
 * 不调用 getSupabase、lib/connect/cloud/client 的任何函数，也不读这台设备上的档案（lib/store 的 loadProfile）。
 * 做法同 ../gate-closed.test.ts：React 的 useEffect 换成「记下来」，渲染完在一个假的 window 里手动运行 effect 和计时器。
 * 对照：开关开着时，容器在挂载之后只去确认登录状态；身份还没准备好时，不读任务、设置、邀请，也不读档案。
 */
import { createElement, type EffectCallback, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const spy = vi.hoisted(() => {
  const effects: EffectCallback[] = [];
  const timers: (() => void)[] = [];
  return { effects, timers, calls: [] as string[] };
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
  const record = (name: string) => () => {
    spy.calls.push(name);
    return new Promise(() => {});
  };
  const names = [
    'fetchIdentity',
    'fetchPublishedQuests',
    'fetchMyReports',
    'fetchDailyCounts',
    'fileReport',
    'fetchVocabulary',
    'fetchMyTalentSettings',
    'fetchMyTalentCard',
    'saveTalentSettings',
    'stopSharing',
    'deleteTalentSettings',
    'fetchMyInvitations',
    'respondInvitation',
    'fetchMyBlocks',
    'unblockPublisher',
  ];
  return Object.fromEntries(names.map((n) => [n, record(n)]));
});

vi.mock('@/lib/store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/store')>();
  return {
    ...actual,
    loadProfile: () => {
      spy.calls.push('loadProfile');
      return null;
    },
  };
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

const ROUTES = {
  quests: { page: () => import('./page'), container: async () => (await import('./quests-page')).default, title: 'Posted quests · Opportunity Compass' },
  sharing: {
    page: () => import('../sharing/page'),
    container: async () => (await import('../sharing/sharing-page')).default,
    title: 'What you share · Opportunity Compass',
  },
} as const;

async function load(route: keyof typeof ROUTES, env: Env) {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', env.configured ? 'https://example.supabase.co' : '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', env.configured ? 'public-anon-key' : '');
  vi.stubEnv('NEXT_PUBLIC_CONNECT_CLOUD', env.flag);
  vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', env.demo);
  vi.resetModules();
  const page = await ROUTES[route].page();
  const container = await ROUTES[route].container();
  const { CONNECT_UNAVAILABLE_METADATA, ConnectUnavailable } = await import('../../unavailable');
  return { page, container, CONNECT_UNAVAILABLE_METADATA, unavailable: renderToStaticMarkup(createElement(ConnectUnavailable) as ReactElement) };
}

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
];

for (const route of Object.keys(ROUTES) as (keyof typeof ROUTES)[]) {
  describe(`gate closed: /connect/cloud/${route} makes no Supabase request and reads no profile`, () => {
    for (const [name, env] of CLOSED_ENVS) {
      it(name, async () => {
        const { page, container, CONNECT_UNAVAILABLE_METADATA, unavailable } = await load(route, env);
        expect(page.metadata).toBe(CONNECT_UNAVAILABLE_METADATA);
        const html = renderToStaticMarkup(page.default() as ReactElement);
        expect(html).toBe(unavailable);
        expect(spy.effects).toHaveLength(0);

        // Even if the container were rendered, it shows the same and its effects do nothing.
        expect(renderToStaticMarkup(createElement(container))).toBe(unavailable);
        const ran = await mountEffects();
        expect(ran.effects).toBeGreaterThan(2);
        expect(ran.timers).toBe(0);
        expect(spy.calls).toEqual([]);
      });
    }
  });

  describe(`control: gate open, /connect/cloud/${route}`, () => {
    it('the page renders the container; after mount only the session is checked until the identity is ready', async () => {
      const { page, container, CONNECT_UNAVAILABLE_METADATA, unavailable } = await load(route, { configured: true, flag: '1', demo: '0' });
      expect(page.metadata).not.toBe(CONNECT_UNAVAILABLE_METADATA);
      expect(page.metadata.title).toBe(ROUTES[route].title);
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
      expect(spy.calls.filter((c) => c.startsWith('fetch') || c === 'loadProfile' || c === 'from' || c === 'rpc')).toEqual([]);
    });
  });
}
