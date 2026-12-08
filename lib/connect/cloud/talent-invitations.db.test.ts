/**
 * connect_0002（学生分享设置、标签词表、公开卡片、屏蔽、邀请）的数据库测试：每个函数的每条路径和它能抛出的每个
 * connect:<代码>、设置 → 卡片的同步触发器、发布者 / 任务状态变化与年龄段更正的触发器、表约束、词表与 TS 清单一致，
 * 以及这个文件接在 connect_0001 之后（还没有举报文件时）也能运行、在有数据的库上重复运行不丢数据。
 * 在进程内的 Postgres 里执行真正的迁移文件（./test-db）。acceptance.db.test.ts 已经验收过的内容这里不重复，
 * 只在需要时用作准备步骤。每个 describe 共用一个数据库；每个测试自己新建要用的账号，互不影响。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { normalizeTag } from '../../tags';
import {
  adminRow,
  connectTableNames,
  handleOf,
  invite,
  MISSING_ID,
  newDraft,
  newPublishedQuest,
  newPublisher,
  newReviewer,
  newSharingStudent,
  NO_USER,
  publisherReasonFor,
  respond,
  reviewQuestAs,
  saveSettings,
  seenSubmittedAt,
  SHARE_ALL,
  SHARE_SKILLS,
  tableSnapshot,
  utcDay,
  type Settings,
} from './db-fixtures';
import { BASE_MIGRATIONS, CONNECT_MIGRATIONS, createTestDb, migrationSql, type TestDb } from './test-db';
import { CONNECT_TAG_VOCABULARY } from './vocabulary';

const TIMEOUT = 60_000;
const CHECK_VIOLATION = /violates check constraint/;
const FILE_1_AND_2_TABLES = [
  'connect_blocks',
  'connect_daily_counts',
  'connect_invitations',
  'connect_publishers',
  'connect_quests',
  'connect_review_log',
  'connect_tag_vocabulary',
  'connect_talent_cards',
  'connect_talent_settings',
];
const VOCABULARY = new Set(CONNECT_TAG_VOCABULARY);
const DATA_DIR = join(__dirname, '../../../data');

describe('connect_0002 right after connect_0001, before the reports file', () => {
  let db: TestDb;
  let reviewer: string;

  beforeAll(async () => {
    db = await createTestDb([...BASE_MIGRATIONS, CONNECT_MIGRATIONS[0], CONNECT_MIGRATIONS[1]]);
    reviewer = await newReviewer(db);
  }, TIMEOUT);
  afterAll(() => db.close());

  it('adds its five tables and nothing from the reports file', async () => {
    expect(await connectTableNames(db)).toEqual(FILE_1_AND_2_TABLES);
  });

  it('works without the reports file: share, invite, accept, block, clear, delete a draft', async () => {
    const publisher = await newPublisher(db, reviewer);
    const quest = await newPublishedQuest(db, reviewer, publisher);
    const student = await newSharingStudent(db, '18_plus');
    const inv = await invite(db, publisher, student.handle, quest);
    expect(await respond(db, student.id, inv, 'accept')).toBeNull();
    expect(await respond(db, student.id, inv, 'block')).toBeNull();
    expect(await adminRow(db, 'select status from public.connect_invitations where id = $1', [inv])).toEqual({ status: 'blocked' });
    expect(await db.refusal(student.id, 'select public.connect_delete_talent_settings()')).toBeNull();
    expect(await db.refusal(publisher, 'select public.connect_delete_quest($1)', [await newDraft(db, publisher)])).toBeNull();
  });

  it('can run again (and connect_0001 too) on a database that has data, without changing it', async () => {
    const before = await tableSnapshot(db, FILE_1_AND_2_TABLES);
    expect(before.connect_talent_settings).toMatch(/^1:/);
    expect(before.connect_tag_vocabulary).toMatch(new RegExp(`^${CONNECT_TAG_VOCABULARY.length}:`));
    await db.exec(migrationSql(CONNECT_MIGRATIONS[0]));
    await db.exec(migrationSql(CONNECT_MIGRATIONS[1]));
    expect(await tableSnapshot(db, FILE_1_AND_2_TABLES)).toEqual(before);
  });

  it('re-running turns evidence stored as evidence_attached or reviewed (by an older version) into self_reported, and the card follows', async () => {
    const student = await newSharingStudent(db, '18_plus');
    const old = [
      { kind: 'project', status: 'reviewed', skills: ['python'] },
      { kind: 'course', status: 'unverified', skills: [] },
      { kind: 'certificate', status: 'evidence_attached', skills: [] },
    ];
    await db.admin('update public.connect_talent_settings set evidence = $2::jsonb where account_id = $1', [student.id, JSON.stringify(old)]);
    expect(await adminRow(db, 'select evidence from public.connect_talent_cards where share_handle = $1', [student.handle])).toEqual({ evidence: old });
    await db.exec(migrationSql(CONNECT_MIGRATIONS[1]));
    const fixed = [
      { kind: 'project', status: 'self_reported', skills: ['python'] },
      { kind: 'course', status: 'unverified', skills: [] },
      { kind: 'certificate', status: 'self_reported', skills: [] },
    ];
    expect(await adminRow(db, 'select evidence from public.connect_talent_settings where account_id = $1', [student.id])).toEqual({ evidence: fixed });
    expect(await adminRow(db, 'select evidence from public.connect_talent_cards where share_handle = $1', [student.handle])).toEqual({ evidence: fixed });
  });

  it('re-running on a database from the version with contact exchange drops the contact column, its check and the old functions', async () => {
    // 以前的版本留下的东西：列、约束、带 p_contact 的回应函数、多一列 student_contact 的收件箱。
    await db.exec(`
      alter table public.connect_invitations add column student_contact text;
      alter table public.connect_invitations add constraint connect_invitations_contact_only_accepted
        check (student_contact is null or (status = 'accepted' and char_length(student_contact) between 3 and 200));
      create function public.connect_respond_invitation(p_invitation uuid, p_action text, p_contact text)
        returns void language sql as $$ select null::void $$;
      drop function public.connect_my_invitations();
      create function public.connect_my_invitations() returns table (id uuid, student_contact text)
        language sql as $$ select null::uuid, null::text where false $$;
    `);
    const publisher = await newPublisher(db, reviewer);
    const student = await newSharingStudent(db, '18_plus');
    const inv = await invite(db, publisher, student.handle, await newPublishedQuest(db, reviewer, publisher));
    await db.admin(`update public.connect_invitations set status = 'accepted', student_contact = 'me@example.org' where id = $1`, [inv]);

    await db.exec(migrationSql(CONNECT_MIGRATIONS[1]));

    const columns = await db.admin<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'connect_invitations'`,
    );
    expect(columns.map((c) => c.column_name)).not.toContain('student_contact');
    expect(await db.admin(`select conname from pg_constraint where conname = 'connect_invitations_contact_only_accepted'`)).toEqual([]);
    const fns = await db.admin<{ sig: string }>(
      `select p.oid::regprocedure::text as sig from pg_proc p where p.proname in ('connect_respond_invitation', 'connect_my_invitations') order by 1`,
    );
    expect(fns.map((f) => f.sig)).toEqual(['connect_my_invitations()', 'connect_respond_invitation(uuid,text)']);
    expect(Object.keys((await db.as(student.id, 'select * from public.connect_my_invitations()'))[0])).not.toContain('student_contact');
    expect(await adminRow(db, 'select status from public.connect_invitations where id = $1', [inv])).toEqual({ status: 'accepted' });
  });
});

describe('connect_0002 functions, triggers and tables', () => {
  let db: TestDb;
  let reviewer: string;

  beforeAll(async () => {
    db = await createTestDb();
    reviewer = await newReviewer(db);
  }, TIMEOUT);
  afterAll(() => db.close());

  const settingsRow = (account: string) =>
    adminRow(
      db,
      `select sharing_on, share_skills, skills, share_interests, interests, share_evidence, evidence, share_note,
              collaboration_note, locked_by_review, share_handle
       from public.connect_talent_settings where account_id = $1`,
      [account],
    );
  const cardOf = (handle: string) =>
    adminRow(db, 'select skills, interests, evidence, collaboration_note from public.connect_talent_cards where share_handle = $1', [handle]);
  const invitationRow = (id: string) =>
    adminRow(db, 'select status, responded_at is not null as responded from public.connect_invitations where id = $1', [id]);
  const send = (publisher: string, handle: string, quest: string) =>
    db.refusal(publisher, 'select public.connect_send_invitation($1, $2)', [handle, quest]);
  const lock = (account: string) => db.admin('update public.connect_talent_settings set locked_by_review = true where account_id = $1', [account]);
  const clear = (uid: string) => db.refusal(uid, 'select public.connect_delete_talent_settings()');
  // connect_0004：5 个参数（多 p_reason）；要原因的决定用 db-fixtures 的测试原因。
  const reviewPublisher = (account: string, decision: string, note: string) =>
    db.as(reviewer, 'select public.connect_review_publisher($1, $2, $3, $4, null)', [account, decision, publisherReasonFor(decision), note]);

  describe('connect_looks_like_contact', () => {
    it('follows the shared definition: e-mail, web address, domain, spelled-out "at"/"dot", 7+ digits, over 1000 characters', async () => {
      const student = await db.newAccount('18_plus');
      const cases: [string | null, boolean][] = [
        [null, false],
        ['', false],
        ['   ', false],
        ['​­﻿', false],
        ['\t\n\r ', false],
        [' '.repeat(1001), false],
        ['python', false],
        ['data analysis', false],
        ['good at math', false],
        ['node.js', false],
        ['grade 11', false],
        ['555123', false],
        ['2026-12-05', false],
        ['born 2026-12-05, free 2026-12-06', false],
        ['2026-12-05 555', false],
        ['a'.repeat(1000), false],
        ['mysite.community', false],
        ['x_mysite.com', false],
        ['chat about dotted lines', false],
        ['a dot then at', false],
        ['https:// x', false],
        ['٥٥٥١٢٣٤٥', false],
        ['a'.repeat(1001), true],
        ['me@example.com', true],
        ['me@', true],
        ['me＠example', true],
        ['http://x', true],
        ['HTTPS://X', true],
        ['www.x', true],
        ['visit WWW.foo', true],
        ['mysite.com', true],
        ['MySite.COM', true],
        ['my.site.co.uk', true],
        ['example.io stuff', true],
        ['react.dev', true],
        ['find me on mysite.online', true],
        ['ｍｙｓｉｔｅ．ｃｏｍ', true],
        ['my​site.com', true],
        ['my­site.com', true],
        ['see a.bc/x', true],
        ['me (at) example (dot) org', true],
        ['me [ DOT ] org', true],
        // 拼写出来的 at … dot：中间只能隔一个 1–40 个非空白字符的词。
        ['jane at gmail dot com', true],
        ['JANE AT GMAIL DOT COM', true],
        ['at  gmail   dot', true],
        ['at\tgmail\ndot', true],
        [`at ${'x'.repeat(40)} dot`, true],
        [`at ${'x'.repeat(41)} dot`, false],
        ['I work at a lab and like polka dot art', false],
        ['good at math and at chess', false],
        ['meet AT the lab, dot plots', false],
        ['cat x dot', false],
        ['at x dots', false],
        ['at\u2028dot', false],
        ['at\u2028gmail\u2028dot', true],
        ['555 123 4567', true],
        ['(555) 123-4567', true],
        ['5551234', true],
        ['5 5 5 1 2 3 4', true],
        ['1.2.3.4.5.6.7', true],
        ['12026-12-05', true],
        ['５５５１２３４', true],
      ];
      for (const [text, expected] of cases) {
        const [row] = await db.as<{ v: boolean }>(student, 'select public.connect_looks_like_contact($1) as v', [text]);
        expect(row.v, JSON.stringify(text?.slice(0, 30))).toBe(expected);
      }
    });
  });

  describe('the tag vocabulary', () => {
    it('the SQL seed between the vocabulary markers is exactly CONNECT_TAG_VOCABULARY, and so is the table', async () => {
      const sql = migrationSql(CONNECT_MIGRATIONS[1]);
      const block = sql.slice(sql.indexOf('-- vocabulary:begin'), sql.indexOf('-- vocabulary:end'));
      const seeded = [...block.matchAll(/^\s*\('([^']*)'\),?\r?$/gm)].map((m) => m[1]);
      expect(seeded).toEqual([...CONNECT_TAG_VOCABULARY]);
      const rows = await db.admin<{ tag: string }>('select tag from public.connect_tag_vocabulary order by tag collate "C"');
      expect(rows.map((r) => r.tag)).toEqual([...CONNECT_TAG_VOCABULARY]);
    });

    it('the list is sorted, has no duplicates, and every tag has the allowed shape: no platform names, no three digits', () => {
      expect([...CONNECT_TAG_VOCABULARY].sort()).toEqual([...CONNECT_TAG_VOCABULARY]);
      expect(VOCABULARY.size).toBe(CONNECT_TAG_VOCABULARY.length);
      expect(CONNECT_TAG_VOCABULARY.length).toBeGreaterThanOrEqual(150);
      expect(CONNECT_TAG_VOCABULARY.length).toBeLessThanOrEqual(250);
      const platforms = ['instagram', 'discord', 'snapchat', 'whatsapp', 'telegram', 'tiktok', 'facebook', 'twitter', 'wechat', 'linkedin', 'youtube', 'reddit', 'github', 'gmail', 'email', 'phone'];
      for (const tag of CONNECT_TAG_VOCABULARY) {
        expect(tag, tag).toMatch(/^[a-z0-9]+(_[a-z0-9]+)*$/);
        expect(tag.length, tag).toBeLessThanOrEqual(40);
        expect(tag.replace(/[^0-9]/g, '').length, tag).toBeLessThan(3);
        expect(platforms.filter((p) => tag.includes(p)), tag).toEqual([]);
        expect(normalizeTag(tag)).toBe(tag);
      }
    });

    it('holds every field and skill tag of the opportunity data and every skill and interest of the sample profiles', () => {
      const opportunities = JSON.parse(readFileSync(join(DATA_DIR, 'opportunities.json'), 'utf8')) as {
        fields?: string[];
        preparation?: { skill?: string | null }[];
      }[];
      const profiles = JSON.parse(readFileSync(join(DATA_DIR, 'profiles.json'), 'utf8')) as {
        skills?: { name: string }[];
        interests?: string[];
        evidence?: { skills?: string[] }[];
      }[];
      const used = new Set<string>(['python', 'robotics']);
      for (const o of opportunities) {
        for (const f of o.fields ?? []) used.add(normalizeTag(f));
        for (const p of o.preparation ?? []) if (p.skill) used.add(normalizeTag(p.skill));
      }
      for (const p of profiles) {
        for (const s of p.skills ?? []) used.add(normalizeTag(s.name));
        for (const i of p.interests ?? []) used.add(normalizeTag(i));
        for (const e of p.evidence ?? []) for (const s of e.skills ?? []) used.add(normalizeTag(s));
      }
      expect(used.size).toBeGreaterThan(30);
      expect([...used].filter((t) => !VOCABULARY.has(t))).toEqual([]);
    });

    it('signed-in accounts read it; nobody writes it; a session without a user id reads nothing', async () => {
      const student = await db.newAccount('18_plus');
      expect(await db.as(student, 'select count(*)::int as n from public.connect_tag_vocabulary')).toEqual([{ n: CONNECT_TAG_VOCABULARY.length }]);
      expect(await db.refusal(student, `insert into public.connect_tag_vocabulary (tag) values ('my_new_tag')`)).toMatch(/permission denied/);
      expect(await db.refusal(student, `delete from public.connect_tag_vocabulary`)).toMatch(/permission denied/);
      expect(await db.as(NO_USER, 'select count(*)::int as n from public.connect_tag_vocabulary')).toEqual([{ n: 0 }]);
      // 只登录、还没建账号的会话也读不到。
      expect(await db.as(await db.newSignIn(), 'select count(*)::int as n from public.connect_tag_vocabulary')).toEqual([{ n: 0 }]);
    });

    it('the table refuses a tag that is not lower-case words joined by single underscores, or longer than 40 characters', async () => {
      for (const bad of ['Python', 'data__science', '_x', 'x_', 'data science', 'data-science', 'café', 'a'.repeat(41), '']) {
        await expect(db.admin('insert into public.connect_tag_vocabulary (tag) values ($1)', [bad]), bad).rejects.toThrow(CHECK_VIOLATION);
      }
    });

    it('connect_normalize_tag gives the same accept / reject answer and the same stored form as normalizeTag in lib/tags.ts', async () => {
      const inputs = [
        ' Data-Science ',
        'biomedical research',
        'PYTHON',
        ' Python　',
        '﻿python ',
        'machine\tlearning',
        'machine  -_ learning',
        'a__--  b',
        '-python',
        'python_',
        '\u0085python',
        '᠎python',
        'machine​learning',
        'ＰＹＴＨＯＮ',
        'Korean',
        'İnformatics',
        'Public   Health',
        '3D printing',
      ];
      for (const input of inputs) {
        const [row] = await db.admin<{ n: string }>('select public.connect_normalize_tag($1) as n', [input]);
        const ts = normalizeTag(input);
        const label = JSON.stringify(input);
        expect(VOCABULARY.has(row.n), label).toBe(VOCABULARY.has(ts));
        // 结果全是 ASCII 时两边逐字相同（只在非 ASCII 字母上可能不同，而那些反正不在词表里）。
        if (/^[\x00-\x7f]*$/.test(ts)) expect(row.n, label).toBe(ts);
      }
    });
  });

  describe('connect_save_talent_settings', () => {
    it('refuses a session without a user id (not_signed_in) and a user without an account (no_account)', async () => {
      expect(await saveSettings(db, NO_USER, SHARE_ALL)).toBe('connect:not_signed_in');
      expect(await saveSettings(db, await db.newSignIn(), SHARE_ALL)).toBe('connect:no_account');
    });

    it('refuses anything that is not exactly the settings object with invalid_input, and stores nothing', async () => {
      const student = await db.newAccount('18_plus');
      const withoutNote: Settings = { ...SHARE_ALL };
      delete withoutNote.share_note;
      const evidence = (e: Settings) => ({ ...SHARE_ALL, evidence: [e] });
      const goodEvidence = { kind: 'project', status: 'self_reported', skills: ['python'] };
      const bad: unknown[] = [
        [1],
        'settings',
        null,
        { ...SHARE_ALL, extra: 1 },
        withoutNote,
        { ...SHARE_ALL, sharing_on: 'true' },
        { ...SHARE_ALL, share_note: 1 },
        { ...SHARE_ALL, skills: {} },
        { ...SHARE_ALL, skills: ['python'] },
        { ...SHARE_ALL, skills: [{ name: 'python', level: 'beginner', id: 'skill-1' }] },
        { ...SHARE_ALL, skills: [{ name: 'python' }] },
        { ...SHARE_ALL, skills: [{ name: 7, level: 'beginner' }] },
        { ...SHARE_ALL, skills: [{ name: '', level: 'beginner' }] },
        { ...SHARE_ALL, skills: [{ name: 'x'.repeat(61), level: 'beginner' }] },
        { ...SHARE_ALL, skills: [{ name: 'python', level: 'expert' }] },
        { ...SHARE_ALL, skills: Array.from({ length: 31 }, () => ({ name: 'python', level: 'beginner' })) },
        { ...SHARE_ALL, interests: 'ocean_science' },
        { ...SHARE_ALL, interests: [1] },
        { ...SHARE_ALL, interests: [''] },
        { ...SHARE_ALL, interests: ['x'.repeat(61)] },
        { ...SHARE_ALL, interests: Array.from({ length: 31 }, () => 'climate') },
        { ...SHARE_ALL, evidence: {} },
        evidence({ ...goodEvidence, title: 'My robot' }),
        evidence({ ...goodEvidence, id: 'evidence-1' }),
        evidence({ kind: 'project', status: 'self_reported' }),
        evidence({ ...goodEvidence, kind: 'essay' }),
        evidence({ ...goodEvidence, status: 'approved' }),
        // 附了材料、有人审阅过：云端无法核对，客户端不能声明。
        evidence({ ...goodEvidence, status: 'reviewed' }),
        evidence({ ...goodEvidence, status: 'evidence_attached' }),
        evidence({ ...goodEvidence, skills: 'python' }),
        evidence({ ...goodEvidence, skills: [1] }),
        evidence({ ...goodEvidence, skills: [''] }),
        evidence({ ...goodEvidence, skills: Array.from({ length: 21 }, () => 'python') }),
        { ...SHARE_ALL, evidence: Array.from({ length: 31 }, () => goodEvidence) },
        { ...SHARE_ALL, collaboration_note: 5 },
        { ...SHARE_ALL, collaboration_note: 'x'.repeat(1001) },
      ];
      for (const settings of bad) {
        expect(await saveSettings(db, student, settings), JSON.stringify(settings).slice(0, 120)).toBe('connect:invalid_input');
      }
      expect(await settingsRow(student)).toBeUndefined();
    });

    it('accepts the largest allowed settings: 30 skills and interests, 30 evidence items of 20 skills, names of 60 characters, a 1000-character note', async () => {
      const student = await db.newAccount('18_plus');
      const tags = CONNECT_TAG_VOCABULARY.slice(0, 30);
      const max: Settings = {
        ...SHARE_ALL,
        skills: tags.map((t) => ({ name: t.padEnd(60, ' '), level: 'advanced' })),
        interests: tags.map((t) => t.padStart(60, ' ')),
        evidence: Array.from({ length: 30 }, () => ({ kind: 'recommendation_letter', status: 'unverified', skills: tags.slice(0, 20) })),
        collaboration_note: 'n'.repeat(1000),
      };
      expect(await saveSettings(db, student, max)).toBeNull();
      expect(await settingsRow(student)).toMatchObject({
        skills: tags.map((t) => ({ name: t, level: 'advanced' })),
        interests: tags,
      });
    });

    it('stores each tag normalised, keeps the first of tags that normalise alike (and that skill\'s level)', async () => {
      const student = await db.newAccount('18_plus');
      const settings = {
        ...SHARE_ALL,
        skills: [
          { name: ' Data-Analysis ', level: 'beginner' },
          { name: 'data analysis', level: 'advanced' },
          { name: 'PYTHON', level: 'intermediate' },
        ],
        interests: ['Climate', 'CLIMATE', 'public   health', 'Public_Health'],
        evidence: [
          { kind: 'project', status: 'self_reported', skills: ['Python', 'python ', 'machine-learning'] },
          { kind: 'course', status: 'unverified', skills: ['Python'] },
        ],
      };
      expect(await saveSettings(db, student, settings)).toBeNull();
      const expected = {
        skills: [
          { name: 'data_analysis', level: 'beginner' },
          { name: 'python', level: 'intermediate' },
        ],
        interests: ['climate', 'public_health'],
        evidence: [
          { kind: 'project', status: 'self_reported', skills: ['python', 'machine_learning'] },
          { kind: 'course', status: 'unverified', skills: ['python'] },
        ],
      };
      expect(await settingsRow(student)).toMatchObject(expected);
      expect(await cardOf(await handleOf(db, student))).toMatchObject(expected);
    });

    it('refuses a skill, interest or evidence skill that is not in the vocabulary after normalising (tag_not_allowed)', async () => {
      const student = await db.newAccount('18_plus');
      const cases: Settings[] = [
        { ...SHARE_ALL, skills: [{ name: 'underwater basket weaving', level: 'beginner' }] },
        { ...SHARE_ALL, interests: ['climate', 'oceans'] },
        { ...SHARE_ALL, evidence: [{ kind: 'project', status: 'self_reported', skills: ['python', 'pyth0n'] }] },
        { ...SHARE_ALL, share_skills: false, skills: [{ name: 'not a tag', level: 'beginner' }] },
        { ...SHARE_ALL, skills: [{ name: 'mysite.com', level: 'beginner' }] },
        { ...SHARE_ALL, interests: ['call 555 123 4567'] },
        { ...SHARE_ALL, interests: ['machine​learning'] },
      ];
      for (const settings of cases) {
        expect(await saveSettings(db, student, settings), JSON.stringify(settings).slice(0, 160)).toBe('connect:tag_not_allowed');
      }
      expect(await settingsRow(student)).toBeUndefined();
    });

    it('checks the shape before the tags, and the tags before the note', async () => {
      const student = await db.newAccount('18_plus');
      const unknownTag = { ...SHARE_ALL, skills: [{ name: 'not a tag', level: 'beginner' }] };
      expect(await saveSettings(db, student, { ...unknownTag, extra: true })).toBe('connect:invalid_input');
      expect(await saveSettings(db, student, { ...unknownTag, collaboration_note: 5 })).toBe('connect:invalid_input');
      expect(await saveSettings(db, student, { ...unknownTag, collaboration_note: 'Mail me at me@example.org' })).toBe('connect:tag_not_allowed');
    });

    it('refuses a contact-like note with contact_details', async () => {
      const student = await db.newAccount('18_plus');
      for (const note of ['Mail me (at) example', 'my​site.com', 'Call 555 123 4567']) {
        expect(await saveSettings(db, student, { ...SHARE_ALL, collaboration_note: note }), note).toBe('connect:contact_details');
      }
      expect(await settingsRow(student)).toBeUndefined();
    });

    it('stores what was sent; later saves keep the share handle and the review lock', async () => {
      const student = await db.newAccount('18_plus');
      expect(await saveSettings(db, student, SHARE_ALL)).toBeNull();
      const first = await settingsRow(student);
      expect(first).toMatchObject({ ...SHARE_ALL, locked_by_review: false });
      await db.admin('update public.connect_talent_settings set sharing_on = false, locked_by_review = true where account_id = $1', [student]);
      const next = { ...SHARE_ALL, sharing_on: false, interests: ['oceanography', 'marine_biology'] };
      expect(await saveSettings(db, student, next)).toBeNull();
      expect(await settingsRow(student)).toEqual({ ...next, locked_by_review: true, share_handle: first?.share_handle });
    });

    it('stores a blank note as null', async () => {
      const student = await db.newAccount('18_plus');
      expect(await saveSettings(db, student, { ...SHARE_ALL, collaboration_note: '   ' })).toBeNull();
      expect(await settingsRow(student)).toMatchObject({ collaboration_note: null, share_note: true });
    });

    it('a 13-17 student can save with sharing off without confirming, and no note is stored', async () => {
      const minor = await db.newAccount('13_17');
      expect(await saveSettings(db, minor, { ...SHARE_ALL, sharing_on: false }, false)).toBeNull();
      expect(await settingsRow(minor)).toMatchObject({ sharing_on: false, share_note: false, collaboration_note: null });
    });

    it('a contact-like note from a 13-17 student is refused before it would be dropped', async () => {
      const minor = await db.newAccount('13_17');
      expect(await saveSettings(db, minor, { ...SHARE_ALL, collaboration_note: 'text me 555 123 4567' }, true)).toBe('connect:contact_details');
    });

    it('a student locked by review cannot turn sharing on (sharing_locked), and the refused save changes nothing', async () => {
      const student = await newSharingStudent(db, '18_plus');
      await db.admin('update public.connect_talent_settings set sharing_on = false where account_id = $1', [student.id]);
      await lock(student.id);
      const before = await settingsRow(student.id);
      expect(await saveSettings(db, student.id, { ...SHARE_ALL, interests: ['ecology'] })).toBe('connect:sharing_locked');
      expect(await settingsRow(student.id)).toEqual(before);
    });
  });

  describe('the card follows the settings (trigger connect_talent_sync_card)', () => {
    it('a field reaches the card only when sharing is on, its switch is on and it is not empty', async () => {
      const off = { share_skills: false, share_interests: false, share_evidence: false, share_note: false };
      const cases: [string, Settings, Settings | undefined][] = [
        [
          'everything shared',
          SHARE_ALL,
          {
            skills: SHARE_ALL.skills,
            interests: SHARE_ALL.interests,
            evidence: SHARE_ALL.evidence,
            collaboration_note: SHARE_ALL.collaboration_note,
          },
        ],
        ['sharing off', { ...SHARE_ALL, sharing_on: false }, undefined],
        ['skills only', SHARE_SKILLS, { skills: SHARE_SKILLS.skills, interests: null, evidence: null, collaboration_note: null }],
        ['note only', { ...SHARE_ALL, ...off, share_note: true }, { skills: null, interests: null, evidence: null, collaboration_note: 'Free on weekends.' }],
        ['switches on but lists empty and no note', { ...SHARE_ALL, skills: [], interests: [], evidence: [], collaboration_note: null }, undefined],
        ['note switch on but note blank', { ...SHARE_ALL, ...off, share_note: true, collaboration_note: '  ' }, undefined],
        ['sharing on, every switch off', { ...SHARE_ALL, ...off }, undefined],
      ];
      for (const [label, settings, expected] of cases) {
        const student = await db.newAccount('18_plus');
        expect(await saveSettings(db, student, settings), label).toBeNull();
        expect(await cardOf(await handleOf(db, student)), label).toEqual(expected);
      }
    });

    it('the card date is today (UTC), and turning everything off deletes the card', async () => {
      const student = await newSharingStudent(db, '18_plus');
      expect(await adminRow(db, 'select updated_on::text as d from public.connect_talent_cards where share_handle = $1', [student.handle])).toEqual({
        d: await utcDay(db, 0),
      });
      expect(await saveSettings(db, student.id, { ...SHARE_ALL, share_skills: false, share_interests: false, share_evidence: false, share_note: false })).toBeNull();
      expect(await cardOf(student.handle)).toBeUndefined();
    });

    it('a review lock removes the card even while sharing stays on; lifting it brings the card back', async () => {
      const student = await newSharingStudent(db, '18_plus');
      await lock(student.id);
      expect(await settingsRow(student.id)).toMatchObject({ sharing_on: true, locked_by_review: true });
      expect(await cardOf(student.handle)).toBeUndefined();
      await db.admin('update public.connect_talent_settings set locked_by_review = false where account_id = $1', [student.id]);
      expect(await cardOf(student.handle)).toMatchObject({ skills: SHARE_ALL.skills });
    });

    it('a note written straight into a 13-17 student\'s settings never reaches the card', async () => {
      const minor = await newSharingStudent(db, '13_17', SHARE_SKILLS);
      await db.admin(`update public.connect_talent_settings set share_note = true, collaboration_note = 'Weekend help' where account_id = $1`, [minor.id]);
      expect(await cardOf(minor.handle)).toEqual({ skills: SHARE_SKILLS.skills, interests: null, evidence: null, collaboration_note: null });
    });

    it('a contact-like note written straight into the settings never reaches the card', async () => {
      const adult = await newSharingStudent(db, '18_plus');
      await db.admin(`update public.connect_talent_settings set collaboration_note = 'Mail me (at) example (dot) org' where account_id = $1`, [adult.id]);
      expect(await cardOf(adult.handle)).toMatchObject({ skills: SHARE_ALL.skills, collaboration_note: null });
    });
  });

  describe('who reads cards, blocks and invitations', () => {
    it('a student reads only their own card; a reviewer reads every card', async () => {
      const a = await newSharingStudent(db, '18_plus');
      const b = await newSharingStudent(db, '13_17', SHARE_SKILLS);
      expect((await db.as<{ share_handle: string }>(a.id, 'select share_handle from public.connect_talent_cards')).map((r) => r.share_handle)).toEqual([
        a.handle,
      ]);
      const seen = (await db.as<{ share_handle: string }>(reviewer, 'select share_handle from public.connect_talent_cards')).map((r) => r.share_handle);
      expect(seen).toEqual(expect.arrayContaining([a.handle, b.handle]));
    });

    it('a reviewer reads no invitations', async () => {
      const publisher = await newPublisher(db, reviewer);
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, student.handle, await newPublishedQuest(db, reviewer, publisher));
      await respond(db, student.id, inv, 'accept');
      expect(await db.as(reviewer, 'select * from public.connect_invitations')).toEqual([]);
    });

    it('connect_has_blocked_me is true only for the publisher the student blocked; only the student reads the block, the publisher sees its invitation as blocked', async () => {
      const blocked = await newPublisher(db, reviewer);
      const other = await newPublisher(db, reviewer);
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, blocked, student.handle, await newPublishedQuest(db, reviewer, blocked));
      expect(await respond(db, student.id, inv, 'block')).toBeNull();
      const ask = async (uid: string) =>
        (await db.as<{ v: boolean }>(uid, 'select public.connect_has_blocked_me($1) as v', [student.handle]))[0].v;
      expect(await ask(blocked)).toBe(true);
      expect(await ask(other)).toBe(false);
      expect(await ask(student.id)).toBe(false);
      expect(await db.as(student.id, 'select publisher_id from public.connect_blocks')).toEqual([{ publisher_id: blocked }]);
      expect(await db.as(blocked, 'select * from public.connect_blocks')).toEqual([]);
      expect(await db.as(blocked, 'select status from public.connect_invitations where id = $1', [inv])).toEqual([{ status: 'blocked' }]);
    });
  });

  describe('connect_stop_sharing and connect_delete_talent_settings', () => {
    it('stopping without a settings row does nothing; stopping twice keeps the settings', async () => {
      const nobody = await db.newAccount('18_plus');
      expect(await db.refusal(nobody, 'select public.connect_stop_sharing()')).toBeNull();
      expect(await settingsRow(nobody)).toBeUndefined();
      const student = await newSharingStudent(db, '18_plus');
      expect(await db.refusal(student.id, 'select public.connect_stop_sharing()')).toBeNull();
      expect(await db.refusal(student.id, 'select public.connect_stop_sharing()')).toBeNull();
      expect(await settingsRow(student.id)).toMatchObject({ sharing_on: false, skills: SHARE_ALL.skills, share_handle: student.handle });
    });

    it('stopping declines the student\'s pending invitations; accepted, declined, blocked and other students\' ones stay', async () => {
      const student = await newSharingStudent(db, '18_plus');
      const other = await newSharingStudent(db, '18_plus');
      const invitations: Record<string, string> = {};
      for (const label of ['pending', 'accepted', 'declined', 'blocked']) {
        const publisher = await newPublisher(db, reviewer);
        invitations[label] = await invite(db, publisher, student.handle, await newPublishedQuest(db, reviewer, publisher));
      }
      const publisher = await newPublisher(db, reviewer);
      const othersPending = await invite(db, publisher, other.handle, await newPublishedQuest(db, reviewer, publisher));
      await respond(db, student.id, invitations.accepted, 'accept');
      await respond(db, student.id, invitations.declined, 'decline');
      await respond(db, student.id, invitations.blocked, 'block');
      expect(await db.refusal(student.id, 'select public.connect_stop_sharing()')).toBeNull();
      expect(await invitationRow(invitations.pending)).toEqual({ status: 'declined', responded: true });
      expect(await invitationRow(invitations.accepted)).toMatchObject({ status: 'accepted' });
      expect(await invitationRow(invitations.declined)).toMatchObject({ status: 'declined' });
      expect(await invitationRow(invitations.blocked)).toMatchObject({ status: 'blocked' });
      expect(await invitationRow(othersPending)).toEqual({ status: 'pending', responded: false });
      expect(await cardOf(student.handle)).toBeUndefined();
      // 发布者看到的和普通的拒绝一样。
      const [{ publisher_id }] = await db.admin<{ publisher_id: string }>('select publisher_id from public.connect_invitations where id = $1', [
        invitations.pending,
      ]);
      expect(await db.as(publisher_id, 'select status from public.connect_invitations where id = $1', [invitations.pending])).toEqual([
        { status: 'declined' },
      ]);
    });

    it('clearing empties everything shared and removes the card, but keeps the row, the share handle and the blocks', async () => {
      const student = await newSharingStudent(db, '18_plus');
      const blocker = await newPublisher(db, reviewer);
      const blockedInv = await invite(db, blocker, student.handle, await newPublishedQuest(db, reviewer, blocker));
      await respond(db, student.id, blockedInv, 'block');
      expect(await clear(student.id)).toBeNull();
      expect(await settingsRow(student.id)).toEqual({
        sharing_on: false,
        share_skills: false,
        skills: [],
        share_interests: false,
        interests: [],
        share_evidence: false,
        evidence: [],
        share_note: false,
        collaboration_note: null,
        locked_by_review: false,
        share_handle: student.handle,
      });
      expect(await cardOf(student.handle)).toBeUndefined();
      expect(await db.as(student.id, 'select publisher_id from public.connect_blocks')).toEqual([{ publisher_id: blocker }]);
      expect(await invitationRow(blockedInv)).toMatchObject({ status: 'blocked' });
    });

    it('clearing declines pending and accepted invitations; declined and blocked ones stay as they are', async () => {
      const student = await newSharingStudent(db, '18_plus');
      const invitations: Record<string, string> = {};
      for (const label of ['pending', 'accepted', 'declined']) {
        const publisher = await newPublisher(db, reviewer);
        invitations[label] = await invite(db, publisher, student.handle, await newPublishedQuest(db, reviewer, publisher));
      }
      await respond(db, student.id, invitations.accepted, 'accept');
      await respond(db, student.id, invitations.declined, 'decline');
      await db.admin(`update public.connect_invitations set responded_at = null where id = $1`, [invitations.declined]);
      expect(await clear(student.id)).toBeNull();
      expect(await invitationRow(invitations.pending)).toEqual({ status: 'declined', responded: true });
      expect(await invitationRow(invitations.accepted)).toEqual({ status: 'declined', responded: true });
      expect(await invitationRow(invitations.declined)).toEqual({ status: 'declined', responded: false });
    });

    it('clearing is allowed while locked by review; the lock stays, so sharing still cannot be turned on', async () => {
      const student = await newSharingStudent(db, '18_plus');
      await lock(student.id);
      expect(await clear(student.id)).toBeNull();
      expect(await settingsRow(student.id)).toMatchObject({ locked_by_review: true, sharing_on: false, skills: [], share_handle: student.handle });
      expect(await saveSettings(db, student.id, SHARE_ALL)).toBe('connect:sharing_locked');
    });

    it('after clearing, saving again keeps the same share handle', async () => {
      const student = await newSharingStudent(db, '18_plus');
      await clear(student.id);
      expect(await saveSettings(db, student.id, SHARE_SKILLS)).toBeNull();
      expect(await handleOf(db, student.id)).toBe(student.handle);
      expect(await cardOf(student.handle)).toMatchObject({ skills: SHARE_SKILLS.skills });
    });

    it('clearing without a settings row does nothing', async () => {
      expect(await clear(await db.newAccount('18_plus'))).toBeNull();
      expect(await clear(NO_USER)).toBeNull();
    });
  });

  describe('connect_send_invitation', () => {
    it('refuses a session without a user id (not_signed_in) and an account that is not a publisher (not_publisher)', async () => {
      const student = await newSharingStudent(db, '18_plus');
      expect(await send(NO_USER, student.handle, MISSING_ID)).toBe('connect:not_signed_in');
      expect(await send(await db.newAccount('18_plus'), student.handle, MISSING_ID)).toBe('connect:not_publisher');
    });

    it('checks the publisher before the quest: a suspended or unverified publisher is refused even for an unknown quest', async () => {
      expect(await send(await newPublisher(db, reviewer, { status: 'suspended' }), MISSING_ID, MISSING_ID)).toBe('connect:suspended');
      expect(await send(await newPublisher(db, reviewer, { status: 'unverified' }), MISSING_ID, MISSING_ID)).toBe('connect:not_verified');
    });

    it('needs one of the publisher\'s own published quests that is not past its deadline (quest_required)', async () => {
      const publisher = await newPublisher(db, reviewer);
      const other = await newPublisher(db, reviewer);
      const student = await newSharingStudent(db, '18_plus');
      const draft = await newDraft(db, publisher);
      const inReview = await newDraft(db, publisher);
      await db.as(publisher, 'select public.connect_submit_quest($1)', [inReview]);
      const removed = await newPublishedQuest(db, reviewer, publisher);
      await reviewQuestAs(db, reviewer, removed, 'remove', 'Off topic.', null);
      const pastDue = await newPublishedQuest(db, reviewer, publisher);
      await db.admin('update public.connect_quests set deadline = $2::date where id = $1', [pastDue, await utcDay(db, -1)]);
      const othersQuest = await newPublishedQuest(db, reviewer, other);
      for (const [label, quest] of [
        ['draft', draft],
        ['in review', inReview],
        ['removed', removed],
        ['past due', pastDue],
        ['another publisher\'s', othersQuest],
        ['unknown', MISSING_ID],
      ]) {
        expect(await send(publisher, student.handle, quest), label).toBe('connect:quest_required');
      }
    });

    it('refuses the publisher\'s own handle with own_card, even when it shares nothing', async () => {
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      expect(await saveSettings(db, publisher, { ...SHARE_ALL, sharing_on: false })).toBeNull();
      expect(await send(publisher, await handleOf(db, publisher), quest)).toBe('connect:own_card');
    });

    it('refuses an unknown handle and a student who shares nothing with nothing_shared', async () => {
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const silent = await db.newAccount('18_plus');
      await saveSettings(db, silent, { ...SHARE_ALL, sharing_on: false });
      expect(await send(publisher, MISSING_ID, quest)).toBe('connect:nothing_shared');
      expect(await send(publisher, await handleOf(db, silent), quest)).toBe('connect:nothing_shared');
    });

    it('a refused invitation stores nothing and does not count; a sent one is pending, returns its id and counts once', async () => {
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      await send(publisher, MISSING_ID, quest);
      expect(await db.as(publisher, `select n from public.connect_daily_counts where kind = 'invitation'`)).toEqual([]);
      const student = await newSharingStudent(db, '18_plus');
      const id = await invite(db, publisher, student.handle, quest);
      expect(
        await adminRow(db, 'select publisher_id, share_handle, quest_id, status, responded_at from public.connect_invitations where id = $1', [id]),
      ).toEqual({ publisher_id: publisher, share_handle: student.handle, quest_id: quest, status: 'pending', responded_at: null });
      expect(await db.as(publisher, `select n from public.connect_daily_counts where kind = 'invitation'`)).toEqual([{ n: 1 }]);
    });
  });

  describe('connect_withdraw_invitation', () => {
    const withdraw = (uid: string, id: string) => db.refusal(uid, 'select public.connect_withdraw_invitation($1)', [id]);

    it('a publisher cannot withdraw someone else\'s invitation or an unknown one (not_found)', async () => {
      const publisher = await newPublisher(db, reviewer);
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, student.handle, await newPublishedQuest(db, reviewer, publisher));
      expect(await withdraw(await newPublisher(db, reviewer), inv)).toBe('connect:not_found');
      expect(await withdraw(student.id, inv)).toBe('connect:not_found');
      expect(await withdraw(publisher, MISSING_ID)).toBe('connect:not_found');
      expect(await invitationRow(inv)).toMatchObject({ status: 'pending' });
    });

    it('only a pending invitation can be withdrawn; afterwards the student no longer sees it', async () => {
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const accepted = await newSharingStudent(db, '18_plus');
      const acceptedInv = await invite(db, publisher, accepted.handle, quest);
      await respond(db, accepted.id, acceptedInv, 'accept');
      expect(await withdraw(publisher, acceptedInv)).toBe('connect:bad_transition');
      const pending = await newSharingStudent(db, '18_plus');
      const pendingInv = await invite(db, publisher, pending.handle, quest);
      expect(await withdraw(publisher, pendingInv)).toBeNull();
      expect(await withdraw(publisher, pendingInv)).toBe('connect:bad_transition');
      expect(await invitationRow(pendingInv)).toEqual({ status: 'withdrawn', responded: false });
      expect(await db.as(pending.id, 'select id from public.connect_invitations')).toEqual([]);
      expect(await db.as(pending.id, 'select id from public.connect_my_invitations()')).toEqual([]);
    });
  });

  describe('connect_respond_invitation', () => {
    async function pendingInvitation(student?: { id: string; handle: string }) {
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const s = student ?? (await newSharingStudent(db, '18_plus'));
      return { publisher, quest, student: s, inv: await invite(db, publisher, s.handle, quest) };
    }

    it('refuses a session without a user id with not_signed_in', async () => {
      const { inv } = await pendingInvitation();
      expect(await respond(db, NO_USER, inv, 'decline')).toBe('connect:not_signed_in');
    });

    it('refuses with not_found: no settings, someone else\'s invitation, a withdrawn one, an unknown id, the publisher itself', async () => {
      const { publisher, student, inv } = await pendingInvitation();
      expect(await respond(db, await db.newAccount('18_plus'), inv, 'decline')).toBe('connect:not_found');
      expect(await respond(db, (await newSharingStudent(db, '18_plus')).id, inv, 'decline')).toBe('connect:not_found');
      expect(await respond(db, student.id, MISSING_ID, 'decline')).toBe('connect:not_found');
      expect(await respond(db, publisher, inv, 'decline')).toBe('connect:not_found');
      expect(await respond(db, student.id, MISSING_ID, 'maybe')).toBe('connect:not_found');
      await db.as(publisher, 'select public.connect_withdraw_invitation($1)', [inv]);
      expect(await respond(db, student.id, inv, 'decline')).toBe('connect:not_found');
    });

    it('refuses an unknown or missing action with bad_action', async () => {
      const { student, inv } = await pendingInvitation();
      expect(await respond(db, student.id, inv, null)).toBe('connect:bad_action');
      expect(await respond(db, student.id, inv, 'maybe')).toBe('connect:bad_action');
      expect(await invitationRow(inv)).toEqual({ status: 'pending', responded: false });
    });

    it('no contact exchange: accepting takes no contact, the old three-argument call no longer exists, and the table has no contact column', async () => {
      const { student, inv } = await pendingInvitation();
      expect(await db.refusal(student.id, `select public.connect_respond_invitation($1, 'accept', 'me@example.org')`, [inv])).toMatch(
        /function public\.connect_respond_invitation\(.*\) does not exist/,
      );
      expect(await invitationRow(inv)).toEqual({ status: 'pending', responded: false });
      expect(await respond(db, student.id, inv, 'accept')).toBeNull();
      expect(await invitationRow(inv)).toEqual({ status: 'accepted', responded: true });
      const columns = await db.admin<{ column_name: string }>(
        `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'connect_invitations'`,
      );
      expect(columns.map((c) => c.column_name)).not.toContain('student_contact');
      const inbox = await db.as(student.id, 'select * from public.connect_my_invitations()');
      expect(Object.keys(inbox[0])).not.toContain('student_contact');
    });

    it('only a pending invitation can be accepted (bad_transition), checked before the age band', async () => {
      const { student, inv } = await pendingInvitation();
      await respond(db, student.id, inv, 'decline');
      expect(await respond(db, student.id, inv, 'accept')).toBe('connect:bad_transition');
      const blocked = await pendingInvitation();
      await respond(db, blocked.student.id, blocked.inv, 'block');
      expect(await respond(db, blocked.student.id, blocked.inv, 'accept')).toBe('connect:bad_transition');
      const minor = await pendingInvitation(await newSharingStudent(db, '13_17', SHARE_SKILLS));
      await respond(db, minor.student.id, minor.inv, 'decline');
      expect(await respond(db, minor.student.id, minor.inv, 'accept')).toBe('connect:bad_transition');
    });

    it('a student whose sharing is locked by review cannot accept (sharing_locked), checked after the age band and before availability; declining still works', async () => {
      // 由 admin 直接加锁，检查函数自己的这一道关（维持卡片举报的完整流程见 reports.db.test.ts）。
      // connect_0004 改了这里：锁定让卡片消失，待回应的邀请随即改为已拒绝（以前保持待回应）；所以由 admin 把邀请改回
      // 待回应，再检查函数自己的这一道关。
      const a = await pendingInvitation();
      await lock(a.student.id);
      expect(await invitationRow(a.inv)).toEqual({ status: 'declined', responded: true });
      const backToPending = (inv: string) =>
        db.admin(`update public.connect_invitations set status = 'pending', responded_at = null where id = $1`, [inv]);
      await backToPending(a.inv);
      expect(await respond(db, a.student.id, a.inv, 'accept')).toBe('connect:sharing_locked');
      expect(await invitationRow(a.inv)).toEqual({ status: 'pending', responded: false });
      await db.admin(`update public.connect_quests set status = 'in_review' where id = $1`, [a.quest]);
      await db.admin(`update public.connect_invitations set status = 'pending' where id = $1`, [a.inv]);
      expect(await respond(db, a.student.id, a.inv, 'accept')).toBe('connect:sharing_locked');
      expect(await respond(db, a.student.id, a.inv, 'decline')).toBeNull();
      const minor = await pendingInvitation(await newSharingStudent(db, '13_17', SHARE_SKILLS));
      await lock(minor.student.id);
      await backToPending(minor.inv);
      expect(await respond(db, minor.student.id, minor.inv, 'accept')).toBe('connect:adults_only_accept');
    });

    it('locks the invitation\'s publisher row (for key share) before the settings row and the invitation, and nothing before it', async () => {
      const [{ src }] = await db.admin<{ src: string }>(`select prosrc as src from pg_proc where proname = 'connect_respond_invitation'`);
      const statements = src.split(';');
      const first = (re: RegExp) => statements.findIndex((s) => re.test(s));
      const publisherLock = first(/public\.connect_publishers\b[\s\S]*\bfor\s+key\s+share\b/i);
      const settingsLock = first(/public\.connect_talent_settings\b[\s\S]*\bfor\s+update\b/i);
      const invitationLock = first(/from\s+public\.connect_invitations\b[\s\S]*\bfor\s+update\b/i);
      expect(publisherLock).toBeGreaterThanOrEqual(0);
      expect(publisherLock).toBeLessThan(settingsLock);
      expect(settingsLock).toBeLessThan(invitationLock);
      expect(statements.slice(0, publisherLock).filter((s) => /\bfor\s+(update|no\s+key\s+update|share|key\s+share)\b/i.test(s))).toEqual([]);
    });

    it('when the invitation\'s publisher row is gone, every response is not_found and nothing changes', async () => {
      // 正常情况下发布者行删除时邀请也随之删除；这里关掉外键检查只删发布者行，检查函数自己的这一道关。
      const a = await pendingInvitation();
      await db.exec(
        `set session_replication_role = replica; delete from public.connect_publishers where account_id = '${a.publisher}'; set session_replication_role = origin;`,
      );
      try {
        for (const action of ['accept', 'decline', 'block']) expect(await respond(db, a.student.id, a.inv, action), action).toBe('connect:not_found');
        expect(await invitationRow(a.inv)).toEqual({ status: 'pending', responded: false });
        expect(await db.as(a.student.id, 'select * from public.connect_blocks')).toEqual([]);
      } finally {
        await db.admin('delete from public.connect_invitations where id = $1', [a.inv]);
        await db.admin('delete from public.connect_quests where publisher_id = $1', [a.publisher]);
      }
    });

    it('no_longer_available when the publisher is no longer verified or the quest is no longer published', async () => {
      // 正常情况下触发器会先把这些邀请撤回（学生看到 not_found）；这里直接把邀请改回待回应，检查函数自己的这一道关。
      const a = await pendingInvitation();
      await reviewPublisher(a.publisher, 'unverify', 'Check again.');
      expect(await invitationRow(a.inv)).toMatchObject({ status: 'withdrawn' });
      await db.admin(`update public.connect_invitations set status = 'pending' where id = $1`, [a.inv]);
      expect(await respond(db, a.student.id, a.inv, 'accept')).toBe('connect:no_longer_available');
      const b = await pendingInvitation();
      await db.admin(`update public.connect_quests set status = 'in_review' where id = $1`, [b.quest]);
      await db.admin(`update public.connect_invitations set status = 'pending' where id = $1`, [b.inv]);
      expect(await respond(db, b.student.id, b.inv, 'accept')).toBe('connect:no_longer_available');
      expect(await invitationRow(b.inv)).toEqual({ status: 'pending', responded: false });
    });

    it('decline works from pending and accepted, not from declined or blocked', async () => {
      const a = await pendingInvitation();
      expect(await respond(db, a.student.id, a.inv, 'decline')).toBeNull();
      expect(await respond(db, a.student.id, a.inv, 'decline')).toBe('connect:bad_transition');
      const b = await pendingInvitation();
      await respond(db, b.student.id, b.inv, 'block');
      expect(await respond(db, b.student.id, b.inv, 'decline')).toBe('connect:bad_transition');
      expect(await invitationRow(b.inv)).toMatchObject({ status: 'blocked' });
    });

    it('block marks every invitation from that publisher to this student; other publishers and withdrawn ones are untouched', async () => {
      const publisher = await newPublisher(db, reviewer);
      const quests = [];
      for (let i = 0; i < 4; i++) quests.push(await newPublishedQuest(db, reviewer, publisher));
      const student = await newSharingStudent(db, '18_plus');
      const accepted = await invite(db, publisher, student.handle, quests[0]);
      await respond(db, student.id, accepted, 'accept');
      const declined = await invite(db, publisher, student.handle, quests[1]);
      await respond(db, student.id, declined, 'decline');
      const withdrawn = await invite(db, publisher, student.handle, quests[2]);
      await db.as(publisher, 'select public.connect_withdraw_invitation($1)', [withdrawn]);
      const pending = await invite(db, publisher, student.handle, quests[3]);
      const other = await pendingInvitation(student);
      expect(await respond(db, student.id, pending, 'block')).toBeNull();
      for (const id of [accepted, declined, pending]) {
        expect(await invitationRow(id)).toEqual({ status: 'blocked', responded: true });
      }
      expect(await invitationRow(withdrawn)).toMatchObject({ status: 'withdrawn' });
      expect(await invitationRow(other.inv)).toMatchObject({ status: 'pending' });
      expect(await db.as(student.id, 'select publisher_id from public.connect_blocks')).toEqual([{ publisher_id: publisher }]);
      // 从已屏蔽的邀请上再屏蔽一次：允许，什么都不变。
      expect(await respond(db, student.id, accepted, 'block')).toBeNull();
      expect(await db.as(student.id, 'select publisher_id from public.connect_blocks')).toEqual([{ publisher_id: publisher }]);
    });
  });

  describe('connect_unblock_publisher', () => {
    it('without a settings row it does nothing', async () => {
      expect(await db.refusal(await db.newAccount('18_plus'), 'select public.connect_unblock_publisher($1)', [MISSING_ID])).toBeNull();
    });

    it('removes the block and turns that publisher\'s blocked invitations into declined; new quests can be sent again, answered ones cannot', async () => {
      const publisher = await newPublisher(db, reviewer);
      const first = await newPublishedQuest(db, reviewer, publisher);
      const second = await newPublishedQuest(db, reviewer, publisher);
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, student.handle, first);
      await respond(db, student.id, inv, 'block');
      expect(await db.refusal(student.id, 'select public.connect_unblock_publisher($1)', [publisher])).toBeNull();
      expect(await db.as(student.id, 'select * from public.connect_blocks')).toEqual([]);
      expect(await invitationRow(inv)).toMatchObject({ status: 'declined' });
      expect(await db.as(publisher, 'select share_handle from public.connect_talent_cards where share_handle = $1', [student.handle])).toEqual([
        { share_handle: student.handle },
      ]);
      expect(await send(publisher, student.handle, first)).toBe('connect:already_invited');
      expect(await send(publisher, student.handle, second)).toBeNull();
    });
  });

  describe('connect_my_invitations', () => {
    it('lists the student\'s own invitations newest first, without withdrawn ones, with quest and publisher details', async () => {
      const student = await newSharingStudent(db, '18_plus');
      const withdrawnBy = await newPublisher(db, reviewer, { name: 'Withdrawn Lab' });
      const withdrawn = await invite(db, withdrawnBy, student.handle, await newPublishedQuest(db, reviewer, withdrawnBy));
      await db.as(withdrawnBy, 'select public.connect_withdraw_invitation($1)', [withdrawn]);
      const olderBy = await newPublisher(db, reviewer, { name: 'Older Lab' });
      const olderQuest = await newPublishedQuest(db, reviewer, olderBy, { title: 'Older quest' });
      const older = await invite(db, olderBy, student.handle, olderQuest);
      const newerBy = await newPublisher(db, reviewer, { name: 'Newer Lab' });
      const newer = await invite(db, newerBy, student.handle, await newPublishedQuest(db, reviewer, newerBy, { title: 'Newer quest' }));
      await respond(db, student.id, older, 'accept');
      const rows = await db.as(student.id, 'select * from public.connect_my_invitations()');
      expect(rows.map((r) => r.id)).toEqual([newer, older]);
      expect(rows[1]).toMatchObject({
        status: 'accepted',
        quest_id: olderQuest,
        quest_title: 'Older quest',
        quest_deadline: expect.anything(),
        quest_source_url: 'https://lab.example.org/quest',
        quest_status: 'published',
        publisher_id: olderBy,
        publisher_name: 'Older Lab',
        publisher_kind: 'research_group',
        publisher_status: 'verified',
      });
      expect(Object.keys(rows[0])).toEqual([
        'id',
        'status',
        'sent_at',
        'responded_at',
        'quest_id',
        'quest_title',
        'quest_deadline',
        'quest_source_url',
        'quest_status',
        'publisher_id',
        'publisher_name',
        'publisher_kind',
        'publisher_status',
      ]);
    });

    it('shows quest text only while the quest is published and its publisher verified, and the publisher\'s name and kind only while it is verified', async () => {
      const publisher = await newPublisher(db, reviewer, { name: 'Inbox Lab' });
      const quest = await newPublishedQuest(db, reviewer, publisher, { title: 'Inbox quest' });
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, student.handle, quest);
      await respond(db, student.id, inv, 'accept');
      const row = async () =>
        (
          await db.as(
            student.id,
            `select quest_title, quest_deadline is not null as has_deadline, quest_source_url, quest_status,
                    publisher_name, publisher_kind, publisher_status
             from public.connect_my_invitations() where id = $1`,
            [inv],
          )
        )[0];
      const shown = { quest_title: 'Inbox quest', has_deadline: true, quest_source_url: 'https://lab.example.org/quest', quest_status: 'published' };
      const hiddenQuest = { quest_title: null, has_deadline: false, quest_source_url: null };
      const lab = { publisher_name: 'Inbox Lab', publisher_kind: 'research_group', publisher_status: 'verified' };
      expect(await row()).toEqual({ ...shown, ...lab });
      // 撤回成草稿再改：改过、没审核的文字不进收件箱。
      await db.as(publisher, 'select public.connect_withdraw_quest($1)', [quest]);
      await db.as(publisher, `update public.connect_quests set title = 'Pay a deposit to join', source_url = 'https://pay.example.org' where id = $1`, [quest]);
      expect(await row()).toEqual({ ...hiddenQuest, quest_status: 'draft', ...lab });
      // 重新提交、审核通过后又能看到（这一版是审核人看过的）。
      await db.as(publisher, 'select public.connect_submit_quest($1)', [quest]);
      await reviewQuestAs(db, reviewer, quest, 'approve', null, await seenSubmittedAt(db, quest));
      expect(await row()).toMatchObject({ quest_title: 'Pay a deposit to join', quest_status: 'published', publisher_name: 'Inbox Lab' });
      // 发布者改名：回到未核实，新名字（还没审核）和任务文字都不给。
      await db.as(publisher, `select public.connect_update_publisher('Renamed Lab', 'research_group', null, null)`);
      expect(await row()).toEqual({ ...hiddenQuest, quest_status: 'published', publisher_name: null, publisher_kind: null, publisher_status: 'unverified' });
      // 被停用：同样都不给（已发布的任务退回审核中）。
      await reviewPublisher(publisher, 'suspend', 'Asked for money.');
      expect(await row()).toEqual({ ...hiddenQuest, quest_status: 'in_review', publisher_name: null, publisher_kind: null, publisher_status: 'suspended' });
    });

    it('is empty for a session without a user id and for an account without settings', async () => {
      expect(await db.as(NO_USER, 'select * from public.connect_my_invitations()')).toEqual([]);
      expect(await db.as(await db.newAccount('18_plus'), 'select * from public.connect_my_invitations()')).toEqual([]);
    });
  });

  describe('status triggers on publishers and quests', () => {
    it('unverifying a publisher withdraws its pending invitations; accepted ones stay, also when it is suspended', async () => {
      const publisher = await newPublisher(db, reviewer);
      const quest = await newPublishedQuest(db, reviewer, publisher);
      const a = await newSharingStudent(db, '18_plus');
      const b = await newSharingStudent(db, '18_plus');
      const accepted = await invite(db, publisher, a.handle, quest);
      await respond(db, a.id, accepted, 'accept');
      const pending = await invite(db, publisher, b.handle, quest);
      await reviewPublisher(publisher, 'unverify', 'Check again.');
      expect(await invitationRow(pending)).toMatchObject({ status: 'withdrawn' });
      expect(await invitationRow(accepted)).toMatchObject({ status: 'accepted' });
      await reviewPublisher(publisher, 'suspend', 'Asked for money.');
      expect(await invitationRow(accepted)).toMatchObject({ status: 'accepted' });
    });

    it('a published quest that goes back to draft or is removed withdraws its pending invitations; answered ones stay', async () => {
      const publisher = await newPublisher(db, reviewer);
      const toDraft = await newPublishedQuest(db, reviewer, publisher);
      const toRemove = await newPublishedQuest(db, reviewer, publisher);
      const [a, b, c] = [await newSharingStudent(db, '18_plus'), await newSharingStudent(db, '18_plus'), await newSharingStudent(db, '18_plus')];
      const accepted = await invite(db, publisher, a.handle, toDraft);
      await respond(db, a.id, accepted, 'accept');
      const pending = await invite(db, publisher, b.handle, toDraft);
      const pendingOnRemoved = await invite(db, publisher, c.handle, toRemove);
      await db.as(publisher, 'select public.connect_withdraw_quest($1)', [toDraft]);
      expect(await invitationRow(pending)).toMatchObject({ status: 'withdrawn' });
      expect(await invitationRow(accepted)).toMatchObject({ status: 'accepted' });
      await reviewQuestAs(db, reviewer, toRemove, 'remove', 'Off topic.', null);
      expect(await invitationRow(pendingOnRemoved)).toMatchObject({ status: 'withdrawn' });
    });
  });

  describe('age band corrected to 13-17 (trigger connect_accounts_minor_cleanup)', () => {
    it('turns sharing off, clears the note, removes the card, and declines accepted invitations', async () => {
      const publisher = await newPublisher(db, reviewer);
      const student = await newSharingStudent(db, '18_plus');
      const accepted = await invite(db, publisher, student.handle, await newPublishedQuest(db, reviewer, publisher));
      await respond(db, student.id, accepted, 'accept');
      const other = await newPublisher(db, reviewer);
      const pending = await invite(db, other, student.handle, await newPublishedQuest(db, reviewer, other));
      expect(await cardOf(student.handle)).toMatchObject({ collaboration_note: 'Free on weekends.' });
      await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [student.id]);
      expect(await settingsRow(student.id)).toMatchObject({ sharing_on: false, share_note: false, collaboration_note: null, skills: SHARE_ALL.skills });
      expect(await cardOf(student.handle)).toBeUndefined();
      expect(await invitationRow(accepted)).toEqual({ status: 'declined', responded: true });
      // connect_0004 改了这一条：以前待回应的邀请保持待回应；现在卡片随分享关掉而消失，待回应的邀请也改为已拒绝
      // （connect_talent_cards_decline_pending，和学生自己拒绝时一样）。
      expect(await invitationRow(pending)).toEqual({ status: 'declined', responded: true });
      // 要再分享得先确认和大人谈过。
      expect(await saveSettings(db, student.id, SHARE_SKILLS, false)).toBe('connect:adult_confirmation_required');
    });

    it('an unrelated change to a 13-17 account (its roles) does not turn sharing off', async () => {
      const minor = await newSharingStudent(db, '13_17', SHARE_SKILLS);
      await db.admin(`update public.accounts set roles = array['student', 'organizer'] where id = $1`, [minor.id]);
      await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [minor.id]);
      expect(await settingsRow(minor.id)).toMatchObject({ sharing_on: true });
      expect(await cardOf(minor.handle)).toMatchObject({ skills: SHARE_SKILLS.skills });
    });

    it('suspends a publisher account, logs it without a reviewer, and its pending invitations are withdrawn', async () => {
      const publisher = await newPublisher(db, reviewer);
      const student = await newSharingStudent(db, '18_plus');
      const inv = await invite(db, publisher, student.handle, await newPublishedQuest(db, reviewer, publisher));
      await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [publisher]);
      expect(
        await adminRow(db, 'select status, suspended_at is not null as stamped from public.connect_publishers where account_id = $1', [publisher]),
      ).toEqual({ status: 'suspended', stamped: true });
      expect(await db.as(reviewer, 'select reviewer_id, action, target_kind, note from public.connect_review_log where target_id = $1 and action = $2', [
        publisher,
        'auto_suspend_publisher',
      ])).toEqual([
        { reviewer_id: null, action: 'auto_suspend_publisher', target_kind: 'publisher', note: 'The account is no longer an adult account.' },
      ]);
      expect(await invitationRow(inv)).toMatchObject({ status: 'withdrawn' });
    });

    it('does not suspend or log again a publisher that is already suspended, and an unverified one is suspended too', async () => {
      const suspended = await newPublisher(db, reviewer, { status: 'suspended' });
      await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [suspended]);
      await db.admin(`update public.accounts set roles = array['student'] where id = $1`, [suspended]);
      expect(await db.admin(`select 1 as x from public.connect_review_log where target_id = $1 and action = 'auto_suspend_publisher'`, [suspended])).toEqual([]);
      const unverified = await newPublisher(db, reviewer, { status: 'unverified' });
      await db.admin(`update public.accounts set age_band = '13_17' where id = $1`, [unverified]);
      await db.admin(`update public.accounts set roles = array['student'] where id = $1`, [unverified]);
      expect(await adminRow(db, 'select status from public.connect_publishers where account_id = $1', [unverified])).toEqual({ status: 'suspended' });
      expect(await db.admin(`select 1 as x from public.connect_review_log where target_id = $1 and action = 'auto_suspend_publisher'`, [unverified])).toHaveLength(1);
    });

    it('leaves an adult account that stays adult alone', async () => {
      const publisher = await newPublisher(db, reviewer);
      const student = await newSharingStudent(db, '18_plus');
      await db.admin(`update public.accounts set roles = array['student', 'organizer'] where id = any($1::uuid[])`, [[publisher, student.id]]);
      await db.admin(`update public.accounts set age_band = '18_plus' where id = any($1::uuid[])`, [[publisher, student.id]]);
      expect(await adminRow(db, 'select status from public.connect_publishers where account_id = $1', [publisher])).toEqual({ status: 'verified' });
      expect(await settingsRow(student.id)).toMatchObject({ sharing_on: true, collaboration_note: 'Free on weekends.' });
    });
  });

  describe('table checks', () => {
    it('settings hold arrays and a note of at most 1000 characters, even when written directly', async () => {
      const student = await newSharingStudent(db, '18_plus');
      for (const set of [`skills = '{}'::jsonb`, `interests = '"x"'::jsonb`, `evidence = 'null'::jsonb`, `collaboration_note = repeat('x', 1001)`]) {
        await expect(db.admin(`update public.connect_talent_settings set ${set} where account_id = $1`, [student.id]), set).rejects.toThrow(CHECK_VIOLATION);
      }
    });

    it('one invitation per quest and one pending per publisher and student', async () => {
      const publisher = await newPublisher(db, reviewer);
      const first = await newPublishedQuest(db, reviewer, publisher);
      const second = await newPublishedQuest(db, reviewer, publisher);
      const student = await newSharingStudent(db, '18_plus');
      await invite(db, publisher, student.handle, first);
      await expect(
        db.admin(`insert into public.connect_invitations (publisher_id, share_handle, quest_id, status) values ($1, $2, $3, 'declined')`, [
          publisher,
          student.handle,
          first,
        ]),
      ).rejects.toThrow(/connect_invitations_once/);
      await expect(
        db.admin(`insert into public.connect_invitations (publisher_id, share_handle, quest_id) values ($1, $2, $3)`, [publisher, student.handle, second]),
      ).rejects.toThrow(/connect_invitations_one_pending/);
    });
  });
});
