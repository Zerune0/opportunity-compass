/**
 * ./present 的纯函数：
 * - 决定 12 / 3：从档案组装设置，与 rules 的 talentShareFromProfile + settingsForAgeBand 在打包的词表上逐项相同；
 *   数据库的词表读到了就用它（多出来的词能分享，少了的词不能）；读不到或空的用打包的。
 * - 隐私：要保存的设置正好九个键，只有技能（词表写法、水平）、兴趣、证据的种类 / 状态 / 技能和说明；档案 id、显示名、
 *   学校、出生日期、证据的标题 / id / 链接 / 说明都不在里面；经 client 的 saveTalentSettings 发出去的参数也一样。
 * - 13–17 岁：说明永远是 null、share_note false；保存要勾选（决定 7），勾选只在这一次保存里为 true。
 * - 决定 2：分享开着、这次关掉 → 先停止；保存后的句子。
 * - 预览、「现在」、收到的邀请（决定 4、6）、屏蔽。
 */
import { describe, expect, it } from 'vitest';
import { saveTalentSettings } from '@/lib/connect/cloud/client';
import { fakeSupabase } from '@/lib/connect/cloud/client-fixtures';
import {
  CLOUD_TALENT_SETTINGS_KEYS,
  cardFromSettings,
  settingsForAgeBand,
  talentShareFromProfile,
  validateTalentSettings,
  type CloudTalentSettings,
} from '@/lib/connect/cloud/rules';
import { CONNECT_TAG_VOCABULARY } from '@/lib/connect/cloud/vocabulary';
import type { AgeBand, StudentProfile } from '@/lib/types';
import { formatCloudMessage } from '../text';
import { blockRow, cardRow, invitationRow, PRIVATE, profile, settingsRow, unlistedInvitation } from './fixtures';
import {
  blockViews,
  BUNDLED_VOCABULARY,
  canDelete,
  canStop,
  changedElsewhere,
  choicesOf,
  EMPTY_DRAFT,
  forAgeBand,
  formBasis,
  hasStoredEvidence,
  inboxRows,
  initialDraft,
  noteProblem,
  notShareableLine,
  nowView,
  openUnblock,
  planSave,
  previewCard,
  RESPONSE_DONE_KEYS,
  saveRefusal,
  savedKey,
  settingsToSave,
  shareFromProfile,
  shareOptions,
  stoppedButNotSavedLine,
  toggled,
  unblockQuestion,
  vocabularyOf,
  withStoredTags,
  type ShareDraft,
  type Vocabulary,
} from './present';

const BANDS: AgeBand[] = ['13_17', '18_plus'];
const ALL: ShareDraft = {
  sharingOn: true,
  skills: ['Python', 'Data Analysis', 'Underwater Basket Weaving'],
  shareInterests: true,
  evidenceIds: [PRIVATE.evidenceId, 'evidence-essay-2'],
  note: 'Free on weekends; keen on field work.',
  confirmed: true,
};
const DB_VOCAB: Vocabulary = vocabularyOf({ ok: true, value: [...CONNECT_TAG_VOCABULARY, 'underwater_basket_weaving', 'knitting_circle'] });
const SMALL_VOCAB: Vocabulary = vocabularyOf({ ok: true, value: ['python', 'robotics'] });

describe('vocabulary (decision 3)', () => {
  it('uses the database list when it loaded and is not empty; otherwise the bundled one', () => {
    expect(DB_VOCAB.fromDatabase).toBe(true);
    expect(DB_VOCAB.tags.has('knitting_circle')).toBe(true);
    expect(vocabularyOf({ ok: false, code: 'error' })).toBe(BUNDLED_VOCABULARY);
    expect(vocabularyOf({ ok: true, value: [] })).toBe(BUNDLED_VOCABULARY);
    expect(BUNDLED_VOCABULARY.fromDatabase).toBe(false);
    expect([...BUNDLED_VOCABULARY.tags]).toEqual([...CONNECT_TAG_VOCABULARY]);
  });

  describe('R2-4: the database list could not be read: what is stored counts as shareable too', () => {
    const stored = settingsRow({
      skills: [{ name: 'python', level: 'intermediate' }, { name: 'underwater_basket_weaving', level: 'advanced' }],
      share_interests: true,
      interests: ['robotics', 'knitting_circle'],
      share_evidence: true,
      evidence: [{ kind: 'project', status: 'self_reported', skills: ['python', 'soldering_secrets'] }],
    });

    it('stored ∪ bundled, still marked as not from the database (the notice stays); the database list is used as it is', () => {
      const v = withStoredTags(BUNDLED_VOCABULARY, stored);
      expect(v.fromDatabase).toBe(false);
      for (const tag of ['underwater_basket_weaving', 'knitting_circle', 'soldering_secrets', 'python']) expect(v.tags.has(tag), tag).toBe(true);
      expect(v.tags.size).toBe(CONNECT_TAG_VOCABULARY.length + 3);
      expect(withStoredTags(DB_VOCAB, stored)).toBe(DB_VOCAB);
      expect(withStoredTags(SMALL_VOCAB, stored)).toBe(SMALL_VOCAB);
      expect(withStoredTags(BUNDLED_VOCABULARY, null)).toBe(BUNDLED_VOCABULARY);
      expect(withStoredTags(BUNDLED_VOCABULARY, settingsRow())).toBe(BUNDLED_VOCABULARY);
    });

    it('a return visit ticks the stored skill, and a plain Save sends it (the database still checks it)', () => {
      const p = profile();
      const plain = initialDraft(stored, p, BUNDLED_VOCABULARY);
      expect(plain.skills).toEqual(['Python']);
      const v = withStoredTags(BUNDLED_VOCABULARY, stored);
      const draft = initialDraft(stored, p, v);
      expect(draft.skills).toEqual(['Python', 'Underwater Basket Weaving']);
      expect(draft.shareInterests).toBe(true);
      const plan = planSave({ profile: p, draft, vocabulary: v, ageBand: '18_plus', row: stored });
      expect(plan).toMatchObject({ kind: 'save', stopFirst: false });
      const settings = plan.kind === 'save' ? plan.settings : null;
      expect(settings?.skills).toEqual([
        { name: 'python', level: 'intermediate' },
        { name: 'underwater_basket_weaving', level: 'advanced' },
      ]);
      // "Share my interests" shares the profile's interests that can be shared: bundled ones and the stored one.
      expect(settings?.interests).toEqual(['robotics', 'biology', 'knitting_circle']);
      // Profile words that are neither bundled nor stored still cannot be shared.
      expect(shareOptions(p, v.tags).skillsNotShareable).toEqual([]);
      expect(shareOptions(p, withStoredTags(BUNDLED_VOCABULARY, settingsRow()).tags).skillsNotShareable).toEqual(['Underwater Basket Weaving']);
      expect(saveRefusal({ ageBand: '18_plus', settings: settings!, confirmedWithAdult: false, locked: false }, v)).toBeNull();
      expect(saveRefusal({ ageBand: '18_plus', settings: settings!, confirmedWithAdult: false, locked: false }, BUNDLED_VOCABULARY)).toBe('tag_not_allowed');
    });
  });
});

describe('R2-5: the form is compared with what is stored when Save is pressed', () => {
  it('formBasis and changedElsewhere look at sharing on / off and the lock only', () => {
    expect(formBasis(null)).toEqual({ sharingOn: false, locked: false });
    expect(formBasis(settingsRow())).toEqual({ sharingOn: true, locked: false });
    expect(formBasis(settingsRow({ sharing_on: false, locked_by_review: true }))).toEqual({ sharingOn: false, locked: true });
    const on = formBasis(settingsRow());
    expect(changedElsewhere(on, settingsRow({ skills: [], interests: ['robotics'], updated_at: '2026-12-06T09:00:00+00:00' }))).toBe(false);
    expect(changedElsewhere(on, settingsRow({ sharing_on: false }))).toBe(true);
    expect(changedElsewhere(on, settingsRow({ locked_by_review: true }))).toBe(true);
    expect(changedElsewhere(on, null)).toBe(true);
    expect(changedElsewhere(formBasis(null), settingsRow({ sharing_on: false }))).toBe(false);
    expect(changedElsewhere(formBasis(null), settingsRow())).toBe(true);
  });
});

describe('settings from the local profile (decision 12)', () => {
  const drafts: ShareDraft[] = [
    EMPTY_DRAFT,
    ALL,
    { ...ALL, sharingOn: false },
    { ...ALL, shareInterests: false, evidenceIds: [] },
    { ...ALL, skills: ['Python'], note: '   ' },
    { ...ALL, note: 'Mail me at avery@example.com' },
    { ...ALL, evidenceIds: ['no-such-evidence', PRIVATE.evidenceId, PRIVATE.evidenceId] },
  ];
  const profiles: StudentProfile[] = [
    profile(),
    profile({ skills: null, interests: null, evidence: [] }),
    profile({ skills: [{ name: 'PYTHON', level: 'advanced' }, { name: 'python', level: 'beginner' }] }),
  ];

  it('is exactly talentShareFromProfile + settingsForAgeBand on the bundled list', () => {
    for (const p of profiles) {
      for (const draft of drafts) {
        for (const band of BANDS) {
          const choices = choicesOf(draft, band);
          const ours = shareFromProfile(p, choices, BUNDLED_VOCABULARY.tags);
          const theirs = talentShareFromProfile(p, choices);
          expect(ours).toEqual(theirs);
          expect(settingsToSave(p, draft, BUNDLED_VOCABULARY, band)).toEqual(settingsForAgeBand(theirs.settings, band));
          expect(forAgeBand(ours.settings, band)).toEqual(settingsForAgeBand(ours.settings, band));
        }
      }
    }
  });

  it('every item starts switched off, so nothing is shared', () => {
    const s = settingsToSave(profile(), EMPTY_DRAFT, BUNDLED_VOCABULARY, '18_plus');
    expect(s).toEqual({
      sharing_on: false,
      share_skills: false,
      skills: [],
      share_interests: false,
      interests: [],
      share_evidence: false,
      evidence: [],
      share_note: false,
      collaboration_note: null,
    });
    expect(cardFromSettings(s, '18_plus', false)).toBeNull();
    expect(initialDraft(null)).toEqual(EMPTY_DRAFT);
    expect(initialDraft(settingsRow({ sharing_on: false }))).toEqual(EMPTY_DRAFT);
    // The main switch follows what is shared now (so changing one item does not stop sharing by surprise) …
    expect(initialDraft(settingsRow())).toEqual({ ...EMPTY_DRAFT, sharingOn: true });
    // … but never when a reviewer turned sharing off; the tick always starts unticked.
    expect(initialDraft(settingsRow({ locked_by_review: true }))).toEqual(EMPTY_DRAFT);
    expect(initialDraft(settingsRow()).confirmed).toBe(false);
  });

  it('M2: a return visit starts from what is stored, where it still matches the local profile', () => {
    const stored = settingsRow({
      skills: [
        { name: 'python', level: 'intermediate' },
        // Same word, other level than the profile: not ticked.
        { name: 'data_analysis', level: 'advanced' },
        // Not in the profile any more: not ticked.
        { name: 'robotics', level: 'beginner' },
      ],
      share_interests: true,
      interests: ['robotics', 'chemistry'],
      share_evidence: true,
      evidence: [{ kind: 'project', status: 'self_reported', skills: ['python'] }],
      share_note: true,
      collaboration_note: 'Free on weekends.',
    });
    const draft = initialDraft(stored, profile(), BUNDLED_VOCABULARY);
    expect(draft).toEqual({
      sharingOn: true,
      skills: ['Python'],
      shareInterests: true,
      // Stored evidence cannot be matched to the items on this device.
      evidenceIds: [],
      note: 'Free on weekends.',
      confirmed: false,
    });
    // What would be stored if saved straight away: the same skills, the profile's interests, no evidence.
    const s = settingsToSave(profile(), draft, BUNDLED_VOCABULARY, '18_plus');
    expect(s).toMatchObject({ sharing_on: true, skills: [{ name: 'python', level: 'intermediate' }], interests: ['robotics', 'biology'], evidence: [] });
    expect(hasStoredEvidence(stored)).toBe(true);
    expect(hasStoredEvidence(settingsRow())).toBe(false);
    expect(hasStoredEvidence(null)).toBe(false);

    // Switched off by the student: the stored flags say so, nothing is ticked.
    expect(initialDraft(settingsRow({ share_skills: false, sharing_on: false }), profile(), BUNDLED_VOCABULARY)).toEqual(EMPTY_DRAFT);
    // No stored interest is still in the profile: "Share my interests" starts off.
    expect(initialDraft(settingsRow({ share_interests: true, interests: ['chemistry'] }), profile(), BUNDLED_VOCABULARY).shareInterests).toBe(false);
    // A word the page's list does not accept cannot be ticked, even if stored.
    expect(initialDraft(stored, profile(), SMALL_VOCAB).skills).toEqual(['Python']);
    expect(initialDraft(stored, profile(), vocabularyOf({ ok: true, value: ['robotics'] })).skills).toEqual([]);
    // Locked by a reviewer: the switch is off, the stored items still start ticked.
    expect(initialDraft({ ...stored, locked_by_review: true, sharing_on: false }, profile(), BUNDLED_VOCABULARY)).toMatchObject({
      sharingOn: false,
      skills: ['Python'],
    });
    // No profile on this device: only the switch and the note.
    expect(initialDraft(stored, null, BUNDLED_VOCABULARY)).toEqual({ ...EMPTY_DRAFT, sharingOn: true, note: 'Free on weekends.' });
  });

  it('uses the database list: its extra words can be shared, words it lacks cannot', () => {
    const withDb = shareFromProfile(profile(), choicesOf(ALL, '18_plus'), DB_VOCAB.tags);
    expect(withDb.settings.skills.map((s) => s.name)).toEqual(['python', 'data_analysis', 'underwater_basket_weaving']);
    expect(withDb.settings.interests).toEqual(['robotics', 'biology', 'knitting_circle']);
    expect(withDb.left_out).toEqual({ skills: [], interests: [], evidence_skills: ['Soldering Secrets'] });

    const small = shareFromProfile(profile(), choicesOf(ALL, '18_plus'), SMALL_VOCAB.tags);
    expect(small.settings.skills.map((s) => s.name)).toEqual(['python']);
    expect(small.settings.interests).toEqual(['robotics']);
    expect(small.left_out.interests).toEqual(['biology', 'Knitting Circle']);
  });

  it('13–17: never a collaboration note', () => {
    const s = settingsToSave(profile(), ALL, BUNDLED_VOCABULARY, '13_17');
    expect(s.collaboration_note).toBeNull();
    expect(s.share_note).toBe(false);
    expect(choicesOf(ALL, '13_17').collaboration_note).toBeNull();
    expect(settingsToSave(profile(), ALL, BUNDLED_VOCABULARY, '18_plus').collaboration_note).toBe(ALL.note);
  });

  it('toggled adds once and removes', () => {
    expect(toggled(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(toggled(['a', 'b'], 'b', true)).toEqual(['a', 'b']);
    expect(toggled(['a', 'b'], 'a', false)).toEqual(['b']);
  });
});

describe('privacy: what is stored has exactly the nine keys and nothing else from the profile', () => {
  const forbidden = [
    PRIVATE.displayName,
    PRIVATE.school,
    PRIVATE.birthDate,
    PRIVATE.evidenceTitle,
    PRIVATE.evidenceUrl,
    PRIVATE.evidenceDescription,
    PRIVATE.profileId,
    PRIVATE.evidenceId,
    'evidence-essay-2',
    'Essay about rivers',
    'added_on',
    'title',
    'url',
    'description',
    '"id"',
  ];

  for (const band of BANDS) {
    for (const vocabulary of [BUNDLED_VOCABULARY, DB_VOCAB]) {
      it(`${band}, ${vocabulary.fromDatabase ? 'database' : 'bundled'} list`, async () => {
        const s = settingsToSave(profile(), ALL, vocabulary, band);
        expect(Object.keys(s)).toEqual([...CLOUD_TALENT_SETTINGS_KEYS]);
        for (const skill of s.skills) expect(Object.keys(skill).sort()).toEqual(['level', 'name']);
        for (const e of s.evidence) expect(Object.keys(e).sort()).toEqual(['kind', 'skills', 'status']);
        const json = JSON.stringify(s);
        for (const value of forbidden) expect(json, value).not.toContain(value);
        // Evidence status is reduced to the two cloud values.
        expect(s.evidence.map((e) => e.status)).toEqual(['self_reported', 'unverified']);

        // What the client actually sends.
        const fake = fakeSupabase();
        const plan = planSave({ profile: profile(), draft: ALL, vocabulary, ageBand: band, row: null });
        expect(plan.kind).toBe('save');
        if (plan.kind !== 'save') return;
        expect(plan.settings).toEqual(s);
        await saveTalentSettings(fake.sb, plan.settings, plan.confirmedWithAdult);
        expect(fake.calls).toHaveLength(1);
        const call = fake.calls[0];
        expect(call.target).toBe('connect_save_talent_settings');
        expect(Object.keys(call.args ?? {}).sort()).toEqual(['p_confirmed_with_adult', 'p_settings']);
        const sent = call.args?.p_settings as Record<string, unknown>;
        expect(Object.keys(sent).sort()).toEqual([...CLOUD_TALENT_SETTINGS_KEYS].sort());
        expect(sent).toEqual(s);
        const sentJson = JSON.stringify(call.args);
        for (const value of forbidden) expect(sentJson, value).not.toContain(value);
        expect(call.args?.p_confirmed_with_adult).toBe(band === '13_17');
      });
    }
  }
});

describe('saving (decisions 2, 7)', () => {
  const p = profile();

  it('13–17: turning sharing on needs the tick for this save; true is sent only when ticked', () => {
    const unticked = planSave({ profile: p, draft: { ...ALL, confirmed: false }, vocabulary: BUNDLED_VOCABULARY, ageBand: '13_17', row: null });
    expect(unticked).toEqual({ kind: 'refused', problem: { key: 'connect.cloud.error.adult_confirmation_required', values: {} } });
    const ticked = planSave({ profile: p, draft: ALL, vocabulary: BUNDLED_VOCABULARY, ageBand: '13_17', row: null });
    expect(ticked).toMatchObject({ kind: 'save', confirmedWithAdult: true, stopFirst: false });
    // Keeping sharing off never needs the tick, and false is sent when not ticked.
    const off = planSave({ profile: p, draft: { ...ALL, sharingOn: false, confirmed: false }, vocabulary: BUNDLED_VOCABULARY, ageBand: '13_17', row: null });
    expect(off).toMatchObject({ kind: 'save', confirmedWithAdult: false });
    // Adults never send true, even if a tick were somehow in the state.
    expect(planSave({ profile: p, draft: ALL, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row: null })).toMatchObject({
      kind: 'save',
      confirmedWithAdult: false,
    });
  });

  it('adults: a note that looks like contact details or is too long is refused, with a plain reason', () => {
    const contact = planSave({ profile: p, draft: { ...ALL, note: 'Call 555 123 4567' }, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row: null });
    expect(contact).toEqual({ kind: 'refused', problem: { key: 'connect.cloud.sharing.form.note_contact', values: {} } });
    const long = planSave({ profile: p, draft: { ...ALL, note: 'a'.repeat(1001) }, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row: null });
    expect(long).toEqual({ kind: 'refused', problem: { key: 'connect.cloud.sharing.form.note_too_long', values: { max: 1000 } } });
    // 13–17: the note is never sent, so it cannot be refused.
    expect(planSave({ profile: p, draft: { ...ALL, note: 'Call 555 123 4567' }, vocabulary: BUNDLED_VOCABULARY, ageBand: '13_17', row: null }).kind).toBe('save');
    expect(noteProblem('   ')).toBeNull();
    expect(noteProblem('Weekends work for me.')).toBeNull();
    expect(noteProblem('see www.example.org/me')).toEqual({ key: 'connect.cloud.sharing.form.note_contact', values: {} });
  });

  it('locked by review: saving can only keep sharing off', () => {
    const row = settingsRow({ locked_by_review: true, sharing_on: false });
    expect(planSave({ profile: p, draft: ALL, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row })).toEqual({
      kind: 'refused',
      problem: { key: 'connect.cloud.error.sharing_locked', values: {} },
    });
    expect(planSave({ profile: p, draft: { ...ALL, sharingOn: false }, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row })).toMatchObject({
      kind: 'save',
      stopFirst: false,
    });
  });

  it('decision 2: switching off while sharing is on stops sharing first', () => {
    const on = settingsRow({ sharing_on: true });
    expect(planSave({ profile: p, draft: { ...ALL, sharingOn: false }, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row: on })).toMatchObject({
      kind: 'save',
      stopFirst: true,
    });
    expect(planSave({ profile: p, draft: ALL, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row: on })).toMatchObject({ stopFirst: false });
    const off = settingsRow({ sharing_on: false });
    expect(planSave({ profile: p, draft: { ...ALL, sharingOn: false }, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row: off })).toMatchObject({
      stopFirst: false,
    });
  });

  it('the database list is honoured by the pre-check (the bundled check alone would refuse)', () => {
    const settings = settingsToSave(p, ALL, DB_VOCAB, '18_plus');
    expect(validateTalentSettings(settings)).toBe('tag_not_allowed');
    expect(saveRefusal({ ageBand: '18_plus', settings, confirmedWithAdult: false, locked: false }, DB_VOCAB)).toBeNull();
    expect(saveRefusal({ ageBand: '18_plus', settings, confirmedWithAdult: false, locked: false }, BUNDLED_VOCABULARY)).toBe('tag_not_allowed');
    expect(saveRefusal({ ageBand: '18_plus', settings, confirmedWithAdult: false, locked: true }, DB_VOCAB)).toBe('sharing_locked');
    const outside: CloudTalentSettings = { ...settings, interests: ['not_a_word_anywhere'] };
    expect(saveRefusal({ ageBand: '18_plus', settings: outside, confirmedWithAdult: false, locked: false }, DB_VOCAB)).toBe('tag_not_allowed');
  });

  it('M2: sharing on with nothing chosen is refused on the page ("choose something, or stop sharing")', () => {
    const nothing: ShareDraft = { ...EMPTY_DRAFT, sharingOn: true, confirmed: true };
    for (const band of BANDS) {
      for (const row of [null, settingsRow(), settingsRow({ sharing_on: false })]) {
        expect(planSave({ profile: p, draft: nothing, vocabulary: BUNDLED_VOCABULARY, ageBand: band, row })).toEqual({
          kind: 'refused',
          problem: { key: 'connect.cloud.sharing.form.nothing_chosen', values: {} },
        });
      }
    }
    // Ticked items that cannot be shared (not on the list) count as nothing.
    expect(planSave({ profile: p, draft: { ...nothing, skills: ['Underwater Basket Weaving'] }, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row: null }).kind).toBe(
      'refused',
    );
    // 13–17: a note alone is never shared, so it is nothing.
    expect(planSave({ profile: p, draft: { ...nothing, note: 'Free on weekends.' }, vocabulary: BUNDLED_VOCABULARY, ageBand: '13_17', row: null })).toMatchObject({
      kind: 'refused',
      problem: { key: 'connect.cloud.sharing.form.nothing_chosen' },
    });
    // Adults: a note alone is a card.
    expect(planSave({ profile: p, draft: { ...nothing, note: 'Free on weekends.' }, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row: null }).kind).toBe('save');
    // One item is enough; sharing off with nothing is a plain save; locked keeps the locked answer.
    expect(planSave({ profile: p, draft: { ...nothing, skills: ['Python'] }, vocabulary: BUNDLED_VOCABULARY, ageBand: '13_17', row: null }).kind).toBe('save');
    expect(planSave({ profile: p, draft: EMPTY_DRAFT, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row: settingsRow() })).toMatchObject({ kind: 'save', stopFirst: true });
    expect(planSave({ profile: p, draft: nothing, vocabulary: BUNDLED_VOCABULARY, ageBand: '18_plus', row: settingsRow({ locked_by_review: true }) })).toEqual({
      kind: 'refused',
      problem: { key: 'connect.cloud.error.sharing_locked', values: {} },
    });
  });

  it('the sentence after saving', () => {
    const s = settingsToSave(p, ALL, BUNDLED_VOCABULARY, '18_plus');
    expect(savedKey(s, false)).toBe('connect.cloud.sharing.form.saved_on');
    const off = settingsToSave(p, { ...ALL, sharingOn: false }, BUNDLED_VOCABULARY, '18_plus');
    expect(savedKey(off, false)).toBe('connect.cloud.sharing.form.saved_off');
    expect(savedKey(off, true)).toBe('connect.cloud.sharing.form.saved_stopped');
  });

  it('L4: stopped first, then saving the rest failed', () => {
    for (const code of ['tag_not_allowed', 'invalid_input', 'not_signed_in'] as const) {
      expect(stoppedButNotSavedLine(code)).toEqual({ key: 'connect.cloud.sharing.form.stopped_not_saved', values: {} });
    }
    for (const code of ['error', 'bad_response'] as const) {
      expect(stoppedButNotSavedLine(code)).toEqual({ key: 'connect.cloud.sharing.form.stopped_save_unclear', values: {} });
    }
    expect(formatCloudMessage('connect.cloud.sharing.form.stopped_not_saved')).toBe(
      'Sharing was stopped, and invitations you had not answered were declined, but your other changes were not saved.',
    );
    expect(formatCloudMessage('connect.cloud.sharing.form.stopped_save_unclear')).toMatch(/^Sharing was stopped, .* it is not clear whether your other changes were saved\./);
  });
});

describe('options and preview', () => {
  it('lists what can be chosen, and the words that cannot be shared yet', () => {
    const o = shareOptions(profile(), BUNDLED_VOCABULARY.tags);
    expect(o.skills).toEqual([
      { name: 'Python', level: 'intermediate' },
      { name: 'Data Analysis', level: 'beginner' },
    ]);
    expect(o.skillsNotShareable).toEqual(['Underwater Basket Weaving']);
    expect(o.interests).toEqual(['robotics', 'biology']);
    expect(o.interestsNotShareable).toEqual(['Knitting Circle']);
    expect(o.evidence.map((e) => [e.id, e.kind, e.status, e.tags, e.notShareable])).toEqual([
      [PRIVATE.evidenceId, 'project', 'self_reported', ['python'], ['Soldering Secrets']],
      ['evidence-essay-2', 'other', 'unverified', ['writing'], []],
    ]);
    const db = shareOptions(profile(), DB_VOCAB.tags);
    expect(db.skillsNotShareable).toEqual([]);
    expect(db.interestsNotShareable).toEqual([]);
  });

  it('the "cannot be shared yet" sentence isolates what the student wrote', () => {
    expect(notShareableLine([])).toBeNull();
    const line = notShareableLine(['Knitting Circle', 'Soldering Secrets']);
    expect(line?.key).toBe('connect.cloud.sharing.form.not_shareable');
    expect(line?.values.tags).toBe('⁨Knitting Circle, Soldering Secrets⁩');
  });

  it('the preview is cardFromSettings, or says why nothing is shown', () => {
    for (const band of BANDS) {
      const s = settingsToSave(profile(), ALL, BUNDLED_VOCABULARY, band);
      expect(previewCard(s, band, false)).toEqual({ kind: 'card', card: cardFromSettings(s, band, false) });
      expect(previewCard(s, band, true)).toEqual({ kind: 'nothing', reason: 'connect.cloud.sharing.form.card_locked' });
      expect(previewCard({ ...s, sharing_on: false }, band, false)).toEqual({ kind: 'nothing', reason: 'connect.cloud.sharing.form.card_off' });
      const empty = settingsToSave(profile(), { ...EMPTY_DRAFT, sharingOn: true }, BUNDLED_VOCABULARY, band);
      expect(previewCard(empty, band, false)).toEqual({ kind: 'nothing', reason: 'connect.cloud.sharing.form.card_empty' });
    }
  });
});

describe('what publishers see now; stop and delete', () => {
  it('none / locked / off / on', () => {
    expect(nowView(null, null)).toEqual({ kind: 'none' });
    expect(nowView(settingsRow({ locked_by_review: true }), null)).toEqual({ kind: 'locked', stored: true });
    expect(nowView(settingsRow({ sharing_on: false }), null)).toEqual({ kind: 'off', stored: true });
    expect(nowView(settingsRow({ sharing_on: false, skills: [] }), null)).toEqual({ kind: 'off', stored: false });
    expect(nowView(settingsRow(), cardRow())).toEqual({ kind: 'on', card: cardRow() });
    expect(nowView(settingsRow(), null)).toEqual({ kind: 'on', card: null });
  });

  it('stop only while sharing; delete while sharing or anything is stored', () => {
    expect(canStop(null)).toBe(false);
    expect(canStop(settingsRow())).toBe(true);
    expect(canStop(settingsRow({ sharing_on: false }))).toBe(false);
    expect(canDelete(null)).toBe(false);
    expect(canDelete(settingsRow({ sharing_on: false }))).toBe(true);
    expect(canDelete(settingsRow({ sharing_on: false, skills: [] }))).toBe(false);
    expect(canDelete(settingsRow({ locked_by_review: true, sharing_on: false }))).toBe(true);
  });
});

describe('invitations (decisions 4, 6)', () => {
  const facts = (ageBand: AgeBand, over: { locked?: boolean; today?: string | null } = {}) => ({
    ageBand,
    locked: over.locked ?? false,
    today: over.today === undefined ? '2026-12-07' : over.today,
  });

  it('listed: title, publisher, deadline and official link; adults may accept', () => {
    const [row] = inboxRows([invitationRow()], facts('18_plus'));
    expect(row.listed).toBe(true);
    expect(row.quest).toEqual({ title: 'Summer water-quality survey', deadline: '2027-05-01', sourceUrl: 'https://example.org/water-survey' });
    expect(row.publisher).toEqual({ name: 'Riverside Ecology Lab', kind: 'research_group' });
    expect(row.actions).toEqual(['accept', 'decline', 'block']);
    expect(row.minorNote).toBe(false);
    expect(row.anchor).toBe(`invitation-${row.id}`);
    expect(row.sentOn).toBe('2026-12-06');
  });

  it('13–17: no Accept; a sentence instead (decision 6)', () => {
    const [row] = inboxRows([invitationRow()], facts('13_17'));
    expect(row.actions).toEqual(['decline', 'block']);
    expect(row.minorNote).toBe(true);
  });

  it('anything other than published and verified is "no longer available", with no title or link (decision 4)', () => {
    const cases = [
      unlistedInvitation(),
      invitationRow({ quest_status: 'in_review' }),
      invitationRow({ publisher_status: 'suspended', publisher_name: null, publisher_kind: null }),
      invitationRow({ publisher_status: 'unverified', publisher_name: null, publisher_kind: null }),
    ];
    for (const band of BANDS) {
      for (const row of inboxRows(cases, facts(band))) {
        expect(row.listed).toBe(false);
        expect(row.quest).toBeNull();
        expect(row.publisher).toBeNull();
        expect(row.actions).not.toContain('accept');
        expect(row.minorNote).toBe(false);
        expect(row.acceptedNote).toBe(false);
        expect(row.actions).toEqual(['decline', 'block']);
      }
    }
  });

  it('accepted: the official-link sentence while listed; can still decline or block', () => {
    const [listed] = inboxRows([invitationRow({ status: 'accepted' })], facts('18_plus'));
    expect(listed.acceptedNote).toBe(true);
    expect(listed.actions).toEqual(['decline', 'block']);
    const [gone] = inboxRows([unlistedInvitation({ status: 'accepted' })], facts('18_plus'));
    expect(gone.acceptedNote).toBe(false);
    const [declined] = inboxRows([invitationRow({ status: 'declined' })], facts('18_plus'));
    expect(declined.actions).toEqual(['block']);
    const [blocked] = inboxRows([invitationRow({ status: 'blocked' })], facts('18_plus'));
    expect(blocked.actions).toEqual(['block']);
  });

  it('L5: a quest whose deadline passed (by today) is no longer available: no title, name or link, no Accept', () => {
    for (const band of BANDS) {
      for (const status of ['pending', 'accepted'] as const) {
        const [late] = inboxRows([invitationRow({ quest_deadline: '2026-12-06', status })], facts(band));
        expect(late.listed).toBe(false);
        expect(late.quest).toBeNull();
        expect(late.publisher).toBeNull();
        expect(late.actions).not.toContain('accept');
        expect(late.minorNote).toBe(false);
        expect(late.acceptedNote).toBe(false);
      }
    }
    // The deadline day itself still counts (the database lists a quest until its deadline has passed).
    expect(inboxRows([invitationRow({ quest_deadline: '2026-12-07' })], facts('18_plus'))[0].listed).toBe(true);
    // Today not known yet: the deadline is not judged.
    expect(inboxRows([invitationRow({ quest_deadline: '2026-12-06' })], facts('18_plus', { today: null }))[0].listed).toBe(true);
    // No deadline in the row: listed by its statuses.
    expect(inboxRows([invitationRow({ quest_deadline: null })], facts('18_plus'))[0].listed).toBe(true);
  });

  it('sharing locked: no Accept', () => {
    const [locked] = inboxRows([invitationRow()], facts('18_plus', { locked: true }));
    expect(locked.actions).toEqual(['decline', 'block']);
  });

  it('the result sentences reuse decision 6 wording', () => {
    expect(formatCloudMessage(RESPONSE_DONE_KEYS.accept)).toBe("Accepted. Continue through the opportunity's official link.");
    expect(RESPONSE_DONE_KEYS.decline).toBe('connect.cloud.sharing.inbox.declined');
    expect(RESPONSE_DONE_KEYS.block).toBe('connect.cloud.sharing.inbox.blocked');
  });
});

describe('blocks (decision 4)', () => {
  it('the name only when readable; ids by position', () => {
    const views = blockViews([blockRow(), blockRow({ publisher_name: null, created_at: '2026-11-30T23:59:59+00:00' })]);
    expect(views.map((v) => [v.anchor, v.name, v.blockedOn])).toEqual([
      ['block-0', 'Riverside Ecology Lab', { key: 'connect.cloud.sharing.blocks.blocked_on', values: { date: '2026-12-03' } }],
      ['block-1', null, { key: 'connect.cloud.sharing.blocks.blocked_on', values: { date: '2026-11-30' } }],
    ]);
  });

  it('M1: the unblock question is about one publisher and closes when the list changes under it', () => {
    const X = blockRow();
    const Y = blockRow({ publisher_id: '00000000-0000-4000-8000-0000000000c9', publisher_name: null });
    const asked = unblockQuestion([X], X.publisher_id);
    expect(asked.publisherId).toBe(X.publisher_id);
    expect(openUnblock(asked, [X])).toMatchObject({ anchor: 'block-0', publisherId: X.publisher_id });
    // Another block arrives first in the list: block-0 is now Y, so the question is closed (never retargeted).
    expect(openUnblock(asked, [Y, X])).toBeNull();
    // Gone, reordered, or nothing asked.
    expect(openUnblock(asked, [])).toBeNull();
    expect(openUnblock(unblockQuestion([X, Y], X.publisher_id), [Y, X])).toBeNull();
    expect(openUnblock(null, [X])).toBeNull();
    // Asked on the second row: found by publisher, not by position.
    expect(openUnblock(unblockQuestion([X, Y], Y.publisher_id), [X, Y])).toMatchObject({ anchor: 'block-1', publisherId: Y.publisher_id });
  });
});
