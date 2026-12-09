/**
 * app/connect/layout.tsx + app/connect/ConnectFrame.tsx（node 环境，renderToStaticMarkup；usePathname 换成测试选的路径）：
 *
 * - 本地演示的路径（/connect、/connect/create、/connect/talent，以及拿不到路径时）：演示模式和正式模式下都和
 *   C5 第 2 部分之前的 layout（下面逐字抄的 previousLayout，来自 fbff215）渲染出逐字节相同的 HTML。
 * - /connect/cloud 及其下面：两种模式下都只有页面本身——没有本地演示的提示、没有演示导航、layout 也不加
 *   「不可用」；开关关着时由云端页面自己显示 ConnectUnavailable（只出现一次）。
 * - /connect/cloudy 这类只是前缀相同的路径按演示路径处理。
 * - 路径按段比较（审核 A 的 S1）：结尾的 /、连着的 //、百分号编码的字母都不改变结果；编码的 /（%2F）不算分段。
 */
import { createElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { T } from '@/components/rpg/translation';
import { isDemoMode } from '@/lib/data';

const nav = vi.hoisted(() => ({ path: null as string | null }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.path }));

const { default: ConnectLayout } = await import('../layout');
const { ConnectNav } = await import('../ConnectNav');
const { ConnectUnavailable } = await import('../unavailable');
const { isCloudPath } = await import('../ConnectFrame');

afterEach(() => {
  nav.path = null;
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** app/connect/layout.tsx 在 C5 第 2 部分之前的样子（fbff215），逐字抄成 createElement。 */
function previousLayout(children: ReactNode): ReactElement {
  if (!isDemoMode()) return createElement(ConnectUnavailable);
  return createElement(
    'div',
    { className: 'space-y-6' },
    createElement(
      'div',
      { role: 'note', className: 'rounded border-2 border-amber-600 bg-amber-50 p-3 text-amber-950' },
      createElement('p', { className: 'font-semibold' }, createElement(T, { id: 'connect.layout.demo_notice' })),
    ),
    createElement(ConnectNav),
    children,
  );
}

const CHILD = createElement('p', { className: 'page' }, 'the page');
const render = (node: ReactElement) => renderToStaticMarkup(node);
const DEMO_NOTICE = 'Local demo. There are no real publishers here and no one is contacted.';
const UNAVAILABLE = 'Connect is not available yet';
const MODES = [
  { name: 'demo mode', env: '1' },
  { name: 'demo mode (variable not set)', env: undefined },
  { name: 'production mode', env: '0' },
  { name: 'production mode (false)', env: 'false' },
];
const DEMO_PATHS = [
  '/connect',
  '/connect/create',
  '/connect/talent',
  '/connect/cloudy',
  '/connect/cloud-notes',
  // S1: trailing slashes and encoded slashes do not turn a demo path into a cloud path.
  '/connect/',
  '/connect/create/',
  '/connect/cloudy/',
  '/connect/cloud%2Fquests',
  null,
];
const CLOUD_PATHS = [
  '/connect/cloud',
  '/connect/cloud/',
  '/connect/cloud/quests',
  '/connect/cloud/publisher',
  '/connect/cloud/review',
  // S1: the path is compared by segments, after removing empty segments and decoding each one.
  '/connect/cloud//',
  '/connect/cloud/quests/',
  '/connect//cloud',
  '/connect/%63loud/sharing',
];

describe('isCloudPath', () => {
  it('is /connect/cloud and below only, compared by segments', () => {
    for (const p of CLOUD_PATHS) expect(isCloudPath(p), p).toBe(true);
    for (const p of [
      ...DEMO_PATHS,
      '/',
      '',
      '/quests',
      '/connect/clouds/x',
      '/x/connect/cloud',
      'connect/cloud',
      '/Connect/Cloud',
      '/connect/%E0%A4%A/cloud',
      undefined,
    ]) {
      expect(isCloudPath(p), String(p)).toBe(false);
    }
  });
});

for (const mode of MODES) {
  describe(mode.name, () => {
    for (const path of DEMO_PATHS) {
      it(`${String(path)}: keeps the demo boundary or shows the production gate`, () => {
        vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', mode.env);
        nav.path = path;
        const now = render(createElement(ConnectLayout, null, CHILD));
        if (isDemoMode() && path === '/connect') {
          expect(now).not.toContain('aria-label="Connect pages"');
          expect(now).toContain(DEMO_NOTICE);
          expect(now.indexOf('the page')).toBeLessThan(now.indexOf(DEMO_NOTICE));
        } else {
          expect(now).toBe(render(previousLayout(CHILD)));
        }
        if (isDemoMode()) {
          expect(now).toContain(DEMO_NOTICE);
          expect(now).toContain('the page');
          expect(now).not.toContain(UNAVAILABLE);
        } else {
          expect(now).toBe(render(createElement(ConnectUnavailable)));
          expect(now).not.toContain('the page');
          expect(now).not.toContain(DEMO_NOTICE);
        }
      });
    }

    for (const path of CLOUD_PATHS) {
      it(`${path}: only the page itself (no demo notice, no demo nav, no extra "not available")`, () => {
        vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', mode.env);
        nav.path = path;
        const html = render(createElement(ConnectLayout, null, CHILD));
        expect(html).toBe('<p class="page">the page</p>');
      });
    }
  });
}

describe('the real cloud hub page under the layout, with the gate closed (default)', () => {
  async function hubUnderLayout(demoEnv: string): Promise<string> {
    vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', demoEnv);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    vi.stubEnv('NEXT_PUBLIC_CONNECT_CLOUD', undefined);
    vi.resetModules();
    const layout = (await import('../layout')).default;
    const page = (await import('./page')).default;
    nav.path = '/connect/cloud';
    return render(createElement(layout, null, page()));
  }

  for (const demoEnv of ['1', '0']) {
    it(`NEXT_PUBLIC_DEMO_MODE=${demoEnv}: exactly what production shows for Connect today, once`, async () => {
      const html = await hubUnderLayout(demoEnv);
      const { ConnectUnavailable: Unavailable } = await import('../unavailable');
      expect(html).toBe(render(createElement(Unavailable)));
      expect(html.split(UNAVAILABLE)).toHaveLength(2);
      expect(html).not.toContain(DEMO_NOTICE);
      expect(html).not.toContain('Connect pages');
    });
  }
});
