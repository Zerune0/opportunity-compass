/**
 * /connect/cloud/publisher 的界面（./publisher-view）渲染成静态 HTML 后的检查（node 环境，没有 DOM）。
 * 开关（lib/connect/cloud/gate）换成测试控制的值；语言（@/components/rpg/translation）换成测试选的语言（同 ../render.test.ts）。
 *
 * - 开关关着：每一种状态都只渲染 ConnectUnavailable。
 * - 框架的各种状态；不能用这个页面的身份（13–17 岁、审核人）只看到一句和回首页的链接。
 * - 注册：说明发布者是什么、一开始没有核实、核实前只能存草稿、审核人核对什么（官方网站、机构域名的邮箱、负责人）；
 *   表单的问题清单、逐项问题、写失败、注册成功之后。
 * - 资料：状态的白话（不说是谁、为什么）；已核实时编辑先说明会退回未核实，保存前在页面里再问一次（决定 9）；暂停时只读。
 * - 任务：按状态分组、每组 20 条和「Show more」（决定 11）、被退回 / 被移除只说是审核人决定的、理由不在这里（决定 1）、
 *   撤回已发布的任务之前说清楚会发生什么（决定 9）、删除只有从没提交过的草稿、删除被拒绝不暗示举报。
 * - 写任务的表单：16 个字段都有标签，五个部分，两个确认，逐项问题，付款的词只是提醒。
 * - 可访问性：一个 h1、标题按顺序、按钮有 type 和 min-h-11、每个控件有标签、结果 role="status"、问题 role="alert"。
 * - 用词：没有「verified opportunity」「guaranteed」「approved by Opportunity Compass」；「verified」总是说审核人核对过机构身份。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReadyIdentity } from '../access';
import {
  ALL_READY,
  ME,
  ORGANIZER_ADULT,
  PUBLISHER_13_17,
  PUBLISHER_SUSPENDED,
  PUBLISHER_UNVERIFIED,
  PUBLISHER_VERIFIED,
  publisherRow,
  REVIEWER,
  REVIEWER_ROLE_ONLY,
  STUDENT_13_17,
  STUDENT_18_PLUS,
} from '../fixtures';
import type { CloudMessageKey } from '../messages';
import { cloudLine, formatCloudMessage, formatCloudMessageIn } from '../text';
import type { IdentityState } from '../use-identity';
import { questRow } from './fixtures';
import {
  done,
  emptyQuestForm,
  IDLE_PUBLISHER_ACTIONS,
  initialPublisherState,
  problem,
  questFormOf,
  writeProblemLine,
  type PublisherPageState,
} from './present';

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

const { PublisherView } = await import('./publisher-view');
const { ConnectUnavailable } = await import('../../unavailable');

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
const ready = (identity: ReadyIdentity): IdentityState => ({ kind: 'ready', identity });
const unavailable = () => renderToStaticMarkup(createElement(ConnectUnavailable) as ReactElement);
const page = (identity: IdentityState, s: Partial<PublisherPageState> = {}) =>
  renderToStaticMarkup(
    createElement(PublisherView, { identity, onRetry: () => {}, state: { ...initialPublisherState(), ...s }, actions: IDLE_PUBLISHER_ACTIONS }),
  );
const quests = (...rows: ReturnType<typeof questRow>[]): Partial<PublisherPageState> => ({ quests: { status: 'ready', value: rows }, today: '2026-12-07' });

/** The page body, after the shell's nav (empty when there is no nav: the shell's own states). */
const body = (html: string) => (html.includes('</nav>') ? html.slice(html.indexOf('</nav>') + 6) : '');
/** The part of the page from the element with this id to the end of the page. */
const from = (html: string, id: string) => {
  const at = html.indexOf(`id="${id}"`);
  expect(at, id).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf('<', at));
};
const buttons = (html: string) => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ tag: m[1], text: textOf(m[2]) }));
const buttonTexts = (html: string) => buttons(html).map((b) => b.text);
const alerts = (html: string) => [...html.matchAll(/<(\w+)[^>]*role="alert"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => textOf(m[2]));
const statuses = (html: string) => [...html.matchAll(/<(\w+)[^>]*role="status"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => textOf(m[2]));

function expectAccessible(html: string) {
  expect((html.match(/<h1[\s>]/g) ?? []).length).toBe(1);
  const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], levels.join(',')).toBeLessThanOrEqual(1);
  for (const b of buttons(body(html))) {
    expect(b.tag, b.text).toMatch(/type="(button|submit)"/);
    expect(b.tag, b.text).toMatch(/min-h-11/);
    expect(b.text.length, b.tag).toBeGreaterThan(0);
  }
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    expect(m[1], m[0]).toMatch(/href="(\/[a-z]|#)/);
    expect(m[1], m[0]).toMatch(/min-h-11/);
    expect(textOf(m[2]).length, m[0]).toBeGreaterThan(0);
  }
  // Every control has a label: label for=id, or (radio buttons) the label right around it.
  for (const m of html.matchAll(/<(input|select|textarea)\b([^>]*)>/g)) {
    if (/type="radio"/.test(m[2])) {
      expect(html.slice(html.lastIndexOf('<label', m.index), m.index), m[0]).toMatch(/^<label class="[^"]*">$/);
      continue;
    }
    const id = /\bid="([^"]+)"/.exec(m[2])?.[1];
    expect(id, m[0]).toBeDefined();
    expect(html, m[0]).toContain(`for="${id}"`);
  }
  for (const m of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) {
    for (const id of m[1].split(' ')) expect(html, id).toContain(`id="${id}"`);
  }
  // Every value reached its placeholder.
  expect(textOf(html)).not.toMatch(/\{\w+\}/);
  expect(html).not.toContain(ME);
}

/** Words that would promise more than a reviewer checked. */
function expectNoPromises(html: string) {
  const text = textOf(html);
  expect(text).not.toMatch(/verified opportunit|guarantee|approved by Opportunity Compass|endorsed|certified by/i);
  // "verified" (not "not verified" / "not officially verified") only next to "identity" in the same block.
  for (const m of html.matchAll(/<(p|dd|li|label)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    const block = textOf(m[2]).replace(/not (officially )?verified/gi, '');
    if (/\bverified\b/i.test(block)) expect(block, block).toMatch(/identity/);
  }
}

const NOT_READY: IdentityState[] = [{ kind: 'loading' }, { kind: 'signed_out' }, { kind: 'no_account' }, { kind: 'error', code: 'error' }];

describe('gate closed', () => {
  it('every state renders exactly ConnectUnavailable', () => {
    state.open = false;
    for (const identity of [{ kind: 'closed' } as IdentityState, ...NOT_READY, ...Object.values(ALL_READY).map(ready)]) {
      expect(page(identity, quests(questRow()))).toBe(unavailable());
    }
  });
});

describe('before the identity is ready, and identities that cannot use the page', () => {
  it('the shell states: heading and intro, no body', () => {
    for (const identity of NOT_READY) {
      const html = page(identity);
      expect(html).toMatch(/<h1 class="text-2xl font-bold"><span lang="en">Publisher<\/span><\/h1>/);
      expect(textOf(html)).toContain(t('connect.cloud.publisher.intro'));
      expect(textOf(html)).not.toContain(t('connect.cloud.publisher.signup.heading'));
      expect(textOf(html)).not.toContain(t('connect.cloud.publisher.quests.heading'));
      expectAccessible(html);
    }
  });

  it('13–17, reviewers and reviewer-role accounts: "cannot use this page" and a link to the hub', () => {
    for (const me of [STUDENT_13_17, REVIEWER, REVIEWER_ROLE_ONLY]) {
      const html = page(ready(me));
      expect(textOf(html)).toContain(t('connect.cloud.common.not_for_you'));
      expect(textOf(html)).not.toContain(t('connect.cloud.publisher.signup.heading'));
      expect(html).not.toContain('<form');
      expectAccessible(html);
    }
  });
});

describe('sign up (an adult account with no publisher profile)', () => {
  it('explains what a publisher is, that the profile starts unverified, what a reviewer checks and what verified means', () => {
    for (const me of [STUDENT_18_PLUS, ORGANIZER_ADULT]) {
      const html = page(ready(me));
      const text = textOf(body(html));
      expect(html).toMatch(/<h2 [^>]*><span lang="en">Sign up as a publisher<\/span><\/h2>/);
      for (const key of [
        'connect.cloud.publisher.signup.what',
        'connect.cloud.publisher.signup.unverified',
        'connect.cloud.publisher.signup.checks',
        'connect.cloud.publisher.signup.verified_means',
      ] as const) {
        expect(text, key).toContain(t(key));
      }
      expect(text).toMatch(/only write and save drafts/);
      expect(text).toMatch(/official website/);
      expect(text).toMatch(/email address at the organization's own domain/);
      expect(text).toMatch(/person responsible/);
      // The form: four labelled fields and one submit button; nothing about quests yet.
      for (const field of ['display_name', 'kind', 'organization_url', 'description']) expect(html).toContain(`for="cloud-profile-${field}"`);
      expect(html).toMatch(/<form noValidate="" /i);
      expect(buttons(body(html))).toEqual([expect.objectContaining({ text: 'Sign up as a publisher' })]);
      expect(buttons(body(html))[0].tag).toMatch(/type="submit"/);
      expect(text).not.toContain(t('connect.cloud.publisher.quests.heading'));
      expectAccessible(html);
      expectNoPromises(html);
    }
  });

  it('the kinds come from the dictionary, after an empty choice', () => {
    const html = page(ready(STUDENT_18_PLUS));
    const select = /<select[^>]*id="cloud-profile-kind"[\s\S]*?<\/select>/.exec(html)?.[0] ?? '';
    expect([...select.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => m[1])).toEqual([
      'Choose a kind…',
      'Research group',
      'Student club',
      'Nonprofit',
      'Project team',
      'Individual',
    ]);
  });

  it('problems before sending: a list of fields with links (role="alert") and a sentence under each field', () => {
    const html = page(ready(STUDENT_18_PLUS), {
      signup: {
        form: { display_name: '', kind: '', organization_url: 'http://x', description: '' },
        problems: [
          { field: 'display_name', code: 'required' },
          { field: 'kind', code: 'required' },
          { field: 'organization_url', code: 'not_https' },
        ],
        done: false,
      },
    });
    expect(alerts(html)[0]).toBe('Problem: Nothing was saved. Check these fields: Publisher name Kind of publisher Official website');
    const summary = from(html, 'cloud-signup-problems');
    expect([...summary.matchAll(/href="(#[^"]+)"/g)].slice(0, 3).map((m) => m[1])).toEqual([
      '#cloud-profile-display_name',
      '#cloud-profile-kind',
      '#cloud-profile-organization_url',
    ]);
    expect(html).toMatch(/<input id="cloud-profile-display_name"[^>]*aria-describedby="cloud-profile-display_name-hint cloud-profile-display_name-notes" aria-invalid="true"/);
    expect(textOf(from(html, 'cloud-profile-display_name-notes'))).toMatch(/^Problem: Enter a name\./);
    expect(html).not.toMatch(/id="cloud-profile-description"[^>]*aria-invalid/);
    expectAccessible(html);
  });

  it('a refused sign-up: the sentence for the code, in role="alert"', () => {
    const html = page(ready(STUDENT_18_PLUS), { profileNotice: problem(writeProblemLine('already_registered')) });
    expect(alerts(html)).toContain(`Problem: ${t('connect.cloud.error.already_registered')}`);
    const unknown = page(ready(STUDENT_18_PLUS), { profileNotice: problem(writeProblemLine('error')) });
    expect(alerts(unknown)).toContain(`Problem: ${t('connect.cloud.error.error_write')}`);
  });

  it('after signing up: what happens next, in role="status", while the profile loads; no form', () => {
    const html = page(ready(STUDENT_18_PLUS), { signup: { form: initialPublisherState().signup.form, problems: [], done: true } });
    expect(statuses(html)).toContain(`${t('connect.cloud.publisher.signup.done')} ${t('connect.cloud.publisher.signup.loading_profile')}`);
    expect(html).not.toContain('<form');
    expectAccessible(html);
  });
});

describe('the publisher profile', () => {
  it('unverified: the status in plain words, the profile, an Edit button; the name is isolated', () => {
    const html = page(ready(PUBLISHER_UNVERIFIED));
    const text = textOf(body(html));
    expect(text).toContain(`Status ${t('connect.cloud.common.publisher_status.unverified')}`);
    expect(text).toContain('Publisher name Riverside Robotics Club Kind of publisher Student club');
    expect(text).toContain('Official website https://example.org/robotics Short description A school robotics club.');
    expect(body(html)).toContain('<bdi>Riverside Robotics Club</bdi>');
    expect(buttonTexts(body(html))).toContain('Edit profile');
    expectAccessible(html);
    expectNoPromises(html);
  });

  it('empty optional fields say "Not given"', () => {
    const me = { ...PUBLISHER_UNVERIFIED, publisher: publisherRow({ organization_url: null, description: null }) };
    expect(textOf(body(page(ready(me))))).toContain('Official website Not given Short description Not given');
  });

  it('verified: editing says first that a change sends it back to not verified (decision 9)', () => {
    const editing = { editing: true, form: { display_name: 'Riverside Robotics Club', kind: 'student_club' as const, organization_url: '', description: '' }, problems: [], confirmReset: false };
    const html = page(ready(PUBLISHER_VERIFIED), { profile: editing });
    expect(html).toMatch(/<h3 [^>]*><span lang="en">Edit your profile<\/span><\/h3>/);
    expect(textOf(html)).toContain(t('connect.cloud.publisher.profile.verified_edit_note'));
    expect(buttonTexts(body(html))).toEqual(expect.arrayContaining(['Save profile', 'Cancel']));
    expect(buttonTexts(body(html))).not.toContain('Edit profile');
    expectAccessible(html);
    expectNoPromises(html);

    // Saving asks in the page, with the consequences, before anything is sent.
    const asking = page(ready(PUBLISHER_VERIFIED), { profile: { ...editing, confirmReset: true } });
    const confirm = from(asking, 'cloud-profile-confirm');
    expect(confirm).toMatch(/^<div id="cloud-profile-confirm" tabindex="-1" role="group" aria-labelledby="[^"]+"/);
    const question = textOf(confirm.slice(0, confirm.indexOf('</p>')));
    expect(question).toBe(t('connect.cloud.publisher.profile.reset_question'));
    expect(question).toMatch(/hidden from students/);
    expect(question).toMatch(/invitation still waiting for an answer is withdrawn/);
    expect(buttonTexts(confirm).slice(0, 2)).toEqual(['Save changes anyway', 'Cancel']);
    expect(buttonTexts(body(asking))).not.toContain('Save profile');
    expectAccessible(asking);
    expectNoPromises(asking);
  });

  it('unverified: editing has no note about losing verification', () => {
    const html = page(ready(PUBLISHER_UNVERIFIED), {
      profile: { editing: true, form: { display_name: 'R', kind: 'student_club', organization_url: '', description: '' }, problems: [{ field: 'display_name', code: 'too_short' }], confirmReset: false },
    });
    expect(textOf(html)).not.toContain(t('connect.cloud.publisher.profile.verified_edit_note'));
    expect(alerts(html)[0]).toBe('Problem: Nothing was saved. Check these fields: Publisher name');
    expect(textOf(from(html, 'cloud-profile-display_name-notes'))).toMatch(/^Problem: Use at least 2 characters\./);
    expectAccessible(html);
  });

  it('saved: the result in role="status"; saved and reset says what that means', () => {
    const html = page(ready(PUBLISHER_UNVERIFIED), { profileNotice: done(cloudLine('connect.cloud.publisher.profile.saved_reset')) });
    expect(statuses(html)).toContain(t('connect.cloud.publisher.profile.saved_reset'));
    expectNoPromises(html);
  });

  it('suspended: read-only, never says who or why; no edit, no new quest, no quest editor', () => {
    for (const me of [PUBLISHER_SUSPENDED, PUBLISHER_13_17]) {
      const html = page(ready(me), {
        ...quests(questRow(), questRow({ first_submitted_at: '2026-12-02T10:00:00+00:00' }), questRow({ status: 'published', first_submitted_at: '2026-12-02T10:00:00+00:00' })),
        editor: { questId: null, form: emptyQuestForm(), problems: [], heading: null },
      });
      const text = textOf(body(html));
      expect(text).toContain(t('connect.cloud.publisher.profile.suspended'));
      expect(text).toContain('The reason is not shown here.');
      expect(text).not.toMatch(/\breviewer suspended|suspended by|because\b/i);
      const labels = buttonTexts(body(html));
      for (const label of ['Edit profile', 'Write a new quest', 'Edit', 'Send for review', 'Save draft']) expect(labels, label).not.toContain(label);
      // What is still possible: withdraw, and delete a draft that was never sent for review.
      expect(labels.filter((l) => l === 'Delete draft')).toHaveLength(1);
      expect(labels.filter((l) => l === 'Withdraw to draft')).toHaveLength(1);
      expect(html).not.toContain('cloud-quest-editor');
      // Never a comment on age, even for an account that became 13–17.
      expect(text).not.toMatch(/\b(aged?|adult|minor|13|17|18)\b/i);
      expectAccessible(html);
    }
  });
});

describe('own quests', () => {
  it('loading, failed (with Try again), empty', () => {
    const loading = page(ready(PUBLISHER_VERIFIED));
    expect(statuses(loading)).toContain('Loading your quests…');
    const failed = page(ready(PUBLISHER_VERIFIED), { quests: { status: 'failed', code: 'error' } });
    expect(alerts(failed)).toContain(`Problem: ${t('connect.cloud.error.error')}`);
    expect(buttonTexts(body(failed))).toContain('Try again');
    const empty = page(ready(PUBLISHER_VERIFIED), quests());
    expect(textOf(empty)).toContain('You have no quests yet.');
    for (const html of [loading, failed, empty]) {
      expect(buttonTexts(body(html))).toContain('Write a new quest');
      expectAccessible(html);
    }
  });

  it('a list cut at the read cap says so; the rest is shown (B5)', () => {
    const cut = page(ready(PUBLISHER_VERIFIED), { ...quests(questRow()), questsCapped: true });
    expect(textOf(cut)).toContain('This list is very long, so only part of it is shown here.');
    expect(textOf(cut)).toContain('Build an air-quality sensor');
    expectAccessible(cut);
    expect(textOf(page(ready(PUBLISHER_VERIFIED), quests(questRow())))).not.toContain('very long');
  });

  it('unverified: drafts only; no daily line, no Send for review', () => {
    const html = page(ready(PUBLISHER_UNVERIFIED), { ...quests(questRow()), counts: { questSubmissions: 1, invitations: 0, reports: 0 } });
    expect(textOf(html)).toContain(t('connect.cloud.publisher.quests.unverified'));
    expect(textOf(html)).not.toMatch(/Sends for review left today/);
    expect(buttonTexts(body(html))).toEqual(['Edit profile', 'Write a new quest', 'Edit', 'Delete draft']);
    expectAccessible(html);
  });

  it('verified: the daily line and Send for review', () => {
    const html = page(ready(PUBLISHER_VERIFIED), { ...quests(questRow()), counts: { questSubmissions: 1, invitations: 0, reports: 0 }, limits: null });
    expect(textOf(html)).toContain('Sends for review left today: 4 of 5. The day is counted in UTC.');
    expect(buttonTexts(body(html))).toEqual(['Edit profile', 'Write a new quest', 'Edit', 'Send for review', 'Delete draft']);
    expectAccessible(html);
  });

  it('groups in order, each with its status in plain words; rejected and removed never show a reason (decision 1)', () => {
    const sent = '2026-12-02T10:00:00+00:00';
    const html = page(
      ready(PUBLISHER_VERIFIED),
      quests(
        questRow({ status: 'removed', title: 'Removed one', first_submitted_at: sent }),
        questRow({ status: 'rejected', title: 'Rejected one', first_submitted_at: sent }),
        questRow({ status: 'published', title: 'Posted one', first_submitted_at: sent }),
        questRow({ status: 'in_review', title: 'Waiting one', first_submitted_at: sent }),
        questRow({ title: null }),
      ),
    );
    expect([...html.matchAll(/<h3 [^>]*>([\s\S]*?)<\/h3>/g)].map((m) => textOf(m[1]))).toEqual(['Drafts', 'Waiting for review', 'Posted', 'Not accepted', 'Removed']);
    expect([...html.matchAll(/<h4 [^>]*>([\s\S]*?)<\/h4>/g)].map((m) => textOf(m[1]))).toEqual(['Untitled draft', 'Waiting one', 'Posted one', 'Rejected one', 'Removed one']);
    const text = textOf(html);
    expect(text).toContain(`Rejected one ${t('connect.cloud.publisher.status.rejected')}`);
    expect(text).toContain(`Removed one ${t('connect.cloud.publisher.status.removed')}`);
    // The removed quest has no actions at all; the others can be withdrawn.
    const removed = from(html, html.match(/id="(cloud-quest-item-[^"]+)"[^>]*><bdi>Removed one/)![1]);
    expect(buttons(removed)).toEqual([]);
    expect(buttonTexts(from(html, html.match(/id="(cloud-quest-item-[^"]+)"[^>]*><bdi>Rejected one/)![1]))[0]).toBe('Withdraw to draft');
    expect(html).toContain('<bdi>Posted one</bdi>');
    expectAccessible(html);
    expectNoPromises(html);
  });

  it('a draft that was sent for review before cannot be deleted, and says so', () => {
    const html = page(ready(PUBLISHER_VERIFIED), quests(questRow({ first_submitted_at: '2026-12-02T10:00:00+00:00' })));
    expect(textOf(html)).toContain(t('connect.cloud.publisher.status.draft_sent_before'));
    expect(buttonTexts(body(html))).not.toContain('Delete draft');
  });

  it('withdrawing a posted quest: an inline question that says what happens (decision 9)', () => {
    const q = questRow({ status: 'published', first_submitted_at: '2026-12-02T10:00:00+00:00' });
    const html = page(ready(PUBLISHER_VERIFIED), { ...quests(q), confirm: { kind: 'withdraw', questId: q.id } });
    const confirm = from(html, 'cloud-quest-confirm');
    expect(textOf(confirm.slice(0, confirm.indexOf('</p>')))).toBe(t('connect.cloud.publisher.confirm.withdraw_published'));
    expect(buttonTexts(confirm).slice(0, 2)).toEqual(['Withdraw to draft', 'Cancel']);
    expect(html).not.toMatch(/window\.confirm/);
    expectAccessible(html);
  });

  it('deleting a draft: an inline question; the refusal names no other reason (reports are never hinted)', () => {
    const q = questRow();
    const html = page(ready(PUBLISHER_VERIFIED), { ...quests(q), confirm: { kind: 'delete', questId: q.id } });
    const confirm = from(html, 'cloud-quest-confirm');
    expect(textOf(confirm.slice(0, confirm.indexOf('</p>')))).toBe('Delete this draft? This cannot be undone.');
    expect(buttonTexts(confirm).slice(0, 2)).toEqual(['Delete draft', 'Cancel']);
    const refused = page(ready(PUBLISHER_VERIFIED), { ...quests(q), questNotice: problem(cloudLine('connect.cloud.publisher.delete_refused')) });
    const alert = alerts(refused).find((a) => a.includes('cannot be deleted')) ?? '';
    expect(alert).toBe(`Problem: ${t('connect.cloud.publisher.delete_refused')}`);
    expect(alert).not.toMatch(/report/i);
  });

  it('results in role="status"; a draft that is no longer a draft in role="alert"; saved but not sent gives both sentences', () => {
    const ok = page(ready(PUBLISHER_VERIFIED), { ...quests(questRow()), questNotice: done(cloudLine('connect.cloud.publisher.done.submitted')) });
    expect(statuses(ok)).toContain(t('connect.cloud.publisher.done.submitted'));
    const stale = page(ready(PUBLISHER_VERIFIED), { ...quests(questRow()), questNotice: problem(cloudLine('connect.cloud.publisher.no_longer_draft')) });
    expect(alerts(stale)).toContain(`Problem: ${t('connect.cloud.publisher.no_longer_draft')}`);
    const both = page(ready(PUBLISHER_VERIFIED), {
      ...quests(questRow()),
      questNotice: problem(cloudLine('connect.cloud.publisher.done.saved_not_submitted'), cloudLine('connect.cloud.error.daily_limit')),
    });
    expect(alerts(both)).toContain(`Problem: ${t('connect.cloud.publisher.done.saved_not_submitted')} ${t('connect.cloud.error.daily_limit')}`);
  });

  it('20 at a time per group, with Show more (decision 11)', () => {
    const many = Array.from({ length: 25 }, (_, i) => questRow({ title: `Draft ${i + 1}` }));
    const first = page(ready(PUBLISHER_VERIFIED), quests(...many));
    expect((first.match(/<h4 /g) ?? []).length).toBe(20);
    expect(buttonTexts(body(first)).filter((b) => b === 'Show more')).toHaveLength(1);
    const more = page(ready(PUBLISHER_VERIFIED), { ...quests(...many), shown: { draft: 40 } });
    expect((more.match(/<h4 /g) ?? []).length).toBe(25);
    expect(buttonTexts(body(more))).not.toContain('Show more');
    expectAccessible(first);
  });
});

describe('the quest form', () => {
  it('a new quest: every field labelled, five parts, two confirmations; verified publishers can save and send', () => {
    const html = page(ready(PUBLISHER_VERIFIED), { ...quests(), editor: { questId: null, form: emptyQuestForm(), problems: [], heading: null } });
    const form = from(html, 'cloud-quest-editor');
    expect(form).toMatch(/<h3 [^>]*><span lang="en">New quest<\/span><\/h3>/);
    expect([...form.matchAll(/<legend[^>]*>([\s\S]*?)<\/legend>/g)].map((m) => textOf(m[1]))).toEqual([
      '1. Goal',
      '2. Who can take part',
      '3. Time and place',
      'Format (required)',
      '4. Pay and cost',
      'Confirmations (required)',
      '5. Deadline and official link',
    ]);
    for (const field of ['title', 'goal', 'category', 'eligibility', 'location', 'schedule', 'start_date', 'end_date', 'hours_per_week', 'compensation', 'pay_usd', 'no_fee', 'no_upfront_payment', 'deadline', 'source_url']) {
      expect(form, field).toContain(`for="cloud-quest-${field}"`);
    }
    expect(form).toContain('id="cloud-quest-format"');
    expect((form.match(/type="radio"/g) ?? []).length).toBe(3);
    expect((form.match(/type="checkbox"/g) ?? []).length).toBe(2);
    expect(textOf(form)).toContain('Taking part costs nothing: there is no fee of any kind.');
    expect(textOf(form)).toContain('Students never have to pay anything up front');
    expect(buttonTexts(form)).toEqual(['Save draft', 'Save and send for review', 'Close without saving']);
    expect(buttonTexts(body(html))).not.toContain('Write a new quest');
    expectAccessible(html);
  });

  it('unverified publishers can only save drafts', () => {
    const html = page(ready(PUBLISHER_UNVERIFIED), { ...quests(), editor: { questId: null, form: emptyQuestForm(), problems: [], heading: null } });
    expect(buttonTexts(from(html, 'cloud-quest-editor'))).toEqual(['Save draft', 'Close without saving']);
  });

  it('problems: the list says what happened and links to each field; each field says what to fix', () => {
    const q = questRow({ title: null, no_fee: false });
    const html = page(ready(PUBLISHER_VERIFIED), {
      ...quests(q),
      editor: {
        questId: q.id,
        form: questFormOf(q),
        problems: [
          { field: 'title', code: 'required' },
          { field: 'no_fee', code: 'must_confirm' },
        ],
        heading: 'saved_not_sent',
      },
    });
    const form = from(html, 'cloud-quest-editor');
    expect(form).toMatch(/<h3 [^>]*><span lang="en">Edit draft<\/span><\/h3>/);
    expect(alerts(html)[0]).toBe('Problem: The draft was saved, but it was not sent for review. Check these fields: Title No fee');
    expect([...from(html, 'cloud-quest-problems').matchAll(/href="(#[^"]+)"/g)].slice(0, 2).map((m) => m[1])).toEqual(['#cloud-quest-title', '#cloud-quest-no_fee']);
    expect(textOf(from(html, 'cloud-quest-title-notes'))).toMatch(/^Problem: Fill this in\./);
    expect(textOf(from(html, 'cloud-quest-no_fee-notes'))).toMatch(/^Problem: Tick this to confirm\./);
    expect(form).toMatch(/<input id="cloud-quest-no_fee" type="checkbox"[^>]*aria-describedby="cloud-quest-no_fee-notes" aria-invalid="true"/);
    // The quest being edited has no Edit button of its own.
    expect(buttonTexts(body(html)).filter((b) => b === 'Edit')).toHaveLength(0);
    expectAccessible(html);
  });

  it('payment words are a warning under the field, not a problem', () => {
    const form = { ...emptyQuestForm(), goal: 'Students pay a registration fee.' };
    const html = page(ready(PUBLISHER_VERIFIED), { ...quests(), editor: { questId: null, form, problems: [], heading: null } });
    const notes = textOf(from(html, 'cloud-quest-goal-notes'));
    expect(notes).toMatch(/^Check: this mentions “registration fee”\. A quest must never ask students to pay\./);
    expect(notes).not.toMatch(/^Problem/);
    expect(alerts(html)).toEqual([]);
    expectAccessible(html);
  });
});

describe('other languages', () => {
  it('zh: this package is translated (Chinese, marked zh); reused dictionary labels are Chinese', () => {
    state.locale = 'zh';
    const html = page(ready(PUBLISHER_VERIFIED), { ...quests(), editor: { questId: null, form: emptyQuestForm(), problems: [], heading: null } });
    const heading = formatCloudMessageIn('zh', 'connect.cloud.publisher.profile.heading');
    expect(heading).not.toBe(t('connect.cloud.publisher.profile.heading'));
    expect(html).toContain(`<span lang="zh">${escapeHtml(heading)}</span>`);
    expect(html).not.toContain('<span lang="en">Your publisher profile</span>');
    expect(html).toMatch(/<legend[^>]*><span lang="zh">[^<]+<\/span><\/legend>/);
    expect(html).toMatch(/<option value="" lang="zh"/);
  });
});
