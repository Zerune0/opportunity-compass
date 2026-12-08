/**
 * 测试用的审核数据（全部虚构，只给 ./ 的测试用；页面不要 import 本文件）。
 * 每个账号 id、share_handle 都不同，测试检查它们都不会出现在页面上（只有任务 id、举报 id、审核记录 id 和行的号会出现在
 * DOM 的 id 里）。
 * 看页面的审核人是 ../fixtures 的 ME（REVIEWER）。
 */
import type {
  LockedHandle,
  PublisherRow,
  ReportSnapshotValue,
  ReviewLogRow,
  ReviewQuestRow,
  ReviewReportRow,
  TalentCardRow,
} from '@/lib/connect/cloud/client';
import { publisherRow } from '../fixtures';
import {
  cardKeys,
  LOADING,
  LOOKUP_START,
  NO_ROW_KEYS,
  publisherKeys,
  SHOWN_START,
  type Loadable,
  type PublisherLists,
  type ReviewActions,
  type ReviewData,
  type RowKeys,
} from './present';

export const PUB_A = '00000000-0000-4000-8000-0000000000b1';
export const PUB_B = '00000000-0000-4000-8000-0000000000b2';
export const PUB_C = '00000000-0000-4000-8000-0000000000b3';
export const REPORTER_1 = '00000000-0000-4000-8000-0000000000e1';
export const REPORTER_2 = '00000000-0000-4000-8000-0000000000e2';
export const OTHER_REVIEWER = '00000000-0000-4000-8000-0000000000f1';
export const HANDLE_1 = '00000000-0000-4000-8000-0000000000c1';
export const HANDLE_2 = '00000000-0000-4000-8000-0000000000c2';
export const QUEST_1 = '00000000-0000-4000-8000-00000000a001';
export const QUEST_2 = '00000000-0000-4000-8000-00000000a002';
export const REPORT_1 = '00000000-0000-4000-8000-00000000d001';
export const REPORT_2 = '00000000-0000-4000-8000-00000000d002';
export const REPORT_3 = '00000000-0000-4000-8000-00000000d003';
export const REPORT_4 = '00000000-0000-4000-8000-00000000d004';

/** 页面上绝不能出现的值（账号 id、share_handle）。 */
export const SECRET_IDS = [PUB_A, PUB_B, PUB_C, REPORTER_1, REPORTER_2, OTHER_REVIEWER, HANDLE_1, HANDLE_2] as const;

/** 等待核实的发布者。 */
export const waitingPublisher = (over: Partial<PublisherRow> = {}): PublisherRow =>
  publisherRow({
    account_id: PUB_A,
    display_name: 'Riverside Robotics Club',
    organization_url: 'https://example.org/robotics',
    updated_at: '2026-12-01T10:00:00.123456+00:00',
    ...over,
  });

export const verifiedPublisher = (over: Partial<PublisherRow> = {}): PublisherRow =>
  publisherRow({
    account_id: PUB_B,
    display_name: 'Harbor Ecology Lab',
    kind: 'research_group',
    organization_url: 'https://example.org/harbor',
    description: 'A university research group.',
    status: 'verified',
    verified_at: '2026-11-20T09:15:00.5+00:00',
    updated_at: '2026-11-20T09:15:00.5+00:00',
    ...over,
  });

export const suspendedPublisher = (over: Partial<PublisherRow> = {}): PublisherRow =>
  publisherRow({
    account_id: PUB_C,
    display_name: 'Quick Cash Tutors',
    kind: 'individual',
    organization_url: null,
    description: null,
    status: 'suspended',
    suspended_at: '2026-11-25T12:00:00+00:00',
    updated_at: '2026-11-25T12:00:00+00:00',
    ...over,
  });

export function reviewQuest(over: Partial<ReviewQuestRow> = {}): ReviewQuestRow {
  return {
    id: QUEST_1,
    publisher_id: PUB_B,
    status: 'in_review',
    title: 'Summer water-quality survey',
    goal: 'Help a lab sample river water every Saturday.',
    category: 'research',
    eligibility: 'High school students who can travel to the river.',
    format: 'in_person',
    location: 'Riverside Park',
    schedule: 'Saturdays, 9:00 to 12:00',
    start_date: '2027-06-01',
    end_date: '2027-08-15',
    hours_per_week: 3,
    compensation: 'A certificate and a reference letter.',
    pay_usd: null,
    no_fee: true,
    no_upfront_payment: true,
    deadline: '2027-05-01',
    source_url: 'https://example.org/water-survey',
    created_at: '2026-11-30T08:00:00+00:00',
    updated_at: '2026-12-02T08:00:00.654321+00:00',
    submitted_at: '2026-12-02T08:00:00.654321+00:00',
    first_submitted_at: '2026-12-02T08:00:00.654321+00:00',
    reviewed_at: null,
    published_at: null,
    review_reason: null,
    publisher: { display_name: 'Harbor Ecology Lab', kind: 'research_group', status: 'verified' },
    ...over,
  };
}

export const postedQuest = (over: Partial<ReviewQuestRow> = {}): ReviewQuestRow =>
  reviewQuest({
    id: QUEST_2,
    status: 'published',
    title: 'Weekend coding mentor',
    reviewed_at: '2026-12-03T10:00:00+00:00',
    published_at: '2026-12-03T10:00:00+00:00',
    ...over,
  });

export function report(over: Partial<ReviewReportRow> = {}): ReviewReportRow {
  return {
    id: REPORT_1,
    reporter_id: REPORTER_1,
    target_kind: 'quest',
    target_id: QUEST_2,
    publisher_id: PUB_B,
    quest_id: QUEST_2,
    share_handle: null,
    reason: 'asks_for_payment',
    details: 'They asked for a deposit by message.',
    status: 'open',
    created_at: '2026-12-05T08:30:00+00:00',
    handled_at: null,
    ...over,
  };
}

export const publisherReport = (over: Partial<ReviewReportRow> = {}): ReviewReportRow =>
  report({ id: REPORT_2, reporter_id: REPORTER_2, target_kind: 'publisher', target_id: PUB_B, quest_id: null, reason: 'impersonation', details: null, ...over });

export const cardReport = (over: Partial<ReviewReportRow> = {}): ReviewReportRow =>
  report({
    id: REPORT_3,
    reporter_id: PUB_B,
    target_kind: 'talent_card',
    target_id: HANDLE_1,
    publisher_id: null,
    quest_id: null,
    share_handle: HANDLE_1,
    reason: 'inappropriate',
    details: null,
    ...over,
  });

export const invitationReport = (over: Partial<ReviewReportRow> = {}): ReviewReportRow =>
  report({
    id: REPORT_4,
    reporter_id: REPORTER_1,
    target_kind: 'invitation',
    target_id: '00000000-0000-4000-8000-00000000e999',
    quest_id: QUEST_2,
    reason: 'asks_for_contact',
    details: null,
    ...over,
  });

export const publisherSnapshot: ReportSnapshotValue = {
  shape: 'publisher',
  snapshot: { display_name: 'Harbor Ecology Lab (old name)', kind: 'research_group', organization_url: 'https://example.org/old', description: 'Old text.' },
};

export const hiddenPublisherSnapshot: ReportSnapshotValue = {
  shape: 'publisher',
  snapshot: { display_name: null, kind: null, organization_url: null, description: null },
};

export const questSnapshot: ReportSnapshotValue = {
  shape: 'quest',
  snapshot: {
    title: 'Weekend coding mentor (as reported)',
    goal: 'Pay a deposit to join.',
    category: 'research',
    eligibility: null,
    format: 'online',
    location: null,
    schedule: null,
    start_date: null,
    end_date: null,
    hours_per_week: null,
    compensation: null,
    pay_usd: null,
    deadline: '2027-01-15',
    source_url: 'https://example.org/old-link',
    publisher_display_name: 'Harbor Ecology Lab',
  },
};

export const hiddenQuestSnapshot: ReportSnapshotValue = {
  shape: 'quest',
  snapshot: {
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
    deadline: null,
    source_url: null,
    publisher_display_name: null,
  },
};

export const cardSnapshot: ReportSnapshotValue = {
  shape: 'talent_card',
  snapshot: {
    skills: [{ name: 'python', level: 'intermediate' }],
    interests: ['robotics'],
    evidence: [{ kind: 'project', status: 'self_reported', skills: ['python'] }],
    collaboration_note: 'Weekends only, as reported.',
  },
};

export const talentCard = (over: Partial<TalentCardRow> = {}): TalentCardRow => ({
  share_handle: HANDLE_1,
  skills: [{ name: 'python', level: 'advanced' }],
  interests: null,
  evidence: null,
  collaboration_note: 'Weekends only, now.',
  updated_on: '2026-12-04',
  ...over,
});

export const lockedHandle = (over: Partial<LockedHandle> = {}): LockedHandle => ({ shareHandle: HANDLE_2, lockedAt: '2026-12-04T15:20:00+00:00', ...over });

export function logRow(over: Partial<ReviewLogRow> = {}): ReviewLogRow {
  return {
    id: 1,
    reviewer_id: OTHER_REVIEWER,
    action: 'approve_quest',
    target_kind: 'quest',
    target_id: QUEST_2,
    note: null,
    created_at: '2026-12-03T10:00:00+00:00',
    ...over,
  };
}

/** n 个不同 id 的发布者（「Show more」用）。 */
export const manyPublishers = (n: number, over: Partial<PublisherRow> = {}): PublisherRow[] =>
  Array.from({ length: n }, (_, i) =>
    waitingPublisher({ account_id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, display_name: `Publisher number ${i + 1}`, ...over }),
  );

/** 容器读到这些列表时给的号（发布者先、锁定的卡片后，同容器第一次读到时的顺序无关紧要：测试只看同一份 keys）。 */
export function keysOf(publishers: Loadable<PublisherLists>, locked: Loadable<readonly LockedHandle[]>, from: RowKeys = NO_ROW_KEYS): RowKeys {
  let keys = from;
  if (publishers.kind === 'ready') keys = publisherKeys(keys, publishers.value);
  if (locked.kind === 'ready') keys = cardKeys(keys, locked.value);
  return keys;
}

/** 全部读到了、什么都没打开的页面数据（keys 没给时按读到的列表给号）。 */
export function readyData(over: Partial<ReviewData> = {}): ReviewData {
  const data: ReviewData = {
    today: '2026-12-07',
    publishers: { kind: 'ready', value: { unverified: [waitingPublisher()], verified: [verifiedPublisher()], suspended: [suspendedPublisher()] } },
    quests: { kind: 'ready', value: { inReview: [reviewQuest()], published: [postedQuest()] } },
    reports: { kind: 'ready', value: [report()] },
    locked: { kind: 'ready', value: [lockedHandle()] },
    log: { kind: 'ready', value: [logRow()] },
    keys: NO_ROW_KEYS,
    evidence: null,
    lookup: LOOKUP_START,
    shown: SHOWN_START,
    decision: null,
    notice: null,
    busy: false,
    focus: null,
    ...over,
  };
  return over.keys === undefined ? { ...data, keys: keysOf(data.publishers, data.locked) } : data;
}

/** 还在读的页面数据。 */
export const loadingData = (): ReviewData =>
  readyData({ today: null, publishers: LOADING, quests: LOADING, reports: LOADING, locked: LOADING, log: LOADING });

/** 什么都不做的操作（渲染测试用）。 */
export const NO_ACTIONS: ReviewActions = {
  reload: () => {},
  showMore: () => {},
  lookupStatus: () => {},
  lookupQuery: () => {},
  openEvidence: () => {},
  closeEvidence: () => {},
  ask: () => {},
  reason: () => {},
  note: () => {},
  cancel: () => {},
  decide: () => {},
};
