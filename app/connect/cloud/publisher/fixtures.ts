/**
 * 测试用的数据（全部虚构，只给 app/connect/cloud/publisher 和 ../talent 的测试用；页面不要 import 本文件）。
 */
import type { OwnReportRow, QuestRow, SentInvitationRow, TalentCardRow } from '@/lib/connect/cloud/client';
import { ME } from '../fixtures';

export const TODAY = '2026-12-07';

let n = 0;
/** 一个 uuid 形状的 id（每次不同）。 */
export function uuid(prefix = 'b'): string {
  n += 1;
  return `00000000-0000-4000-8000-${prefix}${String(n).padStart(11, '0')}`;
}

/** 一个内容完整、可以送审的草稿。 */
export function questRow(over: Partial<QuestRow> = {}): QuestRow {
  return {
    id: uuid('c'),
    publisher_id: ME,
    status: 'draft',
    title: 'Build an air-quality sensor',
    goal: 'Build and test a small air-quality sensor with the club.',
    category: 'project',
    eligibility: 'Students in grades 9 to 12 who live near Riverside.',
    format: 'online',
    location: null,
    schedule: 'Saturdays from 10:00 to 12:00, January to March.',
    start_date: '2027-01-09',
    end_date: '2027-03-27',
    hours_per_week: 2,
    compensation: 'A certificate and a reference letter.',
    pay_usd: 0,
    no_fee: true,
    no_upfront_payment: true,
    deadline: '2027-01-05',
    source_url: 'https://example.org/robotics/sensor',
    created_at: '2026-12-01T10:00:00+00:00',
    updated_at: '2026-12-01T10:00:00+00:00',
    submitted_at: null,
    first_submitted_at: null,
    reviewed_at: null,
    published_at: null,
    review_reason: null,
    ...over,
  };
}

/** 一张学生分享的卡片。 */
export function cardRow(over: Partial<TalentCardRow> = {}): TalentCardRow {
  return {
    share_handle: uuid('d'),
    skills: [{ name: 'python', level: 'intermediate' }],
    interests: ['robotics', 'data_science'],
    evidence: [{ kind: 'project', status: 'self_reported', skills: ['python', 'electronics'] }],
    collaboration_note: 'I can help on weekends.',
    updated_on: '2026-12-02',
    ...over,
  };
}

/** 发出的一条邀请。 */
export function sentRow(over: Partial<SentInvitationRow> = {}): SentInvitationRow {
  return {
    id: uuid('e'),
    share_handle: uuid('d'),
    quest_id: uuid('c'),
    status: 'pending',
    sent_at: '2026-12-03T09:00:00+00:00',
    responded_at: null,
    ...over,
  };
}

/** 自己的一条举报。 */
export function reportRow(over: Partial<OwnReportRow> = {}): OwnReportRow {
  return {
    id: uuid('f'),
    target_kind: 'talent_card',
    reason: 'asks_for_contact',
    status: 'open',
    created_at: '2026-12-04T09:00:00+00:00',
    ...over,
  };
}
