/**
 * /connect/cloud/publisher 的界面（./publisher-view）渲染成静态 HTML 后的检查（node 环境，没有 DOM）。
 * 开关（lib/connect/cloud/gate）换成测试控制的值；语言（@/components/rpg/translation）换成测试选的语言（同 ../render.test.ts）。
 *
 * - 开关关着：每一种状态都只渲染 ConnectUnavailable。
 * - 框架的各种状态；不能用这个页面的身份（13–17 岁、审核人）只看到一句和回首页的链接。
 * - 注册：说明发布者是什么、一开始没有核实、核实前只能存草稿、审核人核对什么（官方网站、机构域名的邮箱、负责人）；
 *   表单的问题清单、逐项问题、写失败、注册成功之后。
 * - 资料：状态的白话（不说是谁）、存下的理由用白话写在自己的一行（connect_0004）；已核实时编辑先说明会退回未核实，
 *   保存前在页面里再问一次（决定 9）；暂停时只读，写到一半的表单留着、只读、只能关掉，上面说为什么（L7）。
 * - 任务：按状态分组、每组 20 条和「Show more」（决定 11）、被退回 / 被移除说是审核人决定的、存下的理由用白话（connect_0004）、
 *   撤回已发布的任务之前说清楚会发生什么（决定 9）、删除只有从没提交过的草稿、删除被拒绝不暗示举报。
 * - 写任务的表单：16 个字段都有标签，五个部分，两个确认，逐项问题，付款的词只是提醒。
 * - 可访问性：一个 h1、标题按顺序、按钮有 type 和 min-h-11、每个控件有标签、结果 role="status"、问题 role="alert"。
 * - 用词：没有「verified opportunity」「guaranteed」「approved by Opportunity Compass」；「verified」总是说审核人核对过机构身份。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublisherRow } from '@/lib/connect/cloud/client';
import { CONNECT_LIMITS } from '@/lib/connect/cloud/rules';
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
/**
 * The page's own buttons. The (i) buttons of InfoTip (components/rpg/InfoTip: 24 px, named by aria-label, checked in
 * expectAccessible and e2e/info-tip.spec.ts) and the step bar (../step-flow) are not part of what a test lists.
 */
const allButtons = (html: string) => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((m) => ({ tag: m[1], text: textOf(m[2]) }));
const withoutStepBar = (html: string) => html.replace(/<nav id="[a-z]+-steps"[\s\S]*?<\/nav>/g, '');
const buttons = (html: string) => allButtons(withoutStepBar(html)).filter((b) => !/class="info-tip__button"/.test(b.tag));
/** The (i) buttons: a name that says what they explain, aria-expanded and aria-controls pointing at their panel. */
function expectInfoTips(html: string) {
  for (const b of allButtons(html).filter((x) => /class="info-tip__button"/.test(x.tag))) {
    expect(b.tag).toMatch(/type="button"/);
    expect(b.tag).toMatch(/aria-label="More about: [^"]+"/);
    expect(b.tag).toMatch(/aria-expanded="false"/);
    const id = /aria-controls="([^"]+)"/.exec(b.tag)?.[1];
    expect(html).toContain(`id="${id}"`);
  }
}
const buttonTexts = (html: string) => buttons(html).map((b) => b.text);
const alerts = (html: string) => [...html.matchAll(/<(\w+)[^>]*role="alert"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => textOf(m[2]));
const statuses = (html: string) => [...html.matchAll(/<(\w+)[^>]*role="status"[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => textOf(m[2]));
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function expectAccessible(html: string) {
  expectInfoTips(html);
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

  it('suspended: read-only, never says who; the reason in its own row (connect_0004); "Write a new quest" disabled with why; no edit, no quest editor', () => {
    for (const me of [PUBLISHER_SUSPENDED, PUBLISHER_13_17]) {
      const html = page(ready(me), {
        ...quests(questRow(), questRow({ first_submitted_at: '2026-12-02T10:00:00+00:00' }), questRow({ status: 'published', first_submitted_at: '2026-12-02T10:00:00+00:00' })),
      });
      const text = textOf(body(html));
      expect(text).toContain(t('connect.cloud.publisher.profile.suspended'));
      expect(text).toContain(`Status ${t('connect.cloud.publisher.profile.status_suspended')} Reason ${t('connect.cloud.publisher.reason.none')}`);
      expect(text).not.toContain('The reason is not shown here.');
      expect(text).not.toMatch(/\breviewer suspended|suspended by|because\b/i);
      const labels = buttonTexts(body(html));
      for (const label of ['Edit profile', 'Edit', 'Send for review', 'Save draft']) expect(labels, label).not.toContain(label);
      // "Write a new quest" is shown but cannot be pressed; the sentence above it says why, with the reason.
      const newQuest = buttons(body(html)).filter((b) => b.text === 'Write a new quest');
      expect(newQuest).toHaveLength(1);
      expect(newQuest[0].tag).toContain('disabled=""');
      expect(newQuest[0].tag).toContain('aria-describedby="cloud-quest-new-unavailable"');
      expect(textOf(from(html, 'cloud-quest-new-unavailable'))).toMatch(
        new RegExp(`^${escapeRegExp(`${t('connect.cloud.publisher.quests.suspended')} Reason ${t('connect.cloud.publisher.reason.none')} Write a new quest`)}`),
      );
      // What is still possible: withdraw, and delete a draft that was never sent for review.
      expect(labels.filter((l) => l === 'Delete draft')).toHaveLength(1);
      expect(labels.filter((l) => l === 'Withdraw to draft')).toHaveLength(1);
      expect(html).not.toContain('cloud-quest-editor');
      // Never a comment on age, even for an account that became 13–17.
      expect(text).not.toMatch(/\b(aged?|adult|minor|13|17|18)\b/i);
      expectAccessible(html);
    }
  });

  it('L7: suspended while a form was open: the form stays read-only with what was typed, why is above it, only "Close without saving" is left', () => {
    const draft = questRow();
    const typed = { ...emptyQuestForm(), title: 'Robot club open day', goal: 'Build a robot together.', format: 'online' as const, no_fee: true };
    for (const questId of [null, draft.id]) {
      const html = page(ready(PUBLISHER_SUSPENDED), {
        ...quests(draft),
        editor: { questId, form: typed, problems: [], heading: null },
        questNotice: problem(cloudLine('connect.cloud.publisher.suspended_refused')),
      });
      const editor = from(html, 'cloud-quest-editor').split('</form>')[0];
      // What was typed is still there and can be selected and copied: text fields are read-only, choices disabled.
      const title = /<input id="cloud-quest-title"[^>]*>/.exec(editor)?.[0] ?? '';
      expect(title).toContain('value="Robot club open day"');
      expect(title).toContain('readOnly=""');
      expect(title).not.toContain('disabled');
      expect(editor).toMatch(/<textarea id="cloud-quest-goal"[^>]*readOnly=""[^>]*>Build a robot together\.<\/textarea>/);
      for (const field of editor.match(/<(input|textarea)\b[^>]*>/g) ?? []) {
        if (/type="(radio|checkbox)"/.test(field)) expect(field).toContain('disabled=""');
        else expect(field).toContain('readOnly=""');
      }
      const choices = editor.match(/<select\b[^>]*>|<input\b[^>]*type="(radio|checkbox)"[^>]*>/g) ?? [];
      expect(choices.length).toBe(6); // category, three formats, two confirmations
      for (const choice of choices) expect(choice).toContain('disabled=""');
      expect(editor).toMatch(/<input id="cloud-quest-no_fee"[^>]*disabled=""[^>]*checked=""/);
      expect(editor).toMatch(/<input id="cloud-quest-format"[^>]*disabled=""[^>]*checked=""[^>]*value="online"/);
      // Nothing can be saved; the form can be closed.
      expect(buttonTexts(editor)).toEqual(['Close without saving']);
      expect(editor).not.toContain(t('connect.cloud.publisher.editor.intro'));
      // Why: the sentence and the reason, above the form, and the form points to it.
      expect(textOf(from(html, 'cloud-quest-new-unavailable'))).toMatch(
        new RegExp(`^${escapeRegExp(`${t('connect.cloud.publisher.quests.suspended')} Reason ${t('connect.cloud.publisher.reason.none')}`)}`),
      );
      expect(html.indexOf('id="cloud-quest-new-unavailable"')).toBeLessThan(html.indexOf('id="cloud-quest-editor"'));
      expect(/<form id="cloud-quest-editor"[^>]*>/.exec(html)?.[0]).toContain('aria-describedby="cloud-quest-new-unavailable"');
      expect(alerts(html)).toContain(`Problem: ${t('connect.cloud.publisher.suspended_refused')}`);
      // "Write a new quest" is not shown while the form is open.
      expect(buttonTexts(body(html))).not.toContain('Write a new quest');
      expectAccessible(html);
    }
    // Not suspended: the form is editable, with its buttons and intro.
    const open = page(ready(PUBLISHER_VERIFIED), { ...quests(draft), editor: { questId: null, form: typed, problems: [], heading: null } });
    const form = from(open, 'cloud-quest-editor').split('</form>')[0];
    expect(form).not.toContain('readOnly');
    expect(form).not.toContain('disabled');
    expect(form).not.toContain('aria-describedby="cloud-quest-new-unavailable"');
    expect(buttonTexts(form)).toEqual(['Save draft', 'Save and send for review', 'Close without saving']);
    expect(open).not.toContain('cloud-quest-new-unavailable');
  });

  it('connect_0004: the stored reason in words: automatic ones name no count or condition; one this page does not know is neutral; none when verified', () => {
    const suspendedWith = (status_reason: PublisherRow['status_reason']): ReadyIdentity => ({
      ...PUBLISHER_SUSPENDED,
      publisher: { ...PUBLISHER_SUSPENDED.publisher!, status_reason },
    });
    const CASES: [ReadyIdentity, string][] = [
      [suspendedWith('upheld_reports'), 'A review upheld what was reported about you and your quests, so your profile is suspended.'],
      [suspendedWith('account_not_eligible'), 'Your account no longer meets the conditions for publishers.'],
      [suspendedWith('rules_broken'), 'You broke the posting rules.'],
      [suspendedWith('unknown'), 'A reason this page does not know.'],
      [
        { ...PUBLISHER_UNVERIFIED, publisher: { ...PUBLISHER_UNVERIFIED.publisher!, status_reason: 'profile_changed' } },
        "Your profile changed, so a reviewer has to check your organization's identity again.",
      ],
      [
        { ...PUBLISHER_UNVERIFIED, publisher: { ...PUBLISHER_UNVERIFIED.publisher!, status_reason: 'identity_not_confirmed' } },
        "A reviewer could not confirm your organization's identity.",
      ],
    ];
    for (const [me, line] of CASES) {
      const html = page(ready(me), quests());
      const text = textOf(body(html));
      expect(text, line).toContain(`Reason ${line}`);
      expect(text, line).not.toMatch(/\b\d+ (reports?|times)\b/);
      expectAccessible(html);
      expectNoPromises(html);
    }
    // The unverified ones can still write drafts.
    const unverified = page(ready(CASES[4][0]), quests());
    expect(unverified).not.toContain('cloud-quest-new-unavailable');
    for (const me of [PUBLISHER_VERIFIED, PUBLISHER_UNVERIFIED]) expect(textOf(body(page(ready(me), quests())))).not.toMatch(/\bReason\b/);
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
    // Step 1 (the profile, hidden while the quests step is shown) ends with the button to step 2; step 2 starts with the
    // profile's summary and its Change button (../step-flow).
    expect(buttonTexts(body(html))).toEqual(['Edit profile', 'Continue to your quests', 'Change : Your publisher profile', 'Write a new quest', 'Edit', 'Delete draft']);
    expectAccessible(html);
  });

  it('verified: the daily line and Send for review', () => {
    const html = page(ready(PUBLISHER_VERIFIED), { ...quests(questRow()), counts: { questSubmissions: 1, invitations: 0, reports: 0 }, limits: null });
    expect(textOf(html)).toContain('Sends for review left today: 4 of 5. The day is counted in UTC.');
    expect(buttonTexts(body(html))).toEqual([
      'Edit profile',
      'Continue to your quests',
      'Change : Your publisher profile',
      'Write a new quest',
      'Edit',
      'Send for review',
      'Delete draft',
    ]);
    expectAccessible(html);
  });

  it('groups in order, each with its status in plain words; rejected and removed show the stored reason (connect_0004)', () => {
    const sent = '2026-12-02T10:00:00+00:00';
    const html = page(
      ready(PUBLISHER_VERIFIED),
      quests(
        questRow({ status: 'removed', title: 'Removed one', first_submitted_at: sent, review_reason: 'upheld_report' }),
        questRow({ status: 'rejected', title: 'Rejected one', first_submitted_at: sent, review_reason: 'fee_or_upfront_payment' }),
        questRow({ status: 'published', title: 'Posted one', first_submitted_at: sent }),
        questRow({ status: 'in_review', title: 'Waiting one', first_submitted_at: sent }),
        questRow({ title: null }),
      ),
    );
    expect([...html.matchAll(/<h3 [^>]*>([\s\S]*?)<\/h3>/g)].map((m) => textOf(m[1]))).toEqual(['Drafts', 'Waiting for review', 'Posted', 'Not accepted', 'Removed']);
    expect([...html.matchAll(/<h4 [^>]*>([\s\S]*?)<\/h4>/g)].map((m) => textOf(m[1]))).toEqual(['Untitled draft', 'Waiting one', 'Posted one', 'Rejected one', 'Removed one']);
    const text = textOf(html);
    expect(text).toContain(`Rejected one ${t('connect.cloud.publisher.status.rejected')} Reason ${t('connect.cloud.publisher.quest_reason.fee_or_upfront_payment')}`);
    expect(text).toContain(`Removed one ${t('connect.cloud.publisher.status.removed')} Reason ${t('connect.cloud.publisher.quest_reason.upheld_report')}`);
    expect(text).not.toContain('The reason is not shown here.');
    // The quests waiting or posted have no reason row.
    expect(text.match(/\bReason\b/g)).toHaveLength(2);
    // The removed quest has no actions at all; the others can be withdrawn.
    const removed = from(html, html.match(/id="(cloud-quest-item-[^"]+)"[^>]*><bdi>Removed one/)![1]);
    expect(buttons(removed)).toEqual([]);
    expect(buttonTexts(from(html, html.match(/id="(cloud-quest-item-[^"]+)"[^>]*><bdi>Rejected one/)![1]))[0]).toBe('Withdraw to draft');
    expect(html).toContain('<bdi>Posted one</bdi>');
    expectAccessible(html);
    expectNoPromises(html);
  });

  it('connect_0004: no reason recorded, a reason this page does not know, and a rejected quest withdrawn to a draft ("Why it was not accepted")', () => {
    const sent = '2026-12-02T10:00:00+00:00';
    const html = page(
      ready(PUBLISHER_VERIFIED),
      quests(
        questRow({ status: 'rejected', title: 'No reason', first_submitted_at: sent }),
        questRow({ status: 'removed', title: 'Unknown reason', first_submitted_at: sent, review_reason: 'unknown' }),
        questRow({ title: 'Withdrawn after a rejection', first_submitted_at: sent, review_reason: 'eligibility_unclear' }),
      ),
    );
    const text = textOf(html);
    expect(text).toContain(`No reason ${t('connect.cloud.publisher.status.rejected')} Reason ${t('connect.cloud.publisher.reason.none')}`);
    expect(text).toContain(`Unknown reason ${t('connect.cloud.publisher.status.removed')} Reason ${t('connect.cloud.publisher.reason.unknown')}`);
    expect(text).toContain(
      `Withdrawn after a rejection ${t('connect.cloud.publisher.status.draft_sent_before')} Why it was not accepted ${t('connect.cloud.publisher.quest_reason.eligibility_unclear')}`,
    );
    expectAccessible(html);
  });

  it('connect_0004: at the draft limit, "Write a new quest" is disabled and the sentence above it says why; drafts can still be edited', () => {
    const limit = CONNECT_LIMITS.drafts_per_publisher;
    const drafts = Array.from({ length: limit }, (_, i) => questRow({ title: `Draft ${i + 1}` }));
    for (const me of [PUBLISHER_VERIFIED, PUBLISHER_UNVERIFIED]) {
      const html = page(ready(me), quests(...drafts));
      const newQuest = buttons(body(html)).filter((b) => b.text === 'Write a new quest');
      expect(newQuest).toHaveLength(1);
      expect(newQuest[0].tag).toContain('disabled=""');
      expect(newQuest[0].tag).toContain('aria-describedby="cloud-quest-new-unavailable"');
      const sentence = t('connect.cloud.publisher.quests.draft_limit', { limit });
      expect(sentence).toBe(
        "You have reached the limit of 20 drafts that were never sent for review, so you cannot start a new quest. Delete a draft that was never sent for review. If your profile is verified (a reviewer checked your organization's identity), you can also send one for review.",
      );
      expect(textOf(from(html, 'cloud-quest-new-unavailable'))).toMatch(new RegExp(`^${escapeRegExp(`${sentence} Write a new quest`)}`));
      expect(html.indexOf('id="cloud-quest-new-unavailable"')).toBeLessThan(html.indexOf('id="cloud-quest-new"'));
      expect(buttonTexts(body(html)).filter((l) => l === 'Edit')).toHaveLength(limit);
      expectAccessible(html);
    }
    // One fewer draft (other quests do not count): "Write a new quest" can be pressed.
    const fewer = page(ready(PUBLISHER_VERIFIED), quests(...drafts.slice(1), questRow({ status: 'published', first_submitted_at: '2026-12-02T10:00:00+00:00' })));
    expect(fewer).not.toContain('cloud-quest-new-unavailable');
    const button = buttons(body(fewer)).find((b) => b.text === 'Write a new quest');
    expect(button?.tag).not.toContain('disabled');
    expect(button?.tag).not.toContain('aria-describedby');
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
