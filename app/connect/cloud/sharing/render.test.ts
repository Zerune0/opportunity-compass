/**
 * /connect/cloud/sharing 的界面（./sharing-view、./inbox）渲染成静态 HTML 后的检查（node 环境，没有 DOM）。
 * 开关和语言换成测试控制的值（同 ../render.test.ts）。
 *
 * - 开关关着：每一种状态都只渲染 ConnectUnavailable；身份没准备好时没有页面内容；每个账号都能用这个页面。
 * - 「What publishers see now」：读中、出错、还没分享过、关着（和「选择还存着」）、被审核人关掉（不说理由，保存只能关着）、
 *   开着（卡片）、开着但什么都没选；「Stop sharing」说清楚邀请会怎样；「Delete what I shared」说清楚区别，就地确认。
 * - 「Choose what to share」（决定 12）：每一项默认没选；不在词表里的词「Cannot be shared yet」；词表读不到时说用的是
 *   页面里的那份；保存时会存什么、发布者会看到什么（cardFromSettings）；13–17 岁没有说明、有勾选（决定 7）；成年人的说明
 *   像联系方式时说为什么；没有档案时说没有并链接到做档案的页面。
 * - 收到的邀请（决定 4、6）、屏蔽（决定 4）、「Your reports」。
 * - 页面上没有账号 id、显示名、学校、出生日期、证据链接或说明；一个 h1，标题按顺序，控件都有标签，id 不重复。
 * - 中文：本包的键已并入字典，显示字典里的中文并标 lang="zh"（期望值从字典取，且不等于英文源）；复用的已翻译的键标 zh。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReadyIdentity } from '../access';
import { ALL_READY, ME, STUDENT_13_17, STUDENT_18_PLUS } from '../fixtures';
import { OTHER_PUBLISHER, ownReport } from '../quests/fixtures';
import type { ReportActions } from '../quests/present';
import { expectAbsent, expectAccessible, links, textOf } from '../quests/render-helpers';
import type { IdentityState } from '../use-identity';
import type { CloudMessageKey } from '../messages';
import { formatCloudMessage, formatCloudMessageIn } from '../text';
import { blockRow, cardRow, INVITATION_ID, invitationRow, PRIVATE, profile, settingsRow, SHARE_HANDLE, unlistedInvitation } from './fixtures';
import { BUNDLED_VOCABULARY, EMPTY_DRAFT, initialDraft, invitationAnchor, unblockQuestion, vocabularyOf, type ShareDraft } from './present';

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

const { SharingView } = await import('./sharing-view');
const { ConnectUnavailable } = await import('../../unavailable');
type Data = Parameters<typeof SharingView>[0]['data'];
type Actions = Parameters<typeof SharingView>[0]['actions'];
type Source = Extract<Data['share'], { kind: 'ready' }>['value'];

afterEach(() => {
  state.open = true;
  state.locale = 'en';
});

const noop = () => {};
const REPORT: ReportActions = { open: noop, reason: noop, details: noop, cancel: noop, submit: noop };
const ACTIONS: Actions = {
  reloadShare: noop,
  reloadInvitations: noop,
  reloadBlocks: noop,
  reloadReports: noop,
  draft: { sharingOn: noop, skill: noop, shareInterests: noop, evidence: noop, note: noop, confirmed: noop, save: noop },
  stop: noop,
  askDelete: noop,
  cancelDelete: noop,
  confirmDelete: noop,
  respond: noop,
  askUnblock: noop,
  cancelUnblock: noop,
  confirmUnblock: noop,
  showMoreInvitations: noop,
  showMoreReports: noop,
  report: REPORT,
};
const ready = (identity: ReadyIdentity): IdentityState => ({ kind: 'ready', identity });
const ALL_CHOSEN: ShareDraft = {
  sharingOn: true,
  skills: ['Python', 'Data Analysis'],
  shareInterests: true,
  evidenceIds: [PRIVATE.evidenceId],
  note: 'Free on weekends.',
  confirmed: false,
};

function source(over: Partial<Source> = {}): Data['share'] {
  return {
    kind: 'ready',
    value: { profile: profile(), vocabulary: BUNDLED_VOCABULARY, settings: null, card: { kind: 'ready', value: null }, ...over },
  };
}

function data(over: Partial<Data> = {}): Data {
  return {
    share: source(),
    draft: EMPTY_DRAFT,
    saveProblem: null,
    askingDelete: false,
    invitations: { kind: 'ready', value: [] },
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
    ...over,
  };
}

const render = (identity: IdentityState, d: Data = data()) =>
  renderToStaticMarkup(createElement(SharingView, { identity, onRetry: noop, data: d, actions: ACTIONS }));
const unavailable = () => renderToStaticMarkup(createElement(ConnectUnavailable) as ReactElement);
const NOT_READY: IdentityState[] = [{ kind: 'loading' }, { kind: 'signed_out' }, { kind: 'no_account' }, { kind: 'error', code: 'error' }];
const EVERY_STATE: IdentityState[] = [{ kind: 'closed' }, ...NOT_READY, ...Object.values(ALL_READY).map(ready)];
const STUDENTS: [string, ReadyIdentity][] = [
  ['13–17', STUDENT_13_17],
  ['18+', STUDENT_18_PLUS],
];
const NEVER_ON_PAGE = [
  ME,
  OTHER_PUBLISHER,
  SHARE_HANDLE,
  PRIVATE.displayName,
  PRIVATE.school,
  PRIVATE.birthDate,
  PRIVATE.evidenceUrl,
  PRIVATE.evidenceDescription,
  'avery@example.com',
  PRIVATE.profileId,
  PRIVATE.evidenceId,
  'evidence-essay-2',
];
/** 一节（section）的 HTML。 */
const sectionOf = (html: string, id: string) => new RegExp(`<section id="${id}"[\\s\\S]*?</section>`).exec(html)?.[0] ?? '';
const between = (html: string, from: string, to: string) => {
  const start = html.indexOf(from);
  return start < 0 ? '' : html.slice(start, html.indexOf(to, start + from.length));
};

describe('gate closed: every state renders exactly ConnectUnavailable', () => {
  for (const identity of EVERY_STATE) {
    it(identity.kind === 'ready' ? `ready (${identity.identity.account.ageBand})` : identity.kind, () => {
      state.open = false;
      expect(render(identity)).toBe(unavailable());
    });
  }
});

describe('gate open, identity not ready: nothing of the page', () => {
  for (const identity of NOT_READY) {
    it(identity.kind, () => {
      const html = render(identity);
      expect(html).not.toContain('What publishers see now');
      expect(html).not.toContain('Choose what to share');
      expect(html).not.toContain('Publishers you blocked');
      expectAccessible(html);
    });
  }
});

describe('every account can use the page', () => {
  for (const [name, me] of Object.entries(ALL_READY)) {
    it(name, () => {
      const html = render(ready(me), data({ invitations: { kind: 'ready', value: [invitationRow(), unlistedInvitation({ id: 'x2' })] } }));
      expect(html).toContain('What publishers see now');
      expect(html).toContain('Choose what to share');
      expectAccessible(html);
      expectAbsent(html, NEVER_ON_PAGE);
    });
  }
});

describe('who can see a shared card (M4)', () => {
  it('says that the reviewers of this site can also see shared cards, and never says "only"', () => {
    const text = textOf(render(ready(STUDENT_13_17)));
    expect(text).toContain(
      'Publishers whose organization identity a reviewer checked can see a shared card, unless you blocked them. The reviewers of this site can also see shared cards. A card never shows your name, school or contact details.',
    );
    expect(text).not.toMatch(/\bOnly publishers\b/);
  });
});

describe('L7: every section heading can take the focus after "Try again"', () => {
  it('the four sections', () => {
    const html = render(ready(STUDENT_18_PLUS));
    for (const id of ['sharing-now', 'invitations', 'blocked-publishers', 'your-reports']) {
      expect(html).toMatch(new RegExp(`<h2 id="${id}-heading" tabindex="-1"`));
    }
  });
});

for (const [band, me] of STUDENTS) {
  const minor = me === STUDENT_13_17;
  describe(`both age bands: ${band}`, () => {
    const html = render(
      ready(me),
      data({
        share: source({ settings: settingsRow(), card: { kind: 'ready', value: cardRow() } }),
        draft: { ...ALL_CHOSEN, confirmed: minor },
        invitations: { kind: 'ready', value: [invitationRow()] },
        blocks: { kind: 'ready', value: [blockRow()] },
        reports: { kind: 'ready', value: [ownReport()] },
      }),
    );
    const text = textOf(html);

    it('the guardian sentence only for 13–17', () => {
      expect(text.includes('Talk with a parent, guardian or teacher before responding to any invitation.')).toBe(minor);
    });

    it('collaboration note: a text box for adults; a sentence for 13–17', () => {
      expect(html.includes('<textarea id="share-note"')).toBe(!minor);
      expect(text.includes('Accounts for ages 13 to 17 cannot share a collaboration note.')).toBe(minor);
      // The stored preview has a Note row only for adults.
      const stored = between(html, 'What will be stored when you save', 'What publishers would see');
      expect(textOf(stored).includes('Collaboration note')).toBe(!minor);
    });

    it('decision 7: the tick for 13–17 only, with its hint', () => {
      expect(html.includes('id="share-confirm"')).toBe(minor);
      expect(text.includes('I have talked with a parent, guardian or teacher about what I share here.')).toBe(minor);
      expect(text.includes('Needed for each save that keeps sharing on. It is not stored, and it is cleared after every save.')).toBe(minor);
      if (minor) expect(html).toMatch(/<input id="share-confirm" type="checkbox"[^>]*checked=""/);
    });

    it('decision 6: Accept only for adults; 13–17 get the official-link sentence', () => {
      const inbox = sectionOf(html, 'invitations');
      expect(inbox.includes(`id="${invitationAnchor(INVITATION_ID)}-accept"`)).toBe(!minor);
      expect(inbox).toContain(`id="${invitationAnchor(INVITATION_ID)}-decline"`);
      expect(inbox).toContain(`id="${invitationAnchor(INVITATION_ID)}-block"`);
      expect(textOf(inbox).includes('Accounts for ages 13 to 17 cannot accept invitations here.')).toBe(minor);
      if (minor) expect(textOf(inbox)).toContain('look at this invitation together with a parent, guardian or teacher');
    });

    it('the card publishers see now, and the preview of the choices', () => {
      expect(textOf(sectionOf(html, 'sharing-now'))).toContain('Sharing is on. Publishers can see this card: Skills python · Intermediate Interests Not shared. Evidence Not shared.');
      const preview = textOf(between(html, 'What publishers would see', 'Saving replaces everything'));
      expect(preview).toContain('Skills python · Intermediate data_analysis · Beginner');
      expect(preview).toContain('Interests robotics, biology');
      expect(preview).toContain('Evidence Project · Self-reported · Skills: python');
      expect(preview.includes('Free on weekends.')).toBe(!minor);
      // Evidence titles stay on this device: they are only in the list of choices, never in what is stored or shown.
      expect(preview).not.toContain(PRIVATE.evidenceTitle);
      expect(between(html, 'What will be stored when you save', 'What publishers would see')).not.toContain(PRIVATE.evidenceTitle);
    });

    it('accessible; no account id, name, school, birth date or contact detail on the page', () => {
      expectAccessible(html);
      expectAbsent(html, NEVER_ON_PAGE);
    });
  });
}

describe('what publishers see now', () => {
  const me = ready(STUDENT_18_PLUS);
  const now = (d: Data) => textOf(sectionOf(render(me, d), 'sharing-now'));

  it('loading and error (the form is not shown when the settings could not be read)', () => {
    const loading = render(me, data({ share: { kind: 'loading' } }));
    expect(loading).toContain('<p role="status"><span lang="en">Loading what you share now…</span></p>');
    expect(loading).toContain('<p role="status"><span lang="en">Loading your profile and the words Connect accepts…</span></p>');
    const failed = render(me, data({ share: { kind: 'error', code: 'error' } }));
    expect(textOf(sectionOf(failed, 'sharing-now'))).toMatch(/Problem: .* Try again/);
    expect(failed).toMatch(/role="alert"/);
    expect(failed).not.toContain('Choose what to share');
    expectAccessible(loading);
    expectAccessible(failed);
  });

  it('nothing shared yet', () => {
    const text = now(data());
    expect(text).toContain('You have not shared anything yet, so publishers see nothing.');
    expect(text).not.toContain('Stop sharing');
    expect(text).not.toContain('Delete what I shared');
  });

  it('off, with earlier choices still stored', () => {
    const d = data({ share: source({ settings: settingsRow({ sharing_on: false }) }) });
    const text = now(d);
    expect(text).toContain('Sharing is off, so publishers see no card.');
    expect(text).toContain('Your earlier choices are still stored, but they are not shared.');
    const html = render(me, d);
    expect(html).not.toContain('id="stop-sharing"');
    expect(html).toContain('id="delete-shared"');
  });

  it('locked by a reviewer: no reason shown, saving can only keep it off', () => {
    for (const me2 of [STUDENT_13_17, STUDENT_18_PLUS]) {
      const html = render(ready(me2), data({ share: source({ settings: settingsRow({ locked_by_review: true, sharing_on: false }) }) }));
      const text = textOf(html);
      expect(text).toContain('A reviewer turned sharing off for your account, so publishers see no card. The reason is not shown here. Saving can only keep sharing off.');
      expect(text).toContain('You can still save your choices, but sharing stays off.');
      expect(html).toMatch(/<input id="share-on" type="checkbox" disabled=""/);
      expect(html).not.toContain('id="share-confirm"');
      expect(textOf(between(html, 'What publishers would see', 'Saving replaces'))).toContain('Nothing, because a reviewer turned sharing off.');
      expectAccessible(html);
    }
  });

  it('on, but nothing chosen; on, but the card could not be read', () => {
    expect(now(data({ share: source({ settings: settingsRow({ skills: [], share_skills: false }) }) }))).toContain(
      'Sharing is on, but nothing is chosen, so publishers see no card.',
    );
    expect(now(data({ share: source({ settings: settingsRow(), card: { kind: 'error', code: 'error' } }) }))).toMatch(/Problem: .* Try again/);
  });

  it('Stop sharing says what happens to invitations; Delete says how it differs and asks in place', () => {
    const on = data({ share: source({ settings: settingsRow(), card: { kind: 'ready', value: cardRow() } }) });
    const html = render(me, on);
    const text = textOf(sectionOf(html, 'sharing-now'));
    expect(html).toMatch(/<button id="stop-sharing" type="button"[^>]*aria-describedby="stop-sharing-explain"/);
    expect(text).toContain('Invitations you have not answered are declined. Invitations you accepted stay as they are.');
    expect(text).toContain('Unlike Stop sharing, your choices are not kept, and invitations you accepted are declined too.');
    expect(html).not.toContain('delete-shared-question');

    const asking = render(me, { ...on, askingDelete: true });
    expect(asking).toMatch(/<div role="group" aria-labelledby="delete-shared-question"/);
    expect(asking).toMatch(/<p id="delete-shared-question" tabindex="-1"/);
    expect(textOf(asking)).toContain('Delete everything stored for your card? This cannot be undone.');
    expect(textOf(asking)).toContain('Yes, delete it');
    expect(asking).not.toContain('id="delete-shared"');
    expectAccessible(asking);
  });

  it('results are shown in the section as a status, problems as an alert', () => {
    const done = render(me, data({ notice: { anchor: 'sharing-now', tone: 'done', line: { key: 'connect.cloud.sharing.stop.done', values: {} } } }));
    expect(done).toMatch(/<p id="sharing-now-notice" tabindex="-1" role="status"/);
    const failed = render(me, data({ notice: { anchor: 'sharing-now', tone: 'problem', line: { key: 'connect.cloud.error.error_write', values: {} } } }));
    expect(failed).toMatch(/<p id="sharing-now-notice" tabindex="-1" role="alert"/);
    expect(textOf(failed)).toContain('Problem:');
  });
});

describe('choose what to share (decision 12)', () => {
  const me = ready(STUDENT_18_PLUS);

  it('every item starts switched off; nothing is stored or shown to publishers', () => {
    const html = render(me);
    const form = sectionOf(html, 'share-form');
    expect(form).not.toMatch(/checked=""/);
    const text = textOf(form);
    expect(text).toContain('every item starts switched off. Nothing leaves this device until you press Save.');
    expect(text).toContain('Sharing: off.');
    expect(text).toContain('Skills None chosen. Interests None chosen. Evidence None chosen. Collaboration note None chosen.');
    expect(text).toContain('Nothing, because sharing is off.');
    expect(text).toContain('Contact details, location, school name');
    expectAccessible(html);
  });

  it('lists the profile items, and the words that cannot be shared yet', () => {
    const text = textOf(sectionOf(render(me), 'share-form'));
    expect(text).toContain('Python · Intermediate');
    expect(text).toContain('Data Analysis · Beginner');
    expect(text).toContain('Cannot be shared yet, because these words are not on the list of words Connect accepts: Underwater Basket Weaving');
    expect(text).toContain('robotics, biology');
    expect(text).toContain('accepts: Knitting Circle');
    expect(text).toContain(PRIVATE.evidenceTitle);
    expect(text).toContain('Project · Self-reported · Skills: python');
    expect(text).toContain('accepts: Soldering Secrets');
    expect(text).toContain('Publishers see the kind and status of your evidence, never its title.');
  });

  it('the bundled list is announced; the database list is not', () => {
    expect(textOf(render(me))).toContain('The list of words Connect accepts could not be loaded, so the list built into this page is used.');
    const db = vocabularyOf({ ok: true, value: ['python', 'knitting_circle'] });
    const text = textOf(render(me, data({ share: source({ vocabulary: db }) })));
    expect(text).not.toContain('could not be loaded');
    expect(text).not.toContain('accepts: Knitting Circle');
    expect(text).toContain('accepts: Data Analysis');
  });

  it('chosen items: what will be stored, and the card publishers would see', () => {
    const html = render(me, data({ draft: ALL_CHOSEN }));
    const form = sectionOf(html, 'share-form');
    expect((form.match(/checked=""/g) ?? []).length).toBe(5);
    const text = textOf(form);
    expect(text).toContain('Sharing: on.');
    expect(text).toContain('What publishers would see Skills python · Intermediate data_analysis · Beginner Interests robotics, biology');
    const empty = textOf(sectionOf(render(me, data({ draft: { ...EMPTY_DRAFT, sharingOn: true } })), 'share-form'));
    expect(empty).toContain('Nothing, because no item is chosen.');
  });

  it('adults: a note that looks like contact details is explained, plainly', () => {
    const html = render(me, data({ draft: { ...ALL_CHOSEN, note: 'Email me at avery@example.com' } }));
    expect(html).toMatch(/<textarea id="share-note"[^>]*aria-describedby="share-note-problem"/);
    const problem = textOf(between(html, 'id="share-note-problem"', '</p>'));
    expect(problem).toContain('This note looks like it contains contact details, such as an email address, a web address or a phone number, so it will not be saved or shared.');
    // The refused note is neither stored nor shown to publishers.
    const preview = between(html, 'What will be stored when you save', 'Saving replaces');
    expect(preview).not.toContain('avery@example.com');
  });

  it('save: problem as an alert next to the button; result as a status; busy disables the controls', () => {
    const problem = render(me, data({ saveProblem: { key: 'connect.cloud.error.adult_confirmation_required', values: {} } }));
    expect(problem).toMatch(/<p id="share-form-problem" role="alert" tabindex="-1"/);
    const done = render(me, data({ notice: { anchor: 'share-form', tone: 'done', line: { key: 'connect.cloud.sharing.form.saved_on', values: {} } } }));
    expect(done).toMatch(/<p id="share-form-notice" tabindex="-1" role="status"/);
    expect(textOf(done)).toContain('Saved. Your card is shared exactly as in the preview.');
    const busy = sectionOf(render(me, data({ busy: true })), 'share-form');
    for (const control of busy.match(/<(input|textarea|button)\b[^>]*>/g) ?? []) expect(control).toMatch(/disabled=""/);
  });

  it('M2: a return visit starts from what is stored, and says stored evidence will be replaced', () => {
    const stored = settingsRow({
      share_interests: true,
      interests: ['robotics'],
      share_evidence: true,
      evidence: [{ kind: 'project', status: 'self_reported', skills: ['python'] }],
    });
    const html = render(me, data({ share: source({ settings: stored }), draft: initialDraft(stored, profile(), BUNDLED_VOCABULARY) }));
    const form = sectionOf(html, 'share-form');
    const text = textOf(form);
    expect(text).toContain('Your choices start from what you shared before: items that are still in the profile on this device start ticked.');
    expect(text).not.toContain('every item starts switched off');
    expect(text).toContain(
      'You shared evidence before. It cannot be matched to the evidence on this device, so none is ticked here. When you save, the evidence you share is replaced by what is ticked here.',
    );
    // Switch, Python and "Share my interests" are ticked; the evidence is not.
    const ticked = (id: string) => new RegExp(`<input id="${id}" type="checkbox"[^>]*checked=""`);
    expect(form).toMatch(ticked('share-on'));
    expect(form).toMatch(ticked('share-skill-0'));
    expect(form).not.toMatch(ticked('share-skill-1'));
    expect(form).toMatch(ticked('share-interests'));
    expect(form).not.toMatch(ticked('share-evidence-\\d'));
    expect(textOf(between(html, 'What will be stored when you save', 'What publishers would see'))).toContain(
      'Sharing: on. Skills python · Intermediate Interests robotics, biology Evidence None chosen.',
    );
    expect((form.match(/checked=""/g) ?? []).length).toBe(3);
    // Nothing stored as evidence: no such sentence.
    expect(textOf(render(me, data({ share: source({ settings: settingsRow() }) })))).not.toContain('You shared evidence before.');
    expectAccessible(html);
  });

  it('L1: locked by a reviewer while the page was open: the switch and what will be stored both say off', () => {
    const locked = settingsRow({ locked_by_review: true, sharing_on: false });
    const html = render(me, data({ share: source({ settings: locked }), draft: { ...ALL_CHOSEN, sharingOn: false } }));
    expect(html).toMatch(/<input id="share-on" type="checkbox" disabled=""/);
    const stored = textOf(between(html, 'What will be stored when you save', 'What publishers would see'));
    expect(stored).toContain('Sharing: off.');
    expect(stored).not.toContain('Sharing: on.');
  });

  it('no profile on this device: says so and links to where the profile is made', () => {
    const html = render(me, data({ share: source({ profile: null }) }));
    const form = sectionOf(html, 'share-form');
    expect(textOf(form)).toContain('There is no profile on this device, so there is nothing to choose from yet.');
    expect(links(form)).toEqual([{ href: '/passport', text: 'Open Skill Passport to create or load a profile', tag: expect.any(String) }]);
    expect(form).not.toContain('<form');
    expectAccessible(html);
  });

  it('a profile with nothing in it', () => {
    const text = textOf(render(me, data({ share: source({ profile: profile({ skills: null, interests: [], evidence: [] }) }) })));
    expect(text).toContain('Your profile has no skills yet.');
    expect(text).toContain('Your profile has no interests yet.');
    expect(text).toContain('Your profile has no evidence yet.');
  });
});

describe('invitations (decisions 4, 6)', () => {
  const me = ready(STUDENT_18_PLUS);
  const inbox = (d: Data, who: IdentityState = me) => sectionOf(render(who, d), 'invitations');

  it('loading, error, none', () => {
    expect(inbox(data({ invitations: { kind: 'loading' } }))).toContain('Loading your invitations…');
    expect(textOf(inbox(data({ invitations: { kind: 'error', code: 'bad_response' } })))).toMatch(/Problem: .* Try again/);
    expect(textOf(inbox(data()))).toContain('No invitations.');
    expect(textOf(inbox(data()))).toContain('Invitations carry no contact details.');
  });

  it('listed: title, who sent it, dates, status, the marker and the official link', () => {
    const html = inbox(data({ invitations: { kind: 'ready', value: [invitationRow()] } }));
    const text = textOf(html);
    // S3: blocking is not invisible to the publisher.
    expect(text).toContain('The publisher can see that its invitations to you were blocked.');
    expect(text).toContain('Summer water-quality survey User-posted Not officially verified by Opportunity Compass.');
    expect(text).toContain('From Riverside Ecology Lab · Research group');
    expect(text).toContain("a reviewer checked its organization's identity, nothing more.");
    expect(text).toContain('Sent on 2026-12-06');
    expect(text).toContain('Apply by 2027-05-01');
    expect(text).toContain('Status Waiting for your answer');
    const official = links(html).filter((l) => l.href === 'https://example.org/water-survey');
    expect(official).toHaveLength(1);
    expect(official[0].tag).toMatch(/target="_blank" rel="noopener noreferrer"/);
    expect(text).toContain('Blocking stops this publisher from seeing your card or inviting you');
    expect(text).toContain('Report this invitation');
    expect(text).toContain('Report this publisher');
  });

  it('decision 4: anything no longer listed shows no title, no name and no link', () => {
    const rows = [
      unlistedInvitation(),
      invitationRow({ id: 'i2', quest_status: 'in_review' }),
      invitationRow({ id: 'i3', publisher_status: 'suspended', publisher_name: null, publisher_kind: null }),
    ];
    for (const who of [ready(STUDENT_13_17), me]) {
      const html = inbox(data({ invitations: { kind: 'ready', value: rows } }), who);
      const text = textOf(html);
      expect(text.match(/This opportunity is no longer available\./g)).toHaveLength(3);
      expect(text.match(/Invitation sent on 2026-12-06/g)).toHaveLength(3);
      expect(text).not.toContain('Summer water-quality survey');
      expect(text).not.toContain('Riverside Ecology Lab');
      expect(links(html)).toEqual([]);
      expect(html).not.toMatch(/-accept"/);
      expect(text).not.toContain('Accounts for ages 13 to 17 cannot accept');
    }
  });

  it('decision 6: accepted says to continue through the official link', () => {
    const text = textOf(inbox(data({ invitations: { kind: 'ready', value: [invitationRow({ status: 'accepted' })] } })));
    expect(text).toContain("Accepted. Continue through the opportunity's official link.");
    expect(text).toContain('Status Accepted');
  });

  it('L5: past its deadline (by today) the opportunity is no longer available: no title, name or link', () => {
    for (const who of [ready(STUDENT_13_17), me]) {
      for (const status of ['pending', 'accepted'] as const) {
        const late = inbox(data({ invitations: { kind: 'ready', value: [invitationRow({ quest_deadline: '2026-12-01', status })] } }), who);
        const text = textOf(late);
        expect(text).toContain('Invitation sent on 2026-12-06');
        expect(text).toContain('This opportunity is no longer available.');
        expect(text).not.toContain('Summer water-quality survey');
        expect(text).not.toContain('Riverside Ecology Lab');
        expect(text).not.toContain('Continue through');
        expect(text).not.toContain('cannot accept invitations here');
        expect(links(late)).toEqual([]);
        expect(late).not.toMatch(/-accept"/);
      }
    }
  });

  it('L6: an official link whose address looks unsafe is neither a link nor shown', () => {
    for (const url of ['https://example.org/\u202efdp.exe', 'https://exa mple.org', 'http://example.org/x', 'https://good.example@evil.example/']) {
      const html = inbox(data({ invitations: { kind: 'ready', value: [invitationRow({ quest_source_url: url })] } }));
      const text = textOf(html);
      expect(links(html), url).toEqual([]);
      expect(text).toContain('The link is not shown because its address looks unsafe.');
      expect(text).not.toContain('Link address');
      expect(html).not.toContain(url);
      // The rest of the invitation is still shown.
      expect(text).toContain('Summer water-quality survey');
    }
  });

  it('20 at a time, with "Show more"', () => {
    const rows = Array.from({ length: 25 }, (_, i) => invitationRow({ id: `inv-${i}` }));
    const html = inbox(data({ invitations: { kind: 'ready', value: rows } }));
    expect((html.match(/<article /g) ?? []).length).toBe(20);
    expect(textOf(html)).toContain('Showing 20 of 25 invitations.');
    expect(textOf(html)).toContain('Show more invitations');
  });

  it('the result of an answer is shown on the invitation', () => {
    const anchor = invitationAnchor(INVITATION_ID);
    const html = inbox(
      data({
        invitations: { kind: 'ready', value: [invitationRow({ status: 'blocked' })] },
        notice: { anchor, tone: 'done', line: { key: 'connect.cloud.sharing.inbox.blocked', values: {} } },
      }),
    );
    expect(html).toMatch(new RegExp(`<p id="${anchor}-notice" tabindex="-1" role="status"`));
    expect(textOf(html)).toContain('Blocked. This publisher can no longer see your card or invite you.');
  });
});

describe('blocks (decision 4)', () => {
  const me = ready(STUDENT_13_17);
  const blocks = (d: Data) => sectionOf(render(me, d), 'blocked-publishers');

  it('loading, error, empty; the intro says what unblocking does and does not do', () => {
    expect(blocks(data({ blocks: { kind: 'loading' } }))).toContain('Loading the publishers you blocked…');
    expect(textOf(blocks(data({ blocks: { kind: 'error', code: 'error' } })))).toMatch(/Problem: .* Try again/);
    const text = textOf(blocks(data()));
    expect(text).toContain('You have not blocked any publisher.');
    expect(text).toContain('Invitations you blocked are not reopened: they are listed as declined. Unblocking does not withdraw a report you sent.');
  });

  it('the name only when readable, otherwise "A publisher you blocked"', () => {
    const html = blocks(data({ blocks: { kind: 'ready', value: [blockRow(), blockRow({ publisher_id: 'p2', publisher_name: null })] } }));
    const text = textOf(html);
    expect(text).toContain('Riverside Ecology Lab Blocked on 2026-12-03 Unblock');
    expect(text).toContain('A publisher you blocked Blocked on 2026-12-03 Unblock');
    expect(html).toMatch(/<button id="block-0-unblock" type="button"[^>]*aria-describedby="block-0-name"/);
    expect(html).not.toContain('p2');
  });

  it('unblock asks in place', () => {
    const html = render(me, data({ blocks: { kind: 'ready', value: [blockRow()] }, unblocking: unblockQuestion([blockRow()], OTHER_PUBLISHER) }));
    const section = sectionOf(html, 'blocked-publishers');
    expect(section).toMatch(/<p id="block-0-question" tabindex="-1"/);
    expect(section).toMatch(/<div role="group" aria-labelledby="block-0-question" aria-describedby="block-0-name"/);
    expect(textOf(section)).toContain('Unblock this publisher? It can see your card again while you share it, and invite you again. Yes, unblock Cancel');
    expect(section).not.toContain('id="block-0-unblock"');
    expectAccessible(html);
    expectAbsent(html, [OTHER_PUBLISHER]);
  });

  it('M1: the question is shown on the publisher it was asked about, and not at all once the list changed', () => {
    const X = blockRow();
    const Y = blockRow({ publisher_id: '00000000-0000-4000-8000-0000000000c9', publisher_name: null });
    const askedOnX = unblockQuestion([X], X.publisher_id);
    const changed = sectionOf(render(me, data({ blocks: { kind: 'ready', value: [Y, X] }, unblocking: askedOnX })), 'blocked-publishers');
    expect(changed).not.toContain('-question');
    expect(changed).toContain('id="block-0-unblock"');
    expect(changed).toContain('id="block-1-unblock"');
    const second = sectionOf(render(me, data({ blocks: { kind: 'ready', value: [Y, X] }, unblocking: unblockQuestion([Y, X], X.publisher_id) })), 'blocked-publishers');
    expect(second).toContain('id="block-1-question"');
    expect(second).toContain('id="block-0-unblock"');
    expect(second).not.toContain('id="block-1-unblock"');
  });
});

describe('your reports', () => {
  it('Open / Closed', () => {
    const html = render(ready(STUDENT_18_PLUS), data({ reports: { kind: 'ready', value: [ownReport({ target_kind: 'invitation', status: 'closed' })] } }));
    expect(textOf(sectionOf(html, 'your-reports'))).toContain('About an invitation Reason Asks for money, a fee or a payment in advance Sent on 2026-12-05 Status Closed');
  });
});

/** 与 React 渲染文字时的转义一致，用来在 HTML 里找从字典取出的句子。 */
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
/** 中文模式下这个键：字典里的中文（不等于英文源，证明真的翻译了），在标 lang="zh" 的 span 里。 */
const zhSpan = (key: CloudMessageKey): string => {
  const zh = formatCloudMessageIn('zh', key);
  expect(zh, key).not.toBe(formatCloudMessage(key));
  return `<span lang="zh">${escapeHtml(zh)}</span>`;
};

describe('Chinese: this package\'s keys are translated (Chinese, marked lang="zh"); reused translated keys are zh', () => {
  it('sharing page', () => {
    state.locale = 'zh';
    const html = render(ready(STUDENT_13_17), data({ invitations: { kind: 'ready', value: [invitationRow()] } }));
    expect(html).toContain(zhSpan('connect.cloud.sharing.now.heading'));
    expect(html).toContain(zhSpan('connect.cloud.quests.publisher_verified'));
    expect(html).not.toContain('<span lang="en">This publisher is marked verified: a reviewer checked its organization&#x27;s identity, nothing more.</span>');
    expect(html).toMatch(/<span lang="zh">[^<]*家长[^<]*<\/span>/);
    expect(html).toContain('<span lang="zh">用户发布</span>');
  });
});
