/**
 * ./step-flow 的纯函数，和三个长页面在服务器渲染（第一次渲染）时显示哪一块：
 * - 发布者：默认在「任务」，资料收成摘要和「Change」；表单只有打开时才能去（不能去时是文字，不是按钮）；表单开着时显示表单。
 * - 分享：默认「What publishers see now」；有等回应的邀请时步骤条写着几条；其余的块在页面里但 hidden。
 * - 人才卡片：默认「卡片」。
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PUBLISHER_SUSPENDED, PUBLISHER_VERIFIED, STUDENT_18_PLUS } from './fixtures';
import { cloudStepStates, currentStep, hashTarget, stepOfHash, type CloudStepDef } from './step-flow';

vi.mock('@/lib/connect/cloud/gate', () => ({ connectCloudOpen: () => true }));

const STEPS: CloudStepDef<'a' | 'b' | 'c'>[] = [
  { key: 'a', label: 'connect.cloud.publisher.profile.heading' },
  { key: 'b', label: 'connect.cloud.publisher.quests.heading' },
  { key: 'c', label: 'connect.cloud.publisher.editor.heading_new', locked: true },
];

describe('cloudStepStates', () => {
  it('ordered: before the current one is completed, a locked one is upcoming, the rest available', () => {
    expect(cloudStepStates(STEPS, 'b', true)).toEqual(['completed', 'current', 'upcoming']);
    expect(cloudStepStates(STEPS, 'a', true)).toEqual(['current', 'available', 'upcoming']);
    expect(cloudStepStates(STEPS.map((s) => ({ ...s, locked: false })), 'c', true)).toEqual(['completed', 'completed', 'current']);
  });

  it('not ordered: nothing is "completed"', () => {
    expect(cloudStepStates(STEPS, 'b', false)).toEqual(['available', 'current', 'upcoming']);
  });
});

describe('stepOfHash', () => {
  it('reads #<prefix>-<step> for this page only', () => {
    expect(stepOfHash('#publisher-quests', 'publisher', ['profile', 'quests'])).toBe('quests');
    expect(stepOfHash('publisher-profile', 'publisher', ['profile', 'quests'])).toBe('profile');
    expect(stepOfHash('#publisher-nope', 'publisher', ['profile', 'quests'])).toBeNull();
    expect(stepOfHash('#sharing-now', 'publisher', ['profile', 'quests'])).toBeNull();
    expect(stepOfHash('', 'publisher', ['profile'])).toBeNull();
  });
});

describe('currentStep', () => {
  it('falls back when the chosen step is gone (the settings could not be read) or locked (the form closed)', () => {
    expect(currentStep(STEPS, 'b', 'b')).toBe('b');
    expect(currentStep(STEPS, 'c', 'b')).toBe('b'); // locked
    expect(currentStep(STEPS.filter((x) => x.key !== 'a'), 'a', 'b')).toBe('b'); // no longer in the list: never a blank page
  });
});

describe('hashTarget', () => {
  const owners: Record<string, string> = { 'invitation-1': 'invitations' };
  const ownerOfId = (id: string) => owners[id] ?? null;
  const keys = ['now', 'choose', 'invitations', 'reports'] as const;

  it('a step, an element inside a step, or "wait" while the element is not in the page yet', () => {
    expect(hashTarget('#sharing-choose', 'sharing', keys, ownerOfId)).toEqual({ kind: 'step', step: 'choose' });
    expect(hashTarget('#invitation-1', 'sharing', keys, ownerOfId)).toEqual({ kind: 'element', step: 'invitations', id: 'invitation-1' });
    // The invitations are still loading: look again once they are read (the page passes recheck).
    expect(hashTarget('#invitation-2', 'sharing', keys, ownerOfId)).toEqual({ kind: 'wait', id: 'invitation-2' });
  });

  it('nothing for no hash, another step name of this page, or a broken escape', () => {
    expect(hashTarget('', 'sharing', keys, ownerOfId)).toEqual({ kind: 'none' });
    expect(hashTarget('#sharing-nope', 'sharing', keys, ownerOfId)).toEqual({ kind: 'none' });
    expect(hashTarget('#%E0%A4%A', 'sharing', keys, ownerOfId)).toEqual({ kind: 'none' });
  });
});

const { PublisherView } = await import('./publisher/publisher-view');
const { IDLE_PUBLISHER_ACTIONS, emptyQuestForm, initialPublisherState } = await import('./publisher/present');
const { SharingView } = await import('./sharing/sharing-view');
const { BUNDLED_VOCABULARY, EMPTY_DRAFT } = await import('./sharing/present');
const { invitationRow, profile } = await import('./sharing/fixtures');
const { TalentView } = await import('./talent/talent-view');
const { IDLE_TALENT_ACTIONS, initialTalentState } = await import('./talent/present');

/** data-cloud-step-<prefix>="<step>" → hidden or not. */
function panels(html: string, prefix: string): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const m of html.matchAll(new RegExp(`<div data-cloud-step-${prefix}="([a-z]+)"([^>]*)>`, 'g'))) out[m[1]] = !/\bhidden=""/.test(m[2]);
  return out;
}
const bar = (html: string, prefix: string) => /<nav id="([a-z]+)-steps"[\s\S]*?<\/nav>/.exec(html.slice(html.indexOf(`id="${prefix}-steps"`) - 5))?.[0] ?? '';

describe('the publisher page', () => {
  const quests = { quests: { status: 'ready' as const, value: [] }, today: '2026-12-07' };
  const render = (s: object) =>
    renderToStaticMarkup(
      createElement(PublisherView, {
        identity: { kind: 'ready', identity: PUBLISHER_VERIFIED },
        onRetry: () => {},
        state: { ...initialPublisherState(), ...quests, ...s },
        actions: IDLE_PUBLISHER_ACTIONS,
      }),
    );

  it('starts on the quests; the profile is a summary with Change; the form cannot be opened from the bar', () => {
    const html = render({});
    expect(panels(html, 'publisher')).toEqual({ profile: false, quests: true, editor: false });
    const nav = bar(html, 'publisher');
    expect(nav).toMatch(/aria-label="Parts of this page"/);
    expect(nav).toMatch(/aria-current="step"[^>]*>[\s\S]*?Your quests/);
    expect(nav).toMatch(/Your publisher profile[\s\S]*?\(<span lang="en">Completed<\/span>\)/);
    // The form's step is text, not a button, until the form is open.
    expect(nav).toMatch(/<span class="[^"]*border-dashed[^"]*">[\s\S]*?New quest[\s\S]*?Not available yet/);
    expect((nav.match(/<button/g) ?? []).length).toBe(2);
    expect(html).toMatch(/Change<\/span><span class="sr-only">: <span lang="en">Your publisher profile/);
  });

  it('with the form open, the form is the current step', () => {
    const html = render({ editor: { questId: null, form: emptyQuestForm(), problems: [], heading: null } });
    expect(panels(html, 'publisher')).toEqual({ profile: false, quests: false, editor: true });
    expect((bar(html, 'publisher').match(/<button/g) ?? []).length).toBe(3);
  });

  it('a suspended publisher starts on the profile, which says what they can still do', () => {
    const html = renderToStaticMarkup(
      createElement(PublisherView, {
        identity: { kind: 'ready', identity: PUBLISHER_SUSPENDED },
        onRetry: () => {},
        state: { ...initialPublisherState(), ...quests },
        actions: IDLE_PUBLISHER_ACTIONS,
      }),
    );
    expect(panels(html, 'publisher')).toEqual({ profile: true, quests: false, editor: false });
  });

  it('editing the profile opens on the profile', () => {
    expect(panels(render({ profile: { ...initialPublisherState().profile, editing: true } }), 'publisher')).toEqual({
      profile: true,
      quests: false,
      editor: false,
    });
  });
});

describe('the sharing page', () => {
  const render = (invitations: ReturnType<typeof invitationRow>[]) =>
    renderToStaticMarkup(
      createElement(SharingView, {
        identity: { kind: 'ready', identity: STUDENT_18_PLUS },
        onRetry: () => {},
        data: {
          share: { kind: 'ready', value: { profile: profile(), vocabulary: BUNDLED_VOCABULARY, settings: null, card: { kind: 'ready', value: null } } },
          draft: EMPTY_DRAFT,
          saveProblem: null,
          askingDelete: false,
          invitations: { kind: 'ready', value: invitations },
          today: '2026-12-07',
          shownInvitations: 20,
          blocks: { kind: 'ready', value: [] },
          unblocking: null,
          reports: { kind: 'ready', value: [] },
          shownReports: 20,
          notice: null,
          focus: null,
          form: null,
          reportedToday: 0,
          busy: false,
        },
        actions: new Proxy({}, { get: () => () => {} }) as never,
      }),
    );

  it('starts on what publishers see now, with a button to the form; the other parts are hidden, not removed', () => {
    const html = render([]);
    expect(panels(html, 'sharing')).toEqual({ now: true, choose: false, invitations: false, reports: false });
    expect(bar(html, 'sharing')).toMatch(/>Invitations</);
    expect(html).toContain('Weather station for Northside'); // the form is in the page (hidden), so nothing typed is lost
  });

  it('says how many invitations wait for an answer', () => {
    const html = render([invitationRow(), invitationRow({ id: '00000000-0000-4000-8000-00000000f002', status: 'accepted' })]);
    expect(bar(html, 'sharing')).toContain('Invitations (1 waiting)');
  });
});

describe('the talent page', () => {
  it('starts on the cards', () => {
    const html = renderToStaticMarkup(
      createElement(TalentView, {
        identity: { kind: 'ready', identity: PUBLISHER_VERIFIED },
        onRetry: () => {},
        state: initialTalentState(20),
        actions: IDLE_TALENT_ACTIONS,
      }),
    );
    expect(panels(html, 'talent')).toEqual({ cards: true, sent: false, reports: false });
  });
});
