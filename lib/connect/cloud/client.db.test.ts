/**
 * ./client 接到真正的迁移上（进程内的 Postgres，见 ./test-db；PostgREST 的替身见 ./client-fixtures 的 restSupabase：
 * 按参数名调用函数、RLS 和列权限照常生效、返回的数据由数据库转成 JSON），全部经由客户端函数走任务书的四条验收：
 * 1. 未核实的发布者发不出任务；
 * 2. 学生看不到还没审核通过的任务；
 * 3. 发布者经由这个客户端读到的任何东西里都没有学生的账号 id，也没有任何联系方式；
 * 4. 举报 → 审核人处理 → 发布者被停用（另有：名片举报 → 锁定 → 解锁）。
 * 另外：「我是谁」的各种情况、上限和词表、看到的那一版必须原样传回（经过 Date 就是 stale）。
 * 整个文件共用一个数据库（每组用自己的账号，互不影响）。日期由数据库算（UTC），不读系统时钟。全部是虚构数据。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as client from './client';
import { restSupabase, type QueryCall } from './client-fixtures';
import { MISSING_ID, newDraft, utcDay } from './db-fixtures';
import { CONNECT_LIMITS, type CloudQuestContent, type CloudTalentSettings } from './rules';
import { createTestDb, type TestDb } from './test-db';
import { CONNECT_TAG_VOCABULARY } from './vocabulary';

let db: TestDb;
const as = (uid: string | null) => restSupabase(db, uid);

beforeAll(async () => {
  db = await createTestDb();
  // Supabase 的会话时区是 UTC：PostgREST 给的时间戳是 …+00:00。
  await db.exec(`set timezone to 'UTC'`);
}, 120_000);
afterAll(async () => {
  await db?.close();
});

// ───────────────────────────── 工具 ─────────────────────────────

/** 成功时的值；被拒绝时测试失败并显示代码。 */
async function value<T>(p: Promise<client.ConnectResult<T>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error(`refused: ${r.code}`);
  return r.value;
}

/** 一个列表的行（发布者 / 审核人的列表）；被拒绝、读不懂的行、到了上限，测试都失败。 */
async function rows<T>(p: Promise<client.ConnectResult<client.ConnectRows<T> & { unreadable?: number }>>): Promise<T[]> {
  const r = await value(p);
  if (r.capped) throw new Error('capped');
  if ((r.unreadable ?? 0) > 0) throw new Error(`unreadable: ${r.unreadable}`);
  return r.rows;
}

/** 拒绝的代码（成功为 null）。 */
async function codeOf(p: Promise<client.ConnectResult<unknown>>): Promise<string | null> {
  const r = await p;
  return r.ok ? null : r.code;
}

/** 同一个时刻经过 JS 的 Date（只到毫秒）之后的写法；微秒正好是 000 时再挪 1 毫秒，保证是「另一版」。 */
function viaDate(ts: string): string {
  const micros = (/\.(\d{1,6})/.exec(ts)?.[1] ?? '').padEnd(6, '0');
  const ms = Date.parse(ts);
  return new Date(micros.endsWith('000') ? ms + 1 : ms).toISOString();
}

/** 数据库里这一行现在的状态（以表所有者的身份读）。 */
async function statusOf(table: 'connect_quests' | 'connect_publishers', id: string): Promise<string> {
  const key = table === 'connect_quests' ? 'id' : 'account_id';
  return (await db.admin<{ status: string }>(`select status from public.${table} where ${key} = $1`, [id]))[0].status;
}

async function content(overrides: Partial<CloudQuestContent> = {}): Promise<CloudQuestContent> {
  return {
    title: 'Ocean data helper',
    goal: 'Clean and label sensor data with a mentor.',
    category: 'research',
    eligibility: 'Ages 16 and up.',
    format: 'online',
    location: null,
    schedule: 'Two hours on weekends.',
    start_date: null,
    end_date: null,
    hours_per_week: 2.5,
    compensation: 'Unpaid; a certificate of participation.',
    pay_usd: null,
    no_fee: true,
    no_upfront_payment: true,
    deadline: await utcDay(db, 30),
    source_url: 'https://lab.example.org/quest',
    ...overrides,
  };
}

const SHARE_ALL: CloudTalentSettings = {
  sharing_on: true,
  share_skills: true,
  skills: [{ name: 'python', level: 'beginner' }],
  share_interests: true,
  interests: ['ocean_science'],
  share_evidence: true,
  evidence: [{ kind: 'project', status: 'self_reported', skills: ['python'] }],
  share_note: true,
  collaboration_note: 'Free on weekends.',
};

const newReviewer = () => db.newAccount('18_plus', ['student', 'reviewer']);

/** 审核人在待核实的清单里看到的那一行。 */
async function pendingRow(reviewer: string, publisher: string): Promise<client.PublisherRow> {
  const queue = await rows(client.fetchPublishersForReview(as(reviewer), 'unverified'));
  const row = queue.find((r) => r.account_id === publisher);
  if (row === undefined) throw new Error('publisher not in the queue');
  return row;
}

async function verify(reviewer: string, publisher: string): Promise<void> {
  const row = await pendingRow(reviewer, publisher);
  await value(client.reviewPublisher(as(reviewer), { accountId: publisher, decision: 'verify', reason: null, note: null, seenUpdatedAt: row.updated_at }));
}

async function newPublisher(reviewer: string, name: string, verified = true): Promise<string> {
  const id = await db.newAccount('18_plus');
  await value(client.registerPublisher(as(id), { displayName: name, kind: 'research_group', organizationUrl: 'https://lab.example.org', description: null }));
  if (verified) await verify(reviewer, id);
  return id;
}

/** 审核人在审核中的清单里看到的那一行。 */
async function inReviewRow(reviewer: string, quest: string): Promise<client.ReviewQuestRow> {
  const row = (await rows(client.fetchQuestsForReview(as(reviewer), 'in_review'))).find((q) => q.id === quest);
  if (row === undefined) throw new Error('quest not in the queue');
  return row;
}

async function publishedQuest(reviewer: string, publisher: string, title: string): Promise<string> {
  const draft = await value(client.insertQuestDraft(as(publisher), publisher, await content({ title })));
  await value(client.submitQuest(as(publisher), draft.id));
  const row = await inReviewRow(reviewer, draft.id);
  await value(client.reviewQuest(as(reviewer), { questId: draft.id, decision: 'approve', reason: null, note: null, seenSubmittedAt: row.submitted_at }));
  return draft.id;
}

async function sharingStudent(ageBand: '13_17' | '18_plus', settings: CloudTalentSettings = SHARE_ALL): Promise<{ id: string; handle: string }> {
  const id = await db.newAccount(ageBand);
  await value(client.saveTalentSettings(as(id), settings, true));
  const row = await value(client.fetchMyTalentSettings(as(id)));
  if (row === null) throw new Error('no settings row');
  return { id, handle: row.share_handle };
}

const listedIds = async (uid: string) => (await value(client.fetchPublishedQuests(as(uid)))).map((q) => q.id);

/** 一个值里（递归）出现的全部键。 */
function keysIn(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) keysIn(x, out);
  else if (typeof v === 'object' && v !== null) {
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      keysIn(x, out);
    }
  }
  return out;
}

// ───────────────────────────── 我是谁、上限、词表 ─────────────────────────────

describe('who is who, limits and vocabulary', () => {
  it('fetchIdentity: signed out, signed in without an account, student, reviewer, publisher', async () => {
    const reviewer = await newReviewer();
    expect(await value(client.fetchIdentity(as(null)))).toEqual({ signedIn: false });
    const signIn = await db.newSignIn();
    expect(await value(client.fetchIdentity(as(signIn)))).toEqual({ signedIn: true, accountId: signIn, account: null });
    const minor = await db.newAccount('13_17');
    expect(await value(client.fetchIdentity(as(minor)))).toEqual({
      signedIn: true,
      accountId: minor,
      account: { ageBand: '13_17', roles: ['student'] },
      publisher: null,
      reviewer: false,
      activePublisher: false,
    });
    expect(await value(client.fetchIdentity(as(reviewer)))).toMatchObject({ account: { ageBand: '18_plus', roles: ['student', 'reviewer'] }, reviewer: true, activePublisher: false });

    const publisher = await newPublisher(reviewer, 'Identity Lab');
    const id = await value(client.fetchIdentity(as(publisher)));
    expect(id).toMatchObject({ reviewer: false, activePublisher: true, publisher: { account_id: publisher, display_name: 'Identity Lab', status: 'verified' } });
    // The timestamps are the database's own text, with microseconds, exactly as PostgREST sends them.
    const [{ t }] = await db.admin<{ t: string }>(`select to_json(updated_at) #>> '{}' as t from public.connect_publishers where account_id = $1`, [publisher]);
    if (!('publisher' in id) || id.publisher === null) throw new Error('no publisher');
    expect(id.publisher.updated_at).toBe(t);
    expect(t).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{1,6}\+00:00$/);

    // A reviewer role on an account that also has a publisher row (only possible with the service key) is not a reviewer.
    await db.admin(`update public.accounts set roles = array['student', 'reviewer'] where id = $1`, [publisher]);
    expect(await value(client.fetchIdentity(as(publisher)))).toMatchObject({ reviewer: false, activePublisher: true });
    await db.admin(`update public.accounts set roles = array['student'] where id = $1`, [publisher]);
  });

  it('fetchLimits equals CONNECT_LIMITS; the vocabulary is the bundled one (nothing for a session without an account)', async () => {
    const student = await db.newAccount('18_plus');
    expect(await value(client.fetchLimits(as(student)))).toEqual({
      questSubmissions: CONNECT_LIMITS.quest_submissions_per_day,
      invitations: CONNECT_LIMITS.invitations_per_day,
      reports: CONNECT_LIMITS.reports_per_day,
    });
    const vocabulary = await value(client.fetchVocabulary(as(student)));
    expect([...vocabulary].sort()).toEqual([...CONNECT_TAG_VOCABULARY].sort());
    expect(await value(client.fetchVocabulary(as(await db.newSignIn())))).toEqual([]);
  });

  it('a signed-out visitor (anon) gets error from every read: no execute or select right at all', async () => {
    expect(await codeOf(client.fetchPublishedQuests(as(null)))).toBe('error');
    expect(await codeOf(client.fetchVocabulary(as(null)))).toBe('error');
    expect(await codeOf(client.fetchLimits(as(null)))).toBe('error');
  });

  it('the stand-in behaves like PostgREST: a call without every parameter finds no function', async () => {
    const r = await as(await db.newAccount('18_plus')).rpc('connect_review_publisher', { p_account: MISSING_ID, p_decision: 'verify', p_note: null });
    expect(r.error).toMatchObject({ code: 'PGRST202' });
  });

  it('connect_0004: the old four-parameter review functions are gone (a call with the old parameters finds no function), the new ones answer', async () => {
    const sb = as(await newReviewer());
    const oldPublisher = await sb.rpc('connect_review_publisher', { p_account: MISSING_ID, p_decision: 'verify', p_note: null, p_seen_updated_at: null });
    expect(oldPublisher.error).toMatchObject({ code: 'PGRST202' });
    const oldQuest = await sb.rpc('connect_review_quest', { p_quest: MISSING_ID, p_decision: 'approve', p_note: null, p_seen_submitted_at: null });
    expect(oldQuest.error).toMatchObject({ code: 'PGRST202' });
    // The same calls with p_reason reach the functions (which find nothing to review).
    const seen = '2026-01-01T00:00:00.000001+00:00';
    expect(await codeOf(client.reviewPublisher(sb, { accountId: MISSING_ID, decision: 'verify', reason: null, note: null, seenUpdatedAt: seen }))).toBe('not_found');
    expect(await codeOf(client.reviewQuest(sb, { questId: MISSING_ID, decision: 'approve', reason: null, note: null, seenSubmittedAt: seen }))).toBe('not_found');
  });
});

// ───────────────────────────── 验收 1 ─────────────────────────────

describe('1. an unverified publisher cannot get a quest out', () => {
  let reviewer: string;
  let publisher: string;
  let quest: string;
  let student: { id: string; handle: string };

  beforeAll(async () => {
    reviewer = await newReviewer();
    publisher = await db.newAccount('18_plus');
    student = await sharingStudent('18_plus');
  }, 60_000);

  it('registers (unverified, not active) and saves a draft; blanks are stored as null', async () => {
    expect(await value(client.registerPublisher(as(publisher), { displayName: '  Tideline Club  ', kind: 'student_club', organizationUrl: '   ', description: null }))).toBeNull();
    expect(await value(client.fetchIdentity(as(publisher)))).toMatchObject({
      activePublisher: false,
      publisher: { display_name: 'Tideline Club', kind: 'student_club', organization_url: null, status: 'unverified', verified_at: null },
    });
    expect(await codeOf(client.registerPublisher(as(publisher), { displayName: 'Again', kind: 'student_club', organizationUrl: null, description: null }))).toBe('already_registered');
    const draft = await value(client.insertQuestDraft(as(publisher), publisher, await content({ location: '   ', start_date: '' })));
    quest = draft.id;
    expect(draft).toMatchObject({ publisher_id: publisher, status: 'draft', location: null, start_date: null, hours_per_week: 2.5, first_submitted_at: null });
    expect(await rows(client.fetchMyQuests(as(publisher), publisher))).toEqual([draft]);
  });

  it('cannot submit it, cannot invite with it, and no student sees it', async () => {
    expect(await codeOf(client.submitQuest(as(publisher), quest))).toBe('not_verified');
    expect(await statusOf('connect_quests', quest)).toBe('draft');
    expect(await codeOf(client.sendInvitation(as(publisher), student.handle, quest))).toBe('not_verified');
    expect(await listedIds(student.id)).not.toContain(quest);
    // Nor can it read talent cards: it is not an active publisher.
    expect(await rows(client.fetchTalentCards(as(publisher)))).toEqual([]);
  });

  it('keeps editing the draft; the empty strings a form would send are why the client sends null', async () => {
    const edited = await value(client.updateQuestDraft(as(publisher), quest, await content({ title: 'Tide pool survey' })));
    expect(edited.title).toBe('Tide pool survey');
    const raw = await as(publisher).from('connect_quests').update({ category: '' }).eq('id', quest).select('id');
    expect(raw.error?.message).toMatch(/check constraint/);
  });

  it('a verification with the seen version passed through a JS Date is stale; with the exact text it works', async () => {
    const row = await pendingRow(reviewer, publisher);
    expect(row.updated_at).toMatch(/\.\d{1,6}\+00:00$/);
    expect(await codeOf(client.reviewPublisher(as(reviewer), { accountId: publisher, decision: 'verify', reason: null, note: null, seenUpdatedAt: viaDate(row.updated_at) }))).toBe('stale');
    expect(await statusOf('connect_publishers', publisher)).toBe('unverified');
    expect(await value(client.reviewPublisher(as(reviewer), { accountId: publisher, decision: 'verify', reason: null, note: null, seenUpdatedAt: row.updated_at }))).toBeNull();
    expect(await value(client.fetchIdentity(as(publisher)))).toMatchObject({ activePublisher: true, publisher: { status: 'verified', status_reason: null } });
  });

  it('once verified it can submit; a submitted quest is no longer editable as a draft and can never be deleted', async () => {
    expect(await value(client.submitQuest(as(publisher), quest))).toBeNull();
    expect(await statusOf('connect_quests', quest)).toBe('in_review');
    expect(await codeOf(client.updateQuestDraft(as(publisher), quest, await content({ title: 'Changed after submit' })))).toBe('bad_transition');
    expect((await db.admin<{ title: string }>('select title from public.connect_quests where id = $1', [quest]))[0].title).toBe('Tide pool survey');
    expect(await codeOf(client.deleteQuest(as(publisher), quest))).toBe('bad_transition');
    expect(await value(client.withdrawQuest(as(publisher), quest))).toBeNull();
    expect(await codeOf(client.deleteQuest(as(publisher), quest))).toBe('bad_transition');
    const fresh = await value(client.insertQuestDraft(as(publisher), publisher, await content({ title: 'Never submitted' })));
    expect(await value(client.deleteQuest(as(publisher), fresh.id))).toBeNull();
    expect((await rows(client.fetchMyQuests(as(publisher), publisher))).map((q) => q.id)).toEqual([quest]);
    expect(await value(client.fetchDailyCounts(as(publisher), await utcDay(db)))).toEqual({ questSubmissions: 1, invitations: 0, reports: 0 });
  });

  it('editing the verified profile sends it back to unverified (and the quest cannot be submitted again)', async () => {
    expect(await value(client.updatePublisher(as(publisher), { displayName: 'Tideline Club', kind: 'student_club', organizationUrl: null, description: 'We study tide pools.' }))).toBeNull();
    expect(await value(client.fetchIdentity(as(publisher)))).toMatchObject({ activePublisher: false, publisher: { status: 'unverified', status_reason: 'profile_changed', description: 'We study tide pools.' } });
    expect(await codeOf(client.submitQuest(as(publisher), quest))).toBe('not_verified');
  });
});

// ───────────────────────────── 验收 2 ─────────────────────────────

describe('2. students do not see a quest before it is approved', () => {
  let reviewer: string;
  let publisher: string;
  let student: string;
  let approved: string;
  let rejected: string;

  beforeAll(async () => {
    reviewer = await newReviewer();
    publisher = await newPublisher(reviewer, 'Harbor Science Lab');
    student = await db.newAccount('13_17');
    for (const title of ['Approved later', 'Rejected']) {
      const d = await value(client.insertQuestDraft(as(publisher), publisher, await content({ title })));
      await value(client.submitQuest(as(publisher), d.id));
      if (title === 'Rejected') rejected = d.id;
      else approved = d.id;
    }
  }, 60_000);

  it('in review: not in the student list, and the student cannot read the quest table at all', async () => {
    expect(await listedIds(student)).not.toContain(approved);
    expect(await rows(client.fetchMyQuests(as(student), publisher))).toEqual([]);
    expect(await rows(client.fetchQuestsForReview(as(student), 'in_review'))).toEqual([]);
  });

  it('the reviewer sees both with the publisher; an approval with a Date-rounded submitted_at is stale', async () => {
    const row = await inReviewRow(reviewer, approved);
    expect(row.publisher).toEqual({ display_name: 'Harbor Science Lab', kind: 'research_group', status: 'verified' });
    expect(await codeOf(client.reviewQuest(as(reviewer), { questId: approved, decision: 'approve', reason: null, note: null, seenSubmittedAt: viaDate(row.submitted_at as string) }))).toBe('stale');
    const other = await inReviewRow(reviewer, rejected);
    // connect_0004 改了这一条：拒绝不再要求备注，而是要求原因（以前没有备注是 note_required）。
    expect(await codeOf(client.reviewQuest(as(reviewer), { questId: rejected, decision: 'reject', reason: null, note: 'Please describe the schedule.', seenSubmittedAt: other.submitted_at }))).toBe('reason_required');
    expect(await value(client.reviewQuest(as(reviewer), { questId: rejected, decision: 'reject', reason: 'missing_information', note: '  ', seenSubmittedAt: other.submitted_at }))).toBeNull();
    expect(await listedIds(student)).not.toContain(approved);
  });

  it('approved: now listed, with the publisher name; the rejected one never is', async () => {
    const row = await inReviewRow(reviewer, approved);
    expect(await value(client.reviewQuest(as(reviewer), { questId: approved, decision: 'approve', reason: null, note: null, seenSubmittedAt: row.submitted_at }))).toBeNull();
    const listed = await value(client.fetchPublishedQuests(as(student)));
    expect(listed.find((q) => q.id === approved)).toMatchObject({ title: 'Approved later', publisher_id: publisher, publisher_name: 'Harbor Science Lab', publisher_kind: 'research_group' });
    expect(listed.map((q) => q.id)).not.toContain(rejected);
    expect((await rows(client.fetchMyQuests(as(publisher), publisher))).map((q) => [q.id, q.status, q.review_reason]).sort()).toEqual(
      [
        [approved, 'published', null],
        [rejected, 'rejected', 'missing_information'],
      ].sort(),
    );
    // The student list has no review fields.
    expect(Object.keys(listed.find((q) => q.id === approved) ?? {})).not.toContain('review_reason');
  });

  it('withdrawn back to a draft: gone from the list at once', async () => {
    expect(await value(client.withdrawQuest(as(publisher), approved))).toBeNull();
    expect(await listedIds(student)).not.toContain(approved);
  });
});

// ───────────────────────────── 验收 3 ─────────────────────────────

describe('3. nothing a publisher can fetch contains a student account id or any contact', () => {
  let reviewer: string;
  let publisher: string;
  let quest: string;
  let quest2: string;
  let adult: { id: string; handle: string };
  let minor: { id: string; handle: string };
  let tried: string;
  let invAdult: string;
  let invMinor: string;
  const CONTACT = 'Email jane.doe@example.com or call 555 123 4567';

  beforeAll(async () => {
    reviewer = await newReviewer();
    publisher = await newPublisher(reviewer, 'Riverside Robotics Club');
    quest = await publishedQuest(reviewer, publisher, 'Weekend robotics build');
    quest2 = await publishedQuest(reviewer, publisher, 'Sensor workshop');
    adult = await sharingStudent('18_plus');
    // The minor's note is dropped by the database (never stored, never on a card).
    minor = await sharingStudent('13_17');
    tried = await db.newAccount('18_plus');
  }, 60_000);

  it('a note that looks like contact details is refused by the client, and by the database if sent anyway', async () => {
    const settings = { ...SHARE_ALL, collaboration_note: CONTACT };
    expect(await codeOf(client.saveTalentSettings(as(tried), settings, true))).toBe('contact_details');
    const raw = await as(tried).rpc('connect_save_talent_settings', { p_settings: settings, p_confirmed_with_adult: true });
    expect(raw.error?.message).toBe('connect:contact_details');
    expect(await value(client.fetchMyTalentSettings(as(tried)))).toBeNull();
    // The minor's settings row has no note, and a minor cannot turn sharing on without the confirmation.
    expect(await value(client.fetchMyTalentSettings(as(minor.id)))).toMatchObject({ share_note: false, collaboration_note: null, sharing_on: true });
    expect(await codeOf(client.saveTalentSettings(as(minor.id), SHARE_ALL, false))).toBe('adult_confirmation_required');
  });

  it('the publisher sees cards by handle only; the minor’s card has no note', async () => {
    const cards = await rows(client.fetchTalentCards(as(publisher)));
    const byHandle = new Map(cards.map((c) => [c.share_handle, c]));
    expect(byHandle.get(adult.handle)).toMatchObject({ collaboration_note: 'Free on weekends.', skills: [{ name: 'python', level: 'beginner' }] });
    expect(byHandle.get(minor.handle)).toMatchObject({ collaboration_note: null, interests: ['ocean_science'] });
    for (const c of cards) expect(Object.keys(c).sort()).toEqual(['collaboration_note', 'evidence', 'interests', 'share_handle', 'skills', 'updated_on']);
  });

  it('invitations: the adult accepts (no contact exchanged); the minor cannot accept and declines', async () => {
    invAdult = await value(client.sendInvitation(as(publisher), adult.handle, quest));
    invMinor = await value(client.sendInvitation(as(publisher), minor.handle, quest));
    expect(await codeOf(client.sendInvitation(as(publisher), adult.handle, quest))).toBe('already_invited');
    expect(await codeOf(client.sendInvitation(as(publisher), adult.handle, quest2))).toBe('pending_exists');
    const inbox = await value(client.fetchMyInvitations(as(adult.id)));
    expect(inbox).toEqual([
      expect.objectContaining({ id: invAdult, status: 'pending', quest_id: quest, quest_title: 'Weekend robotics build', quest_source_url: 'https://lab.example.org/quest', publisher_name: 'Riverside Robotics Club', publisher_status: 'verified' }),
    ]);
    expect(await value(client.respondInvitation(as(adult.id), invAdult, 'accept'))).toBeNull();
    expect(await codeOf(client.respondInvitation(as(minor.id), invMinor, 'accept'))).toBe('adults_only_accept');
    expect(await value(client.respondInvitation(as(minor.id), invMinor, 'decline'))).toBeNull();
  });

  it('everything the publisher can fetch through the client: no student account id, no contact, no contact-like field', async () => {
    const sb = as(publisher);
    const today = await utcDay(db);
    const fetched: Record<string, unknown> = {
      identity: await client.fetchIdentity(sb),
      limits: await client.fetchLimits(sb),
      counts: await client.fetchDailyCounts(sb, today),
      vocabulary: await client.fetchVocabulary(sb),
      myQuests: await client.fetchMyQuests(sb, publisher),
      cards: await client.fetchTalentCards(sb),
      sent: await client.fetchSentInvitations(sb),
      published: await client.fetchPublishedQuests(sb),
      mySettings: await client.fetchMyTalentSettings(sb),
      myCard: await client.fetchMyTalentCard(sb),
      inbox: await client.fetchMyInvitations(sb),
      blocks: await client.fetchMyBlocks(sb),
      reports: await client.fetchMyReports(sb, publisher),
      unverified: await client.fetchPublishersForReview(sb, 'unverified'),
      verified: await client.fetchPublishersForReview(sb, 'verified'),
      suspended: await client.fetchPublishersForReview(sb, 'suspended'),
      inReview: await client.fetchQuestsForReview(sb, 'in_review'),
      publishedForReview: await client.fetchQuestsForReview(sb, 'published'),
      openReports: await client.fetchOpenReports(sb),
      log: await client.fetchReviewLog(sb, { limit: 1000 }),
      locked: await client.fetchLockedHandles(sb),
    };
    // Every read worked (the snapshot is reviewer-only).
    for (const [name, r] of Object.entries(fetched)) expect((r as { ok: boolean }).ok, name).toBe(true);
    expect(await codeOf(client.fetchReportSnapshot(sb, MISSING_ID))).toBe('not_reviewer');

    const text = JSON.stringify(fetched);
    for (const student of [adult.id, minor.id, tried]) expect(text).not.toContain(student);
    expect(text).not.toContain('@');
    expect(text).not.toContain('jane.doe');
    expect(text).not.toContain('123 4567');
    expect([...keysIn(fetched)].filter((k) => /contact|email|phone|account_id|student/i.test(k) && k !== 'account_id')).toEqual([]);
    // account_id appears only on publisher rows (publishers' own ids), never with a student's id (checked above).
    // What the publisher learns about an invitation: the handle, the quest and the answer; newest first.
    expect(fetched.sent).toEqual({
      ok: true,
      value: {
        rows: [
          { id: invMinor, share_handle: minor.handle, quest_id: quest, status: 'declined', sent_at: expect.any(String), responded_at: expect.any(String) },
          { id: invAdult, share_handle: adult.handle, quest_id: quest, status: 'accepted', sent_at: expect.any(String), responded_at: expect.any(String) },
        ],
        capped: false,
      },
    });
  });

  it('blocking hides the card and shows the publisher as blocked; the student sees the name; unblocking declines', async () => {
    expect(await value(client.respondInvitation(as(adult.id), invAdult, 'block'))).toBeNull();
    expect((await rows(client.fetchTalentCards(as(publisher)))).map((c) => c.share_handle)).not.toContain(adult.handle);
    expect((await rows(client.fetchSentInvitations(as(publisher)))).find((i) => i.id === invAdult)?.status).toBe('blocked');
    expect(await codeOf(client.sendInvitation(as(publisher), adult.handle, quest2))).toBe('nothing_shared');
    expect(await value(client.fetchMyBlocks(as(adult.id)))).toEqual([{ publisher_id: publisher, publisher_name: 'Riverside Robotics Club', created_at: expect.any(String) }]);
    expect(await value(client.unblockPublisher(as(adult.id), publisher))).toBeNull();
    expect(await value(client.fetchMyBlocks(as(adult.id)))).toEqual([]);
    expect((await rows(client.fetchSentInvitations(as(publisher)))).find((i) => i.id === invAdult)?.status).toBe('declined');
  });

  it('stop sharing declines pending invitations and keeps the content; delete clears it but keeps the handle', async () => {
    const pending = await value(client.sendInvitation(as(publisher), minor.handle, quest2));
    expect(await value(client.stopSharing(as(minor.id)))).toBeNull();
    expect((await rows(client.fetchSentInvitations(as(publisher)))).find((i) => i.id === pending)?.status).toBe('declined');
    expect(await value(client.fetchMyTalentCard(as(minor.id)))).toBeNull();
    expect(await value(client.fetchMyTalentSettings(as(minor.id)))).toMatchObject({ sharing_on: false, skills: [{ name: 'python', level: 'beginner' }] });

    expect(await value(client.fetchMyTalentCard(as(adult.id)))).toMatchObject({ share_handle: adult.handle });
    expect(await value(client.deleteTalentSettings(as(adult.id)))).toBeNull();
    expect(await value(client.fetchMyTalentSettings(as(adult.id)))).toMatchObject({ share_handle: adult.handle, sharing_on: false, skills: [], interests: [], evidence: [], collaboration_note: null });
    expect(await value(client.fetchMyTalentCard(as(adult.id)))).toBeNull();
  });

  it('the inbox shows raw statuses and hides the quest content once it is no longer listed', async () => {
    expect(await value(client.withdrawQuest(as(publisher), quest))).toBeNull();
    expect(await value(client.fetchMyInvitations(as(adult.id)))).toEqual([
      expect.objectContaining({ id: invAdult, status: 'declined', quest_status: 'draft', quest_title: null, quest_deadline: null, quest_source_url: null, publisher_name: 'Riverside Robotics Club' }),
    ]);
    expect(await value(client.fetchDailyCounts(as(publisher), await utcDay(db)))).toMatchObject({ invitations: 3 });
  });
});

// ───────────────────────────── 验收 4 ─────────────────────────────

describe('4. report → reviewer decision → suspension', () => {
  let reviewer: string;
  let publisher: string;
  let q1: string;
  let q2: string;
  let s1: string;
  let s2: string;
  let r1: string;
  let r2: string;

  beforeAll(async () => {
    reviewer = await newReviewer();
    publisher = await newPublisher(reviewer, 'Summit Coding Camp');
    q1 = await publishedQuest(reviewer, publisher, 'Camp helper');
    q2 = await publishedQuest(reviewer, publisher, 'Camp mentor');
    s1 = await db.newAccount('13_17');
    s2 = await db.newAccount('18_plus');
  }, 60_000);

  it('a student reports a listed quest and sees it as open; the same report again is refused', async () => {
    r1 = await value(client.fileReport(as(s1), { targetKind: 'quest', targetId: q1, reason: 'asks_for_payment', details: '  Wants a deposit.  ' }));
    expect(await value(client.fetchMyReports(as(s1), s1))).toEqual([{ id: r1, target_kind: 'quest', reason: 'asks_for_payment', status: 'open', created_at: expect.any(String) }]);
    expect(await codeOf(client.fileReport(as(s1), { targetKind: 'quest', targetId: q1, reason: 'spam', details: null }))).toBe('already_reported');
    expect(await codeOf(client.fileReport(as(s1), { targetKind: 'quest', targetId: MISSING_ID, reason: 'spam', details: null }))).toBe('not_found');
    expect(await value(client.fetchDailyCounts(as(s1), await utcDay(db)))).toEqual({ questSubmissions: 0, invitations: 0, reports: 1 });
  });

  it('the reviewer sees the report and what the student saw; upholding removes the quest, one report does not suspend', async () => {
    const open = await rows(client.fetchOpenReports(as(reviewer)));
    expect(open.find((r) => r.id === r1)).toMatchObject({ reporter_id: s1, target_kind: 'quest', target_id: q1, publisher_id: publisher, quest_id: q1, details: 'Wants a deposit.', status: 'open' });
    expect(await value(client.fetchReportSnapshot(as(reviewer), r1))).toMatchObject({ shape: 'quest', snapshot: { title: 'Camp helper', publisher_display_name: 'Summit Coding Camp' } });
    expect(await codeOf(client.handleReport(as(reviewer), { reportId: r1, decision: 'uphold', note: ' ' }))).toBe('note_required');
    expect(await value(client.handleReport(as(reviewer), { reportId: r1, decision: 'uphold', note: 'A deposit is a fee.' }))).toBeNull();
    expect(await statusOf('connect_quests', q1)).toBe('removed');
    expect((await rows(client.fetchMyQuests(as(publisher), publisher))).find((q) => q.id === q1)?.review_reason).toBe('upheld_report');
    expect((await rows(client.fetchQuestsForReview(as(reviewer), 'published'))).map((q) => q.id)).not.toContain(q1);
    expect(await statusOf('connect_publishers', publisher)).toBe('verified');
    expect(await codeOf(client.handleReport(as(reviewer), { reportId: r1, decision: 'dismiss', note: 'Again.' }))).toBe('bad_transition');
    // The reporter sees only that it is closed (not upheld), and cannot read the snapshot or the log.
    expect(await value(client.fetchMyReports(as(s1), s1))).toEqual([{ id: r1, target_kind: 'quest', reason: 'asks_for_payment', status: 'closed', created_at: expect.any(String) }]);
    expect(await codeOf(client.fetchReportSnapshot(as(s1), r1))).toBe('not_reviewer');
    expect(await rows(client.fetchReviewLog(as(s1), { limit: 100 }))).toEqual([]);
  });

  it('a second student reports the publisher; upholding it suspends the publisher automatically', async () => {
    r2 = await value(client.fileReport(as(s2), { targetKind: 'publisher', targetId: publisher, reason: 'misleading', details: null }));
    expect(await value(client.fetchReportSnapshot(as(reviewer), r2))).toEqual({
      shape: 'publisher',
      snapshot: { display_name: 'Summit Coding Camp', kind: 'research_group', organization_url: 'https://lab.example.org', description: null },
    });
    expect(await value(client.handleReport(as(reviewer), { reportId: r2, decision: 'uphold', note: 'Second independent report.' }))).toBeNull();

    expect(await value(client.fetchIdentity(as(publisher)))).toMatchObject({ activePublisher: false, publisher: { status: 'suspended', status_reason: 'upheld_reports' } });
    expect((await rows(client.fetchPublishersForReview(as(reviewer), 'suspended'))).map((p) => p.account_id)).toContain(publisher);
    // Its other published quest went back to review, and nothing of it is listed.
    expect((await inReviewRow(reviewer, q2)).publisher).toMatchObject({ status: 'suspended' });
    const listed = await listedIds(s1);
    expect(listed).not.toContain(q1);
    expect(listed).not.toContain(q2);
  });

  it('a suspended publisher cannot save a draft, submit, invite or edit its profile, but can still delete a draft; the log records who decided what', async () => {
    // connect_0004 改了这里：停用的发布者连草稿也存不了、改不了（以前能存、只是提交不了）；删除仍然可以。
    expect(await codeOf(client.insertQuestDraft(as(publisher), publisher, await content({ title: 'After suspension' })))).toBe('suspended');
    const [{ id: draft }] = await db.admin<{ id: string }>(`insert into public.connect_quests (publisher_id, title) values ($1, 'Saved by the service') returning id`, [publisher]);
    expect(await codeOf(client.updateQuestDraft(as(publisher), draft, await content({ title: 'Edited after suspension' })))).toBe('suspended');
    expect(await codeOf(client.submitQuest(as(publisher), draft))).toBe('suspended');
    expect(await value(client.deleteQuest(as(publisher), draft))).toBeNull();
    expect(await codeOf(client.sendInvitation(as(publisher), MISSING_ID, q2))).toBe('suspended');
    expect(await codeOf(client.updatePublisher(as(publisher), { displayName: 'New name', kind: 'nonprofit', organizationUrl: null, description: null }))).toBe('suspended');

    const publisherLog = await rows(client.fetchReviewLog(as(reviewer), { targetKind: 'publisher', targetId: publisher, limit: 10 }));
    expect(publisherLog.map((e) => e.action)).toEqual(['auto_suspend_publisher', 'verify_publisher']);
    expect(publisherLog[0]).toMatchObject({ reviewer_id: reviewer, note: 'Second independent report.' });
    expect((await rows(client.fetchReviewLog(as(reviewer), { targetKind: 'quest', targetId: q1, limit: 10 }))).map((e) => e.action)).toEqual(['remove_quest', 'approve_quest']);
    expect((await rows(client.fetchReviewLog(as(reviewer), { targetKind: 'report', targetId: r1, limit: 10 }))).map((e) => e.action)).toEqual(['uphold_report']);
    expect(await rows(client.fetchReviewLog(as(reviewer), { targetKind: 'report', targetId: r2, limit: 1 }))).toHaveLength(1);
  });

  it('reinstating takes no reason, the note is required, and it does not republish anything', async () => {
    // connect_0004：选了原因是 invalid_input（原因由数据库自动填 reinstated）。第二轮：备注仍然必须写（note_required），
    // 客户端先查、不发请求；绕过客户端直接调用时数据库同样拒绝。
    expect(await codeOf(client.reviewPublisher(as(reviewer), { accountId: publisher, decision: 'reinstate', reason: 'rules_broken', note: 'Appeal accepted.', seenUpdatedAt: null }))).toBe('invalid_input');
    for (const note of [null, '', '   ']) {
      expect(await codeOf(client.reviewPublisher(as(reviewer), { accountId: publisher, decision: 'reinstate', reason: null, note, seenUpdatedAt: null })), String(note)).toBe('note_required');
    }
    expect(await statusOf('connect_publishers', publisher)).toBe('suspended');
    expect(await value(client.reviewPublisher(as(reviewer), { accountId: publisher, decision: 'reinstate', reason: null, note: 'Appeal accepted.', seenUpdatedAt: null }))).toBeNull();
    expect(await statusOf('connect_publishers', publisher)).toBe('unverified');
    expect(await value(client.fetchIdentity(as(publisher)))).toMatchObject({ publisher: { status: 'unverified', status_reason: 'reinstated' } });
    expect(await statusOf('connect_quests', q2)).toBe('in_review');
    expect(await listedIds(s2)).not.toContain(q2);
  });
});

describe('4b. a card report → lock → unlock', () => {
  let reviewer: string;
  let publisher: string;
  let student: { id: string; handle: string };
  let report: string;

  beforeAll(async () => {
    reviewer = await newReviewer();
    publisher = await newPublisher(reviewer, 'Northside Art Collective');
    student = await sharingStudent('18_plus');
  }, 60_000);

  it('an active publisher reports a card; the reviewer sees the card as it was', async () => {
    report = await value(client.fileReport(as(publisher), { targetKind: 'talent_card', targetId: student.handle, reason: 'inappropriate', details: null }));
    expect(await value(client.fetchReportSnapshot(as(reviewer), report))).toEqual({
      shape: 'talent_card',
      snapshot: {
        skills: [{ name: 'python', level: 'beginner' }],
        interests: ['ocean_science'],
        evidence: [{ kind: 'project', status: 'self_reported', skills: ['python'] }],
        collaboration_note: 'Free on weekends.',
      },
    });
    expect((await rows(client.fetchOpenReports(as(reviewer)))).find((r) => r.id === report)).toMatchObject({ share_handle: student.handle, publisher_id: null, quest_id: null });
  });

  it('upholding locks the card: it is gone, the student cannot turn sharing on, the reviewer finds it among the locked handles', async () => {
    expect(await value(client.handleReport(as(reviewer), { reportId: report, decision: 'uphold', note: 'Not appropriate.' }))).toBeNull();
    expect(await value(client.fetchMyTalentSettings(as(student.id)))).toMatchObject({ locked_by_review: true, sharing_on: false });
    expect(await value(client.fetchMyTalentCard(as(student.id)))).toBeNull();
    expect((await rows(client.fetchTalentCards(as(publisher)))).map((c) => c.share_handle)).not.toContain(student.handle);
    expect(await codeOf(client.saveTalentSettings(as(student.id), SHARE_ALL, true))).toBe('sharing_locked');
    const locked = await rows(client.fetchLockedHandles(as(reviewer)));
    expect(locked).toContainEqual({ shareHandle: student.handle, lockedAt: expect.stringMatching(/\+00:00$/) });
    // The reporting publisher only learns that its report is closed.
    expect(await value(client.fetchMyReports(as(publisher), publisher))).toEqual([{ id: report, target_kind: 'talent_card', reason: 'inappropriate', status: 'closed', created_at: expect.any(String) }]);
  });

  it('unlocking needs a note, leaves sharing off, and only works once', async () => {
    expect(await codeOf(client.unlockTalent(as(reviewer), student.handle, ''))).toBe('note_required');
    expect(await value(client.unlockTalent(as(reviewer), student.handle, 'Reviewed with the student.'))).toBeNull();
    expect((await rows(client.fetchLockedHandles(as(reviewer)))).map((l) => l.shareHandle)).not.toContain(student.handle);
    expect(await codeOf(client.unlockTalent(as(reviewer), student.handle, 'Again.'))).toBe('bad_transition');
    expect(await value(client.fetchMyTalentSettings(as(student.id)))).toMatchObject({ locked_by_review: false, sharing_on: false });
    expect(await value(client.saveTalentSettings(as(student.id), SHARE_ALL, false))).toBeNull();
    expect(await value(client.fetchMyTalentCard(as(student.id)))).toMatchObject({ share_handle: student.handle });
  });
});

// ───────────────────────────── B1：数据库存得下的值不让队列读不了 ─────────────────────────────

describe('B1. values the database stores never take a reviewer queue down', () => {
  it('organisation addresses with U+00A0 / U+FEFF: the unverified queue still loads, with the honest publisher and the odd ones', async () => {
    const reviewer = await newReviewer();
    const honest = await db.newAccount('18_plus');
    await value(client.registerPublisher(as(honest), { displayName: 'Honest Lab', kind: 'research_group', organizationUrl: 'https://honest.example.org', description: null }));
    const odd: string[] = [];
    for (const url of ['https://noisy.example.org/ x', 'https://zw.example.org/﻿']) {
      const attacker = await db.newAccount('18_plus');
      // Called directly (the anon key and one's own token are public): the database's ^https://\S+$ lets these through.
      expect(await db.refusal(attacker, 'select public.connect_register_publisher($1, $2, $3, $4)', ['Noisy Org', 'nonprofit', url, null])).toBeNull();
      odd.push(attacker);
      // The account's own identity loads too.
      expect(await value(client.fetchIdentity(as(attacker)))).toMatchObject({ publisher: { organization_url: url } });
    }
    const queue = await value(client.fetchPublishersForReview(as(reviewer), 'unverified'));
    expect(queue.unreadable).toBe(0);
    const ids = queue.rows.map((p) => p.account_id);
    expect(ids).toContain(honest);
    for (const id of odd) expect(ids).toContain(id);
    // The honest one can still be verified from the queue.
    const row = queue.rows.find((p) => p.account_id === honest);
    expect(await value(client.reviewPublisher(as(reviewer), { accountId: honest, decision: 'verify', reason: null, note: null, seenUpdatedAt: row?.updated_at ?? null }))).toBeNull();
  });

  it('a year-10000 end date, a BC start date and a U+00A0 in the source address: the in-review queue and the own list still load', async () => {
    const reviewer = await newReviewer();
    const publisher = await newPublisher(reviewer, 'Far Future Lab');
    const far = await newDraft(db, publisher, { start_date: '0044-03-15 BC', end_date: '10000-01-01' });
    const spacey = await newDraft(db, publisher, { source_url: 'https://lab.example.org/ apply' });
    for (const q of [far, spacey]) expect(await db.refusal(publisher, 'select public.connect_submit_quest($1)', [q])).toBeNull();
    const [{ bc }] = await db.admin<{ bc: string }>(`select to_json('0044-03-15 BC'::date) #>> '{}' as bc`);

    const queue = await value(client.fetchQuestsForReview(as(reviewer), 'in_review'));
    expect(queue.unreadable).toBe(0);
    const farRow = queue.rows.find((q) => q.id === far);
    expect(farRow).toMatchObject({ start_date: bc, end_date: '10000-01-01', publisher: { display_name: 'Far Future Lab' } });
    expect(queue.rows.find((q) => q.id === spacey)?.source_url).toBe('https://lab.example.org/ apply');
    expect((await rows(client.fetchMyQuests(as(publisher), publisher))).map((q) => q.id).sort()).toEqual([far, spacey].sort());
    // The reviewer can still decide with the seen version.
    expect(
      await value(client.reviewQuest(as(reviewer), { questId: far, decision: 'reject', reason: 'missing_information', note: 'Please check the dates.', seenSubmittedAt: farRow?.submitted_at ?? null })),
    ).toBeNull();
  });
});

// ───────────────────────────── B3：锁定看每张卡片最新的一条，和怎么分页无关 ─────────────────────────────

describe('B3. a locked card is decided by its newest lock / unlock entry, page by page', () => {
  let reviewer: string;
  let publisher: string;
  let a: { id: string; handle: string };
  let b: { id: string; handle: string };

  async function lock(student: { handle: string }): Promise<void> {
    const report = await value(client.fileReport(as(publisher), { targetKind: 'talent_card', targetId: student.handle, reason: 'inappropriate', details: null }));
    await value(client.handleReport(as(reviewer), { reportId: report, decision: 'uphold', note: 'Not appropriate.' }));
  }

  async function unlock(student: { id: string; handle: string }): Promise<void> {
    await value(client.unlockTalent(as(reviewer), student.handle, 'Reviewed with the student.'));
    // The student shares again, so the card can be reported (and locked) again.
    await value(client.saveTalentSettings(as(student.id), SHARE_ALL, false));
  }

  beforeAll(async () => {
    reviewer = await newReviewer();
    publisher = await newPublisher(reviewer, 'Paging Lab');
    a = await sharingStudent('18_plus');
    b = await sharingStudent('18_plus');
    // a: lock, unlock, lock (locked). b: lock, unlock (not locked). In log order: a, b, a, b, a.
    await lock(a);
    await lock(b);
    await unlock(a);
    await unlock(b);
    await lock(a);
  }, 60_000);

  it('two entries per page behind a two-row server cap: every page is read and the newest entry decides', async () => {
    const calls: QueryCall[] = [];
    const sb = restSupabase(db, reviewer, { maxRows: 2, record: (c) => calls.push(c) });
    const locked = await value(client.fetchLockedHandles(sb, { pageSize: 2 }));
    expect(locked.capped).toBe(false);
    expect(locked.unreadable).toBe(0);
    const handles = locked.rows.map((l) => l.shareHandle);
    expect(handles).toContain(a.handle);
    expect(handles).not.toContain(b.handle);
    // a's lock time is that of its newest entry (the second lock).
    const [{ t }] = await db.admin<{ t: string }>(
      `select to_json(created_at) #>> '{}' as t from public.connect_review_log where action = 'lock_talent' and target_id = $1 order by id desc limit 1`,
      [a.handle],
    );
    expect(locked.rows.find((l) => l.shareHandle === a.handle)?.lockedAt).toBe(t);
    // It took more than one page: all talent entries in the log (this file's other groups wrote some too), two at a time.
    const [{ n }] = await db.admin<{ n: number }>(`select count(*)::int as n from public.connect_review_log where target_kind = 'talent' and action in ('lock_talent', 'unlock_talent')`);
    expect(calls).toHaveLength(Math.floor(n / 2) + 1);
    expect(calls.every((c) => c.range !== undefined && c.range.to - c.range.from === 1)).toBe(true);
    // Same answer as one big read.
    expect((await rows(client.fetchLockedHandles(as(reviewer)))).map((l) => l.shareHandle)).toEqual(handles);
  });

  it('with a cap of two entries only the newest two are read: still right for these cards, and the result says it stopped', async () => {
    const locked = await value(client.fetchLockedHandles(restSupabase(db, reviewer, { maxRows: 2 }), { pageSize: 2, cap: 2 }));
    expect(locked.capped).toBe(true);
    // The newest two entries: b's unlock and a's second lock.
    expect(locked.rows.map((l) => l.shareHandle)).toEqual([a.handle]);
  });

  it('after unlocking a again, neither is locked', async () => {
    await unlock(a);
    const locked = await value(client.fetchLockedHandles(restSupabase(db, reviewer, { maxRows: 2 }), { pageSize: 2 }));
    expect(locked.rows.map((l) => l.shareHandle)).not.toContain(a.handle);
    expect(locked.rows.map((l) => l.shareHandle)).not.toContain(b.handle);
  });
});
