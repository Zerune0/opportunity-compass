/**
 * 真实 Connect 的规则（./rules）：
 * - 每个判断函数的每个拒绝代码，按 SQL 的顺序：几个理由同时成立时，排在前面的胜出（checkOrder 逐步验证）；
 * - 13–17 岁：说明清掉、永不上名片；打开分享要先确认；不能接受邀请；发布者必须成年；
 * - 年龄段、状态不认识时从严；上限的边界（上限 − 1 可以，到上限拒绝）；长度按字符（码点）数，与 Postgres 相同；
 * - 任务的完整性逐项；从档案组装设置时永不带出标题、id、姓名、学校、地点、身份标签、出生日期；
 * - 标签只能是词表里的词（归一化后）；合作说明像联系方式时被拒绝（保存）或去掉（组装、名片）；
 * - 审核带着看到的那一版（时间戳按微秒比较）；输入一律深度冻结，证明不被修改。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { normalizeTag } from '../../tags';
import type { AccountRole, AgeBand, StudentProfile } from '../../types';
import { OPPORTUNITY_CATEGORIES } from '../../validation';
import { PUBLISHER_KINDS } from '../publishers';
import { TALENT_NOTE_MAX } from '../talent';
import { CONNECT_TAG_VOCABULARY } from './vocabulary';
import {
  CLOUD_PUBLISHER_KINDS,
  publisherProfileProblems,
  CLOUD_INVITATION_STATUSES,
  CLOUD_QUEST_CONTENT_FIELDS,
  CLOUD_QUEST_FORMATS,
  CLOUD_TALENT_SETTINGS_KEYS,
  CONNECT_ERROR_CODES,
  CONNECT_LIMITS,
  CONNECT_MAX,
  CONNECT_PUBLISHER_REASONS,
  CONNECT_QUEST_REASONS,
  INVITATION_RESPONSES,
  PAYMENT_FLAG_FIELDS,
  PUBLISHER_DECISIONS,
  PUBLISHER_DECISIONS_WITH_REASON,
  PUBLISHER_REASONS,
  PUBLISHER_STATUSES,
  QUEST_ACTIONS,
  QUEST_DECISIONS_WITH_REASON,
  QUEST_REASONS,
  QUEST_REASONS_REJECT_ONLY,
  QUEST_STATUSES,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGET_KINDS,
  REVIEW_LOG_ACTIONS,
  REVIEW_LOG_TARGET_KINDS,
  canAcceptInvitations,
  canRegisterPublisher,
  cardFromSettings,
  connectErrorCode,
  deleteQuestRefusal,
  fileReportRefusal,
  isAllowedTag,
  normalizeCloudTag,
  noteLooksLikeContact,
  paymentFlags,
  publisherTransition,
  publisherUpdateResets,
  questIsComplete,
  questProblems,
  questTransition,
  respondInvitationRefusal,
  reviewPublisherRefusal,
  reviewQuestRefusal,
  reviewerQuestReasonsFor,
  saveQuestDraftRefusal,
  saveTalentSettingsRefusal,
  sendInvitationRefusal,
  settingsForAgeBand,
  submitQuestRefusal,
  suspensionDue,
  upheldReportCounts,
  CLOUD_EVIDENCE_STATUSES,
  cloudEvidenceStatus,
  talentSettingsFromProfile,
  talentShareFromProfile,
  UNKNOWN_REASON,
  validateTalentSettings,
  type CloudQuestContent,
  type CloudQuestContentField,
  type CloudQuestProblem,
  type CloudTalentSettings,
  type ConnectErrorCode,
  type DeleteQuestFacts,
  type FileReportFacts,
  type PublisherDecision,
  type PublisherStatus,
  type QuestAction,
  type QuestStatus,
  type ReportStatus,
  type RespondInvitationFacts,
  type ReviewPublisherFacts,
  type ReviewQuestFacts,
  type SaveQuestDraftFacts,
  type SaveTalentSettingsFacts,
  type SendInvitationFacts,
  type SubmitQuestFacts,
  type TalentShareChoices,
} from './rules';

// ───────────────────────────── 工具与样例 ─────────────────────────────

/** 递归冻结：被测函数如果写入输入，严格模式下会直接抛 TypeError。 */
function deepFreeze<T>(v: T): T {
  if (typeof v === 'object' && v !== null && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const key of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[key]);
  }
  return v;
}

/** 故意传错类型的值（测试从严处理）。 */
const bad = <T>(v: unknown): T => v as T;

const TODAY = '2026-12-05';
const YESTERDAY = '2026-12-04';
const EMOJI = '\u{1F600}';
const repeat = (n: number, s = 'a') => s.repeat(n);

/** 不是明确 18_plus 的年龄段：一律按 13–17 岁处理。 */
const NOT_ADULT: (AgeBand | null | undefined)[] = bad([
  '13_17',
  'under_13',
  null,
  undefined,
  '',
  '18_PLUS',
  ' 18_plus',
  '18_plus ',
  'adult',
  18,
  {},
]);

const COMPLETE: CloudQuestContent = deepFreeze({
  title: 'Climate data helper',
  goal: 'Clean and chart local weather data with the team.',
  category: 'research',
  eligibility: 'Open to students aged 13 or older.',
  format: 'online',
  location: null,
  schedule: 'Two evenings a week',
  start_date: '2027-01-10',
  end_date: '2027-03-10',
  hours_per_week: 4,
  compensation: 'Unpaid. A reference letter on completion.',
  pay_usd: 0,
  no_fee: true,
  no_upfront_payment: true,
  deadline: '2026-12-20',
  source_url: 'https://example.org/quests/climate',
});

const EMPTY_DRAFT: CloudQuestContent = deepFreeze({
  title: null,
  goal: null,
  category: null,
  eligibility: null,
  format: null,
  location: null,
  schedule: null,
  start_date: null,
  end_date: null,
  hours_per_week: null,
  compensation: null,
  pay_usd: null,
  no_fee: false,
  no_upfront_payment: false,
  deadline: null,
  source_url: null,
});

const SETTINGS: CloudTalentSettings = deepFreeze({
  sharing_on: true,
  share_skills: true,
  skills: [{ name: 'python', level: 'intermediate' }],
  share_interests: true,
  interests: ['climate'],
  share_evidence: true,
  evidence: [{ kind: 'project', status: 'self_reported', skills: ['python'] }],
  share_note: true,
  collaboration_note: 'Free on weekends for data projects.',
});

/** 词表里的标签（测试里需要很多个不同的、合法的标签时用）。 */
const TAGS: string[] = [...CONNECT_TAG_VOCABULARY];

const NOTHING: CloudTalentSettings = deepFreeze({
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

const fieldCodes = (problems: CloudQuestProblem[]) => problems.map((p) => `${p.field}:${p.code}`);
const problemsOf = (q: unknown, today = TODAY) => fieldCodes(questProblems(deepFreeze(bad(q)), today));

type Step<F> = [(f: F) => F, ConnectErrorCode];

/**
 * 检查顺序：每一步单独成立时返回它的代码；第 i 步与它后面的所有步骤同时成立时，仍返回第 i 步的代码
 * （后面的步骤先套用，第 i 步最后套用，所以同一个字段上以第 i 步为准）。
 */
function checkOrder<F>(ok: F, steps: Step<F>[], refusal: (f: F) => ConnectErrorCode | null) {
  expect(refusal(deepFreeze(ok))).toBeNull();
  for (const [apply, code] of steps) expect(refusal(deepFreeze(apply(ok))), `${code} alone`).toBe(code);
  for (let i = 0; i < steps.length; i += 1) {
    let f = ok;
    for (let j = steps.length - 1; j >= i; j -= 1) f = steps[j][0](f);
    expect(refusal(deepFreeze(f)), `${steps[i][1]} with every later refusal`).toBe(steps[i][1]);
  }
}

// ───────────────────────────── 常量 ─────────────────────────────

describe('constants (the same values as the SQL)', () => {
  it('limits', () => {
    expect(CONNECT_LIMITS).toEqual({
      quest_submissions_per_day: 5,
      invitations_per_day: 10,
      reports_per_day: 10,
      upheld_reports_to_suspend: 2,
      // connect_0004 加了这一项。
      drafts_per_publisher: 20,
    });
  });

  it('error codes are exactly the spec list, without duplicates', () => {
    const spec =
      'not_signed_in, no_account, adults_only, reviewers_cannot_publish, already_registered, invalid_input, not_publisher, ' +
      'suspended, not_verified, not_reviewer, own_record, not_found, bad_transition, stale, note_required, incomplete, ' +
      'deadline_passed, daily_limit, tag_not_allowed, contact_details, adult_confirmation_required, sharing_locked, ' +
      'quest_required, own_card, nothing_shared, already_invited, pending_exists, bad_action, adults_only_accept, ' +
      'no_longer_available, bad_target, already_reported, ' +
      // connect_0004 加了这两个。
      'reason_required, draft_limit';
    expect([...CONNECT_ERROR_CODES]).toEqual(spec.split(', '));
    expect(CONNECT_ERROR_CODES).toHaveLength(34);
    expect(new Set(CONNECT_ERROR_CODES).size).toBe(CONNECT_ERROR_CODES.length);
  });

  it('status and kind lists', () => {
    expect([...PUBLISHER_STATUSES]).toEqual(['unverified', 'verified', 'suspended']);
    expect([...PUBLISHER_DECISIONS]).toEqual(['verify', 'unverify', 'suspend', 'reinstate']);
    expect([...QUEST_STATUSES]).toEqual(['draft', 'in_review', 'published', 'rejected', 'removed']);
    expect([...QUEST_ACTIONS]).toEqual(['submit', 'withdraw', 'approve', 'reject', 'remove']);
    expect([...CLOUD_QUEST_FORMATS]).toEqual(['online', 'in_person', 'hybrid']);
    expect([...CLOUD_INVITATION_STATUSES]).toEqual(['pending', 'accepted', 'declined', 'blocked', 'withdrawn']);
    expect([...INVITATION_RESPONSES]).toEqual(['accept', 'decline', 'block']);
    expect([...REPORT_TARGET_KINDS]).toEqual(['publisher', 'quest', 'invitation', 'talent_card']);
    expect([...REPORT_REASONS]).toEqual([
      'asks_for_payment',
      'asks_for_contact',
      'misleading',
      'inappropriate',
      'impersonation',
      'spam',
      'other',
    ]);
    expect([...REPORT_STATUSES]).toEqual(['open', 'upheld', 'dismissed']);
    expect([...REVIEW_LOG_TARGET_KINDS]).toEqual(['publisher', 'quest', 'report', 'talent']);
    expect([...REVIEW_LOG_ACTIONS]).toEqual([
      'verify_publisher',
      'unverify_publisher',
      'suspend_publisher',
      'reinstate_publisher',
      'approve_quest',
      'reject_quest',
      'remove_quest',
      'uphold_report',
      'dismiss_report',
      'auto_suspend_publisher',
      'lock_talent',
      'unlock_talent',
    ]);
  });

  it('review reasons (connect_0004): the lists in the contract, reviewer choices and automatic ones apart', () => {
    expect(CONNECT_PUBLISHER_REASONS).toEqual({
      reviewer: ['identity_not_confirmed', 'website_mismatch', 'email_domain_mismatch', 'contact_person_unclear', 'rules_broken'],
      automatic: ['profile_changed', 'upheld_reports', 'account_not_eligible', 'reinstated'],
    });
    expect(CONNECT_QUEST_REASONS).toEqual({
      reviewer: [
        'missing_information',
        'fee_or_upfront_payment',
        'source_not_official',
        'eligibility_unclear',
        'not_an_opportunity',
        'unsafe_or_inappropriate',
        'duplicate',
        'deadline_passed',
      ],
      automatic: ['upheld_report'],
    });
    // 第二轮：deadline_passed 只能用于 reject。
    expect(QUEST_REASONS_REJECT_ONLY).toEqual(['deadline_passed']);
    expect(reviewerQuestReasonsFor('reject')).toEqual(CONNECT_QUEST_REASONS.reviewer);
    expect(reviewerQuestReasonsFor('remove')).toEqual(CONNECT_QUEST_REASONS.reviewer.filter((r) => r !== 'deadline_passed'));
    for (const decision of ['approve', 'REJECT', '', null, undefined, 1]) expect(reviewerQuestReasonsFor(decision), String(decision)).toEqual([]);
    expect([...PUBLISHER_REASONS]).toEqual([...CONNECT_PUBLISHER_REASONS.reviewer, ...CONNECT_PUBLISHER_REASONS.automatic]);
    expect([...QUEST_REASONS]).toEqual([...CONNECT_QUEST_REASONS.reviewer, ...CONNECT_QUEST_REASONS.automatic]);
    for (const list of [PUBLISHER_REASONS, QUEST_REASONS]) {
      expect(new Set(list).size).toBe(list.length);
      expect(list).not.toContain(UNKNOWN_REASON);
      // 没有「其他」。
      expect(list).not.toContain('other');
    }
    expect(UNKNOWN_REASON).toBe('unknown');
    expect([...PUBLISHER_DECISIONS_WITH_REASON]).toEqual(['unverify', 'suspend']);
    expect([...QUEST_DECISIONS_WITH_REASON]).toEqual(['reject', 'remove']);
  });

  it('quest content columns and talent settings keys', () => {
    expect([...CLOUD_QUEST_CONTENT_FIELDS]).toEqual([
      'title',
      'goal',
      'category',
      'eligibility',
      'format',
      'location',
      'schedule',
      'start_date',
      'end_date',
      'hours_per_week',
      'compensation',
      'pay_usd',
      'no_fee',
      'no_upfront_payment',
      'deadline',
      'source_url',
    ]);
    expect([...CLOUD_TALENT_SETTINGS_KEYS]).toEqual([
      'sharing_on',
      'share_skills',
      'skills',
      'share_interests',
      'interests',
      'share_evidence',
      'evidence',
      'share_note',
      'collaboration_note',
    ]);
    expect([...PAYMENT_FLAG_FIELDS]).toEqual(['title', 'goal', 'eligibility', 'schedule', 'compensation']);
  });

  it('length and count limits', () => {
    expect(CONNECT_MAX).toEqual({
      publisher_name_min: 2,
      publisher_name: 80,
      publisher_url: 300,
      publisher_description: 1000,
      review_note: 1000,
      quest_title: 120,
      quest_goal: 1000,
      quest_eligibility: 1000,
      quest_location: 200,
      quest_schedule: 500,
      quest_compensation: 500,
      quest_source_url: 300,
      quest_hours_per_week: 168,
      quest_pay_usd: 1000000,
      talent_skills: 30,
      talent_interests: 30,
      talent_evidence: 30,
      talent_evidence_skills: 20,
      talent_text: 60,
      collaboration_note: 1000,
      report_details: 1000,
    });
    // 合作说明的上限与本地示例共用，也是 noteLooksLikeContact 的「超过 1000 个字符」。
    expect(CONNECT_MAX.collaboration_note).toBe(TALENT_NOTE_MAX);
    expect(noteLooksLikeContact(repeat(TALENT_NOTE_MAX))).toBe(false);
    expect(noteLooksLikeContact(repeat(TALENT_NOTE_MAX + 1))).toBe(true);
  });
});

// ───────────────────────────── 错误代码 ─────────────────────────────

describe('connectErrorCode', () => {
  it('reads every code from "connect:<code>"', () => {
    for (const code of CONNECT_ERROR_CODES) expect(connectErrorCode(`connect:${code}`)).toBe(code);
  });

  it('finds the code anywhere in the message', () => {
    expect(connectErrorCode('ERROR:  connect:daily_limit (SQLSTATE P0001)')).toBe('daily_limit');
    expect(connectErrorCode('{"message":"connect:own_card"}')).toBe('own_card');
    expect(connectErrorCode('connect:nope then connect:not_found')).toBe('not_found');
  });

  it('anything else is unknown', () => {
    for (const m of [
      'connect:nope',
      'connect:not_found_extra',
      'connect:not_found2',
      'connect:NOT_FOUND',
      'connect: not_found',
      'not_found',
      'permission denied for table connect_quests',
      '',
    ]) {
      expect(connectErrorCode(m), m).toBe('unknown');
    }
    for (const v of [null, undefined, 42, new Error('connect:not_found'), { message: 'connect:not_found' }, ['connect:not_found']]) {
      expect(connectErrorCode(v)).toBe('unknown');
    }
  });
});

// ───────────────────────────── 像联系方式吗 ─────────────────────────────

const ZWSP = '\u{200B}';

/** 绕过尝试：全部要认出来。 */
const CONTACT_BYPASSES: string[] = [
  'jane @ gmail . com',
  'jane at gmail dot com',
  'jane(at)gmail(dot)com',
  'jane\u{FF20}gmail\u{FF0E}com',
  '555 - 123 - 4567',
  '555  123  4567',
  '555/123/4567',
  '555_123_4567',
  '555,123,4567',
  `555${ZWSP}123${ZWSP}4567`,
  '\u{FF15}\u{FF15}\u{FF15}\u{FF11}\u{FF12}\u{FF13}\u{FF14}\u{FF15}\u{FF16}\u{FF17}',
  'linktr.ee/jane',
  'example.xyz',
  `gmail${ZWSP}.com`,
];

/** 普通句子：全部不算。 */
const CONTACT_PLAIN: string[] = [
  'Free on weekends, I like climate data.',
  'Available from 2026-12-20 to 2027-01-15',
  'I am good at math and at chess.',
  'I work at a lab and like polka dot art',
  'meet at noon, then dot the i',
  '\u{622A}\u{6B62}2026-12-20',
  'Grade 11, 3 years of robotics',
];

describe('noteLooksLikeContact (the definition shared with connect_looks_like_contact)', () => {
  it('catches every bypass attempt', () => {
    for (const s of CONTACT_BYPASSES) expect(noteLooksLikeContact(s), JSON.stringify(s)).toBe(true);
  });

  it('leaves plain sentences alone', () => {
    for (const s of CONTACT_PLAIN) expect(noteLooksLikeContact(s), JSON.stringify(s)).toBe(false);
  });

  it('only spaces (after NFKC, dropping zero-width characters and turning tabs and newlines into spaces) → false', () => {
    for (const s of ['', ' ', '\t\n\r\v\f', '\u{A0}\u{3000}\u{2002}', ZWSP, '\u{AD}\u{FEFF}', '\u{85}\u{1680}\u{2028}\u{2029}', repeat(1001, ' '), repeat(1001, '\t')]) {
      expect(noteLooksLikeContact(s), JSON.stringify(s)).toBe(false);
    }
  });

  it('more than 1000 characters (code points of the original text) → true', () => {
    expect(noteLooksLikeContact(repeat(1000))).toBe(false);
    expect(noteLooksLikeContact(repeat(1001))).toBe(true);
    expect(noteLooksLikeContact(repeat(1000, EMOJI))).toBe(false);
    expect(noteLooksLikeContact(repeat(1001, EMOJI))).toBe(true);
    // 零宽字符先删掉，但长度按原文算。
    expect(noteLooksLikeContact(`a${repeat(1000, ZWSP)}`)).toBe(true);
  });

  it('@, web addresses and domains', () => {
    for (const s of ['a@b', '\u{FE6B}', 'https://x', 'HTTP://x', 'www.x', 'WWW.X', 'Example.COM', 'my-site.io', 'x.ly', 'go to site.online now', 'a.b.us']) {
      expect(noteLooksLikeContact(s), s).toBe(true);
    }
    for (const s of ['https:// x', 'www. x', 'example.comm', '_example.com', 'example.com_', 'node.js', 'v1.2.3', 'example . com']) {
      expect(noteLooksLikeContact(s), s).toBe(false);
    }
  });

  it('word boundaries are ASCII only: letters such as é or Chinese characters do not join a domain or a date', () => {
    expect(noteLooksLikeContact('caf\u{E9}example.com')).toBe(true);
    expect(noteLooksLikeContact('example.com\u{5F88}\u{597D}')).toBe(true);
    expect(noteLooksLikeContact('\u{E9}2026-12-05')).toBe(false);
    expect(noteLooksLikeContact('2026-12-20\u{53F7}')).toBe(false);
  });

  it('a path after a domain-like name, and (at) / [dot]', () => {
    expect(noteLooksLikeContact('my.page/me')).toBe(true);
    expect(noteLooksLikeContact('jane [ dot ] smith')).toBe(true);
    expect(noteLooksLikeContact('jane ( AT ) mail')).toBe(true);
    expect(noteLooksLikeContact('(at)')).toBe(true);
  });

  it('the words at and dot with exactly one word of 1–40 characters between them', () => {
    for (const s of [
      'jane at gmail dot com',
      'JANE AT GMAIL DOT COM',
      'at x dot',
      'at   gmail   dot',
      'at\tgmail\ndot',
      `at${ZWSP} gmail dot`,
      `at ${repeat(40)} dot`,
      `at ${repeat(40, EMOJI)} dot`,
      'at g.mail dot',
      'at gmail dot.',
    ]) {
      expect(noteLooksLikeContact(s), JSON.stringify(s)).toBe(true);
    }
    for (const s of [
      'meet at noon, then dot the i',
      'I work at a lab and like polka dot art',
      'at dot',
      'at  dot',
      `at ${repeat(41)} dot`,
      `at ${repeat(41, EMOJI)} dot`,
      'atgmail dot',
      'at gmaildot',
      'cat gmail dot',
      'at gmail dotty',
      'at gmail dot_',
      'at_x dot',
      'dot then at',
      'cat and dotted lines',
    ]) {
      expect(noteLooksLikeContact(s), JSON.stringify(s)).toBe(false);
    }
  });

  it('seven ASCII digits after dropping YYYY-MM-DD dates, whatever separates them', () => {
    expect(noteLooksLikeContact('123456')).toBe(false);
    expect(noteLooksLikeContact('1 2 3 4 5 6 7')).toBe(true);
    expect(noteLooksLikeContact('2026-12-05')).toBe(false);
    expect(noteLooksLikeContact('2026-12-05 2027-01-05 12')).toBe(false);
    expect(noteLooksLikeContact('20261205')).toBe(true);
    expect(noteLooksLikeContact('2026-12-051')).toBe(true);
    // 不是 ASCII 的数字（NFKC 之后仍然不是）不算。
    expect(noteLooksLikeContact('\u{661}\u{662}\u{663}\u{664}\u{665}\u{666}\u{667}')).toBe(false);
  });

  it('the definition flags some ordinary sentences (reported; the database answers the same)', () => {
    for (const s of ['GPA 3.95, SAT 1520', 'Ranked 1st of 2000 students in 2025', 'Free 12/20/2026 to 1/15/2027', 'I know ASP.NET', 'React/Next.js/Node']) {
      expect(noteLooksLikeContact(s), s).toBe(true);
    }
  });

  it('anything but a string → false (the SQL null)', () => {
    for (const v of [null, undefined, 5551234567, ['me@example.com'], { s: 'me@example.com' }]) expect(noteLooksLikeContact(bad(v))).toBe(false);
  });
});

// ───────────────────────────── 标签词表 ─────────────────────────────

describe('normalizeCloudTag and isAllowedTag (the closed vocabulary)', () => {
  it('normalizeCloudTag is normalizeTag', () => {
    for (const s of [' Data-Science ', 'PYTHON', 'data__science', 'c plus plus', '\t3D printing\n', 'x', '']) {
      expect(normalizeCloudTag(s), s).toBe(normalizeTag(s));
    }
    expect(normalizeCloudTag(bad(null))).toBe('');
  });

  it('every vocabulary tag is allowed as written, and is already normalized', () => {
    expect(CONNECT_TAG_VOCABULARY.length).toBeGreaterThan(200);
    for (const tag of CONNECT_TAG_VOCABULARY) {
      expect(isAllowedTag(tag), tag).toBe(true);
      expect(normalizeCloudTag(tag), tag).toBe(tag);
    }
  });

  it('other spellings are allowed when they normalize to a vocabulary tag', () => {
    for (const s of ['Python', ' python ', 'Data Science', 'data-science', 'DATA__SCIENCE', 'data - science', '3D Printing', 'C Plus Plus', '\u{A0}python\u{3000}', 'networ\u{212A}ing']) {
      expect(isAllowedTag(s), JSON.stringify(s)).toBe(true);
    }
  });

  it('anything else is refused: unknown words, extra underscores, contact details, non-strings', () => {
    for (const s of ['oceans', 'pyth on', '_python', 'python_', 'python3', 'me@example.com', 'example.com', '555 123 4567', '', ' ', '\u{FF50}ython', 'p\u{200B}ython']) {
      expect(isAllowedTag(s), JSON.stringify(s)).toBe(false);
    }
    for (const v of [null, undefined, 5, ['python'], { tag: 'python' }]) expect(isAllowedTag(v)).toBe(false);
  });
});

// ───────────────────────────── 发布者 ─────────────────────────────

const ROLES: AccountRole[] = ['student'];

describe('publishers', () => {
  it('only an explicit 18_plus account can register as a publisher', () => {
    expect(canRegisterPublisher('18_plus', ROLES)).toBeNull();
    for (const band of NOT_ADULT) expect(canRegisterPublisher(band, ROLES), String(band)).toBe('adults_only');
  });

  it('a reviewer cannot register as a publisher (after adults_only); unknown roles refuse', () => {
    expect(canRegisterPublisher('18_plus', ['student', 'reviewer'])).toBe('reviewers_cannot_publish');
    expect(canRegisterPublisher('18_plus', ['reviewer'])).toBe('reviewers_cannot_publish');
    expect(canRegisterPublisher('13_17', ['reviewer'])).toBe('adults_only');
    expect(canRegisterPublisher('18_plus', ['student', 'organizer', 'admin'])).toBeNull();
    expect(canRegisterPublisher('18_plus', [])).toBeNull();
    for (const roles of [null, undefined, 'student', { 0: 'student' }]) {
      expect(canRegisterPublisher('18_plus', bad(roles)), String(roles)).toBe('reviewers_cannot_publish');
    }
  });

  describe('publisherUpdateResets (connect_update_publisher)', () => {
    const BEFORE = deepFreeze({
      status: 'verified' as const,
      display_name: 'Harbor Science Lab',
      kind: 'research_group' as const,
      organization_url: 'https://lab.example.org',
      description: null,
    });
    const SAME = deepFreeze({ display_name: 'Harbor Science Lab', kind: 'research_group' as const, organization_url: 'https://lab.example.org', description: null });
    const resets = (patch: object, before: object = BEFORE) => publisherUpdateResets(deepFreeze(bad({ ...before })), deepFreeze(bad({ ...SAME, ...patch })));

    it('the same profile (as the database stores it) does not reset', () => {
      expect(resets({})).toBe(false);
      expect(resets({ display_name: '  Harbor Science Lab  ' })).toBe(false);
      expect(resets({ organization_url: ' https://lab.example.org ' })).toBe(false);
      expect(resets({ description: '' })).toBe(false);
      expect(resets({ description: '   ' })).toBe(false);
    });

    it('any change of name, kind, link or description resets a verified publisher', () => {
      expect(resets({ display_name: 'Harbour Science Lab' })).toBe(true);
      expect(resets({ display_name: 'harbor science lab' })).toBe(true);
      expect(resets({ kind: 'nonprofit' })).toBe(true);
      expect(resets({ organization_url: 'https://lab.example.org/new' })).toBe(true);
      expect(resets({ organization_url: null })).toBe(true);
      expect(resets({ description: 'We study tides.' })).toBe(true);
      // btrim 只去空格：制表符算改动。
      expect(resets({ display_name: 'Harbor Science Lab\t' })).toBe(true);
    });

    it('only a verified publisher is reset', () => {
      for (const status of ['unverified', 'suspended', null, 'Verified']) {
        expect(resets({ kind: 'nonprofit' }, { ...BEFORE, status }), String(status)).toBe(false);
      }
      expect(publisherUpdateResets(bad(null), SAME)).toBe(false);
      expect(publisherUpdateResets(BEFORE, bad(null))).toBe(true);
    });
  });

  describe('reviewPublisherRefusal (connect_review_publisher)', () => {
    const SEEN = '2026-12-05 10:00:00.123456+00';
    const OK: ReviewPublisherFacts = deepFreeze({
      isReviewer: true,
      ownRecord: false,
      publisher: { status: 'unverified', updated_at: SEEN },
      ageBand: '18_plus',
      decision: 'verify',
      reason: null,
      note: null,
      seenUpdatedAt: SEEN,
    });
    const r = (patch: object) => reviewPublisherRefusal(deepFreeze({ ...OK, ...patch }));

    it('every refusal of verify, in the SQL order', () => {
      checkOrder<ReviewPublisherFacts>(
        OK,
        [
          [(f) => ({ ...f, isReviewer: false }), 'not_reviewer'],
          [(f) => ({ ...f, ownRecord: true }), 'own_record'],
          [(f) => ({ ...f, publisher: null }), 'not_found'],
          [(f) => ({ ...f, publisher: { status: 'verified', updated_at: SEEN } }), 'bad_transition'],
          [(f) => ({ ...f, seenUpdatedAt: '2026-12-05 10:00:00.123+00' }), 'stale'],
          // connect_0004：核实不带原因。
          [(f) => ({ ...f, reason: 'rules_broken' }), 'invalid_input'],
          [(f) => ({ ...f, note: repeat(1001) }), 'invalid_input'],
          [(f) => ({ ...f, ageBand: '13_17' }), 'adults_only'],
        ],
        reviewPublisherRefusal,
      );
    });

    // connect_0004 改了这一条：以前最后一步是 note_required（没写说明）；现在是 reason_required（没选原因），说明可以不写。
    it('every refusal of the other decisions, in the SQL order (no stale, a reason is required, the note is optional)', () => {
      const suspend: ReviewPublisherFacts = { ...OK, decision: 'suspend', reason: 'rules_broken', note: 'Asked students for money.', seenUpdatedAt: null };
      checkOrder<ReviewPublisherFacts>(
        suspend,
        [
          [(f) => ({ ...f, isReviewer: false }), 'not_reviewer'],
          [(f) => ({ ...f, ownRecord: true }), 'own_record'],
          [(f) => ({ ...f, publisher: null }), 'not_found'],
          [(f) => ({ ...f, publisher: { status: 'suspended', updated_at: SEEN } }), 'bad_transition'],
          [(f) => ({ ...f, reason: null }), 'reason_required'],
          [(f) => ({ ...f, note: repeat(1001) }), 'invalid_input'],
        ],
        reviewPublisherRefusal,
      );
      expect(r({ decision: 'suspend', reason: 'rules_broken', note: repeat(1001) })).toBe('invalid_input');
      // 其他决定不看年龄段，也不看 seenUpdatedAt。
      expect(r({ decision: 'suspend', reason: 'rules_broken', note: 'x', ageBand: '13_17', seenUpdatedAt: 'garbage' })).toBeNull();
    });

    it('the reason (connect_0004): unverify and suspend take one of the reviewer reasons; verify and reinstate take none', () => {
      const withStatus = (decision: PublisherDecision) => ({
        decision,
        publisher: { status: decision === 'reinstate' ? 'suspended' : decision === 'verify' ? 'unverified' : 'verified', updated_at: SEEN },
      });
      for (const decision of ['unverify', 'suspend'] as const) {
        for (const reason of CONNECT_PUBLISHER_REASONS.reviewer) expect(r({ ...withStatus(decision), reason }), `${decision} ${reason}`).toBeNull();
        for (const reason of [null, undefined, '', '  ', 'RULES_BROKEN', ' rules_broken', 'other', UNKNOWN_REASON, ...CONNECT_PUBLISHER_REASONS.automatic, 42, {}]) {
          expect(r({ ...withStatus(decision), reason }), `${decision} ${String(reason)}`).toBe('reason_required');
        }
      }
      for (const decision of ['verify', 'reinstate'] as const) {
        // reinstate 的说明必须写（第二轮），这里写上，只看原因。
        const note = decision === 'reinstate' ? 'Appeal accepted.' : null;
        for (const reason of [null, undefined]) expect(r({ ...withStatus(decision), reason, note }), `${decision} ${String(reason)}`).toBeNull();
        for (const reason of ['rules_broken', 'reinstated', '', ' ', 0, false]) {
          expect(r({ ...withStatus(decision), reason }), `${decision} ${String(reason)}`).toBe('invalid_input');
        }
      }
    });

    it('stale: verify needs the exact updated_at the reviewer saw, to the microsecond', () => {
      for (const seen of [SEEN, '2026-12-05T10:00:00.123456+00:00', '2026-12-05T10:00:00.123456Z', '2026-12-05 12:00:00.123456+02', '2026-12-05 05:30:00.123456-04:30']) {
        expect(r({ seenUpdatedAt: seen }), seen).toBeNull();
      }
      expect(r({ publisher: { status: 'unverified', updated_at: '2026-12-05 10:00:00.12+00' }, seenUpdatedAt: '2026-12-05T10:00:00.120000Z' })).toBeNull();
      for (const seen of [null, undefined, '', 'yesterday', '2026-12-05T10:00:00.123Z', new Date(Date.UTC(2026, 11, 5, 10, 0, 0, 123)).toISOString(), '2026-12-05 10:00:00.123457+00', '2026-12-05 10:00:00.123456', '2026-12-05 10:00:00.1234560+00', '2026-02-30 10:00:00+00', 5]) {
        expect(r({ seenUpdatedAt: bad(seen) }), String(seen)).toBe('stale');
      }
      expect(r({ publisher: { status: 'unverified', updated_at: null } })).toBe('stale');
    });

    // connect_0004 改了这一条：以前 unverify / suspend / reinstate 没写说明是 note_required；现在只有 reinstate 必须写（第二轮）。
    it('the note: optional except for reinstate; blank counts as none; at most 1000 characters after trimming spaces', () => {
      for (const note of [null, undefined, '', '   ', repeat(1000), `  ${repeat(1000)}  `, repeat(1000, EMOJI)]) expect(r({ note }), String(note)).toBeNull();
      expect(r({ note: repeat(1001) })).toBe('invalid_input');
      expect(r({ note: `\t${repeat(1000)}` })).toBe('invalid_input');
      for (const decision of ['unverify', 'suspend'] as const) {
        for (const note of [null, '', '   ', 'Checked.']) {
          expect(r({ decision, reason: 'rules_broken', note, publisher: { status: 'verified', updated_at: SEEN } }), `${decision} ${String(note)}`).toBeNull();
        }
        expect(r({ decision, reason: 'rules_broken', note: repeat(1001), publisher: { status: 'verified', updated_at: SEEN } }), decision).toBe('invalid_input');
      }
      const reinstate = { decision: 'reinstate', reason: null, publisher: { status: 'suspended', updated_at: SEEN } };
      for (const note of [null, undefined, '', '   ']) expect(r({ ...reinstate, note }), `reinstate ${String(note)}`).toBe('note_required');
      for (const note of ['Appeal accepted.', `  ${repeat(1000)}  `, '\tx']) expect(r({ ...reinstate, note }), `reinstate ${note.length}`).toBeNull();
      expect(r({ ...reinstate, note: repeat(1001) })).toBe('invalid_input');
    });

    it('every refusal of reinstate, in the SQL order (second round: the note is required, after the reason)', () => {
      const reinstate: ReviewPublisherFacts = {
        ...OK,
        decision: 'reinstate',
        publisher: { status: 'suspended', updated_at: SEEN },
        note: 'Appeal accepted.',
        seenUpdatedAt: null,
      };
      checkOrder<ReviewPublisherFacts>(
        reinstate,
        [
          [(f) => ({ ...f, isReviewer: false }), 'not_reviewer'],
          [(f) => ({ ...f, ownRecord: true }), 'own_record'],
          [(f) => ({ ...f, publisher: null }), 'not_found'],
          [(f) => ({ ...f, publisher: { status: 'verified', updated_at: SEEN } }), 'bad_transition'],
          [(f) => ({ ...f, reason: 'rules_broken' }), 'invalid_input'],
          [(f) => ({ ...f, note: '  ' }), 'note_required'],
        ],
        reviewPublisherRefusal,
      );
      expect(r({ ...reinstate, note: repeat(1001) })).toBe('invalid_input');
    });

    it('facts that are not explicit count against the review', () => {
      expect(r({ isReviewer: bad('true') })).toBe('not_reviewer');
      expect(r({ ownRecord: bad(undefined) })).toBe('own_record');
      expect(r({ decision: bad('approve') })).toBe('bad_transition');
      for (const ageBand of NOT_ADULT) expect(r({ ageBand }), String(ageBand)).toBe('adults_only');
      expect(reviewPublisherRefusal(bad(null))).toBe('not_reviewer');
    });
  });

  it('publisherTransition: every status × decision', () => {
    const expected: Record<PublisherStatus, Record<PublisherDecision, PublisherStatus | null>> = {
      unverified: { verify: 'verified', unverify: null, suspend: 'suspended', reinstate: null },
      verified: { verify: null, unverify: 'unverified', suspend: 'suspended', reinstate: null },
      suspended: { verify: null, unverify: null, suspend: null, reinstate: 'unverified' },
    };
    for (const s of PUBLISHER_STATUSES) {
      for (const d of PUBLISHER_DECISIONS) expect(publisherTransition(s, d), `${s} ${d}`).toBe(expected[s][d]);
    }
  });

  it('publisherTransition: unknown status or decision → null', () => {
    const cases: [unknown, unknown][] = [
      ['deleted', 'verify'],
      ['Verified', 'unverify'],
      [null, 'verify'],
      [undefined, 'reinstate'],
      ['verified', 'approve'],
      ['unverified', undefined],
      ['constructor', 'verify'],
      ['unverified', 'toString'],
    ];
    for (const [s, d] of cases) expect(publisherTransition(bad(s), bad(d))).toBeNull();
  });
});

// ───────────────────────────── 任务 ─────────────────────────────

describe('questTransition', () => {
  it('every status × action', () => {
    const expected: Record<QuestAction, Partial<Record<QuestStatus, QuestStatus>>> = {
      submit: { draft: 'in_review' },
      withdraw: { in_review: 'draft', published: 'draft', rejected: 'draft' },
      approve: { in_review: 'published' },
      reject: { in_review: 'rejected' },
      remove: { published: 'removed' },
    };
    for (const a of QUEST_ACTIONS) {
      for (const s of QUEST_STATUSES) expect(questTransition(s, a), `${s} ${a}`).toBe(expected[a][s] ?? null);
    }
  });

  it('unknown status or action → null', () => {
    expect(questTransition(bad('archived'), 'withdraw')).toBeNull();
    expect(questTransition('draft', bad('publish'))).toBeNull();
    expect(questTransition(null, 'submit')).toBeNull();
    expect(questTransition('draft', undefined)).toBeNull();
    expect(questTransition(bad('hasOwnProperty'), 'submit')).toBeNull();
  });
});

describe('questIsComplete (the connect_quests_complete CHECK, without its draft escape)', () => {
  const REQUIRED: CloudQuestContentField[] = [
    'title',
    'goal',
    'category',
    'eligibility',
    'format',
    'schedule',
    'compensation',
    'deadline',
    'source_url',
  ];

  it('a complete quest passes; the status column is not looked at', () => {
    expect(questIsComplete(COMPLETE)).toBe(true);
    expect(questIsComplete(deepFreeze({ ...COMPLETE, status: 'draft' }))).toBe(true);
    expect(questIsComplete(EMPTY_DRAFT)).toBe(false);
    expect(questIsComplete(deepFreeze({ ...EMPTY_DRAFT, status: 'draft' }))).toBe(false);
  });

  it('each required column missing (null or left out) fails', () => {
    for (const f of REQUIRED) {
      expect(questIsComplete(deepFreeze({ ...COMPLETE, [f]: null })), `${f} null`).toBe(false);
      const without: Record<string, unknown> = { ...COMPLETE };
      delete without[f];
      expect(questIsComplete(deepFreeze(bad(without))), `${f} left out`).toBe(false);
    }
  });

  it('text columns that are empty or only spaces fail', () => {
    for (const f of REQUIRED.filter((x) => x !== 'deadline' && x !== 'category' && x !== 'format')) {
      expect(questIsComplete(deepFreeze(bad({ ...COMPLETE, [f]: '' }))), `${f} empty`).toBe(false);
      expect(questIsComplete(deepFreeze(bad({ ...COMPLETE, [f]: '   ' }))), `${f} spaces`).toBe(false);
    }
  });

  it('category and format only need to be present (the CHECK says "is not null"; their values are a column matter)', () => {
    for (const f of ['category', 'format'] as const) {
      // format 不是 online 时还要有地点。
      for (const v of ['', '   ', 'unknown']) {
        expect(questIsComplete(deepFreeze(bad({ ...COMPLETE, location: 'Room 4', [f]: v }))), `${f} ${JSON.stringify(v)}`).toBe(true);
      }
    }
  });

  it('blank means only spaces, as Postgres btrim(x) trims only spaces', () => {
    expect(questIsComplete(deepFreeze({ ...COMPLETE, title: '\t' }))).toBe(true);
    expect(questIsComplete(deepFreeze({ ...COMPLETE, title: ' \n ' }))).toBe(true);
  });

  it('both payment statements must be exactly true', () => {
    expect(questIsComplete(deepFreeze({ ...COMPLETE, no_fee: false }))).toBe(false);
    expect(questIsComplete(deepFreeze({ ...COMPLETE, no_upfront_payment: false }))).toBe(false);
    expect(questIsComplete(deepFreeze(bad({ ...COMPLETE, no_fee: 'true' })))).toBe(false);
    expect(questIsComplete(deepFreeze(bad({ ...COMPLETE, no_upfront_payment: undefined })))).toBe(false);
  });

  it('a location is needed unless the quest is online', () => {
    for (const format of ['in_person', 'hybrid'] as const) {
      expect(questIsComplete(deepFreeze({ ...COMPLETE, format, location: null })), format).toBe(false);
      expect(questIsComplete(deepFreeze({ ...COMPLETE, format, location: '   ' })), format).toBe(false);
      expect(questIsComplete(deepFreeze({ ...COMPLETE, format, location: 'Austin, TX' })), format).toBe(true);
    }
    expect(questIsComplete(deepFreeze({ ...COMPLETE, format: 'online', location: null }))).toBe(true);
  });

  it('not an object → false', () => {
    for (const v of [null, undefined, [], 'quest', 1]) expect(questIsComplete(bad(v))).toBe(false);
  });
});

describe('questProblems', () => {
  it('a complete quest has none', () => {
    expect(questProblems(COMPLETE, TODAY)).toEqual([]);
  });

  it('an empty draft lists every completeness problem, in column order', () => {
    const expected = [
      'title:required',
      'goal:required',
      'category:required',
      'eligibility:required',
      'format:required',
      'location:required',
      'schedule:required',
      'compensation:required',
      'no_fee:must_confirm',
      'no_upfront_payment:must_confirm',
      'deadline:required',
      'source_url:required',
    ];
    expect(problemsOf(EMPTY_DRAFT)).toEqual(expected);
    for (const v of [null, undefined, {}, 'quest']) expect(problemsOf(v)).toEqual(expected);
  });

  it('length limits at the boundary (limit is fine, limit + 1 is too long)', () => {
    const limits: [CloudQuestContentField, number][] = [
      ['title', 120],
      ['goal', 1000],
      ['eligibility', 1000],
      ['location', 200],
      ['schedule', 500],
      ['compensation', 500],
    ];
    for (const [field, max] of limits) {
      expect(problemsOf({ ...COMPLETE, [field]: repeat(max) }), `${field} ${max}`).toEqual([]);
      expect(problemsOf({ ...COMPLETE, [field]: repeat(max + 1) }), `${field} ${max + 1}`).toEqual([`${field}:too_long`]);
    }
    const url = (n: number) => `https://${repeat(n - 'https://'.length)}`;
    expect(problemsOf({ ...COMPLETE, source_url: url(300) })).toEqual([]);
    expect(problemsOf({ ...COMPLETE, source_url: url(301) })).toEqual(['source_url:too_long']);
  });

  it('lengths count characters like Postgres char_length (an emoji is one)', () => {
    expect(repeat(120, EMOJI).length).toBe(240);
    expect(problemsOf({ ...COMPLETE, title: repeat(120, EMOJI) })).toEqual([]);
    expect(problemsOf({ ...COMPLETE, title: repeat(121, EMOJI) })).toEqual(['title:too_long']);
  });

  it('spaces count towards the length; a long blank value is both required and too long', () => {
    expect(problemsOf({ ...COMPLETE, title: repeat(121, ' ') })).toEqual(['title:required', 'title:too_long']);
    expect(problemsOf({ ...COMPLETE, location: repeat(201, ' ') })).toEqual(['location:too_long']);
  });

  it('category: the ten OPPORTUNITY_CATEGORIES values only', () => {
    expect(OPPORTUNITY_CATEGORIES).toHaveLength(10);
    for (const category of OPPORTUNITY_CATEGORIES) expect(problemsOf({ ...COMPLETE, category }), category).toEqual([]);
    // 空字符串、只有空格：不是 null（不是「没选」），列约束不让它存进去，所以是 out_of_range。
    for (const category of ['unknown', 'Research', 'research ', 'job', 5, '', '  ']) {
      expect(problemsOf({ ...COMPLETE, category }), String(category)).toEqual(['category:out_of_range']);
    }
    expect(problemsOf({ ...COMPLETE, category: null })).toEqual(['category:required']);
  });

  it('format: online, in_person or hybrid; the location is required unless online', () => {
    expect(problemsOf({ ...COMPLETE, format: 'unknown' })).toEqual(['format:out_of_range', 'location:required']);
    expect(problemsOf({ ...COMPLETE, format: '' })).toEqual(['format:out_of_range', 'location:required']);
    expect(problemsOf({ ...COMPLETE, format: ' ', location: 'Room 4' })).toEqual(['format:out_of_range']);
    expect(problemsOf({ ...COMPLETE, format: 'in_person' })).toEqual(['location:required']);
    expect(problemsOf({ ...COMPLETE, format: 'hybrid', location: ' ' })).toEqual(['location:required']);
    expect(problemsOf({ ...COMPLETE, format: 'hybrid', location: 'Room 4, Main Library' })).toEqual([]);
    expect(problemsOf({ ...COMPLETE, format: null })).toEqual(['format:required', 'location:required']);
  });

  it('dates: real YYYY-MM-DD only; the end may equal but not precede the start', () => {
    expect(problemsOf({ ...COMPLETE, start_date: '2027-02-30' })).toEqual(['start_date:bad_date']);
    expect(problemsOf({ ...COMPLETE, end_date: '2027-13-01' })).toEqual(['end_date:bad_date']);
    expect(problemsOf({ ...COMPLETE, start_date: ' 2027-01-10' })).toEqual(['start_date:bad_date']);
    expect(problemsOf({ ...COMPLETE, end_date: 20270310 })).toEqual(['end_date:bad_date']);
    expect(problemsOf({ ...COMPLETE, end_date: '2027-01-09' })).toEqual(['end_date:end_before_start']);
    expect(problemsOf({ ...COMPLETE, end_date: '2027-01-10' })).toEqual([]);
    expect(problemsOf({ ...COMPLETE, start_date: null, end_date: null })).toEqual([]);
    // 只有两个日期都合法才比较先后。
    expect(problemsOf({ ...COMPLETE, start_date: '2027-99-99', end_date: '2027-01-01' })).toEqual(['start_date:bad_date']);
  });

  it('hours per week: more than 0 and at most 168', () => {
    for (const h of [0.5, 4, 168, null]) expect(problemsOf({ ...COMPLETE, hours_per_week: h }), String(h)).toEqual([]);
    for (const h of [0, -1, 168.01, Number.NaN, Number.POSITIVE_INFINITY, '4']) {
      expect(problemsOf({ ...COMPLETE, hours_per_week: h }), String(h)).toEqual(['hours_per_week:out_of_range']);
    }
  });

  it('pay: from 0 to 1000000', () => {
    for (const p of [0, -0, 1500, 999_999.99, 1_000_000, null]) {
      expect(problemsOf({ ...COMPLETE, pay_usd: p }), String(p)).toEqual([]);
    }
    for (const p of [-0.01, 1_000_000.01, 1e7, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, '0']) {
      expect(problemsOf({ ...COMPLETE, pay_usd: p }), String(p)).toEqual(['pay_usd:out_of_range']);
    }
  });

  it('the two payment statements must be confirmed', () => {
    expect(problemsOf({ ...COMPLETE, no_fee: false })).toEqual(['no_fee:must_confirm']);
    expect(problemsOf({ ...COMPLETE, no_upfront_payment: 'yes' })).toEqual(['no_upfront_payment:must_confirm']);
  });

  it('deadline: required, a real date, not before today (today itself is fine)', () => {
    expect(problemsOf({ ...COMPLETE, deadline: TODAY })).toEqual([]);
    expect(problemsOf({ ...COMPLETE, deadline: YESTERDAY })).toEqual(['deadline:deadline_passed']);
    expect(problemsOf({ ...COMPLETE, deadline: '2026-12-32' })).toEqual(['deadline:bad_date']);
    expect(problemsOf({ ...COMPLETE, deadline: '' })).toEqual(['deadline:required']);
  });

  it('a today that is not a real date cannot show the deadline is still ahead', () => {
    for (const today of ['2026-13-01', '', 'today']) expect(problemsOf(COMPLETE, today), today).toEqual(['deadline:deadline_passed']);
    expect(fieldCodes(questProblems(COMPLETE, bad(undefined)))).toEqual(['deadline:deadline_passed']);
  });

  it('source link: https:// followed by non-space characters', () => {
    for (const url of ['http://example.org', 'https://', 'https://exa mple.org', 'HTTPS://example.org', ' https://example.org', 'https://x\n', 'ftp://x']) {
      expect(problemsOf({ ...COMPLETE, source_url: url }), JSON.stringify(url)).toEqual(['source_url:not_https']);
    }
    expect(problemsOf({ ...COMPLETE, source_url: `http://${repeat(300)}` })).toEqual(['source_url:not_https', 'source_url:too_long']);
  });

  it('a blank link is both missing and not https (the column check refuses it even in a draft); null is only missing', () => {
    for (const url of ['', ' ', '   ']) expect(problemsOf({ ...COMPLETE, source_url: url }), JSON.stringify(url)).toEqual(['source_url:required', 'source_url:not_https']);
    expect(problemsOf({ ...COMPLETE, source_url: null })).toEqual(['source_url:required']);
    expect(problemsOf({ ...COMPLETE, source_url: 5 })).toEqual(['source_url:required', 'source_url:not_https']);
    expect(problemsOf({ ...COMPLETE, source_url: '\t' })).toEqual(['source_url:not_https']);
  });

  it('the required / must_confirm problems are exactly what questIsComplete checks', () => {
    const variants: unknown[] = [
      COMPLETE,
      EMPTY_DRAFT,
      { ...COMPLETE, title: '  ' },
      { ...COMPLETE, format: 'in_person' },
      { ...COMPLETE, format: 'in_person', location: 'Austin' },
      { ...COMPLETE, no_fee: false },
      { ...COMPLETE, deadline: null },
      { ...COMPLETE, deadline: YESTERDAY },
      { ...COMPLETE, hours_per_week: 500 },
      { ...COMPLETE, compensation: '\t' },
      { ...EMPTY_DRAFT, title: 'Only a title' },
      { ...COMPLETE, category: '' },
      { ...COMPLETE, format: '  ' },
      { ...COMPLETE, source_url: '  ' },
      { ...COMPLETE, source_url: '' },
    ];
    for (const v of variants) {
      const blocking = questProblems(deepFreeze(bad(v)), TODAY).some((p) => p.code === 'required' || p.code === 'must_confirm');
      expect(questIsComplete(deepFreeze(bad(v))), JSON.stringify(v)).toBe(!blocking);
    }
  });
});

describe('paymentFlags (a help for the publisher and the reviewer, never a decision)', () => {
  const flags = (q: unknown) => paymentFlags(deepFreeze(bad(q))).map((f) => `${f.field}:${f.term}`);

  it('a quest that asks for nothing has no flags', () => {
    expect(paymentFlags(COMPLETE)).toEqual([]);
  });

  it('finds each term, whole words only, any case', () => {
    const cases: [string, string][] = [
      ['There is a fee', 'fee'],
      ['Fees apply', 'fee'],
      ['A DEPOSIT secures your place', 'deposit'],
      ['Tuition is paid by the student', 'tuition'],
      ['You pay to join', 'pay to'],
      ['Payment required before the start', 'payment required'],
      ['Payment is required', 'payment required'],
      ['Registration cost: $40', 'registration cost'],
      ['Registration fee of $10', 'registration fee'],
      ['Application fee of $25', 'application fee'],
      ['Buy the starter kit', 'buy'],
      ['Purchase a kit first', 'purchase'],
    ];
    for (const [text, term] of cases) expect(flags({ ...COMPLETE, goal: text }), text).toEqual([`goal:${term}`]);
  });

  it('a phrase is listed once; the word inside it is listed only where it also stands alone', () => {
    expect(flags({ ...COMPLETE, eligibility: 'Application fee: $20.' })).toEqual(['eligibility:application fee']);
    expect(flags({ ...COMPLETE, eligibility: 'Application fee: $20, plus a materials fee.' })).toEqual([
      'eligibility:application fee',
      'eligibility:fee',
    ]);
  });

  it('does not match inside other words', () => {
    expect(flags({ ...COMPLETE, goal: 'Coffee, feedback and free snacks for every buyer; payments to you' })).toEqual([]);
  });

  it('does not understand negation (it only points at words to check)', () => {
    expect(flags({ ...COMPLETE, compensation: 'No fee.' })).toEqual(['compensation:fee']);
  });

  it('checks title, goal, eligibility, schedule and compensation, in that order', () => {
    expect(
      flags({
        ...COMPLETE,
        title: 'Tuition-free workshop',
        goal: 'Learn',
        eligibility: 'A deposit holds your seat',
        schedule: 'Buy tickets for each session',
        compensation: 'Purchase of a kit',
      }),
    ).toEqual(['title:tuition', 'eligibility:deposit', 'schedule:buy', 'compensation:purchase']);
    expect(flags({ ...COMPLETE, location: 'Fee office', source_url: 'https://example.org/fee' })).toEqual([]);
    expect(flags(null)).toEqual([]);
    expect(flags({ ...COMPLETE, title: 42 })).toEqual([]);
  });
});

describe('submitQuestRefusal (connect_submit_quest)', () => {
  const OK: SubmitQuestFacts = deepFreeze({
    publisherStatus: 'verified',
    quest: { ...COMPLETE, status: 'draft' },
    today: TODAY,
    submittedToday: 0,
  });
  const withQuest = (f: SubmitQuestFacts, patch: object): SubmitQuestFacts => ({ ...f, quest: { ...(f.quest ?? {}), ...patch } });

  it('every refusal, in the SQL order', () => {
    checkOrder<SubmitQuestFacts>(
      OK,
      [
        [(f) => ({ ...f, quest: null }), 'not_found'],
        [(f) => withQuest(f, { status: 'in_review' }), 'bad_transition'],
        [(f) => ({ ...f, publisherStatus: 'suspended' }), 'suspended'],
        [(f) => ({ ...f, publisherStatus: 'unverified' }), 'not_verified'],
        [(f) => withQuest(f, { title: null }), 'incomplete'],
        [(f) => withQuest(f, { deadline: YESTERDAY }), 'deadline_passed'],
        [(f) => ({ ...f, submittedToday: CONNECT_LIMITS.quest_submissions_per_day }), 'daily_limit'],
      ],
      submitQuestRefusal,
    );
  });

  it('only a draft can be submitted; unknown statuses refuse', () => {
    for (const status of ['in_review', 'published', 'rejected', 'removed', 'archived', null, undefined]) {
      expect(submitQuestRefusal(deepFreeze(withQuest(OK, { status }))), String(status)).toBe('bad_transition');
    }
  });

  it('only a verified publisher; unknown statuses refuse', () => {
    for (const s of ['unverified', null, undefined, 'Verified', 'active']) {
      expect(submitQuestRefusal(deepFreeze({ ...OK, publisherStatus: bad(s) })), String(s)).toBe('not_verified');
    }
  });

  it('daily limit at the boundary: 4 earlier submissions are fine, 5 are not', () => {
    expect(submitQuestRefusal(deepFreeze({ ...OK, submittedToday: 4 }))).toBeNull();
    expect(submitQuestRefusal(deepFreeze({ ...OK, submittedToday: 5 }))).toBe('daily_limit');
    expect(submitQuestRefusal(deepFreeze({ ...OK, submittedToday: 6 }))).toBe('daily_limit');
  });

  it('a count that is not a non-negative whole number counts as the limit reached', () => {
    for (const n of [Number.NaN, -1, 1.5, undefined, null, '0']) {
      expect(submitQuestRefusal(deepFreeze({ ...OK, submittedToday: bad(n) })), String(n)).toBe('daily_limit');
    }
  });

  it('the deadline may be today; an unreadable today refuses', () => {
    expect(submitQuestRefusal(deepFreeze(withQuest(OK, { deadline: TODAY })))).toBeNull();
    expect(submitQuestRefusal(deepFreeze({ ...OK, today: '2026-02-30' }))).toBe('deadline_passed');
  });

  it('a missing facts object is not_found', () => {
    expect(submitQuestRefusal(bad(null))).toBe('not_found');
  });
});

describe('saveQuestDraftRefusal (the connect_quests triggers, connect_0004)', () => {
  const OK: SaveQuestDraftFacts = deepFreeze({ publisherStatus: 'verified', isNew: true, draftCount: 0 });

  it('every refusal, in the order the triggers fire (suspended before draft_limit)', () => {
    checkOrder<SaveQuestDraftFacts>(
      OK,
      [
        [(f) => ({ ...f, publisherStatus: 'suspended' }), 'suspended'],
        [(f) => ({ ...f, draftCount: CONNECT_LIMITS.drafts_per_publisher }), 'draft_limit'],
      ],
      (f) => saveQuestDraftRefusal(f),
    );
  });

  it('the limit at the boundary: with 19 drafts a new one is fine, with 20 it is not; editing is never limited', () => {
    expect(CONNECT_LIMITS.drafts_per_publisher).toBe(20);
    expect(saveQuestDraftRefusal(deepFreeze({ ...OK, draftCount: 19 }))).toBeNull();
    expect(saveQuestDraftRefusal(deepFreeze({ ...OK, draftCount: 20 }))).toBe('draft_limit');
    expect(saveQuestDraftRefusal(deepFreeze({ ...OK, draftCount: 21 }))).toBe('draft_limit');
    for (const draftCount of [20, 21, 1000]) expect(saveQuestDraftRefusal(deepFreeze({ ...OK, isNew: false, draftCount })), String(draftCount)).toBeNull();
  });

  it('a suspended publisher can neither add nor edit a draft; any other status can (the database looks for suspended only)', () => {
    for (const isNew of [true, false]) expect(saveQuestDraftRefusal(deepFreeze({ ...OK, publisherStatus: 'suspended', isNew }))).toBe('suspended');
    for (const publisherStatus of ['unverified', 'verified', null, undefined, 'Suspended']) {
      expect(saveQuestDraftRefusal(deepFreeze({ ...OK, publisherStatus: bad(publisherStatus) })), String(publisherStatus)).toBeNull();
    }
  });

  it('facts that are not explicit count as a new draft at the limit', () => {
    for (const draftCount of [Number.NaN, -1, 1.5, undefined, null, '0']) {
      expect(saveQuestDraftRefusal(deepFreeze({ ...OK, draftCount: bad(draftCount) })), String(draftCount)).toBe('draft_limit');
    }
    for (const isNew of [undefined, null, 0, 'false']) expect(saveQuestDraftRefusal(deepFreeze({ ...OK, isNew: bad(isNew), draftCount: 20 })), String(isNew)).toBe('draft_limit');
    expect(saveQuestDraftRefusal(bad(null))).toBe('draft_limit');
  });
});

describe('deleteQuestRefusal (connect_delete_quest)', () => {
  const OK: DeleteQuestFacts = deepFreeze({ quest: { status: 'draft' }, everSubmitted: false });

  it('every refusal, in the SQL order', () => {
    checkOrder<DeleteQuestFacts>(
      OK,
      [
        [(f) => ({ ...f, quest: null }), 'not_found'],
        [(f) => ({ ...f, quest: { status: 'published' } }), 'bad_transition'],
        [(f) => ({ ...f, everSubmitted: true }), 'bad_transition'],
      ],
      deleteQuestRefusal,
    );
  });

  it('only a draft that was never submitted; unknown statuses and an unknown everSubmitted refuse', () => {
    for (const status of ['in_review', 'published', 'rejected', 'removed', 'archived', null, undefined]) {
      expect(deleteQuestRefusal(deepFreeze({ ...OK, quest: { status: bad(status) } })), String(status)).toBe('bad_transition');
    }
    // 撤回成草稿的任务：状态是 draft，但提交过。
    expect(deleteQuestRefusal(deepFreeze({ quest: { status: 'draft' }, everSubmitted: true }))).toBe('bad_transition');
    for (const everSubmitted of [undefined, null, 0, 'false']) {
      expect(deleteQuestRefusal(deepFreeze({ ...OK, everSubmitted: bad(everSubmitted) })), String(everSubmitted)).toBe('bad_transition');
    }
    expect(deleteQuestRefusal(bad({ quest: { status: 'draft' }, referenced: false })), 'the old fact name').toBe('bad_transition');
    expect(deleteQuestRefusal(bad(null))).toBe('not_found');
  });
});

describe('reviewQuestRefusal (connect_review_quest)', () => {
  const SEEN = '2026-12-05 10:00:00.654321+00';
  const OK: ReviewQuestFacts = deepFreeze({
    isReviewer: true,
    quest: { status: 'in_review', submitted_at: SEEN },
    ownRecord: false,
    decision: 'approve',
    reason: null,
    note: null,
    seenSubmittedAt: SEEN,
    publisherStatus: 'verified',
    deadline: '2026-12-20',
    today: TODAY,
  });
  const r = (patch: object) => reviewQuestRefusal(deepFreeze({ ...OK, ...patch }));

  it('every refusal of approve, in the SQL order', () => {
    checkOrder<ReviewQuestFacts>(
      OK,
      [
        [(f) => ({ ...f, isReviewer: false }), 'not_reviewer'],
        [(f) => ({ ...f, quest: null }), 'not_found'],
        [(f) => ({ ...f, ownRecord: true }), 'own_record'],
        [(f) => ({ ...f, quest: { status: 'published', submitted_at: SEEN } }), 'bad_transition'],
        [(f) => ({ ...f, seenSubmittedAt: null }), 'stale'],
        // connect_0004：批准不带原因；截止日期已过时拒绝（在 not_verified 之后）。
        [(f) => ({ ...f, reason: 'duplicate' }), 'invalid_input'],
        [(f) => ({ ...f, note: repeat(1001) }), 'invalid_input'],
        [(f) => ({ ...f, publisherStatus: 'unverified' }), 'not_verified'],
        [(f) => ({ ...f, deadline: YESTERDAY }), 'deadline_passed'],
      ],
      reviewQuestRefusal,
    );
  });

  it('approve and the deadline (connect_0004): today is fine, yesterday is not; a date that cannot be read cannot prove it is open', () => {
    expect(r({ deadline: TODAY })).toBeNull();
    expect(r({ deadline: YESTERDAY })).toBe('deadline_passed');
    for (const deadline of [null, undefined, '', 'soon', '2026-02-30', '2026-12-5', 20261220]) expect(r({ deadline }), String(deadline)).toBe('deadline_passed');
    for (const today of [bad(null), '', '2026-02-30']) expect(r({ today }), String(today)).toBe('deadline_passed');
    // 拒绝和移除不看截止日期。
    expect(r({ decision: 'reject', reason: 'missing_information', deadline: YESTERDAY })).toBeNull();
    expect(r({ decision: 'remove', reason: 'duplicate', deadline: null, quest: { status: 'published', submitted_at: SEEN } })).toBeNull();
  });

  it('the reason (connect_0004): reject and remove take one of the reviewer reasons; approve takes none', () => {
    const forDecision = (decision: 'approve' | 'reject' | 'remove') =>
      decision === 'remove' ? { decision, quest: { status: 'published', submitted_at: SEEN } } : { decision };
    for (const decision of ['reject', 'remove'] as const) {
      for (const reason of CONNECT_QUEST_REASONS.reviewer) {
        // 第二轮：deadline_passed 只能用于 reject。
        const expected = decision === 'remove' && reason === 'deadline_passed' ? 'reason_required' : null;
        expect(r({ ...forDecision(decision), reason }), `${decision} ${reason}`).toBe(expected);
      }
      for (const reason of [null, undefined, '', ' ', 'DUPLICATE', 'duplicate ', 'other', UNKNOWN_REASON, ...CONNECT_QUEST_REASONS.automatic, 1, []]) {
        expect(r({ ...forDecision(decision), reason }), `${decision} ${String(reason)}`).toBe('reason_required');
      }
    }
    for (const reason of [null, undefined]) expect(r({ reason }), String(reason)).toBeNull();
    for (const reason of ['duplicate', 'deadline_passed', 'upheld_report', '', 0]) expect(r({ reason }), String(reason)).toBe('invalid_input');
    // remove 选 deadline_passed：原因的检查在说明长度之前。
    expect(r({ ...forDecision('remove'), reason: 'deadline_passed', note: repeat(1001) })).toBe('reason_required');
  });

  // connect_0004 改了这一条：以前最后一步是 note_required（没写说明）；现在是 reason_required（没选原因），说明可以不写。
  it('every refusal of reject, in the SQL order (a reason is required, the note is optional)', () => {
    checkOrder<ReviewQuestFacts>(
      { ...OK, decision: 'reject', reason: 'source_not_official', note: 'The link is broken.' },
      [
        [(f) => ({ ...f, isReviewer: false }), 'not_reviewer'],
        [(f) => ({ ...f, quest: { status: 'draft', submitted_at: null } }), 'not_found'],
        [(f) => ({ ...f, ownRecord: true }), 'own_record'],
        [(f) => ({ ...f, quest: { status: 'rejected', submitted_at: SEEN } }), 'bad_transition'],
        [(f) => ({ ...f, seenSubmittedAt: '2026-12-05 10:00:00.654+00' }), 'stale'],
        [(f) => ({ ...f, reason: null }), 'reason_required'],
        [(f) => ({ ...f, note: repeat(1001) }), 'invalid_input'],
      ],
      reviewQuestRefusal,
    );
    // reject 不看发布者状态；说明可以不写。
    expect(r({ decision: 'reject', reason: 'duplicate', note: 'x', publisherStatus: 'suspended' })).toBeNull();
    expect(r({ decision: 'reject', reason: 'duplicate', note: ' ' })).toBeNull();
  });

  // connect_0004 改了这一条：以前没写说明是 note_required；现在说明可选，没选原因是 reason_required。
  it('remove: no stale check, a reason is required, the note is optional, the publisher status does not matter', () => {
    const remove = { decision: 'remove', reason: 'unsafe_or_inappropriate', note: 'Out of date.', quest: { status: 'published', submitted_at: SEEN } };
    for (const seen of [null, 'garbage', '2020-01-01 00:00:00+00']) expect(r({ ...remove, seenSubmittedAt: seen }), String(seen)).toBeNull();
    expect(r({ ...remove, quest: { status: 'published', submitted_at: null } })).toBeNull();
    expect(r({ ...remove, note: null })).toBeNull();
    expect(r({ ...remove, reason: null })).toBe('reason_required');
    expect(r({ ...remove, publisherStatus: 'suspended' })).toBeNull();
    expect(r({ ...remove, quest: { status: 'in_review', submitted_at: SEEN } })).toBe('bad_transition');
  });

  it('stale: approve and reject need the exact submitted_at the reviewer saw; a missing one on either side is stale', () => {
    expect(r({ seenSubmittedAt: '2026-12-05T10:00:00.654321Z' })).toBeNull();
    for (const seen of [null, undefined, '2026-12-05T10:00:00.654Z', '2026-12-05 10:00:00.654322+00']) expect(r({ seenSubmittedAt: seen }), String(seen)).toBe('stale');
    expect(r({ quest: { status: 'in_review', submitted_at: null } })).toBe('stale');
  });

  it('decisions and statuses that are not known refuse', () => {
    for (const decision of ['submit', 'withdraw', 'publish', 'APPROVE', null]) expect(r({ decision }), String(decision)).toBe('bad_transition');
    expect(r({ quest: { status: 'archived', submitted_at: SEEN } })).toBe('bad_transition');
    expect(r({ isReviewer: bad(1) })).toBe('not_reviewer');
    expect(r({ ownRecord: bad(null) })).toBe('own_record');
    expect(r({ publisherStatus: bad('Verified') })).toBe('not_verified');
    expect(reviewQuestRefusal(bad(undefined))).toBe('not_reviewer');
  });
});

// ───────────────────────────── 分享设置与名片 ─────────────────────────────

describe('validateTalentSettings', () => {
  const v = (patch: object) => validateTalentSettings(deepFreeze({ ...SETTINGS, ...patch }));
  const skill = (name: string) => ({ name, level: 'beginner' });
  const ev = (patch: object = {}) => ({ kind: 'course', status: 'self_reported', skills: [], ...patch });

  it('accepts valid settings and the nothing-shared default', () => {
    expect(validateTalentSettings(SETTINGS)).toBeNull();
    expect(validateTalentSettings(NOTHING)).toBeNull();
  });

  it('must be an object with exactly the nine keys', () => {
    for (const x of [null, undefined, [], [SETTINGS], 'settings', 42, true]) expect(validateTalentSettings(x)).toBe('invalid_input');
    for (const key of CLOUD_TALENT_SETTINGS_KEYS) {
      const without: Record<string, unknown> = { ...SETTINGS };
      delete without[key];
      expect(validateTalentSettings(deepFreeze(without)), `without ${key}`).toBe('invalid_input');
    }
    for (const extra of ['share_handle', 'title', 'id', 'locked_by_review', 'account_id']) {
      expect(v({ [extra]: 'x' }), `with ${extra}`).toBe('invalid_input');
    }
  });

  it('the five switches are booleans', () => {
    for (const key of ['sharing_on', 'share_skills', 'share_interests', 'share_evidence', 'share_note']) {
      for (const value of ['true', 1, null, undefined]) expect(v({ [key]: value }), `${key}=${String(value)}`).toBe('invalid_input');
    }
  });

  it('skills: at most 30 objects of exactly {name, level}', () => {
    expect(v({ skills: TAGS.slice(0, 30).map(skill) })).toBeNull();
    expect(v({ skills: TAGS.slice(0, 31).map(skill) })).toBe('invalid_input');
    expect(v({ skills: null })).toBe('invalid_input');
    expect(v({ skills: {} })).toBe('invalid_input');
    expect(v({ skills: [{ name: 'python', level: 'beginner', id: 'x' }] })).toBe('invalid_input');
    expect(v({ skills: [{ name: 'python' }] })).toBe('invalid_input');
    expect(v({ skills: [{ name: 'python', level: 'expert' }] })).toBe('invalid_input');
    expect(v({ skills: [{ name: 7, level: 'beginner' }] })).toBe('invalid_input');
    expect(v({ skills: [null] })).toBe('invalid_input');
    // 稀疏数组的空位在 JSON 里变成 null，数据库会拒绝，这里也要拒绝。
    expect(v({ skills: [, skill('python')] })).toBe('invalid_input');
  });

  it('skill names, interests and evidence skills are 1–60 characters as written, before normalizing (an emoji counts as one)', () => {
    /** 去掉首尾空白后是 python，长度刚好 n。 */
    const padded = (n: number, pad = ' ') => `python${repeat(n - 6, pad)}`;
    expect(v({ skills: [skill(padded(60))] })).toBeNull();
    expect(v({ skills: [skill(padded(61))] })).toBe('invalid_input');
    expect(v({ skills: [skill(repeat(60, EMOJI))] })).toBe('tag_not_allowed');
    expect(v({ skills: [skill(repeat(61, EMOJI))] })).toBe('invalid_input');
    expect(v({ skills: [skill('')] })).toBe('invalid_input');
    expect(v({ interests: [padded(60, '\t')] })).toBeNull();
    expect(v({ interests: [padded(61, '\t')] })).toBe('invalid_input');
    expect(v({ interests: [''] })).toBe('invalid_input');
    expect(v({ evidence: [ev({ skills: [padded(60)] })] })).toBeNull();
    expect(v({ evidence: [ev({ skills: [padded(61)] })] })).toBe('invalid_input');
    expect(v({ evidence: [ev({ skills: [''] })] })).toBe('invalid_input');
  });

  it('interests: at most 30 strings', () => {
    expect(v({ interests: TAGS.slice(0, 30) })).toBeNull();
    expect(v({ interests: TAGS.slice(0, 31) })).toBe('invalid_input');
    expect(v({ interests: [3] })).toBe('invalid_input');
    expect(v({ interests: 'climate' })).toBe('invalid_input');
  });

  it('evidence: at most 30 objects of exactly {kind, status, skills} — no title, no id', () => {
    expect(v({ evidence: Array.from({ length: 30 }, () => ev()) })).toBeNull();
    expect(v({ evidence: Array.from({ length: 31 }, () => ev()) })).toBe('invalid_input');
    expect(v({ evidence: [ev({ title: 'My project' })] })).toBe('invalid_input');
    expect(v({ evidence: [ev({ id: 'ev-1' })] })).toBe('invalid_input');
    expect(v({ evidence: [{ kind: 'course', status: 'self_reported' }] })).toBe('invalid_input');
    expect(v({ evidence: [ev({ kind: 'essay' })] })).toBe('invalid_input');
    expect(v({ evidence: [ev({ status: 'verified' })] })).toBe('invalid_input');
    expect(v({ evidence: [ev({ skills: TAGS.slice(0, 20) })] })).toBeNull();
    expect(v({ evidence: [ev({ skills: TAGS.slice(0, 21) })] })).toBe('invalid_input');
  });

  it('cloudEvidenceStatus: a profile status becomes one the cloud accepts (unverified stays, everything else is self_reported)', () => {
    expect(cloudEvidenceStatus('self_reported')).toBe('self_reported');
    expect(cloudEvidenceStatus('evidence_attached')).toBe('self_reported');
    expect(cloudEvidenceStatus('reviewed')).toBe('self_reported');
    expect(cloudEvidenceStatus('unverified')).toBe('unverified');
  });

  it('evidence status: only self_reported or unverified; the client cannot claim evidence_attached or reviewed', () => {
    expect([...CLOUD_EVIDENCE_STATUSES]).toEqual(['self_reported', 'unverified']);
    for (const status of ['self_reported', 'unverified']) expect(v({ evidence: [ev({ status })] }), status).toBeNull();
    for (const status of ['reviewed', 'evidence_attached', 'verified', 'Self_reported', '', null]) {
      expect(v({ evidence: [ev({ status })] }), String(status)).toBe('invalid_input');
    }
  });

  it('collaboration note: null or at most 1000 characters', () => {
    expect(v({ collaboration_note: null })).toBeNull();
    expect(v({ collaboration_note: '' })).toBeNull();
    expect(v({ collaboration_note: repeat(1000) })).toBeNull();
    expect(v({ collaboration_note: repeat(1001) })).toBe('invalid_input');
    expect(v({ collaboration_note: 5 })).toBe('invalid_input');
    expect(v({ collaboration_note: undefined })).toBe('invalid_input');
    // 1000 个 emoji 是 1000 个字符（UTF-16 长度 2000）：不超长，也不被当成联系方式。
    expect(v({ collaboration_note: repeat(1000, EMOJI) })).toBeNull();
    expect(v({ collaboration_note: repeat(1001, EMOJI) })).toBe('invalid_input');
  });

  it('tags must normalize to a vocabulary tag, even where the switch is off', () => {
    expect(v({ skills: [skill('Python'), skill('Data Science')], interests: ['3D-printing'], evidence: [ev({ skills: [' SQL '] })] })).toBeNull();
    expect(v({ skills: [skill('oceans')] })).toBe('tag_not_allowed');
    expect(v({ interests: ['climate', 'climate change'] })).toBe('tag_not_allowed');
    expect(v({ evidence: [ev({ skills: ['python', 'pyth0n'] })] })).toBe('tag_not_allowed');
    expect(v({ share_skills: false, skills: [skill('juggling')] })).toBe('tag_not_allowed');
    expect(v({ share_interests: false, interests: ['https://x.y'] })).toBe('tag_not_allowed');
    // 标签里的联系方式也只是「不在词表里」。
    expect(v({ skills: [skill('me@example.com')] })).toBe('tag_not_allowed');
    expect(v({ evidence: [ev({ skills: ['555-123-4567'] })] })).toBe('tag_not_allowed');
  });

  it('a note that looks like contact details is refused, whatever share_note says', () => {
    expect(v({ collaboration_note: 'Call me on 555 123 4567' })).toBe('contact_details');
    expect(v({ collaboration_note: 'see www.example.org' })).toBe('contact_details');
    expect(v({ collaboration_note: 'jane at gmail dot com' })).toBe('contact_details');
    expect(v({ share_note: false, collaboration_note: 'me@example.com' })).toBe('contact_details');
  });

  it('dates are not phone numbers; a blank note is fine', () => {
    expect(v({ collaboration_note: 'Free from 2026-12-20 to 2027-01-05.' })).toBeNull();
    expect(v({ collaboration_note: '   ' })).toBeNull();
    expect(v({ collaboration_note: '\t\n' })).toBeNull();
  });

  it('order: every shape problem first, then tags, then the note', () => {
    expect(v({ interests: [...TAGS.slice(0, 30), 'oceans'] })).toBe('invalid_input');
    expect(v({ skills: [skill('oceans')], collaboration_note: 1 })).toBe('invalid_input');
    expect(v({ interests: ['oceans'], evidence: [ev({ kind: 'essay' })] })).toBe('invalid_input');
    expect(v({ interests: ['oceans'], collaboration_note: 'me@example.com' })).toBe('tag_not_allowed');
    expect(v({ collaboration_note: `me@example.com ${repeat(1000)}` })).toBe('invalid_input');
  });
});

describe('saveTalentSettingsRefusal (connect_save_talent_settings)', () => {
  const OK: SaveTalentSettingsFacts = deepFreeze({ ageBand: '18_plus', settings: SETTINGS, confirmedWithAdult: false, locked: false });
  const patch = (f: SaveTalentSettingsFacts, p: object): SaveTalentSettingsFacts => ({ ...f, settings: { ...(f.settings as object), ...p } });

  it('every refusal, in the SQL order', () => {
    checkOrder<SaveTalentSettingsFacts>(
      OK,
      [
        [(f) => patch(f, { title: 'My project' }), 'invalid_input'],
        [(f) => patch(f, { interests: ['oceans'] }), 'tag_not_allowed'],
        [(f) => patch(f, { collaboration_note: 'me@example.com' }), 'contact_details'],
        [(f) => ({ ...f, ageBand: '13_17', confirmedWithAdult: false }), 'adult_confirmation_required'],
        [(f) => ({ ...f, locked: true }), 'sharing_locked'],
      ],
      saveTalentSettingsRefusal,
    );
  });

  it('13–17: turning sharing on needs the adult confirmation; keeping it off does not', () => {
    const minor = { ...OK, ageBand: '13_17' as const };
    expect(saveTalentSettingsRefusal(deepFreeze(minor))).toBe('adult_confirmation_required');
    expect(saveTalentSettingsRefusal(deepFreeze({ ...minor, confirmedWithAdult: true }))).toBeNull();
    expect(saveTalentSettingsRefusal(deepFreeze({ ...minor, settings: { ...SETTINGS, sharing_on: false } }))).toBeNull();
    expect(saveTalentSettingsRefusal(deepFreeze({ ...minor, confirmedWithAdult: bad('yes') }))).toBe('adult_confirmation_required');
  });

  it('an unknown or missing age band is treated as 13–17', () => {
    for (const ageBand of NOT_ADULT) {
      expect(saveTalentSettingsRefusal(deepFreeze({ ...OK, ageBand })), String(ageBand)).toBe('adult_confirmation_required');
    }
  });

  it('13–17: a saved note does not refuse the save (it is cleared before it is stored)', () => {
    expect(saveTalentSettingsRefusal(deepFreeze({ ...OK, ageBand: '13_17', confirmedWithAdult: true }))).toBeNull();
  });

  it('13–17: a contact-like note is still refused first, as in the SQL', () => {
    expect(
      saveTalentSettingsRefusal(
        deepFreeze({ ...OK, ageBand: '13_17', confirmedWithAdult: true, settings: { ...SETTINGS, collaboration_note: 'me@example.com' } }),
      ),
    ).toBe('contact_details');
  });

  it('a locked row cannot turn sharing on, but can save with sharing off; unknown lock state counts as locked', () => {
    expect(saveTalentSettingsRefusal(deepFreeze({ ...OK, locked: true }))).toBe('sharing_locked');
    expect(saveTalentSettingsRefusal(deepFreeze({ ...OK, locked: true, settings: NOTHING }))).toBeNull();
    for (const locked of [undefined, null, 'false', 0]) {
      expect(saveTalentSettingsRefusal(deepFreeze({ ...OK, locked: bad(locked) })), String(locked)).toBe('sharing_locked');
      expect(saveTalentSettingsRefusal(deepFreeze({ ...OK, locked: bad(locked), settings: NOTHING })), String(locked)).toBeNull();
    }
  });

  it('a missing facts object is invalid_input', () => {
    expect(saveTalentSettingsRefusal(bad(null))).toBe('invalid_input');
  });
});

describe('settingsForAgeBand', () => {
  it('18_plus: unchanged, but a new object with new lists', () => {
    const out = settingsForAgeBand(SETTINGS, '18_plus');
    expect(out).toEqual(SETTINGS);
    expect(out).not.toBe(SETTINGS);
    out.skills.push({ name: 'r', level: 'beginner' });
    out.interests.push('art');
    out.evidence[0].skills.push('sql');
    expect(SETTINGS.skills).toHaveLength(1);
  });

  it('13–17 or unknown: the note is cleared and share_note is false; nothing else changes', () => {
    for (const band of NOT_ADULT) {
      expect(settingsForAgeBand(SETTINGS, band), String(band)).toEqual({ ...SETTINGS, share_note: false, collaboration_note: null });
    }
  });

  it('18_plus: a blank note (only spaces) is stored as null, share_note is kept; other notes are kept as written', () => {
    for (const note of ['', ' ', '     ', null]) {
      expect(settingsForAgeBand(deepFreeze({ ...SETTINGS, collaboration_note: note }), '18_plus'), String(note)).toEqual({
        ...SETTINGS,
        collaboration_note: null,
      });
    }
    // btrim 只去空格：制表符、换行、不换行空格都不是「空白」，原样保存。
    for (const note of ['\t', '\n', ' \t ', '\u{A0}', '  Weekends.  ']) {
      expect(settingsForAgeBand(deepFreeze({ ...SETTINGS, collaboration_note: note }), '18_plus').collaboration_note).toBe(note);
    }
    expect(settingsForAgeBand(deepFreeze({ ...SETTINGS, share_note: false, collaboration_note: '  ' }), '18_plus')).toEqual({
      ...SETTINGS,
      share_note: false,
      collaboration_note: null,
    });
  });

  it('not an object → nothing shared', () => {
    expect(settingsForAgeBand(bad(null), '18_plus')).toEqual(NOTHING);
  });

  it('tags are stored normalized; duplicates after normalizing keep the first (a skill keeps its first level)', () => {
    const input = deepFreeze({
      ...SETTINGS,
      skills: [
        { name: 'Python', level: 'advanced' },
        { name: 'Data Science', level: 'beginner' },
        { name: ' python ', level: 'beginner' },
        { name: 'data-science', level: 'intermediate' },
      ],
      interests: ['Climate', 'ROBOTICS', 'climate', '3D printing', '3d_printing'],
      evidence: [
        { kind: 'project', status: 'self_reported', skills: ['SQL', 'sql', 'Python'] },
        { kind: 'project', status: 'self_reported', skills: ['SQL', 'sql', 'Python'] },
      ],
    } satisfies CloudTalentSettings);
    for (const band of ['18_plus', '13_17'] as const) {
      const out = settingsForAgeBand(input, band);
      expect(out.skills, band).toEqual([
        { name: 'python', level: 'advanced' },
        { name: 'data_science', level: 'beginner' },
      ]);
      expect(out.interests, band).toEqual(['climate', 'robotics', '3d_printing']);
      // 证据本身不去重，每条证据的技能各自去重。
      expect(out.evidence, band).toEqual([
        { kind: 'project', status: 'self_reported', skills: ['sql', 'python'] },
        { kind: 'project', status: 'self_reported', skills: ['sql', 'python'] },
      ]);
    }
  });

  it('items the database would refuse are left out; skills and evidence keep only their own keys', () => {
    const out = settingsForAgeBand(
      deepFreeze(
        bad({
          ...SETTINGS,
          skills: [{ name: 'oceans', level: 'beginner' }, null, { name: 'python', level: 'beginner', id: 'x' }],
          interests: ['oceans', 5, 'art'],
          evidence: [{ kind: 'course', status: 'unverified', skills: ['juggling', 'sql'], title: 'T' }, 'x'],
        }),
      ),
      '18_plus',
    );
    expect(out.skills).toEqual([{ name: 'python', level: 'beginner' }]);
    expect(out.interests).toEqual(['art']);
    expect(out.evidence).toEqual([{ kind: 'course', status: 'unverified', skills: ['sql'] }]);
  });

  it('settings that pass validation store exactly what they say, once normalized', () => {
    const settings = deepFreeze({ ...SETTINGS, skills: [{ name: 'Python', level: 'intermediate' as const }], interests: ['Climate'] });
    expect(validateTalentSettings(settings)).toBeNull();
    expect(settingsForAgeBand(settings, '18_plus')).toEqual(SETTINGS);
  });
});

describe('cardFromSettings (the connect_talent_sync_card trigger)', () => {
  /** 不用默认参数：显式传 undefined 也要原样传下去（测试年龄段 / 锁定状态缺失时的从严处理）。 */
  function card(s: object, ...rest: [] | [AgeBand | null | undefined] | [AgeBand | null | undefined, unknown]) {
    const band = rest.length >= 1 ? rest[0] : '18_plus';
    const locked = rest.length >= 2 ? rest[1] : false;
    return cardFromSettings(deepFreeze(bad({ ...SETTINGS, ...s })), band, bad(locked));
  }

  it('an adult sharing everything: every field, and nothing else (no handle, no account id, no date)', () => {
    const out = card({});
    expect(out).toEqual({
      skills: SETTINGS.skills,
      interests: SETTINGS.interests,
      evidence: SETTINGS.evidence,
      collaboration_note: SETTINGS.collaboration_note,
    });
    expect(Object.keys(out ?? {}).sort()).toEqual(['collaboration_note', 'evidence', 'interests', 'skills']);
  });

  it('no card while sharing is off or the row is locked (unknown lock state counts as locked)', () => {
    expect(card({ sharing_on: false })).toBeNull();
    expect(card({ sharing_on: bad('true') })).toBeNull();
    for (const locked of [true, undefined, null, 'false']) expect(card({}, '18_plus', locked), String(locked)).toBeNull();
  });

  it('each field only when its switch is on and it is not empty', () => {
    expect(card({ share_skills: false })?.skills).toBeNull();
    expect(card({ skills: [] })?.skills).toBeNull();
    expect(card({ share_interests: false })?.interests).toBeNull();
    expect(card({ interests: [] })?.interests).toBeNull();
    expect(card({ share_evidence: false })?.evidence).toBeNull();
    expect(card({ evidence: [] })?.evidence).toBeNull();
    expect(card({ share_note: false })?.collaboration_note).toBeNull();
    expect(card({ collaboration_note: '   ' })?.collaboration_note).toBeNull();
    expect(card({ collaboration_note: '' })?.collaboration_note).toBeNull();
    expect(card({ collaboration_note: null })?.collaboration_note).toBeNull();
  });

  it('13–17 or unknown age band: the note is never on the card, even if one is stored', () => {
    for (const band of NOT_ADULT) {
      const out = card({}, band);
      expect(out?.collaboration_note, String(band)).toBeNull();
      expect(out?.skills, String(band)).toEqual(SETTINGS.skills);
    }
  });

  it('all four empty → no card at all', () => {
    expect(card({ share_skills: false, share_interests: false, share_evidence: false, share_note: false })).toBeNull();
    expect(card({ skills: [], interests: [], evidence: [], collaboration_note: null })).toBeNull();
    // 13–17 岁只分享了说明：名片为空（删除）。
    expect(card({ share_skills: false, share_interests: false, share_evidence: false }, '13_17')).toBeNull();
    expect(card({ share_skills: false, share_interests: false, share_evidence: false }, '18_plus')).toEqual({
      skills: null,
      interests: null,
      evidence: null,
      collaboration_note: SETTINGS.collaboration_note,
    });
  });

  it('the stored note is used as stored (not trimmed)', () => {
    expect(card({ collaboration_note: '  Weekends.  ' })?.collaboration_note).toBe('  Weekends.  ');
    expect(card({ collaboration_note: '\t' })?.collaboration_note).toBe('\t');
  });

  it('a note that looks like contact details never reaches the card (the trigger checks again)', () => {
    for (const note of ['me@example.com', 'see www.example.org', 'Call 555 123 4567']) {
      expect(card({ collaboration_note: note })?.collaboration_note, note).toBeNull();
    }
    expect(card({ share_skills: false, share_interests: false, share_evidence: false, collaboration_note: 'me@example.com' })).toBeNull();
    // 长度按字符数：1000 个 emoji 不算太长，不像联系方式。
    expect(card({ collaboration_note: repeat(1000, EMOJI) })?.collaboration_note).toBe(repeat(1000, EMOJI));
  });

  it('the lists on the card are copies', () => {
    const out = card({});
    out?.skills?.push({ name: 'r', level: 'beginner' });
    out?.interests?.push('art');
    out?.evidence?.[0].skills.push('sql');
    expect(SETTINGS.skills).toHaveLength(1);
  });

  it('not an object → null', () => {
    expect(cardFromSettings(bad(null), '18_plus', false)).toBeNull();
  });
});

describe('talentSettingsFromProfile', () => {
  /** 每个不该离开浏览器的值都用独一无二的标记，便于在 JSON 里查找。 */
  const PROFILE: StudentProfile = deepFreeze({
    id: 'profile-id-marker',
    is_sample: false,
    display_name: 'DisplayNameMarker',
    grade: 11,
    age: 16,
    birth_date: '2010-04-05',
    region: { country: 'US', state: 'StateMarker', city: 'CityMarker', locality: 'urban' },
    citizenships: ['CitizenMarker'],
    statuses: ['low_income', 'first_generation'],
    school_name: 'SchoolNameMarker',
    hours_per_week_available: 7,
    budget_usd: 4321,
    transport: { level: 'limited', note: 'TransportNoteMarker' },
    devices: ['smartphone'],
    skills: [
      { name: 'python', level: 'intermediate' },
      { name: 'sketching', level: 'beginner' },
      { name: 'me@example.com', level: 'advanced' },
    ],
    interests: ['climate', 'visit www.example.org', 'robotics'],
    evidence: [
      {
        id: 'evidence-id-marker-1',
        title: 'EvidenceTitleMarker',
        kind: 'project',
        skills: ['python', '555 123 4567'],
        status: 'self_reported',
        url: 'https://example.com/UrlMarker',
        description: 'DescriptionMarker',
        prep_item_ids: ['PrepMarker'],
        added_on: '2025-01-02',
      },
      { id: 'evidence-id-marker-2', title: 'SecondTitleMarker', kind: 'course', skills: [], status: 'evidence_attached', added_on: '2025-03-04' },
    ],
  });

  const CHOICES: TalentShareChoices = deepFreeze({
    sharing_on: true,
    skills: ['python', 'me@example.com', 'not-in-profile'],
    share_interests: true,
    evidence_ids: ['evidence-id-marker-1', 'evidence-id-marker-2', 'missing'],
    collaboration_note: '  Free on weekends.  ',
  });

  const NEVER = [
    'profile-id-marker',
    'DisplayNameMarker',
    '2010-04-05',
    'StateMarker',
    'CityMarker',
    'CitizenMarker',
    'low_income',
    'first_generation',
    'SchoolNameMarker',
    '4321',
    'TransportNoteMarker',
    'smartphone',
    'evidence-id-marker',
    'EvidenceTitleMarker',
    'SecondTitleMarker',
    'UrlMarker',
    'DescriptionMarker',
    'PrepMarker',
    '2025-01-02',
    'me@example.com',
    'www.example.org',
    '555 123 4567',
    'not-in-profile',
    '"title"',
    '"id"',
    '"display_name"',
    '"school_name"',
    '"birth_date"',
    '"region"',
    '"statuses"',
  ];

  it('builds the settings from the chosen items only, reduced to the shared fields', () => {
    expect(talentSettingsFromProfile(PROFILE, CHOICES)).toEqual({
      sharing_on: true,
      share_skills: true,
      skills: [{ name: 'python', level: 'intermediate' }],
      share_interests: true,
      interests: ['climate', 'robotics'],
      share_evidence: true,
      evidence: [
        { kind: 'project', status: 'self_reported', skills: ['python'] },
        // 档案里是 evidence_attached：云端无法核对，按 self_reported 分享。
        { kind: 'course', status: 'self_reported', skills: [] },
      ],
      share_note: true,
      collaboration_note: 'Free on weekends.',
    });
  });

  it('talentShareFromProfile: the same settings, plus the chosen tags left out because they are not in the vocabulary', () => {
    const { settings, left_out } = talentShareFromProfile(PROFILE, CHOICES);
    expect(settings).toEqual(talentSettingsFromProfile(PROFILE, CHOICES));
    // sketching 不在词表里，但没有选，所以不列；not-in-profile 档案里没有，也不列。
    expect(left_out).toEqual({ skills: ['me@example.com'], interests: ['visit www.example.org'], evidence_skills: ['555 123 4567'] });
    expect(talentShareFromProfile(PROFILE, { ...CHOICES, share_interests: false }).left_out.interests).toEqual([]);
  });

  it('tags are emitted normalized and de-duplicated; spellings outside the vocabulary are listed once, as written', () => {
    const profile: StudentProfile = deepFreeze({
      ...PROFILE,
      skills: [
        { name: 'Data Science', level: 'advanced' },
        { name: 'data_science', level: 'beginner' },
        { name: 'Juggling', level: 'beginner' },
        { name: '  ', level: 'beginner' },
      ],
      interests: ['Climate ', ' climate', 'Ocean Science', 'oceans', 'oceans', '', '\t'],
      evidence: [{ id: 'e', title: 't', kind: 'project', skills: ['SQL', 'sql', 'Juggling', 'Data-Science'], status: 'reviewed', added_on: '2025-01-01' }],
    });
    const choices: TalentShareChoices = { ...CHOICES, skills: ['Data Science', 'data_science', 'Juggling', '  '], evidence_ids: ['e'] };
    const { settings, left_out } = talentShareFromProfile(profile, choices);
    expect(settings.skills).toEqual([{ name: 'data_science', level: 'advanced' }]);
    expect(settings.interests).toEqual(['climate', 'ocean_science']);
    expect(settings.evidence).toEqual([{ kind: 'project', status: 'self_reported', skills: ['sql', 'data_science'] }]);
    expect(left_out).toEqual({ skills: ['Juggling'], interests: ['oceans'], evidence_skills: ['Juggling'] });
    expect(validateTalentSettings(settings)).toBeNull();
    expect(settingsForAgeBand(settings, '18_plus')).toEqual(settings);
  });

  it('never carries a title, id, name, school, place, status label or birth date', () => {
    const json = JSON.stringify(talentSettingsFromProfile(PROFILE, CHOICES));
    for (const marker of NEVER) expect(json, marker).not.toContain(marker);
  });

  it('the result always passes validateTalentSettings', () => {
    expect(validateTalentSettings(talentSettingsFromProfile(PROFILE, CHOICES))).toBeNull();
    expect(validateTalentSettings(talentSettingsFromProfile(PROFILE, { ...CHOICES, sharing_on: false }))).toBeNull();
    expect(validateTalentSettings(talentSettingsFromProfile(bad(null), bad(null)))).toBeNull();
  });

  it('interests stay in the browser unless share_interests is on', () => {
    const out = talentSettingsFromProfile(PROFILE, { ...CHOICES, share_interests: false });
    expect(out.share_interests).toBe(false);
    expect(out.interests).toEqual([]);
  });

  it('nothing chosen → every switch off and every list empty; sharing_on only when exactly true', () => {
    const none: TalentShareChoices = { sharing_on: true, skills: [], share_interests: false, evidence_ids: [], collaboration_note: null };
    expect(talentSettingsFromProfile(PROFILE, none)).toEqual({ ...NOTHING, sharing_on: true });
    expect(talentSettingsFromProfile(PROFILE, { ...none, sharing_on: bad('true') }).sharing_on).toBe(false);
  });

  it('the note: trimmed; blank, too long or contact-like → null', () => {
    const note = (collaboration_note: unknown) =>
      talentSettingsFromProfile(PROFILE, { ...CHOICES, collaboration_note: bad(collaboration_note) });
    expect(note('   ')).toMatchObject({ share_note: false, collaboration_note: null });
    expect(note(null)).toMatchObject({ share_note: false, collaboration_note: null });
    expect(note(repeat(1001))).toMatchObject({ share_note: false, collaboration_note: null });
    expect(note('Text me at 555 123 4567')).toMatchObject({ share_note: false, collaboration_note: null });
    expect(note(repeat(1000, EMOJI)).collaboration_note).toBe(repeat(1000, EMOJI));
  });

  it('skips skills and evidence the server would refuse, and keeps to the count limits', () => {
    const many: StudentProfile = deepFreeze({
      ...PROFILE,
      skills: [
        { name: repeat(61), level: 'beginner' },
        { name: 'python', level: bad('expert') },
        ...TAGS.slice(0, 35).map((name) => ({ name, level: 'beginner' as const })),
        { name: TAGS[0].toUpperCase(), level: 'advanced' },
      ],
      interests: [...TAGS.slice(0, 35), TAGS[0], ''],
      evidence: [
        { id: 'odd-kind', title: 't', kind: bad('essay'), skills: [], status: 'reviewed', added_on: '2025-01-01' },
        ...Array.from({ length: 35 }, (_, i) => ({
          id: `e${i}`,
          title: 't',
          kind: 'project' as const,
          skills: TAGS.slice(0, 25),
          status: 'reviewed' as const,
          added_on: '2025-01-01',
        })),
      ],
    });
    const { settings: out, left_out } = talentShareFromProfile(many, {
      sharing_on: true,
      skills: [repeat(61), 'python', ...TAGS.slice(0, 35), TAGS[0].toUpperCase()],
      share_interests: true,
      evidence_ids: ['odd-kind', ...Array.from({ length: 35 }, (_, i) => `e${i}`)],
      collaboration_note: null,
    });
    expect(out.skills).toHaveLength(30);
    expect(out.skills[0]).toEqual({ name: TAGS[0], level: 'beginner' });
    expect(out.interests).toEqual(TAGS.slice(0, 30));
    expect(out.evidence).toHaveLength(30);
    expect(out.evidence.every((e) => e.kind === 'project' && e.skills.length === 20)).toBe(true);
    expect(validateTalentSettings(out)).toBeNull();
    // 61 个 a 不在词表里（列出）；水平不认识的 python 直接跳过（不是词表的问题，不列）。
    expect(left_out).toEqual({ skills: [repeat(61)], interests: [], evidence_skills: [] });
  });

  it('a broken profile or broken choices never throw', () => {
    expect(talentSettingsFromProfile(bad(null), bad(null))).toEqual(NOTHING);
    expect(talentSettingsFromProfile(bad({ skills: 'x', evidence: [null, 3], interests: {} }), CHOICES)).toEqual({
      ...NOTHING,
      sharing_on: true,
      share_note: true,
      collaboration_note: 'Free on weekends.',
    });
    expect(talentSettingsFromProfile(PROFILE, bad({ skills: 'python', evidence_ids: 7 }))).toEqual(NOTHING);
    expect(talentShareFromProfile(bad(undefined), bad(undefined)).left_out).toEqual({ skills: [], interests: [], evidence_skills: [] });
  });

  it('13–17: after settingsForAgeBand the note never leaves the browser and never reaches the card', () => {
    const minor = settingsForAgeBand(talentSettingsFromProfile(PROFILE, CHOICES), '13_17');
    expect(minor.collaboration_note).toBeNull();
    expect(minor.share_note).toBe(false);
    expect(JSON.stringify(minor)).not.toContain('Free on weekends');
    expect(cardFromSettings(minor, '13_17', false)?.collaboration_note).toBeNull();
  });
});

// ───────────────────────────── 邀请 ─────────────────────────────

describe('sendInvitationRefusal (connect_send_invitation)', () => {
  const OK: SendInvitationFacts = deepFreeze({
    publisherStatus: 'verified',
    quest: { status: 'published', deadline: '2026-12-20' },
    today: TODAY,
    cardVisible: true,
    ownCard: false,
    alreadyInvited: false,
    pendingExists: false,
    sentToday: 0,
  });

  it('every refusal, in the SQL order', () => {
    checkOrder<SendInvitationFacts>(
      OK,
      [
        [(f) => ({ ...f, publisherStatus: null }), 'not_publisher'],
        [(f) => ({ ...f, publisherStatus: 'suspended' }), 'suspended'],
        [(f) => ({ ...f, publisherStatus: 'unverified' }), 'not_verified'],
        [(f) => ({ ...f, quest: null }), 'quest_required'],
        [(f) => ({ ...f, ownCard: true }), 'own_card'],
        [(f) => ({ ...f, cardVisible: false }), 'nothing_shared'],
        [(f) => ({ ...f, alreadyInvited: true }), 'already_invited'],
        [(f) => ({ ...f, pendingExists: true }), 'pending_exists'],
        [(f) => ({ ...f, sentToday: CONNECT_LIMITS.invitations_per_day }), 'daily_limit'],
      ],
      sendInvitationRefusal,
    );
  });

  it('the quest must be the sender’s own, published, and not past its deadline', () => {
    const quest = (q: unknown) => sendInvitationRefusal(deepFreeze({ ...OK, quest: bad(q) }));
    for (const status of ['draft', 'in_review', 'rejected', 'removed', 'Published', null, undefined]) {
      expect(quest({ status, deadline: '2026-12-20' }), String(status)).toBe('quest_required');
    }
    expect(quest({ status: 'published', deadline: YESTERDAY })).toBe('quest_required');
    expect(quest({ status: 'published', deadline: null })).toBe('quest_required');
    expect(quest({ status: 'published', deadline: TODAY })).toBeNull();
    expect(quest(undefined)).toBe('quest_required');
    expect(sendInvitationRefusal(deepFreeze({ ...OK, today: 'not a date' }))).toBe('quest_required');
  });

  it('unknown publisher statuses refuse', () => {
    for (const s of ['Verified', 'banned', 5]) expect(sendInvitationRefusal(deepFreeze({ ...OK, publisherStatus: bad(s) }))).toBe('not_verified');
    expect(sendInvitationRefusal(deepFreeze({ ...OK, publisherStatus: undefined }))).toBe('not_publisher');
  });

  it('a blocked student looks exactly like a student with no card', () => {
    // cardVisible = 名片存在且没有屏蔽；两种情况调用方都传 false，得到同一个代码。
    expect(sendInvitationRefusal(deepFreeze({ ...OK, cardVisible: false }))).toBe('nothing_shared');
  });

  it('facts that are not explicit count against sending', () => {
    expect(sendInvitationRefusal(deepFreeze({ ...OK, ownCard: bad(undefined) }))).toBe('own_card');
    expect(sendInvitationRefusal(deepFreeze({ ...OK, cardVisible: bad('true') }))).toBe('nothing_shared');
    expect(sendInvitationRefusal(deepFreeze({ ...OK, alreadyInvited: bad(null) }))).toBe('already_invited');
    expect(sendInvitationRefusal(deepFreeze({ ...OK, pendingExists: bad(0) }))).toBe('pending_exists');
    expect(sendInvitationRefusal(bad(null))).toBe('not_publisher');
  });

  it('daily limit at the boundary: 9 sent today is fine, 10 is not', () => {
    expect(sendInvitationRefusal(deepFreeze({ ...OK, sentToday: 9 }))).toBeNull();
    expect(sendInvitationRefusal(deepFreeze({ ...OK, sentToday: 10 }))).toBe('daily_limit');
    expect(sendInvitationRefusal(deepFreeze({ ...OK, sentToday: bad(Number.NaN) }))).toBe('daily_limit');
  });
});

describe('respondInvitationRefusal (connect_respond_invitation)', () => {
  const OK: RespondInvitationFacts = deepFreeze({
    ageBand: '18_plus',
    action: 'accept',
    status: 'pending',
    publisherStatus: 'verified',
    questStatus: 'published',
    locked: false,
  });
  const r = (patch: object) => respondInvitationRefusal(deepFreeze({ ...OK, ...patch }));

  it('every refusal of accept, in the SQL order', () => {
    checkOrder<RespondInvitationFacts>(
      OK,
      [
        [(f) => ({ ...f, status: 'withdrawn' }), 'not_found'],
        [(f) => ({ ...f, action: bad('unblock') }), 'bad_action'],
        [(f) => ({ ...f, status: 'declined' }), 'bad_transition'],
        [(f) => ({ ...f, ageBand: '13_17' }), 'adults_only_accept'],
        [(f) => ({ ...f, locked: true }), 'sharing_locked'],
        [(f) => ({ ...f, publisherStatus: 'suspended' }), 'no_longer_available'],
      ],
      respondInvitationRefusal,
    );
  });

  it('not_found: not the caller’s, withdrawn, or an unknown status', () => {
    for (const status of [null, undefined, 'withdrawn', 'archived', 'Pending']) expect(r({ status }), String(status)).toBe('not_found');
    for (const action of ['decline', 'block']) expect(r({ action, status: 'withdrawn' })).toBe('not_found');
  });

  it('bad_action: unknown actions', () => {
    for (const action of ['unblock', 'ACCEPT', '', null, undefined]) expect(r({ action }), String(action)).toBe('bad_action');
  });

  it('accept: only a pending invitation', () => {
    for (const status of ['accepted', 'declined', 'blocked']) expect(r({ status }), status).toBe('bad_transition');
    // 13–17 岁接受一条已拒绝的邀请：状态先报。
    expect(r({ status: 'declined', ageBand: '13_17' })).toBe('bad_transition');
  });

  it('accept: 13–17 and unknown age bands cannot accept, but can decline and block', () => {
    for (const ageBand of NOT_ADULT) {
      expect(r({ ageBand }), String(ageBand)).toBe('adults_only_accept');
      expect(r({ ageBand, action: 'decline' }), String(ageBand)).toBeNull();
      expect(r({ ageBand, action: 'block' }), String(ageBand)).toBeNull();
    }
  });

  it('accept: the publisher must still be verified and the quest still published', () => {
    for (const publisherStatus of ['unverified', 'suspended', null, 'Verified']) {
      expect(r({ publisherStatus }), String(publisherStatus)).toBe('no_longer_available');
    }
    for (const questStatus of ['draft', 'in_review', 'rejected', 'removed', null]) {
      expect(r({ questStatus }), String(questStatus)).toBe('no_longer_available');
    }
  });

  it('no contact exchange in the first version: the facts have no contact, and a stray one changes nothing', () => {
    expect(Object.keys(OK).sort()).toEqual(['action', 'ageBand', 'locked', 'publisherStatus', 'questStatus', 'status']);
    expect(r({})).toBeNull();
    for (const contact of ['me@example.com', 'ab', '', null]) {
      expect(r({ contact }), JSON.stringify(contact)).toBeNull();
      expect(r({ action: 'decline', contact }), JSON.stringify(contact)).toBeNull();
    }
    expect(CONNECT_MAX).not.toHaveProperty('student_contact');
    expect(CONNECT_MAX).not.toHaveProperty('student_contact_min');
  });

  it('accept: not while the student’s sharing is locked by review (unknown lock state counts as locked); decline and block still work', () => {
    for (const locked of [true, undefined, null, 'false', 0]) {
      expect(r({ locked }), String(locked)).toBe('sharing_locked');
      expect(r({ locked, action: 'decline' }), String(locked)).toBeNull();
      expect(r({ locked, action: 'block' }), String(locked)).toBeNull();
    }
    // 13–17 岁先报 adults_only_accept；锁定比「不再可用」先报。
    expect(r({ locked: true, ageBand: '13_17' })).toBe('adults_only_accept');
    expect(r({ locked: true, questStatus: 'removed' })).toBe('sharing_locked');
  });

  it('decline: from pending or accepted only', () => {
    expect(r({ action: 'decline', status: 'pending' })).toBeNull();
    expect(r({ action: 'decline', status: 'accepted' })).toBeNull();
    expect(r({ action: 'decline', status: 'declined' })).toBe('bad_transition');
    expect(r({ action: 'decline', status: 'blocked' })).toBe('bad_transition');
  });

  it('block: from any status that is not withdrawn, whatever the publisher or quest', () => {
    for (const status of ['pending', 'accepted', 'declined', 'blocked']) {
      expect(r({ action: 'block', status, publisherStatus: 'suspended', questStatus: 'removed' }), status).toBeNull();
    }
  });

  it('only an explicit 18_plus account can accept invitations', () => {
    expect(canAcceptInvitations('18_plus')).toBe(true);
    for (const band of NOT_ADULT) expect(canAcceptInvitations(band), String(band)).toBe(false);
  });

  it('a missing facts object is not_found', () => {
    expect(respondInvitationRefusal(bad(undefined))).toBe('not_found');
  });
});

// ───────────────────────────── 举报 ─────────────────────────────

describe('fileReportRefusal (connect_file_report)', () => {
  const OK: FileReportFacts = deepFreeze({
    targetKind: 'quest',
    reason: 'asks_for_payment',
    details: null,
    targetVisible: true,
    ownTarget: false,
    alreadyReported: false,
    reportedToday: 0,
  });
  const steps: Step<FileReportFacts>[] = [
    [(f) => ({ ...f, reason: bad('rude') }), 'invalid_input'],
    [(f) => ({ ...f, targetKind: bad('student') }), 'bad_target'],
    [(f) => ({ ...f, targetVisible: false }), 'not_found'],
    [(f) => ({ ...f, ownTarget: true }), 'own_record'],
    [(f) => ({ ...f, alreadyReported: true }), 'already_reported'],
    [(f) => ({ ...f, reportedToday: CONNECT_LIMITS.reports_per_day }), 'daily_limit'],
  ];

  it('every refusal, in the SQL order, for publisher, quest and talent card reports', () => {
    for (const targetKind of ['publisher', 'quest', 'talent_card'] as const) {
      checkOrder({ ...OK, targetKind }, steps, fileReportRefusal);
    }
  });

  it('an invitation report has no own_record step', () => {
    const inv = deepFreeze({ ...OK, targetKind: 'invitation' as const });
    checkOrder(inv, steps.filter(([, code]) => code !== 'own_record'), fileReportRefusal);
    expect(fileReportRefusal(deepFreeze({ ...inv, ownTarget: true }))).toBeNull();
  });

  it('details: optional, at most 1000 characters after trimming spaces; checked before the target kind', () => {
    for (const details of [null, undefined, '', '   ', repeat(1000), repeat(1000, EMOJI), `   ${repeat(1000)}   `]) {
      expect(fileReportRefusal(deepFreeze({ ...OK, details })), String(details).slice(0, 10)).toBeNull();
    }
    expect(fileReportRefusal(deepFreeze({ ...OK, details: repeat(1001) }))).toBe('invalid_input');
    expect(fileReportRefusal(deepFreeze({ ...OK, details: repeat(1001, EMOJI) }))).toBe('invalid_input');
    // btrim 只去空格：制表符算在长度里。
    expect(fileReportRefusal(deepFreeze({ ...OK, details: `\t${repeat(1000)}` }))).toBe('invalid_input');
    expect(fileReportRefusal(deepFreeze({ ...OK, details: bad(5) }))).toBe('invalid_input');
    expect(fileReportRefusal(deepFreeze({ ...OK, details: repeat(1001), targetKind: bad('student') }))).toBe('invalid_input');
  });

  it('every listed reason is accepted', () => {
    for (const reason of REPORT_REASONS) expect(fileReportRefusal(deepFreeze({ ...OK, reason })), reason).toBeNull();
  });

  it('facts that are not explicit count against filing', () => {
    expect(fileReportRefusal(deepFreeze({ ...OK, targetVisible: bad(undefined) }))).toBe('not_found');
    expect(fileReportRefusal(deepFreeze({ ...OK, ownTarget: bad(undefined) }))).toBe('own_record');
    expect(fileReportRefusal(deepFreeze({ ...OK, alreadyReported: bad(null) }))).toBe('already_reported');
    expect(fileReportRefusal(deepFreeze({ ...OK, reportedToday: bad('3') }))).toBe('daily_limit');
    expect(fileReportRefusal(bad(null))).toBe('invalid_input');
  });

  it('daily limit at the boundary: 9 reports today are fine, 10 are not', () => {
    expect(fileReportRefusal(deepFreeze({ ...OK, reportedToday: 9 }))).toBeNull();
    expect(fileReportRefusal(deepFreeze({ ...OK, reportedToday: 10 }))).toBe('daily_limit');
  });
});

describe('upheldReportCounts / suspensionDue', () => {
  const report = (reporter_id: string | null, target_id: string, quest_id: string | null, status: ReportStatus = 'upheld') => ({
    reporter_id,
    target_id,
    quest_id,
    status,
  });

  it('2 distinct reporters or 2 distinct incidents suspend a publisher', () => {
    expect(suspensionDue({ reporters: 0, incidents: 0 })).toBe(false);
    expect(suspensionDue({ reporters: 1, incidents: 1 })).toBe(false);
    expect(suspensionDue({ reporters: 2, incidents: 1 })).toBe(true);
    expect(suspensionDue({ reporters: 1, incidents: 2 })).toBe(true);
    expect(suspensionDue({ reporters: 3, incidents: 3 })).toBe(true);
  });

  it('one student reporting the same incident twice counts once (invitation + its quest, or the same quest again)', () => {
    const same = upheldReportCounts(deepFreeze([report('s1', 'inv1', 'q1'), report('s1', 'q1', 'q1'), report('s1', 'q1', 'q1')]));
    expect(same).toEqual({ reporters: 1, incidents: 1 });
    expect(suspensionDue(same)).toBe(false);
  });

  it('two students about one incident, or one student about two incidents, suspend', () => {
    const twoReporters = upheldReportCounts(deepFreeze([report('s1', 'q1', 'q1'), report('s2', 'inv2', 'q1')]));
    expect(twoReporters).toEqual({ reporters: 2, incidents: 1 });
    expect(suspensionDue(twoReporters)).toBe(true);
    const twoIncidents = upheldReportCounts(deepFreeze([report('s1', 'q1', 'q1'), report('s1', 'pub', null)]));
    expect(twoIncidents).toEqual({ reporters: 1, incidents: 2 });
    expect(suspensionDue(twoIncidents)).toBe(true);
  });

  it('only upheld reports count; a deleted reporter (null) adds no reporter but still an incident', () => {
    expect(upheldReportCounts([report('s1', 'q1', 'q1'), report('s2', 'q2', 'q2', 'open'), report('s3', 'q3', 'q3', 'dismissed')])).toEqual({
      reporters: 1,
      incidents: 1,
    });
    expect(upheldReportCounts([report(null, 'q1', 'q1'), report(null, 'q1', 'q1')])).toEqual({ reporters: 0, incidents: 1 });
    expect(upheldReportCounts(bad(null))).toEqual({ reporters: 0, incidents: 0 });
    expect(upheldReportCounts(bad([null, 5, 'x']))).toEqual({ reporters: 0, incidents: 0 });
  });

  it('a count that is not a finite number never triggers a suspension', () => {
    for (const n of [Number.NaN, Number.POSITIVE_INFINITY, '5', null, undefined]) {
      expect(suspensionDue(bad({ reporters: n, incidents: n })), String(n)).toBe(false);
    }
    expect(suspensionDue(bad(null))).toBe(false);
    expect(suspensionDue(bad(2))).toBe(false);
  });
});

// ───────────────────────────── 13–17 岁的规则汇总 ─────────────────────────────

describe('13–17 accounts (and unknown age bands)', () => {
  it('cannot register as a publisher', () => {
    expect(canRegisterPublisher('13_17', ROLES)).toBe('adults_only');
  });

  it('the collaboration note is cleared when saved and never on the card', () => {
    expect(settingsForAgeBand(SETTINGS, '13_17').collaboration_note).toBeNull();
    expect(cardFromSettings(SETTINGS, '13_17', false)?.collaboration_note).toBeNull();
  });

  it('turning sharing on needs the adult confirmation', () => {
    const facts: SaveTalentSettingsFacts = { ageBand: '13_17', settings: SETTINGS, confirmedWithAdult: false, locked: false };
    expect(saveTalentSettingsRefusal(deepFreeze(facts))).toBe('adult_confirmation_required');
    expect(saveTalentSettingsRefusal(deepFreeze({ ...facts, confirmedWithAdult: true }))).toBeNull();
  });

  it('cannot accept an invitation', () => {
    expect(canAcceptInvitations('13_17')).toBe(false);
    expect(
      respondInvitationRefusal(
        deepFreeze({
          ageBand: '13_17',
          action: 'accept',
          status: 'pending',
          publisherStatus: 'verified',
          questStatus: 'published',
          locked: false,
        }),
      ),
    ).toBe('adults_only_accept');
  });
});

// ───────────────────────────── 不修改输入 ─────────────────────────────

describe('inputs are never mutated', () => {
  it('every function runs on deep-frozen inputs and leaves them equal to a copy taken before', () => {
    const quest = deepFreeze({ ...COMPLETE, status: 'draft' as const, title: 'Application fee required' });
    const settings = deepFreeze({ ...SETTINGS, interests: ['climate', 'robotics'] });
    const profile: StudentProfile = deepFreeze({
      id: 'p',
      is_sample: false,
      display_name: 'n',
      skills: [{ name: 'python', level: 'beginner' }],
      interests: ['climate'],
      evidence: [{ id: 'e', title: 't', kind: 'project', skills: ['python'], status: 'reviewed', added_on: '2025-01-01' }],
    });
    const choices: TalentShareChoices = deepFreeze({
      sharing_on: true,
      skills: ['python'],
      share_interests: true,
      evidence_ids: ['e'],
      collaboration_note: ' note ',
    });
    const before = JSON.stringify([quest, settings, profile, choices]);

    questIsComplete(quest);
    questProblems(quest, TODAY);
    paymentFlags(quest);
    submitQuestRefusal(deepFreeze({ publisherStatus: 'verified', quest, today: TODAY, submittedToday: 0 }));
    validateTalentSettings(settings);
    saveTalentSettingsRefusal(deepFreeze({ ageBand: '13_17', settings, confirmedWithAdult: true, locked: false }));
    settingsForAgeBand(settings, '13_17');
    settingsForAgeBand(settings, '18_plus');
    cardFromSettings(settings, '18_plus', false);
    talentSettingsFromProfile(profile, choices);
    talentShareFromProfile(profile, choices);
    noteLooksLikeContact(choices.collaboration_note ?? '');
    publisherUpdateResets(
      deepFreeze({ status: 'verified', display_name: 'n', kind: 'nonprofit', organization_url: null, description: null }),
      deepFreeze({ display_name: 'm', kind: 'nonprofit', organization_url: null, description: null }),
    );
    deleteQuestRefusal(deepFreeze({ quest, everSubmitted: false }));
    reviewQuestRefusal(
      deepFreeze({
        isReviewer: true,
        quest: { ...quest, submitted_at: null },
        ownRecord: false,
        decision: 'approve',
        reason: null,
        note: null,
        seenSubmittedAt: null,
        publisherStatus: 'verified',
        deadline: TODAY,
        today: TODAY,
      }),
    );
    saveQuestDraftRefusal(deepFreeze({ publisherStatus: 'verified', isNew: true, draftCount: 0 }));
    sendInvitationRefusal(
      deepFreeze({
        publisherStatus: 'verified',
        quest,
        today: TODAY,
        cardVisible: true,
        ownCard: false,
        alreadyInvited: false,
        pendingExists: false,
        sentToday: 0,
      }),
    );

    expect(JSON.stringify([quest, settings, profile, choices])).toBe(before);
  });
});

// ───────────────────────────── 发布者资料的逐项检查（C5 第 2 部分新增）─────────────────────────────

describe('publisherProfileProblems (the invalid_input checks of connect_register_publisher / connect_update_publisher)', () => {
  const OK = deepFreeze({ display_name: 'Harbor Science Lab', kind: 'research_group' as const, organization_url: null, description: null });
  const codesOf = (p: unknown) => publisherProfileProblems(deepFreeze(bad(p))).map((x) => `${x.field}:${x.code}`);

  it('CLOUD_PUBLISHER_KINDS is the list in the SQL (table CHECK and both functions) and the local PUBLISHER_KINDS', () => {
    expect([...CLOUD_PUBLISHER_KINDS]).toEqual(['research_group', 'student_club', 'nonprofit', 'project_team', 'individual']);
    expect([...CLOUD_PUBLISHER_KINDS].sort()).toEqual([...PUBLISHER_KINDS].sort());
    const sql = readFileSync(join(__dirname, '../../../supabase/migrations/connect_0001_publishers_and_quests.sql'), 'utf8');
    // The table CHECK, then the checks in connect_register_publisher and connect_update_publisher.
    const lists = [...sql.matchAll(/(?<![a-z])(?:p_)?kind (?:not )?in \(([^)]*'research_group'[^)]*)\)/g)].map((m) =>
      m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')),
    );
    expect(lists).toHaveLength(3);
    for (const l of lists) expect(l).toEqual([...CLOUD_PUBLISHER_KINDS]);
  });

  it('valid profiles have no problems: lengths after trimming spaces only, counted in code points; blank optional fields are not given', () => {
    const valid: unknown[] = [
      OK,
      { ...OK, display_name: '  ab  ' },
      { ...OK, display_name: repeat(80) },
      { ...OK, display_name: `   ${repeat(80)}   ` },
      { ...OK, display_name: EMOJI.repeat(2) },
      { ...OK, display_name: EMOJI.repeat(80) },
      // A tab is not trimmed (Postgres btrim removes spaces only): "\ta" is two characters.
      { ...OK, display_name: '\ta' },
      ...CLOUD_PUBLISHER_KINDS.map((kind) => ({ ...OK, kind })),
      { ...OK, organization_url: '' },
      { ...OK, organization_url: '   ' },
      { ...OK, organization_url: undefined },
      { ...OK, organization_url: ' https://lab.example.org ' },
      { ...OK, organization_url: `https://${repeat(292)}` },
      { ...OK, description: '' },
      { ...OK, description: `  ${repeat(1000)}  ` },
      { ...OK, description: EMOJI.repeat(1000) },
    ];
    for (const p of valid) expect(codesOf(p), JSON.stringify(p)).toEqual([]);
  });

  it('every problem, per field, in field order', () => {
    const cases: [unknown, string[]][] = [
      [{ ...OK, display_name: '' }, ['display_name:required']],
      [{ ...OK, display_name: '    ' }, ['display_name:required']],
      [{ ...OK, display_name: null }, ['display_name:required']],
      [{ ...OK, display_name: 12 }, ['display_name:required']],
      [{ ...OK, display_name: ' a ' }, ['display_name:too_short']],
      [{ ...OK, display_name: EMOJI }, ['display_name:too_short']],
      [{ ...OK, display_name: repeat(81) }, ['display_name:too_long']],
      [{ ...OK, display_name: EMOJI.repeat(81) }, ['display_name:too_long']],
      [{ ...OK, kind: null }, ['kind:required']],
      [{ ...OK, kind: undefined }, ['kind:required']],
      [{ ...OK, kind: 'company' }, ['kind:out_of_range']],
      [{ ...OK, kind: 'Nonprofit' }, ['kind:out_of_range']],
      [{ ...OK, kind: '' }, ['kind:out_of_range']],
      [{ ...OK, organization_url: 'http://lab.example.org' }, ['organization_url:not_https']],
      [{ ...OK, organization_url: 'https://' }, ['organization_url:not_https']],
      [{ ...OK, organization_url: 'https://lab example.org' }, ['organization_url:not_https']],
      [{ ...OK, organization_url: '\thttps://lab.example.org' }, ['organization_url:not_https']],
      [{ ...OK, organization_url: 5 }, ['organization_url:not_https']],
      [{ ...OK, organization_url: `https://${repeat(293)}` }, ['organization_url:too_long']],
      [{ ...OK, organization_url: `http://${repeat(300)}` }, ['organization_url:not_https', 'organization_url:too_long']],
      [{ ...OK, description: repeat(1001) }, ['description:too_long']],
      [{ ...OK, description: 7 }, ['description:out_of_range']],
      [
        { display_name: 'a', kind: 'x', organization_url: 'ftp://x', description: repeat(1001) },
        ['display_name:too_short', 'kind:out_of_range', 'organization_url:not_https', 'description:too_long'],
      ],
      [null, ['display_name:required', 'kind:required']],
      [undefined, ['display_name:required', 'kind:required']],
      ['Harbor', ['display_name:required', 'kind:required']],
      [[OK], ['display_name:required', 'kind:required']],
    ];
    for (const [p, codes] of cases) expect(codesOf(p), JSON.stringify(p)).toEqual(codes);
  });

  it('does not change its input', () => {
    const p = deepFreeze({ display_name: ' a ', kind: 'x', organization_url: 'http://x', description: repeat(1001) });
    const before = JSON.stringify(p);
    publisherProfileProblems(bad(p));
    expect(JSON.stringify(p)).toBe(before);
  });
});
