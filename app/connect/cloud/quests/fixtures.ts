/**
 * 测试用的任务和举报（全部虚构，只给 ./ 和 ../sharing 的测试用；页面不要 import 本文件）。
 * 发布者的账号 id 与 ../fixtures 的 ME 不同（ME 是正在看页面的学生）；OTHER_PUBLISHER 用来检查它不会出现在页面上。
 */
import type { OwnReportRow, PublishedQuestRow } from '@/lib/connect/cloud/client';

export const OTHER_PUBLISHER = '00000000-0000-4000-8000-0000000000b2';

export function questRow(over: Partial<PublishedQuestRow> = {}): PublishedQuestRow {
  return {
    id: '00000000-0000-4000-8000-00000000c001',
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
    deadline: '2027-05-01',
    source_url: 'https://example.org/water-survey',
    published_at: '2026-12-01T10:00:00.123456+00:00',
    publisher_id: OTHER_PUBLISHER,
    publisher_name: 'Riverside Ecology Lab',
    publisher_kind: 'research_group',
    ...over,
  };
}

/** n 个不同 id 的任务（「Show more」用）。 */
export const manyQuests = (n: number): PublishedQuestRow[] =>
  Array.from({ length: n }, (_, i) =>
    questRow({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, title: `Quest number ${i + 1}` }),
  );

export function ownReport(over: Partial<OwnReportRow> = {}): OwnReportRow {
  return {
    id: '00000000-0000-4000-8000-00000000d001',
    target_kind: 'quest',
    reason: 'asks_for_payment',
    status: 'open',
    created_at: '2026-12-05T08:30:00+00:00',
    ...over,
  };
}
