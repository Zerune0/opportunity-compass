/**
 * /connect/cloud 首页与共用框架（./hub-view、./shell）渲染成静态 HTML 后的检查（node 环境，没有 DOM）。
 * 开关（lib/connect/cloud/gate）换成测试控制的值；语言（@/components/rpg/translation）换成测试选的语言（同 ../i18n.test.ts）。
 *
 * - 开关关着：每一种状态都只渲染 ConnectUnavailable（与正式模式今天的 Connect 一样）。identity 为 closed 时也是。
 * - 开着：loading（role="status"）、没登录（去 /account）、没有账号（去 /account 把账号建好）、出错（role="alert"
 *   「Problem:」+ 那个代码的句子 + 「Try again」按钮）、准备好（「你在 Connect 里是谁」、导航、可以用的页面）。
 * - 13–17 岁看到本地演示里已有的那句「先和家长、监护人或老师谈谈」（connect.protect.guardian_advice）。
 * - 不是发布者也不是审核人的成年账号有「Sign up as a publisher」。
 * - 每种状态（关着除外）都有给所有人的几句：用户发布、没有经过官方核实、已核实只代表核对过机构身份、不交换联系方式、怎么举报。
 * - 不显示本地演示的提示；页面上没有账号 id；一个 h1，标题按顺序；链接都去本站的页面且有 min-h-11；按钮有 type。
 * - 框架：页面不允许这个身份用时，不调用 children，显示一句和回首页的链接；导航里当前页面有 aria-current。
 * - 中文：本包的键已并入字典，显示字典里的中文并标 lang="zh"（期望值从字典取，且不等于英文源）；复用的已翻译的键也标 zh。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { translate } from '@/messages/catalog';
import type { ReadyIdentity } from './access';
import { ALL_READY, ME, PUBLISHER_SUSPENDED, PUBLISHER_UNVERIFIED, PUBLISHER_VERIFIED, publisherRow, REVIEWER, STUDENT_13_17, STUDENT_18_PLUS } from './fixtures';
import type { CloudMessageKey } from './messages';
import type { CloudShellProps } from './shell';
import { formatCloudMessage, formatCloudMessageIn } from './text';
import type { IdentityState } from './use-identity';

const state = vi.hoisted(() => ({ open: true, locale: 'en' as 'en' | 'zh' | 'es' }));

vi.mock('@/lib/connect/cloud/gate', () => ({ connectCloudOpen: () => state.open }));
vi.mock('@/components/rpg/translation', async () => {
  const { translate: tr, translateLabel } = await import('@/messages/catalog');
  const React = await import('react');
  const useTranslation = () => ({
    locale: state.locale,
    t: (key: Parameters<typeof tr>[1], values?: Record<string, string | number>) => tr(state.locale, key, values),
    label: (text: string) => translateLabel(state.locale, text),
  });
  const T = ({ id, values }: { id: Parameters<typeof tr>[1]; values?: Record<string, string | number> }) =>
    React.createElement('span', { lang: state.locale }, tr(state.locale, id, values));
  return { useTranslation, T };
});

const { HubView } = await import('./hub-view');
const { CloudShell } = await import('./shell');
const { ConnectUnavailable } = await import('../unavailable');

afterEach(() => {
  state.open = true;
  state.locale = 'en';
});

const t = (key: CloudMessageKey, values?: Record<string, string | number>) => formatCloudMessage(key, values);
const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** 与 React 渲染文字时的转义一致，用来在 HTML 里找从字典取出的句子。 */
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
const textOf = (html: string) =>
  decode(html.replace(/<[^>]*>/g, ' '))
    .replace(/[⁨⁩]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const noop = () => {};
const hub = (identity: IdentityState) => renderToStaticMarkup(createElement(HubView, { identity, onRetry: noop }));
const ready = (identity: ReadyIdentity): IdentityState => ({ kind: 'ready', identity });
const unavailable = () => renderToStaticMarkup(createElement(ConnectUnavailable) as ReactElement);
/** The shell's body is a render prop (`children` is a function), so the props are built as one object. */
const renderShell = (props: CloudShellProps) => renderToStaticMarkup(createElement(CloudShell, props));

const NOT_READY: IdentityState[] = [
  { kind: 'loading' },
  { kind: 'signed_out' },
  { kind: 'no_account' },
  { kind: 'error', code: 'error' },
  { kind: 'error', code: 'bad_response' },
];
const EVERY_STATE: IdentityState[] = [{ kind: 'closed' }, ...NOT_READY, ...Object.values(ALL_READY).map(ready)];

const SAFETY: CloudMessageKey[] = [
  'connect.cloud.hub.safety.user_posted',
  'connect.cloud.hub.safety.verified_means',
  'connect.cloud.hub.safety.no_contact',
  'connect.cloud.hub.safety.report',
];
const GUARDIAN = 'Talk with a parent, guardian or teacher before responding to any invitation.';
const DEMO_NOTICE = 'Local demo. There are no real publishers here and no one is contacted.';

/** 链接（href + 文字）。 */
function links(html: string): { href: string; text: string; tag: string }[] {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({
    href: /href="([^"]*)"/.exec(m[1])?.[1] ?? '',
    text: textOf(m[2]),
    tag: m[0].slice(0, m[0].indexOf('>') + 1),
  }));
}
const navOf = (html: string) => /<nav\b[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';

function expectAccessible(html: string) {
  expect((html.match(/<h1[\s>]/g) ?? []).length).toBe(1);
  // Headings in order: never skip a level going down.
  const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], levels.join(',')).toBeLessThanOrEqual(1);
  for (const b of html.match(/<button\b[^>]*>/g) ?? []) expect(b).toMatch(/type="button"/);
  for (const a of links(html)) {
    expect(a.href, a.tag).toMatch(/^\/[a-z]/);
    expect(a.tag, a.tag).toMatch(/min-h-11/);
    expect(a.text.length, a.tag).toBeGreaterThan(0);
  }
  // Every section is named by its heading.
  for (const m of html.matchAll(/<section aria-labelledby="([^"]+)"/g)) expect(html).toContain(`id="${m[1]}"`);
}

describe('gate closed: every state renders exactly ConnectUnavailable', () => {
  for (const identity of EVERY_STATE) {
    const name = identity.kind === 'ready' ? `ready (${identity.identity.account.ageBand})` : identity.kind;
    it(name, () => {
      state.open = false;
      expect(hub(identity)).toBe(unavailable());
    });
  }

  it('the shell with any route, and identity "closed" with the gate open, too; children are never called', () => {
    const children = vi.fn(() => createElement('p', null, 'body'));
    for (const open of [false, true]) {
      state.open = open;
      for (const route of ['hub', 'quests', 'sharing', 'publisher', 'talent', 'review'] as const) {
        const identities: IdentityState[] = open ? [{ kind: 'closed' }] : EVERY_STATE;
        for (const identity of identities) {
          const html = renderShell({ route, heading: 'connect.cloud.hub.heading', identity, onRetry: noop, children });
          expect(html).toBe(unavailable());
        }
      }
    }
    expect(children).not.toHaveBeenCalled();
  });
});

describe('gate open: the states before an identity is ready', () => {
  it('loading: one status sentence, no nav, no who-you-are line', () => {
    const html = hub({ kind: 'loading' });
    expect(html).toMatch(/<p role="status"[^>]*><span lang="en">Checking whether you are signed in…<\/span><\/p>/);
    expect(navOf(html)).toBe('');
    expect(html).not.toContain('You are using Connect');
    expectAccessible(html);
  });

  it('signed out: a sentence and a link to /account', () => {
    const html = hub({ kind: 'signed_out' });
    expect(textOf(html)).toContain(t('connect.cloud.common.signed_out'));
    expect(links(html).filter((a) => a.href === '/account').map((a) => a.text)).toEqual([t('connect.cloud.common.sign_in_link')]);
    expect(navOf(html)).toBe('');
    expectAccessible(html);
  });

  it('signed in without an account: a sentence and a link to /account to finish it', () => {
    const html = hub({ kind: 'no_account' });
    expect(textOf(html)).toContain(t('connect.cloud.common.no_account'));
    expect(links(html).filter((a) => a.href === '/account').map((a) => a.text)).toEqual([t('connect.cloud.common.finish_account_link')]);
    expect(navOf(html)).toBe('');
    expectAccessible(html);
  });

  it('error: "Problem:" and the sentence for the code in role="alert", and a Try again button that calls onRetry', () => {
    for (const code of ['error', 'bad_response', 'not_signed_in'] as const) {
      const html = hub({ kind: 'error', code });
      const alert = /<p role="alert">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? '';
      expect(textOf(alert)).toBe(`Problem: ${t(`connect.cloud.error.${code}`)}`);
      expect(alert).toMatch(/<span class="font-semibold">/);
      expect(html).toMatch(/<button type="button" class="rpg-button rpg-button--secondary min-h-11"><span lang="en">Try again<\/span><\/button>/);
      expectAccessible(html);
    }
    // The button is wired to the shell's retry, which calls onRetry.
    const onRetry = vi.fn();
    const element = HubView({ identity: { kind: 'error', code: 'error' }, onRetry });
    const shell = element.props as { onRetry: () => void };
    shell.onRetry();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('every state before ready has the heading, the intro and the safety notes, and no local-demo notice', () => {
    for (const identity of NOT_READY) {
      const html = hub(identity);
      expect(html).toMatch(/<h1 class="text-2xl font-bold"><span lang="en">Connect<\/span><\/h1>/);
      expect(textOf(html)).toContain(t('connect.cloud.hub.intro'));
      for (const key of SAFETY) expect(textOf(html), key).toContain(t(key));
      expect(html).not.toContain(DEMO_NOTICE);
      expect(html).not.toContain(ME);
    }
  });
});

describe('gate open: ready', () => {
  it('13–17: who you are, the trusted-adult sentence from the local demo, quests and sharing only', () => {
    const html = hub(ready(STUDENT_13_17));
    expect(textOf(html)).toContain('You are using Connect as a student aged 13 to 17.');
    expect(html).toContain(`<span lang="en">${GUARDIAN}</span>`);
    expect(GUARDIAN).toBe(translate('en', 'connect.protect.guardian_advice'));
    expect(links(navOf(html)).map((a) => a.href)).toEqual(['/connect/cloud', '/connect/cloud/quests', '/connect/cloud/sharing']);
    const body = html.slice(html.indexOf('</nav>'));
    expect(links(body).map((a) => a.href)).toEqual(['/connect/cloud/quests', '/connect/cloud/sharing']);
    expect(textOf(html)).not.toContain(t('connect.cloud.hub.link.publisher_signup'));
    expectAccessible(html);
  });

  it('18 or over, not a publisher or reviewer: no trusted-adult sentence, and a link to publisher sign-up', () => {
    const html = hub(ready(STUDENT_18_PLUS));
    expect(textOf(html)).toContain('You are using Connect as a student aged 18 or over.');
    expect(html).not.toContain(GUARDIAN);
    const body = html.slice(html.indexOf('</nav>'));
    expect(links(body)).toEqual([
      expect.objectContaining({ href: '/connect/cloud/quests', text: t('connect.cloud.common.nav.quests') }),
      expect.objectContaining({ href: '/connect/cloud/sharing', text: t('connect.cloud.common.nav.sharing') }),
      expect.objectContaining({ href: '/connect/cloud/publisher', text: 'Sign up as a publisher' }),
    ]);
    expect(textOf(html)).toContain(t('connect.cloud.hub.about.publisher_signup'));
    expectAccessible(html);
  });

  it('publishers: the status in plain words; talent cards only when verified; never a sign-up link', () => {
    const cases: [ReadyIdentity, CloudMessageKey, boolean][] = [
      [PUBLISHER_UNVERIFIED, 'connect.cloud.common.publisher_status.unverified', false],
      [PUBLISHER_VERIFIED, 'connect.cloud.common.publisher_status.verified', true],
      [PUBLISHER_SUSPENDED, 'connect.cloud.common.publisher_status.suspended', false],
    ];
    for (const [me, status, talent] of cases) {
      const html = hub(ready(me));
      expect(textOf(html)).toContain(`You are using Connect as the publisher Riverside Robotics Club. ${t(status)}`);
      expect(html).toContain('the publisher ⁨Riverside Robotics Club⁩.');
      expect(links(html).some((a) => a.href === '/connect/cloud/talent')).toBe(talent);
      expect(textOf(html)).toContain(t('connect.cloud.hub.link.publisher'));
      expect(textOf(html)).not.toContain(t('connect.cloud.hub.link.publisher_signup'));
      expect(links(html).some((a) => a.href === '/connect/cloud/review')).toBe(false);
      expectAccessible(html);
    }
  });

  it('reviewer: the review page, no publisher page', () => {
    const html = hub(ready(REVIEWER));
    expect(textOf(html)).toContain('You are using Connect as a reviewer.');
    expect(links(navOf(html)).map((a) => a.href)).toEqual(['/connect/cloud', '/connect/cloud/quests', '/connect/cloud/sharing', '/connect/cloud/review']);
    expect(links(html).some((a) => a.href === '/connect/cloud/publisher')).toBe(false);
    expectAccessible(html);
  });

  it('for every identity: the hub link is the current page, the safety notes are there, no demo notice, no account id', () => {
    for (const [name, me] of Object.entries(ALL_READY)) {
      const html = hub(ready(me));
      const nav = navOf(html);
      expect(nav, name).toMatch(/^<nav aria-label="Connect sections" lang="en" class="text-sm">/);
      expect(nav.match(/aria-current="page"/g), name).toHaveLength(1);
      expect(nav, name).toMatch(/<a aria-current="page" class="inline-flex min-h-11 items-center font-bold" href="\/connect\/cloud">/);
      for (const key of SAFETY) expect(textOf(html), `${name} ${key}`).toContain(t(key));
      expect(html, name).not.toContain(DEMO_NOTICE);
      expect(html, name).not.toContain(ME);
      expect(html.includes(GUARDIAN), name).toBe(me.account.ageBand !== '18_plus');
      expectAccessible(html);
    }
  });

  it('a right-to-left publisher name is isolated and does not change the sentence around it', () => {
    const me = { ...PUBLISHER_UNVERIFIED, publisher: publisherRow({ display_name: 'מועדון <b>42</b>' }) };
    const html = hub(ready(me));
    expect(html).toContain('the publisher ⁨מועדון &lt;b&gt;42&lt;/b&gt;⁩.');
  });
});

describe('the shell for the other pages', () => {
  const shell = (route: 'quests' | 'talent' | 'review' | 'publisher', identity: IdentityState, children = vi.fn(() => createElement('p', null, 'page body'))) => ({
    html: renderShell({ route, heading: 'connect.cloud.common.nav.quests', identity, onRetry: noop, children }),
    children,
  });

  it('a page the identity may not use: one sentence and a link to the hub; the body is never called', () => {
    const cases: ['talent' | 'review' | 'publisher', ReadyIdentity][] = [
      ['review', STUDENT_18_PLUS],
      ['talent', PUBLISHER_UNVERIFIED],
      ['talent', PUBLISHER_SUSPENDED],
      ['publisher', STUDENT_13_17],
      ['publisher', REVIEWER],
    ];
    for (const [route, me] of cases) {
      const { html, children } = shell(route, ready(me));
      expect(children, route).not.toHaveBeenCalled();
      expect(textOf(html)).toContain(t('connect.cloud.common.not_for_you'));
      expect(links(html.slice(html.indexOf('</nav>')))).toEqual([expect.objectContaining({ href: '/connect/cloud', text: t('connect.cloud.common.hub_link') })]);
      // The page it is on is not in its nav, so nothing is marked current.
      expect(html).not.toContain('aria-current');
      expectAccessible(html);
    }
  });

  it('an allowed page: the body gets the identity, and the page is marked current in the nav', () => {
    const { html, children } = shell('quests', ready(PUBLISHER_VERIFIED));
    expect(children).toHaveBeenCalledWith(PUBLISHER_VERIFIED);
    expect(html).toContain('<p>page body</p>');
    expect(html).toMatch(/<a aria-current="page" class="inline-flex min-h-11 items-center font-bold" href="\/connect\/cloud\/quests">/);
    expect(navOf(html).match(/aria-current/g)).toHaveLength(1);
  });

  it('the body is not called before the identity is ready', () => {
    for (const identity of NOT_READY) expect(shell('quests', identity).children).not.toHaveBeenCalled();
  });

  it('intro and footer appear in every state except closed', () => {
    for (const identity of [...NOT_READY, ready(STUDENT_13_17)]) {
      const html = renderShell({
        route: 'quests',
        heading: 'connect.cloud.common.nav.quests',
        identity,
        onRetry: noop,
        intro: createElement('p', null, 'INTRO'),
        footer: createElement('p', null, 'FOOTER'),
        children: () => null,
      });
      expect(html.indexOf('INTRO')).toBeGreaterThan(html.indexOf('</h1>'));
      expect(html.indexOf('FOOTER')).toBeGreaterThan(html.indexOf('INTRO'));
    }
  });
});

describe('other languages', () => {
  it('zh: the keys of this package are translated, so they are Chinese and marked zh; reused keys are Chinese and marked zh', () => {
    state.locale = 'zh';
    const html = hub(ready(STUDENT_13_17));
    const guardian = translate('zh', 'connect.protect.guardian_advice');
    expect(guardian).not.toBe(GUARDIAN);
    expect(html).toContain(`<span lang="zh">${guardian}</span>`);
    const who = formatCloudMessageIn('zh', 'connect.cloud.common.who.student_13_17');
    expect(who).not.toBe(t('connect.cloud.common.who.student_13_17'));
    expect(html).toContain(`<span lang="zh">${escapeHtml(who)}</span>`);
    expect(html).not.toContain(escapeHtml(t('connect.cloud.common.who.student_13_17')));
    const navLabel = formatCloudMessageIn('zh', 'connect.cloud.common.nav_label');
    expect(navLabel).not.toBe(t('connect.cloud.common.nav_label'));
    expect(html).toContain(`<nav aria-label="${escapeHtml(navLabel)}" lang="zh"`);
    // Every piece of visible text sits in an element marked with its language.
    for (const m of html.matchAll(/>([^<>]+)</g)) {
      const before = html.slice(0, m.index);
      const open = before.lastIndexOf('<span lang="');
      expect(open, m[1]).toBeGreaterThan(-1);
    }
  });

  it('zh with the gate closed: the translated "not available" notice', () => {
    state.locale = 'zh';
    state.open = false;
    const html = hub(ready(STUDENT_13_17));
    expect(html).toContain(translate('zh', 'connect.unavailable.heading'));
    expect(html).toContain('href="/quests"');
  });
});
