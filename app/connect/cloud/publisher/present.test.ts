/**
 * ./present 的纯函数：资料表单、任务表单、问题的句子、任务的状态与操作、每日的次数、焦点。
 * 每一句产生的话都检查：键在目录里、参数与占位符一一对应、类型与示例相同（../messages 的 CONNECT_CLOUD_META）。
 */
import { describe, expect, it } from 'vitest';
import { CONNECT_LIMITS, CONNECT_MAX, type CloudQuestProblem, type QuestStatus } from '@/lib/connect/cloud/rules';
import { publisherRow } from '../fixtures';
import { CONNECT_CLOUD_MESSAGES, CONNECT_CLOUD_META } from '../messages';
import { formatCloudMessage, type CloudLine } from '../text';
import { questRow, TODAY } from './fixtures';
import {
  dailyLine,
  deadlineLine,
  deleteProblemLine,
  draftProblems,
  emptyProfileForm,
  emptyQuestForm,
  fieldsWithProblems,
  firstNewQuest,
  focusOn,
  initialPublisherState,
  PAGE_SIZE,
  paymentWarnings,
  problemsFor,
  profileFormOf,
  profileInputOf,
  profileProblemLine,
  profileProblemsOf,
  profileSaveResets,
  PROFILE_FIELDS,
  QUEST_FIELD_LABELS,
  QUEST_FIELD_NAMES,
  QUEST_FIELDS,
  QUEST_FORM_GROUPS,
  questAbilities,
  questContentOf,
  questFormOf,
  questGroups,
  questProblemLine,
  questStatusLine,
  questTitle,
  readProblemLine,
  shownOf,
  submitProblems,
  updateProblemLine,
  withdrawQuestion,
  withQuest,
  writeProblemLine,
} from './present';

const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

/** 一句话：键在目录里，参数正好是占位符，类型与示例相同，渲染后没有剩下的占位符。 */
function expectWellFormed(line: CloudLine) {
  expect(Object.prototype.hasOwnProperty.call(CONNECT_CLOUD_MESSAGES, line.key), line.key).toBe(true);
  expect(Object.keys(line.values).sort(), line.key).toEqual(placeholders(CONNECT_CLOUD_MESSAGES[line.key]));
  const sample = CONNECT_CLOUD_META[line.key].sample;
  for (const [name, value] of Object.entries(line.values)) expect(typeof value, `${line.key} ${name}`).toBe(typeof sample[name]);
  expect(formatCloudMessage(line.key, line.values)).not.toMatch(/\{\w+\}/);
}

const say = (line: CloudLine) => formatCloudMessage(line.key, line.values);

describe('publisher profile form', () => {
  it('an empty form needs a name and a kind; the website and description are optional', () => {
    const problems = profileProblemsOf(emptyProfileForm());
    expect(problems).toEqual([
      { field: 'display_name', code: 'required' },
      { field: 'kind', code: 'required' },
    ]);
    expect(problems.map(profileProblemLine).map(say)).toEqual(['Enter a name.', 'Choose one.']);
  });

  it('each problem has its own sentence, with the limit from CONNECT_MAX', () => {
    const form = { display_name: 'A', kind: 'student_club' as const, organization_url: 'http://example.org', description: 'x'.repeat(1001) };
    const problems = profileProblemsOf(form);
    expect(problems).toEqual([
      { field: 'display_name', code: 'too_short' },
      { field: 'organization_url', code: 'not_https' },
      { field: 'description', code: 'too_long' },
    ]);
    const lines = problems.map(profileProblemLine);
    lines.forEach(expectWellFormed);
    expect(lines.map(say)).toEqual([
      `Use at least ${CONNECT_MAX.publisher_name_min} characters.`,
      'Use a full link that starts with https:// and has no spaces.',
      `Keep this to ${CONNECT_MAX.publisher_description} characters or fewer.`,
    ]);
    expect(say(profileProblemLine({ field: 'display_name', code: 'too_long' }))).toBe(`Keep this to ${CONNECT_MAX.publisher_name} characters or fewer.`);
    expect(say(profileProblemLine({ field: 'organization_url', code: 'too_long' }))).toBe(`Keep this to ${CONNECT_MAX.publisher_url} characters or fewer.`);
    expect(say(profileProblemLine({ field: 'kind', code: 'out_of_range' }))).toBe('Choose one from the list.');
    expect(say(profileProblemLine({ field: 'description', code: 'out_of_range' }))).toBe('This is not accepted. Check what you entered.');
  });

  it('the input sent: blank website and description become null; the rest is sent as typed', () => {
    const form = { display_name: ' Riverside Robotics Club ', kind: 'student_club' as const, organization_url: '   ', description: '' };
    expect(profileProblemsOf(form)).toEqual([]);
    expect(profileInputOf(form)).toEqual({ displayName: ' Riverside Robotics Club ', kind: 'student_club', organizationUrl: null, description: null });
    const filled = { ...form, organization_url: 'https://example.org', description: 'A club.' };
    expect(profileInputOf(filled)).toMatchObject({ organizationUrl: 'https://example.org', description: 'A club.' });
  });

  it('the form starts from the current profile; empty optional fields are empty strings', () => {
    expect(profileFormOf(publisherRow())).toEqual({
      display_name: 'Riverside Robotics Club',
      kind: 'student_club',
      organization_url: 'https://example.org/robotics',
      description: 'A school robotics club.',
    });
    expect(profileFormOf(publisherRow({ organization_url: null, description: null }))).toMatchObject({ organization_url: '', description: '' });
  });

  it('saving a verified profile with a change resets it (decision 9); unchanged or not verified does not', () => {
    const verified = publisherRow({ status: 'verified' });
    expect(profileSaveResets(verified, profileFormOf(verified))).toBe(false);
    expect(profileSaveResets(verified, { ...profileFormOf(verified), display_name: '  Riverside Robotics Club  ' })).toBe(false);
    expect(profileSaveResets(verified, { ...profileFormOf(verified), display_name: 'Riverside Robots' })).toBe(true);
    expect(profileSaveResets(verified, { ...profileFormOf(verified), description: '' })).toBe(true);
    const unverified = publisherRow();
    expect(profileSaveResets(unverified, { ...profileFormOf(unverified), display_name: 'Other' })).toBe(false);
  });

  it('fieldsWithProblems keeps the form order without repeats', () => {
    expect(
      fieldsWithProblems(
        [
          { field: 'description', code: 'too_long' },
          { field: 'display_name', code: 'required' },
          { field: 'description', code: 'out_of_range' },
        ],
        PROFILE_FIELDS,
      ),
    ).toEqual(['display_name', 'description']);
  });
});

describe('quest form', () => {
  it('a stored quest becomes a form and back without change', () => {
    const q = questRow();
    const back = questContentOf(questFormOf(q));
    for (const f of QUEST_FIELDS) expect(back[f], f).toEqual(q[f]);
  });

  it('blank text, no choice and empty dates or numbers are null; a number that is not one is NaN (not sent)', () => {
    const form = { ...emptyQuestForm(), title: '   ', goal: '\n', hours_per_week: 'two', pay_usd: ' 15 ' };
    const content = questContentOf(form);
    expect(content).toMatchObject({ title: null, goal: null, category: null, format: null, start_date: null, deadline: null, pay_usd: 15 });
    expect(content.hours_per_week).toBeNaN();
    expect(draftProblems(content, TODAY)).toEqual([{ field: 'hours_per_week', code: 'out_of_range' }]);
  });

  it('a draft can be saved with missing parts; only the problems that cannot be stored block it', () => {
    expect(draftProblems(questContentOf(emptyQuestForm()), TODAY)).toEqual([]);
    const bad = { ...emptyQuestForm(), title: 'x'.repeat(CONNECT_MAX.quest_title + 1), start_date: '2027-02-01', end_date: '2027-01-01', source_url: 'example.org' };
    expect(draftProblems(questContentOf(bad), TODAY).map((p) => `${p.field}:${p.code}`)).toEqual([
      'title:too_long',
      'end_date:end_before_start',
      'source_url:not_https',
    ]);
  });

  it('sending for review needs every required part, both confirmations and a deadline that has not passed', () => {
    const problems = submitProblems(questContentOf({ ...emptyQuestForm(), format: 'in_person', deadline: '2026-12-06' }), TODAY);
    expect(problems.map((p) => `${p.field}:${p.code}`)).toEqual([
      'title:required',
      'goal:required',
      'category:required',
      'eligibility:required',
      'location:required',
      'schedule:required',
      'compensation:required',
      'no_fee:must_confirm',
      'no_upfront_payment:must_confirm',
      'deadline:deadline_passed',
      'source_url:required',
    ]);
    expect(submitProblems(questRow(), TODAY)).toEqual([]);
  });

  it('every quest problem has a sentence in plain words', () => {
    const cases: [CloudQuestProblem, string][] = [
      [{ field: 'title', code: 'required' }, 'Fill this in.'],
      [{ field: 'category', code: 'required' }, 'Choose one.'],
      [{ field: 'format', code: 'required' }, 'Choose one.'],
      [{ field: 'location', code: 'required' }, 'Say where it takes place, or choose online as the format.'],
      [{ field: 'goal', code: 'too_long' }, `Keep this to ${CONNECT_MAX.quest_goal} characters or fewer.`],
      [{ field: 'source_url', code: 'not_https' }, 'Use a full link that starts with https:// and has no spaces.'],
      [{ field: 'start_date', code: 'bad_date' }, 'Enter a real date.'],
      [{ field: 'deadline', code: 'deadline_passed' }, 'The deadline cannot be in the past.'],
      [{ field: 'hours_per_week', code: 'out_of_range' }, `Enter a number above 0 and at most ${CONNECT_MAX.quest_hours_per_week}.`],
      [{ field: 'pay_usd', code: 'out_of_range' }, `Enter a number from 0 to ${CONNECT_MAX.quest_pay_usd}.`],
      [{ field: 'category', code: 'out_of_range' }, 'Choose one from the list.'],
      [{ field: 'no_fee', code: 'must_confirm' }, 'Tick this to confirm. A quest that charges a fee cannot be posted.'],
      [{ field: 'no_upfront_payment', code: 'must_confirm' }, 'Tick this to confirm. A quest that asks students to pay up front cannot be posted.'],
      [{ field: 'end_date', code: 'end_before_start' }, 'The end date cannot be before the start date.'],
    ];
    for (const [p, text] of cases) {
      expectWellFormed(questProblemLine(p));
      expect(say(questProblemLine(p)), `${p.field}:${p.code}`).toBe(text);
    }
  });

  it('every field has a label, a name for the list of problems, and is in exactly one part of the form', () => {
    const inGroups = QUEST_FORM_GROUPS.flatMap((g) => g.fields);
    expect([...inGroups].sort()).toEqual([...QUEST_FIELDS].sort());
    for (const f of QUEST_FIELDS) {
      expect(QUEST_FIELD_LABELS[f].label, f).toBeDefined();
      expect(QUEST_FIELD_NAMES[f], f).toBeDefined();
    }
    expect(problemsFor([{ field: 'title', code: 'required' }, { field: 'goal', code: 'required' }], 'goal')).toEqual([
      { field: 'goal', code: 'required' },
    ]);
  });

  it('payment words are warnings next to their field, never problems', () => {
    const form = { ...questFormOf(questRow()), goal: 'Pay a deposit before the first session.', compensation: 'No fee.' };
    const warnings = paymentWarnings(form);
    expect(warnings.map((w) => w.field)).toEqual(['goal', 'compensation']);
    warnings.forEach((w) => expectWellFormed(w.line));
    expect(say(warnings[0].line)).toBe(
      'Check: this mentions “deposit”. A quest must never ask students to pay. If the word means something else here, you can keep it.',
    );
    expect(submitProblems(questContentOf(form), TODAY)).toEqual([]);
  });
});

describe('T-1: a link the pages would not show is refused before saving', () => {
  const LINE = 'Students and reviewers would not see this link, because a browser would change how it is written. Open the page in your browser, copy the address from the address bar and paste it here exactly as it is copied.';
  // Each is accepted by the database (https://, no spaces); a browser would write each one differently, or it is not plain ASCII.
  const NOT_EXACT = [
    'https://EXAMPLE.org/apply',
    'https://example.org/café',
    'https://example.org:443/apply',
    'https://example.org/a/../apply',
    'https://example.org/"apply"',
    'https://good.example\\@evil.example/',
    'https://user@example.org/',
  ];
  const EXACT = ['https://example.org', 'https://example.org/caf%C3%A9?x=1&y=2#top', 'https://www.example.org/apply/'];

  it('the official link: draft and send are both refused with one sentence; other link problems are not repeated', () => {
    for (const url of NOT_EXACT) {
      const content = questContentOf({ ...questFormOf(questRow()), source_url: url });
      expect(draftProblems(content, TODAY), url).toEqual([{ field: 'source_url', code: 'link_not_exact' }]);
      expect(submitProblems(content, TODAY), url).toEqual([{ field: 'source_url', code: 'link_not_exact' }]);
    }
    for (const url of EXACT) {
      const content = questContentOf({ ...questFormOf(questRow()), source_url: url });
      expect(draftProblems(content, TODAY), url).toEqual([]);
      expect(submitProblems(content, TODAY), url).toEqual([]);
    }
    // Not a link at all, or too long: the database's own problem only.
    expect(draftProblems(questContentOf({ ...emptyQuestForm(), source_url: 'https://exa mple.org' }), TODAY)).toEqual([{ field: 'source_url', code: 'not_https' }]);
    const long = `https://example.org/${'A'.repeat(CONNECT_MAX.quest_source_url)}`;
    expect(draftProblems(questContentOf({ ...emptyQuestForm(), source_url: long }), TODAY)).toEqual([{ field: 'source_url', code: 'too_long' }]);
    // Last in the list, as the field is last in the form.
    const both = submitProblems(questContentOf({ ...questFormOf(questRow()), title: '', source_url: NOT_EXACT[0] }), TODAY);
    expect(both.map((p) => `${p.field}:${p.code}`)).toEqual(['title:required', 'source_url:link_not_exact']);
    const line = questProblemLine({ field: 'source_url', code: 'link_not_exact' });
    expectWellFormed(line);
    expect(say(line)).toBe(LINE);
  });

  it('the organization website: checked as the database stores it (spaces at the ends removed), in the form order', () => {
    const form = { display_name: 'Riverside Robotics Club', kind: 'student_club' as const, organization_url: '', description: '' };
    for (const url of NOT_EXACT) expect(profileProblemsOf({ ...form, organization_url: url }), url).toEqual([{ field: 'organization_url', code: 'link_not_exact' }]);
    for (const url of EXACT) expect(profileProblemsOf({ ...form, organization_url: `  ${url} ` }), url).toEqual([]);
    expect(profileProblemsOf({ ...form, organization_url: 'http://example.org' })).toEqual([{ field: 'organization_url', code: 'not_https' }]);
    expect(profileProblemsOf({ display_name: 'A', kind: 'student_club', organization_url: NOT_EXACT[0], description: 'x'.repeat(1001) })).toEqual([
      { field: 'display_name', code: 'too_short' },
      { field: 'organization_url', code: 'link_not_exact' },
      { field: 'description', code: 'too_long' },
    ]);
    expect(profileProblemsOf({ ...form, display_name: '', organization_url: NOT_EXACT[1] })).toEqual([
      { field: 'display_name', code: 'required' },
      { field: 'organization_url', code: 'link_not_exact' },
    ]);
    const line = profileProblemLine({ field: 'organization_url', code: 'link_not_exact' });
    expectWellFormed(line);
    expect(say(line)).toBe(LINE);
  });
});

describe('own quests', () => {
  it('groups by status in a fixed order and leaves out empty groups', () => {
    const quests = [questRow({ status: 'published' }), questRow(), questRow({ status: 'removed' }), questRow({ status: 'published' })];
    expect(questGroups(quests).map((g) => [g.status, g.quests.length])).toEqual([
      ['draft', 1],
      ['published', 2],
      ['removed', 1],
    ]);
    expect(questGroups([])).toEqual([]);
  });

  it('status in plain words; rejected and removed say a reviewer decided and that the reason is not shown (decision 1)', () => {
    const line = (over: Parameters<typeof questRow>[0], status: 'unverified' | 'verified' | 'suspended' = 'verified', today: string | null = TODAY) =>
      say(questStatusLine(questRow(over), status, today));
    expect(line({})).toBe('Draft. Only you can see it.');
    expect(line({ first_submitted_at: '2026-12-02T10:00:00+00:00' })).toMatch(/sent for review before, so it cannot be deleted/);
    expect(line({ status: 'in_review' })).toBe('Waiting for review. Students cannot see it yet.');
    expect(line({ status: 'published' })).toBe('Posted. Students with an account can see it until its deadline.');
    expect(line({ status: 'published' }, 'unverified')).toMatch(/hidden from students until a reviewer checks your organization's identity/);
    expect(line({ status: 'published', deadline: '2026-12-06' })).toMatch(/deadline has passed/);
    expect(line({ status: 'published', deadline: '2026-12-06' }, 'verified', null)).toBe('Posted. Students with an account can see it until its deadline.');
    for (const status of ['rejected', 'removed'] as const) {
      const text = line({ status });
      expect(text).toMatch(/^A reviewer (decided|removed)/);
      expect(text).toContain('The reason is not shown here.');
    }
    expect(line({ status: 'removed' })).toContain('This is final');
  });

  it('what can be done with each quest', () => {
    const can = (status: QuestStatus, publisher: 'unverified' | 'verified' | 'suspended', firstSubmitted: string | null = null) =>
      questAbilities(questRow({ status, first_submitted_at: firstSubmitted }), publisher);
    expect(can('draft', 'unverified')).toEqual({ edit: true, submit: false, withdraw: false, remove: true });
    expect(can('draft', 'verified')).toEqual({ edit: true, submit: true, withdraw: false, remove: true });
    expect(can('draft', 'verified', '2026-12-02T10:00:00+00:00')).toEqual({ edit: true, submit: true, withdraw: false, remove: false });
    expect(can('draft', 'suspended')).toEqual({ edit: false, submit: false, withdraw: false, remove: true });
    for (const status of ['in_review', 'published', 'rejected'] as const) {
      expect(can(status, 'verified', '2026-12-02T10:00:00+00:00'), status).toEqual({ edit: false, submit: false, withdraw: true, remove: false });
    }
    expect(can('removed', 'verified', '2026-12-02T10:00:00+00:00')).toEqual({ edit: false, submit: false, withdraw: false, remove: false });
  });

  it('withdrawing a posted quest asks a question that says what happens (decision 9)', () => {
    const published = say(withdrawQuestion({ status: 'published' }));
    expect(published).toMatch(/Students stop seeing it/);
    expect(published).toMatch(/invitation about it that is still waiting for an answer is withdrawn/);
    expect(published).toMatch(/counts toward today's limit/);
    expect(say(withdrawQuestion({ status: 'in_review' }))).toMatch(/^Withdraw this quest to a draft\?/);
  });

  it('titles and deadlines', () => {
    expect(questTitle({ title: '  ' })).toBeNull();
    expect(questTitle({ title: 'A' })).toBe('A');
    expect(say(deadlineLine({ deadline: '2027-01-05' }))).toBe('Deadline: 2027-01-05');
    expect(say(deadlineLine({ deadline: null }))).toBe('Deadline: not set');
    expectWellFormed(deadlineLine({ deadline: '2027-01-05' }));
  });

  it('sends left today: from the read limits, or CONNECT_LIMITS; never below zero; nothing when the count is unknown', () => {
    expect(dailyLine(null, null)).toBeNull();
    const counts = { questSubmissions: 2, invitations: 0, reports: 0 };
    const line = dailyLine(null, counts)!;
    expectWellFormed(line);
    expect(line.values).toEqual({ left: CONNECT_LIMITS.quest_submissions_per_day - 2, limit: CONNECT_LIMITS.quest_submissions_per_day });
    expect(dailyLine({ questSubmissions: 3, invitations: 10, reports: 10 }, { ...counts, questSubmissions: 7 })!.values).toEqual({ left: 0, limit: 3 });
  });

  it('write problems: a draft that is no longer a draft, a delete that is refused (no hint of reports), unknown outcome', () => {
    expect(say(updateProblemLine('bad_transition'))).toMatch(/no longer a draft, so your changes were not saved/);
    const refused = say(deleteProblemLine('bad_transition'));
    expect(refused).toBe('This quest cannot be deleted. Only drafts that were never sent for review can be deleted.');
    expect(refused).not.toMatch(/report|invitation|complain/i);
    expect(say(writeProblemLine('error'))).toMatch(/not clear whether this was done/);
    expect(say(updateProblemLine('bad_response'))).toMatch(/not clear whether this was done/);
    expect(say(readProblemLine('error'))).toMatch(/Check your connection/);
    expect(say(writeProblemLine('daily_limit'))).toMatch(/today's limit/);
  });

  it('show more, saved rows and focus requests', () => {
    const drafts = Array.from({ length: 25 }, () => questRow());
    expect(firstNewQuest(drafts, 'draft', PAGE_SIZE)).toBe(drafts[20]);
    expect(firstNewQuest(drafts.slice(0, 20), 'draft', PAGE_SIZE)).toBeNull();
    expect(shownOf({}, 'draft')).toBe(20);
    expect(shownOf({ draft: 40 }, 'draft')).toBe(40);
    const changed = { ...drafts[1], title: 'Changed' };
    expect(withQuest(drafts, changed)[1].title).toBe('Changed');
    const added = questRow();
    expect(withQuest(drafts, added)[0]).toBe(added);
    expect(focusOn(null, 'a')).toEqual({ target: 'a', n: 1 });
    expect(focusOn({ target: 'a', n: 1 }, 'a')).toEqual({ target: 'a', n: 2 });
    expect(initialPublisherState()).toMatchObject({ today: null, busy: false, quests: { status: 'loading' }, editor: null, focus: null });
  });
});
