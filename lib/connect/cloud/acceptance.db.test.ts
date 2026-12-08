/**
 * C5 验收（任务书的四条），在进程内的 Postgres 里对真正的迁移文件执行（见 ./test-db）：
 * 1. 未核验的发布者发不出任务；
 * 2. 未审核的任务学生看不到；
 * 3. 未成年学生在接受邀请前（实际上是任何时候），发布者端查询不到任何联系方式；学生没授权的字段发布者查不到；
 * 4. 举报 → 审核人处理 → 多次成立后发布者被暂停，全程留记录。
 * 另外：限流、未登录用户什么都拿不到。
 *
 * 每个 describe 用自己的数据库，互不影响。日期用数据库的当前日期（迁移里的规则按 UTC 当天判断）。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONNECT_LIMITS } from './rules';
import { createTestDb, type Row, type TestDb } from './test-db';

const TIMEOUT = 60_000;

interface World {
  db: TestDb;
  reviewer: string;
}

async function world(): Promise<World> {
  const db = await createTestDb();
  const reviewer = await db.newAccount('18_plus', ['student', 'reviewer']);
  return { db, reviewer };
}

async function newPublisher(w: World, opts: { verified: boolean; name?: string }): Promise<string> {
  const id = await w.db.newAccount('18_plus');
  await w.db.as(id, 'select public.connect_register_publisher($1, $2, $3, $4)', [
    opts.name ?? 'Riverside Robotics Club',
    'student_club',
    'https://club.example.org',
    null,
  ]);
  if (opts.verified) {
    await w.db.as(
      w.reviewer,
      `select public.connect_review_publisher($1, 'verify', null, null, (select updated_at from public.connect_publishers where account_id = $1))`,
      [id],
    );
  }
  return id;
}

/** 以发布者身份存一份填完整的草稿，返回任务 id。 */
async function newDraft(w: World, publisher: string, title = 'Weekend robotics build'): Promise<string> {
  const rows = await w.db.as<{ id: string }>(
    publisher,
    `insert into public.connect_quests
       (publisher_id, title, goal, category, eligibility, format, location, schedule, compensation,
        no_fee, no_upfront_payment, deadline, source_url)
     values ($1, $2, 'Build and test a small robot with a mentor.', 'project', 'Grades 9 to 12.', 'in_person',
        'Riverside Library', 'Saturdays, 2 hours, for 6 weeks.', 'Unpaid. Parts are provided.',
        true, true, (now() at time zone 'utc')::date + 30, 'https://club.example.org/build')
     returning id`,
    [publisher, title],
  );
  return rows[0].id;
}

async function newPublishedQuest(w: World, publisher: string, title?: string): Promise<string> {
  const quest = await newDraft(w, publisher, title);
  await w.db.as(publisher, 'select public.connect_submit_quest($1)', [quest]);
  await w.db.as(w.reviewer, `select public.connect_review_quest($1, 'approve', null, null, (select submitted_at from public.connect_quests where id = $1))`, [quest]);
  return quest;
}

const SHARE_SKILLS = {
  sharing_on: true,
  share_skills: true,
  skills: [{ name: 'python', level: 'beginner' }],
  share_interests: false,
  interests: ['robotics'],
  share_evidence: false,
  evidence: [],
  share_note: false,
  collaboration_note: null,
};

/** 新学生 + 分享设置；返回账号 id 和发布者看到的句柄。 */
async function newSharingStudent(
  w: World,
  ageBand: '13_17' | '18_plus',
  settings: Row = SHARE_SKILLS,
): Promise<{ id: string; handle: string }> {
  const id = await w.db.newAccount(ageBand);
  await w.db.as(id, 'select public.connect_save_talent_settings($1::jsonb, $2)', [JSON.stringify(settings), true]);
  const rows = await w.db.as<{ share_handle: string }>(id, 'select share_handle from public.connect_talent_settings');
  return { id, handle: rows[0].share_handle };
}

async function invite(w: World, publisher: string, handle: string, quest: string): Promise<string> {
  const rows = await w.db.as<{ id: string }>(publisher, 'select public.connect_send_invitation($1, $2) as id', [handle, quest]);
  return rows[0].id;
}

/** 客户端能读的举报列（snapshot 不给客户端，只有审核人经由 connect_report_snapshot 读）。 */
const REPORT_CLIENT_COLUMNS =
  'id, reporter_id, target_kind, target_id, publisher_id, quest_id, share_handle, reason, details, status, created_at, handled_at';

/** 以某个账号的身份读一张表里它能读的全部列。 */
const selectAllAs = (w: World, uid: string, table: string) =>
  w.db.as(uid, `select ${table === 'connect_reports' ? REPORT_CLIENT_COLUMNS : '*'} from public.${table}`);

const CONNECT_TABLES = [
  'connect_daily_counts',
  'connect_publishers',
  'connect_review_log',
  'connect_quests',
  'connect_talent_settings',
  'connect_talent_cards',
  'connect_blocks',
  'connect_invitations',
  'connect_reports',
  'connect_tag_vocabulary',
];

describe('1. an unverified publisher cannot get a quest published', () => {
  let w: World;
  let publisher: string;
  let quest: string;
  let student: string;

  beforeAll(async () => {
    w = await world();
    publisher = await newPublisher(w, { verified: false });
    quest = await newDraft(w, publisher);
    student = await w.db.newAccount('13_17');
  }, TIMEOUT);
  afterAll(() => w.db.close());

  it('can save a draft', async () => {
    expect(await w.db.as(publisher, 'select status from public.connect_quests where id = $1', [quest])).toEqual([{ status: 'draft' }]);
  });

  it('cannot submit it for review', async () => {
    expect(await w.db.refusal(publisher, 'select public.connect_submit_quest($1)', [quest])).toBe('connect:not_verified');
    expect(await w.db.admin('select status from public.connect_quests where id = $1', [quest])).toEqual([{ status: 'draft' }]);
  });

  it('cannot set the status directly, on insert or on update', async () => {
    expect(await w.db.refusal(publisher, `update public.connect_quests set status = 'published' where id = $1`, [quest])).toMatch(
      /permission denied/,
    );
    expect(
      await w.db.refusal(publisher, `insert into public.connect_quests (publisher_id, title, status) values ($1, 'x', 'published')`, [
        publisher,
      ]),
    ).toMatch(/permission denied/);
  });

  it('cannot verify itself or act as a reviewer', async () => {
    expect(await w.db.refusal(publisher, `select public.connect_review_publisher($1, 'verify', null, null, null)`, [publisher])).toBe(
      'connect:not_reviewer',
    );
    expect(await w.db.refusal(publisher, `select public.connect_review_quest($1, 'approve', null, null, null)`, [quest])).toBe('connect:not_reviewer');
    expect(await w.db.refusal(publisher, `update public.connect_publishers set status = 'verified'`)).toMatch(/permission denied/);
  });

  it('a reviewer cannot approve a quest that was never submitted', async () => {
    expect(await w.db.refusal(w.reviewer, `select public.connect_review_quest($1, 'approve', null, null, null)`, [quest])).not.toBeNull();
    expect(await w.db.as(student, 'select * from public.connect_published_quests()')).toEqual([]);
  });

  it('a 13-17 account cannot register as a publisher', async () => {
    expect(
      await w.db.refusal(student, `select public.connect_register_publisher('Teen Club', 'student_club', null, null)`),
    ).toBe('connect:adults_only');
  });

  it('a quest that does not state "no fee" and "no payment up front" cannot leave draft', async () => {
    const verified = await newPublisher(w, { verified: true, name: 'Verified Club' });
    const paid = await newDraft(w, verified, 'Paid camp');
    await w.db.as(verified, 'update public.connect_quests set no_fee = false where id = $1', [paid]);
    expect(await w.db.refusal(verified, 'select public.connect_submit_quest($1)', [paid])).toBe('connect:incomplete');
    await w.db.as(verified, 'update public.connect_quests set no_fee = true, no_upfront_payment = false where id = $1', [paid]);
    expect(await w.db.refusal(verified, 'select public.connect_submit_quest($1)', [paid])).toBe('connect:incomplete');
    // 即使绕过函数（服务端密钥直接改状态），表上的约束也拦住。
    await expect(w.db.admin(`update public.connect_quests set status = 'published' where id = $1`, [paid])).rejects.toThrow(
      /connect_quests_complete/,
    );
  });
});

describe('2. students do not see a quest until a reviewer has approved it', () => {
  let w: World;
  let publisher: string;
  let quest: string;
  let student: string;

  const visible = async () => (await w.db.as<{ id: string }>(student, 'select id from public.connect_published_quests()')).map((r) => r.id);

  beforeAll(async () => {
    w = await world();
    publisher = await newPublisher(w, { verified: true });
    quest = await newDraft(w, publisher);
    student = await w.db.newAccount('13_17');
  }, TIMEOUT);
  afterAll(() => w.db.close());

  it('draft: not visible', async () => {
    expect(await visible()).toEqual([]);
    expect(await w.db.as(student, 'select id from public.connect_quests')).toEqual([]);
  });

  it('waiting for review: not visible to students, visible to the reviewer', async () => {
    await w.db.as(publisher, 'select public.connect_submit_quest($1)', [quest]);
    expect(await visible()).toEqual([]);
    expect(await w.db.as(student, 'select id from public.connect_quests')).toEqual([]);
    expect(await w.db.as(w.reviewer, 'select id, status from public.connect_quests')).toEqual([{ id: quest, status: 'in_review' }]);
  });

  it('the publisher cannot edit a quest that is waiting for review', async () => {
    await w.db.as(publisher, `update public.connect_quests set title = 'Changed after submitting' where id = $1`, [quest]);
    expect(await w.db.admin('select title from public.connect_quests where id = $1', [quest])).toEqual([{ title: 'Weekend robotics build' }]);
  });

  it('rejected: not visible', async () => {
    await w.db.as(
      w.reviewer,
      `select public.connect_review_quest($1, 'reject', 'missing_information', 'Deadline is unclear.', (select submitted_at from public.connect_quests where id = $1))`,
      [quest],
    );
    expect(await visible()).toEqual([]);
  });

  it('approved: visible, with the publisher and no review fields', async () => {
    await w.db.as(publisher, 'select public.connect_withdraw_quest($1)', [quest]);
    await w.db.as(publisher, 'select public.connect_submit_quest($1)', [quest]);
    await w.db.as(w.reviewer, `select public.connect_review_quest($1, 'approve', null, null, (select submitted_at from public.connect_quests where id = $1))`, [quest]);
    const rows = await w.db.as(student, 'select * from public.connect_published_quests()');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: quest, title: 'Weekend robotics build', publisher_id: publisher, publisher_name: 'Riverside Robotics Club' });
    expect(Object.keys(rows[0])).not.toContain('status');
    expect(Object.keys(rows[0])).not.toContain('reviewed_at');
    // 学生仍然读不到表本身。
    expect(await w.db.as(student, 'select id from public.connect_quests')).toEqual([]);
  });

  it('a published quest cannot be edited in place', async () => {
    await w.db.as(publisher, `update public.connect_quests set goal = 'Pay 50 dollars first.' where id = $1`, [quest]);
    const rows = await w.db.as<{ goal: string }>(student, 'select goal from public.connect_published_quests()');
    expect(rows[0].goal).toBe('Build and test a small robot with a mentor.');
  });

  it('when the publisher stops being verified, its quests disappear', async () => {
    await w.db.as(w.reviewer, `select public.connect_review_publisher($1, 'unverify', 'identity_not_confirmed', 'Identity needs another check.', null)`, [publisher]);
    expect(await visible()).toEqual([]);
    await w.db.as(
      w.reviewer,
      `select public.connect_review_publisher($1, 'verify', null, null, (select updated_at from public.connect_publishers where account_id = $1))`,
      [publisher],
    );
    expect(await visible()).toEqual([quest]);
  });

  it('removed by a reviewer: not visible', async () => {
    await w.db.as(w.reviewer, `select public.connect_review_quest($1, 'remove', 'fee_or_upfront_payment', 'Asked students to pay.', null)`, [quest]);
    expect(await visible()).toEqual([]);
  });

  it('a reviewer cannot review their own quest', async () => {
    expect(await w.db.refusal(w.reviewer, `select public.connect_register_publisher('Reviewer Side Project', 'individual', null, null)`)).toBe(
      'connect:reviewers_cannot_publish',
    );
    // 绕过函数（服务端密钥）给审核人建了发布者资料：这个账号就不再算审核人。
    await w.db.admin(`insert into public.connect_publishers (account_id, display_name, kind) values ($1, 'Reviewer Side Project', 'individual')`, [
      w.reviewer,
    ]);
    await w.db.exec(`update public.connect_publishers set status = 'verified' where display_name = 'Reviewer Side Project'`);
    const own = await newDraft(w, w.reviewer, 'Own quest');
    await w.db.as(w.reviewer, 'select public.connect_submit_quest($1)', [own]);
    expect(
      await w.db.refusal(w.reviewer, `select public.connect_review_quest($1, 'approve', null, null, (select submitted_at from public.connect_quests where id = $1))`, [own]),
    ).toBe('connect:not_reviewer');
  });
});

describe('3. a publisher can query only what the student chose to share, and no contact detail exists to query', () => {
  let w: World;
  let publisher: string;
  let unverified: string;
  let quest: string;
  let minor: { id: string; handle: string };
  let adult: { id: string; handle: string };

  beforeAll(async () => {
    w = await world();
    publisher = await newPublisher(w, { verified: true });
    unverified = await newPublisher(w, { verified: false, name: 'Not Checked Yet' });
    quest = await newPublishedQuest(w, publisher);
    minor = await newSharingStudent(w, '13_17', {
      ...SHARE_SKILLS,
      share_note: true,
      collaboration_note: 'Free on weekends, I like climate data.',
    });
    adult = await newSharingStudent(w, '18_plus', {
      ...SHARE_SKILLS,
      share_note: true,
      collaboration_note: 'Free on weekends, I like climate data.',
    });
    // 学生在账号里同步了档案（含姓名、学校），发布者不该读到。
    await w.db.as(minor.id, `insert into public.student_store (account_id, key, data) values ($1, 'profile', $2::jsonb)`, [
      minor.id,
      JSON.stringify({ display_name: 'Mina Example', school: 'Riverside High', email: 'mina@example.org' }),
    ]);
  }, TIMEOUT);
  afterAll(() => w.db.close());

  it('the card of a 13-17 student holds only the authorised fields: no note, no interests, no account id', async () => {
    const cards = await w.db.as(publisher, 'select * from public.connect_talent_cards where share_handle = $1', [minor.handle]);
    expect(cards).toHaveLength(1);
    expect(Object.keys(cards[0]).sort()).toEqual(['collaboration_note', 'evidence', 'interests', 'share_handle', 'skills', 'updated_on']);
    expect(cards[0]).toMatchObject({ skills: [{ name: 'python', level: 'beginner' }], interests: null, evidence: null, collaboration_note: null });
    // 13–17 岁账号的合作说明连存都不存。
    expect(await w.db.admin('select share_note, collaboration_note from public.connect_talent_settings where account_id = $1', [minor.id])).toEqual([
      { share_note: false, collaboration_note: null },
    ]);
  });

  it('an adult student who shares a note has it on the card', async () => {
    const cards = await w.db.as<{ collaboration_note: string | null }>(
      publisher,
      'select collaboration_note from public.connect_talent_cards where share_handle = $1',
      [adult.handle],
    );
    expect(cards).toEqual([{ collaboration_note: 'Free on weekends, I like climate data.' }]);
  });

  it('the publisher reads no settings row, no other account, no consent, no synced student data', async () => {
    expect(await w.db.as(publisher, 'select * from public.connect_talent_settings')).toEqual([]);
    expect((await w.db.as<{ id: string }>(publisher, 'select id from public.accounts')).map((r) => r.id)).toEqual([publisher]);
    expect(await w.db.as(publisher, 'select * from public.consents where account_id <> $1', [publisher])).toEqual([]);
    expect(await w.db.as(publisher, 'select * from public.student_store')).toEqual([]);
    expect(await w.db.as(publisher, 'select * from public.connect_blocks')).toEqual([]);
  });

  it('nothing the publisher can select contains the student account id, name, school or email', async () => {
    await invite(w, publisher, minor.handle, quest);
    let everything = '';
    for (const table of [...CONNECT_TABLES, 'accounts', 'consents', 'student_store', 'outcome_submissions']) {
      everything += JSON.stringify(await selectAllAs(w, publisher, table));
    }
    everything += JSON.stringify(await w.db.as(publisher, 'select * from public.connect_published_quests()'));
    everything += JSON.stringify(await w.db.as(publisher, 'select * from public.connect_my_invitations()'));
    expect(everything).toContain(minor.handle); // 确实查到了卡片和邀请
    for (const secret of [minor.id, adult.id, 'Mina Example', 'Riverside High', 'mina@example.org']) {
      expect(everything).not.toContain(secret);
    }
  });

  it('a 13-17 student cannot accept, but can decline', async () => {
    const [inv] = await w.db.as<{ id: string }>(minor.id, 'select id from public.connect_my_invitations()');
    expect(await w.db.refusal(minor.id, `select public.connect_respond_invitation($1, 'accept')`, [inv.id])).toBe('connect:adults_only_accept');
    expect(await w.db.as(publisher, 'select status from public.connect_invitations where id = $1', [inv.id])).toEqual([{ status: 'pending' }]);
    await w.db.as(minor.id, `select public.connect_respond_invitation($1, 'decline')`, [inv.id]);
    expect(await w.db.as(publisher, 'select status from public.connect_invitations where id = $1', [inv.id])).toEqual([{ status: 'declined' }]);
  });

  it('no contact exchange in the first version: accepting takes no contact, and the invitation has nowhere to keep one', async () => {
    const inv = await invite(w, publisher, adult.handle, quest);
    expect(
      await w.db.refusal(adult.id, `select public.connect_respond_invitation($1, 'accept', 'adult.student@example.org')`, [inv]),
    ).toMatch(/does not exist/);
    await w.db.as(adult.id, `select public.connect_respond_invitation($1, 'accept')`, [inv]);
    const [row] = await w.db.as(publisher, 'select * from public.connect_invitations where id = $1', [inv]);
    expect(row.status).toBe('accepted');
    expect(Object.keys(row).sort()).toEqual(['id', 'publisher_id', 'quest_id', 'responded_at', 'sent_at', 'share_handle', 'status']);
    expect(Object.keys((await w.db.as(adult.id, 'select * from public.connect_my_invitations()'))[0])).not.toContain('student_contact');
    await w.db.as(adult.id, `select public.connect_respond_invitation($1, 'decline')`, [inv]);
    expect(await w.db.as(publisher, 'select status from public.connect_invitations where id = $1', [inv])).toEqual([{ status: 'declined' }]);
  });

  it('nobody can write invitations, cards or settings directly', async () => {
    for (const who of [publisher, minor.id]) {
      expect(await w.db.refusal(who, `update public.connect_invitations set status = 'accepted'`)).toMatch(/permission denied/);
      expect(await w.db.refusal(who, `update public.connect_talent_cards set collaboration_note = 'call me'`)).toMatch(/permission denied/);
      expect(await w.db.refusal(who, 'update public.connect_talent_settings set sharing_on = true')).toMatch(/permission denied/);
      expect(await w.db.refusal(who, 'delete from public.connect_blocks')).toMatch(/permission denied/);
    }
  });

  it('text that looks like a contact detail is refused when saving what to share', async () => {
    const student = await w.db.newAccount('18_plus');
    // 技能和兴趣只能用词表里的标签（tag_not_allowed）；联系方式检查只看合作说明（contact_details）。
    for (const [bad, code] of [
      [{ ...SHARE_SKILLS, skills: [{ name: 'me@example.org', level: 'beginner' }] }, 'connect:tag_not_allowed'],
      [{ ...SHARE_SKILLS, share_interests: true, interests: ['call 555 123 4567'] }, 'connect:tag_not_allowed'],
      [{ ...SHARE_SKILLS, share_note: true, collaboration_note: 'Find me at www.example.org' }, 'connect:contact_details'],
    ] as const) {
      expect(await w.db.refusal(student, 'select public.connect_save_talent_settings($1::jsonb, true)', [JSON.stringify(bad)])).toBe(code);
    }
    expect(await w.db.admin('select 1 as x from public.connect_talent_settings where account_id = $1', [student])).toEqual([]);
  });

  it('a 13-17 student must confirm talking with a trusted adult before sharing', async () => {
    const student = await w.db.newAccount('13_17');
    expect(await w.db.refusal(student, 'select public.connect_save_talent_settings($1::jsonb, false)', [JSON.stringify(SHARE_SKILLS)])).toBe(
      'connect:adult_confirmation_required',
    );
    expect(await w.db.refusal(student, 'select public.connect_save_talent_settings($1::jsonb, null)', [JSON.stringify(SHARE_SKILLS)])).toBe(
      'connect:adult_confirmation_required',
    );
    expect(await w.db.admin('select 1 as x from public.connect_talent_cards')).toHaveLength(2);
  });

  it('an unverified publisher sees no cards and cannot invite', async () => {
    expect(await w.db.as(unverified, 'select * from public.connect_talent_cards')).toEqual([]);
    expect(await w.db.refusal(unverified, 'select public.connect_send_invitation($1, $2)', [adult.handle, quest])).toBe('connect:not_verified');
  });

  it('a student account that is not a publisher sees no cards of others', async () => {
    const other = await w.db.newAccount('18_plus');
    expect(await w.db.as(other, 'select * from public.connect_talent_cards')).toEqual([]);
    expect(await w.db.as(other, 'select * from public.connect_invitations')).toEqual([]);
  });

  it('one call stops sharing: the card is gone', async () => {
    await w.db.as(adult.id, 'select public.connect_stop_sharing()');
    expect(await w.db.as(publisher, 'select * from public.connect_talent_cards where share_handle = $1', [adult.handle])).toEqual([]);
  });

  it('after a block the publisher no longer sees the card and cannot invite again', async () => {
    const student = await newSharingStudent(w, '18_plus');
    const second = await newPublishedQuest(w, publisher, 'Second quest');
    const inv = await invite(w, publisher, student.handle, quest);
    await w.db.as(student.id, `select public.connect_respond_invitation($1, 'block')`, [inv]);
    expect(await w.db.as(publisher, 'select * from public.connect_talent_cards where share_handle = $1', [student.handle])).toEqual([]);
    expect(await w.db.refusal(publisher, 'select public.connect_send_invitation($1, $2)', [student.handle, second])).toBe(
      'connect:nothing_shared',
    );
  });
});

describe('4. report -> reviewer decision -> suspension, with a record', () => {
  let w: World;
  let publisher: string;
  let quest: string;
  let students: { id: string; handle: string }[];
  let invitations: string[];
  let reports: string[];

  beforeAll(async () => {
    w = await world();
    publisher = await newPublisher(w, { verified: true });
    quest = await newPublishedQuest(w, publisher);
    students = [];
    invitations = [];
    for (let i = 0; i < 3; i++) {
      const s = await newSharingStudent(w, i === 0 ? '13_17' : '18_plus');
      students.push(s);
      invitations.push(await invite(w, publisher, s.handle, quest));
    }
    reports = [];
  }, TIMEOUT);
  afterAll(() => w.db.close());

  it('students can report an invitation they received; a publisher can report a card', async () => {
    for (const i of [0, 1]) {
      const rows = await w.db.as<{ id: string }>(
        students[i].id,
        `select public.connect_file_report('invitation', $1, 'asks_for_payment', 'Asked me to pay a deposit.') as id`,
        [invitations[i]],
      );
      reports.push(rows[0].id);
    }
    const other = await newPublisher(w, { verified: true, name: 'Another Publisher' });
    const rows = await w.db.as<{ id: string }>(other, `select public.connect_file_report('talent_card', $1, 'inappropriate', null) as id`, [
      students[2].handle,
    ]);
    expect(rows[0].id).toBeTruthy();
  });

  it('the same person cannot report the same thing twice while it is open, or report an invitation that is not theirs', async () => {
    expect(
      await w.db.refusal(students[0].id, `select public.connect_file_report('invitation', $1, 'spam', null)`, [invitations[0]]),
    ).toBe('connect:already_reported');
    expect(
      await w.db.refusal(students[2].id, `select public.connect_file_report('invitation', $1, 'spam', null)`, [invitations[0]]),
    ).toBe('connect:not_found');
  });

  it('the reporter reads their own report; the reported publisher reads none', async () => {
    expect(await w.db.as(students[0].id, 'select id, status from public.connect_reports')).toEqual([{ id: reports[0], status: 'open' }]);
    expect(await selectAllAs(w, publisher, 'connect_reports')).toEqual([]);
    expect(await w.db.as(publisher, 'select * from public.connect_review_log')).toEqual([]);
    // 举报人能读自己举报的状态和理由，读不到 snapshot。
    expect(await w.db.as(students[0].id, 'select reason, details, status from public.connect_reports')).toEqual([
      { reason: 'asks_for_payment', details: 'Asked me to pay a deposit.', status: 'open' },
    ]);
    expect(await w.db.refusal(students[0].id, 'select snapshot from public.connect_reports')).toMatch(/permission denied/);
    expect(await w.db.refusal(students[0].id, 'select * from public.connect_reports')).toMatch(/permission denied/);
    expect(await w.db.refusal(students[0].id, 'select public.connect_report_snapshot($1)', [reports[0]])).toBe('connect:not_reviewer');
    // 审核人可以读。
    const [{ snap }] = await w.db.as<{ snap: Row }>(w.reviewer, 'select public.connect_report_snapshot($1) as snap', [reports[0]]);
    expect(snap).toMatchObject({ title: 'Weekend robotics build' });
  });

  it('only a reviewer can decide, and a note is required', async () => {
    expect(await w.db.refusal(publisher, `select public.connect_handle_report($1, 'dismiss', 'Not true.')`, [reports[0]])).toBe(
      'connect:not_reviewer',
    );
    expect(await w.db.refusal(w.reviewer, `select public.connect_handle_report($1, 'uphold', '  ')`, [reports[0]])).toBe(
      'connect:note_required',
    );
  });

  it('one upheld report does not suspend', async () => {
    await w.db.as(w.reviewer, `select public.connect_handle_report($1, 'uphold', 'Message confirmed by the student.')`, [reports[0]]);
    expect(await w.db.admin('select status from public.connect_publishers where account_id = $1', [publisher])).toEqual([{ status: 'verified' }]);
    expect(await w.db.as(students[0].id, 'select status from public.connect_reports')).toEqual([{ status: 'upheld' }]);
  });

  it(`${CONNECT_LIMITS.upheld_reports_to_suspend} upheld reports suspend the publisher`, async () => {
    expect(CONNECT_LIMITS.upheld_reports_to_suspend).toBe(2);
    await w.db.as(w.reviewer, `select public.connect_handle_report($1, 'uphold', 'Second confirmed case.')`, [reports[1]]);
    expect(await w.db.admin('select status, suspended_at is not null as stamped from public.connect_publishers where account_id = $1', [publisher])).toEqual([
      { status: 'suspended', stamped: true },
    ]);
  });

  it('after suspension: quests are hidden, pending invitations withdrawn, cards unreadable, nothing new can be sent', async () => {
    expect(await w.db.as(students[2].id, 'select * from public.connect_published_quests()')).toEqual([]);
    expect(await w.db.admin(`select count(*)::int as n from public.connect_invitations where publisher_id = $1 and status = 'pending'`, [publisher])).toEqual([
      { n: 0 },
    ]);
    expect(await w.db.as(students[2].id, 'select * from public.connect_my_invitations()')).toEqual([]);
    expect(await w.db.as(publisher, 'select * from public.connect_talent_cards')).toEqual([]);
    expect(await w.db.refusal(publisher, 'select public.connect_send_invitation($1, $2)', [students[2].handle, quest])).toBe('connect:suspended');
    // connect_0004 改了这里：停用的发布者连草稿也存不了（触发器 connect_quests_block_suspended），以前能存、只是提交不了。
    // 提交那一道关仍然检查：草稿由服务端（admin）放进去，触发器只拦登录用户自己写。
    await expect(newDraft(w, publisher, 'After suspension')).rejects.toThrow('connect:suspended');
    const [{ id: draft }] = await w.db.admin<{ id: string }>(
      `insert into public.connect_quests (publisher_id, title) values ($1, 'After suspension') returning id`,
      [publisher],
    );
    expect(await w.db.refusal(publisher, 'select public.connect_submit_quest($1)', [draft])).toBe('connect:suspended');
  });

  it('every decision is in the review log, readable by reviewers only', async () => {
    const actions = (await w.db.as<{ action: string }>(w.reviewer, 'select action from public.connect_review_log order by id')).map((r) => r.action);
    expect(actions.filter((a) => a === 'uphold_report')).toHaveLength(2);
    expect(actions).toContain('auto_suspend_publisher');
    expect(actions).toContain('verify_publisher');
    expect(actions).toContain('approve_quest');
    expect(await w.db.as(students[0].id, 'select * from public.connect_review_log')).toEqual([]);
  });

  it('an upheld report about a card turns that student\'s sharing off until a reviewer unlocks it', async () => {
    const [report] = await w.db.admin<{ id: string }>(`select id from public.connect_reports where target_kind = 'talent_card'`);
    await w.db.as(w.reviewer, `select public.connect_handle_report($1, 'uphold', 'Card text broke the rules.')`, [report.id]);
    expect(await w.db.admin('select 1 as x from public.connect_talent_cards where share_handle = $1', [students[2].handle])).toEqual([]);
    expect(
      await w.db.refusal(students[2].id, 'select public.connect_save_talent_settings($1::jsonb, true)', [JSON.stringify(SHARE_SKILLS)]),
    ).toBe('connect:sharing_locked');
    await w.db.as(w.reviewer, `select public.connect_unlock_talent($1, 'Student removed the text.')`, [students[2].handle]);
    await w.db.as(students[2].id, 'select public.connect_save_talent_settings($1::jsonb, true)', [JSON.stringify(SHARE_SKILLS)]);
    expect(await w.db.admin('select 1 as x from public.connect_talent_cards where share_handle = $1', [students[2].handle])).toEqual([{ x: 1 }]);
  });

  it('a reviewer can reinstate; the publisher must be verified again before anything shows', async () => {
    await w.db.as(w.reviewer, `select public.connect_review_publisher($1, 'reinstate', null, 'Appeal accepted.', null)`, [publisher]);
    expect(await w.db.admin('select status from public.connect_publishers where account_id = $1', [publisher])).toEqual([{ status: 'unverified' }]);
    expect(await w.db.as(students[2].id, 'select * from public.connect_published_quests()')).toEqual([]);
  });

  it('verifying again does not bring the quests back: each one must be approved again', async () => {
    // 停用时已发布的任务退回了审核中。
    expect(await w.db.admin('select status, published_at from public.connect_quests where id = $1', [quest])).toEqual([
      { status: 'in_review', published_at: null },
    ]);
    await w.db.as(
      w.reviewer,
      `select public.connect_review_publisher($1, 'verify', null, null, (select updated_at from public.connect_publishers where account_id = $1))`,
      [publisher],
    );
    expect(await w.db.admin('select status from public.connect_publishers where account_id = $1', [publisher])).toEqual([{ status: 'verified' }]);
    expect(await w.db.as(students[2].id, 'select id from public.connect_published_quests()')).toEqual([]);
    await w.db.as(w.reviewer, `select public.connect_review_quest($1, 'approve', null, null, (select submitted_at from public.connect_quests where id = $1))`, [
      quest,
    ]);
    expect(await w.db.as(students[2].id, 'select id from public.connect_published_quests()')).toEqual([{ id: quest }]);
  });
});

describe('rate limits', () => {
  let w: World;
  let publisher: string;

  beforeAll(async () => {
    w = await world();
    publisher = await newPublisher(w, { verified: true });
  }, TIMEOUT);
  afterAll(() => w.db.close());

  it(`a publisher can submit ${CONNECT_LIMITS.quest_submissions_per_day} quests a day, not one more`, async () => {
    for (let i = 0; i < CONNECT_LIMITS.quest_submissions_per_day; i++) {
      const q = await newDraft(w, publisher, `Quest ${i}`);
      expect(await w.db.refusal(publisher, 'select public.connect_submit_quest($1)', [q])).toBeNull();
    }
    const extra = await newDraft(w, publisher, 'One too many');
    expect(await w.db.refusal(publisher, 'select public.connect_submit_quest($1)', [extra])).toBe('connect:daily_limit');
    expect(await w.db.admin('select status from public.connect_quests where id = $1', [extra])).toEqual([{ status: 'draft' }]);
    // 撤回再提交也算次数。
    const [first] = await w.db.admin<{ id: string }>(`select id from public.connect_quests where title = 'Quest 0'`);
    await w.db.as(publisher, 'select public.connect_withdraw_quest($1)', [first.id]);
    expect(await w.db.refusal(publisher, 'select public.connect_submit_quest($1)', [first.id])).toBe('connect:daily_limit');
  });

  it('one pending invitation per student per publisher, one invitation per quest per student', async () => {
    await w.db.exec('delete from public.connect_daily_counts');
    const q1 = await newPublishedQuest(w, publisher, 'Limit quest 1');
    const q2 = await newPublishedQuest(w, publisher, 'Limit quest 2');
    const s = await newSharingStudent(w, '18_plus');
    const inv = await invite(w, publisher, s.handle, q1);
    expect(await w.db.refusal(publisher, 'select public.connect_send_invitation($1, $2)', [s.handle, q2])).toBe('connect:pending_exists');
    expect(await w.db.refusal(publisher, 'select public.connect_send_invitation($1, $2)', [s.handle, q1])).toBe('connect:already_invited');
    await w.db.as(s.id, `select public.connect_respond_invitation($1, 'decline')`, [inv]);
    expect(await w.db.refusal(publisher, 'select public.connect_send_invitation($1, $2)', [s.handle, q1])).toBe('connect:already_invited');
    expect(await w.db.refusal(publisher, 'select public.connect_send_invitation($1, $2)', [s.handle, q2])).toBeNull();
  });

  it(`a publisher can send ${CONNECT_LIMITS.invitations_per_day} invitations a day, not one more`, async () => {
    await w.db.exec('delete from public.connect_daily_counts');
    const [q] = await w.db.admin<{ id: string }>(`select id from public.connect_quests where title = 'Limit quest 1'`);
    for (let i = 0; i < CONNECT_LIMITS.invitations_per_day; i++) {
      const s = await newSharingStudent(w, '18_plus');
      expect(await w.db.refusal(publisher, 'select public.connect_send_invitation($1, $2)', [s.handle, q.id])).toBeNull();
    }
    const extra = await newSharingStudent(w, '18_plus');
    expect(await w.db.refusal(publisher, 'select public.connect_send_invitation($1, $2)', [extra.handle, q.id])).toBe('connect:daily_limit');
    expect(await w.db.admin('select 1 as x from public.connect_invitations where share_handle = $1', [extra.handle])).toEqual([]);
  });

  it('nobody can reset their own counter', async () => {
    expect(await w.db.refusal(publisher, 'delete from public.connect_daily_counts')).toMatch(/permission denied/);
    expect(await w.db.refusal(publisher, 'update public.connect_daily_counts set n = 0')).toMatch(/permission denied/);
    expect(await w.db.refusal(publisher, `select public.connect_bump_daily('invitation', 1000)`)).toMatch(/permission denied/);
  });
});

describe('a signed-out visitor gets nothing from Connect', () => {
  let w: World;

  beforeAll(async () => {
    w = await world();
    const publisher = await newPublisher(w, { verified: true });
    await newPublishedQuest(w, publisher);
    await newSharingStudent(w, '18_plus');
  }, TIMEOUT);
  afterAll(() => w.db.close());

  it('cannot read any connect table', async () => {
    for (const table of CONNECT_TABLES) {
      expect(await w.db.refusal(null, `select * from public.${table}`), table).toMatch(/permission denied/);
    }
  });

  it('cannot call any connect function', async () => {
    const functions = await w.db.admin<{ call: string }>(
      `select p.oid::regprocedure::text as call
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like 'connect\\_%'`,
    );
    expect(functions.length).toBeGreaterThan(20);
    const open = await w.db.admin<{ call: string }>(
      `select p.oid::regprocedure::text as call
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like 'connect\\_%' and has_function_privilege('anon', p.oid, 'execute')`,
    );
    expect(open.map((r) => r.call)).toEqual([]);
  });

  it('every connect table has row-level security on and gives the signed-out role no privilege', async () => {
    const tables = await w.db.admin<{ name: string; rls: boolean }>(
      `select c.relname as name, c.relrowsecurity as rls
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'connect\\_%' order by 1`,
    );
    expect(tables.map((t) => t.name).sort()).toEqual([...CONNECT_TABLES].sort());
    expect(tables.filter((t) => !t.rls)).toEqual([]);
    const anonGrants = await w.db.admin(
      `select table_name, privilege_type from information_schema.role_table_grants
       where grantee = 'anon' and table_schema = 'public' and table_name like 'connect\\_%'`,
    );
    expect(anonGrants).toEqual([]);
  });
});
