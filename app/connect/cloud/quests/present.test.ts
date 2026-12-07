/**
 * ./present 的纯函数：分页、焦点、通知、日期、任务卡片上的几句、举报表单的检查（rules 的 fileReportRefusal 在前，
 * 数据库再查一次）、「你的举报」只有 Open / Closed（决定 5）。
 */
import { describe, expect, it } from 'vitest';
import { CONNECT_LIMITS, REPORT_REASONS } from '@/lib/connect/cloud/rules';
import { formatCloudMessage, sayLine } from '../text';
import { ownReport, questRow } from './fixtures';
import {
  countLine,
  datesLine,
  dateOf,
  detailsToSend,
  doneNotice,
  focusOn,
  hoursLine,
  linkAddressLine,
  loaded,
  noticeId,
  openReportForm,
  ownReportViews,
  PAGE_SIZE,
  paged,
  payLine,
  problemNotice,
  questAnchor,
  REPORT_HEADING_KEYS,
  REPORT_REASON_LIST,
  reportButtonId,
  reportedTodayOf,
  reportFormId,
  reportLimitLine,
  reportProblem,
  sameTarget,
  showMore,
  talkKey,
  type ReportTarget,
} from './present';

const say = (line: Parameters<typeof sayLine>[1]) => sayLine(formatCloudMessage, line);
const QUEST_TARGET: ReportTarget = { kind: 'quest', id: '00000000-0000-4000-8000-00000000c001', anchor: questAnchor('q1'), own: false };

describe('paging, focus, notices, dates', () => {
  it('20 at a time', () => {
    const all = Array.from({ length: 45 }, (_, i) => i);
    expect(PAGE_SIZE).toBe(20);
    expect(paged(all, PAGE_SIZE)).toEqual({ items: all.slice(0, 20), total: 45, more: true });
    expect(paged(all, showMore(PAGE_SIZE))).toMatchObject({ total: 45, more: true });
    expect(paged(all, showMore(showMore(PAGE_SIZE))).items).toHaveLength(45);
    expect(paged(all, 0).items).toHaveLength(20);
    expect(paged(all, Number.NaN).items).toHaveLength(20);
    expect(say(countLine('connect.cloud.quests.count', 20, 45))).toBe('Showing 20 of 45 quests.');
  });

  it('focus requests count up so the same id can be focused again', () => {
    const a = focusOn('x', null);
    expect(a).toEqual({ id: 'x', n: 1 });
    expect(focusOn('x', a)).toEqual({ id: 'x', n: 2 });
  });

  it('notices', () => {
    expect(doneNotice('quest-1', 'connect.cloud.quests.report.sent')).toEqual({
      anchor: 'quest-1',
      tone: 'done',
      line: { key: 'connect.cloud.quests.report.sent', values: {} },
    });
    expect(problemNotice('quest-1', 'error').line.key).toBe('connect.cloud.error.error_write');
    expect(problemNotice('quest-1', 'daily_limit').line.key).toBe('connect.cloud.error.daily_limit');
    expect(noticeId('quest-1')).toBe('quest-1-notice');
  });

  it('dates are shown as YYYY-MM-DD without reading the clock', () => {
    expect(dateOf('2026-12-05T23:59:59.999999+00:00')).toBe('2026-12-05');
    expect(dateOf('2026-12-05 10:00:00+00')).toBe('2026-12-05');
    expect(dateOf('soon')).toBe('soon');
  });

  it('loaded', () => {
    expect(loaded({ ok: true, value: [1] })).toEqual({ kind: 'ready', value: [1] });
    expect(loaded({ ok: false, code: 'bad_response' })).toEqual({ kind: 'error', code: 'bad_response' });
  });
});

describe('quest card lines', () => {
  it('dates, hours, pay', () => {
    expect(say(datesLine(questRow()))).toBe('2027-06-01 to 2027-08-15');
    expect(say(datesLine(questRow({ end_date: null })))).toBe('From 2027-06-01');
    expect(say(datesLine(questRow({ start_date: null })))).toBe('Until 2027-08-15');
    expect(say(datesLine(questRow({ start_date: null, end_date: null })))).toBe('Not given');
    expect(hoursLine(questRow({ hours_per_week: null }))).toBeNull();
    expect(say(hoursLine(questRow())!)).toBe('About 3 hours a week');
    expect(payLine(questRow())).toBeNull();
    expect(say(payLine(questRow({ pay_usd: 250 }))!)).toBe('250 US dollars');
  });

  it('the link address is isolated (the publisher wrote it)', () => {
    expect(linkAddressLine('https://example.org/x').values.url).toBe('⁨https://example.org/x⁩');
  });

  it('13–17 talk with a parent, guardian or teacher; adults with someone they trust', () => {
    expect(formatCloudMessage(talkKey(false))).toMatch(/parent, guardian or teacher/);
    expect(formatCloudMessage(talkKey(true))).toMatch(/someone you trust/);
  });
});

describe('the report form', () => {
  it('ids are built from the card anchor and the kind (never an account id)', () => {
    expect(reportFormId(QUEST_TARGET)).toBe('quest-q1-report-quest');
    expect(reportButtonId(QUEST_TARGET)).toBe('quest-q1-report-quest-open');
    const publisher: ReportTarget = { ...QUEST_TARGET, kind: 'publisher', id: 'acct' };
    expect(reportFormId(publisher)).not.toContain('acct');
    expect(sameTarget(QUEST_TARGET, publisher)).toBe(false);
    expect(sameTarget(null, publisher)).toBe(false);
    expect(REPORT_HEADING_KEYS.invitation).toBe('connect.cloud.sharing.inbox.report_invitation');
    expect(REPORT_REASON_LIST).toEqual(REPORT_REASONS);
  });

  it('checks before sending: reason, length, own record, daily limit', () => {
    const form = openReportForm(QUEST_TARGET);
    expect(reportProblem(form, 0)).toEqual({ key: 'connect.cloud.quests.report.choose_reason', values: {} });
    const chosen = { ...form, reason: 'spam' as const };
    expect(reportProblem(chosen, 0)).toBeNull();
    expect(reportProblem(chosen, null)).toBeNull();
    expect(reportProblem({ ...chosen, details: 'x'.repeat(1001) }, 0)).toEqual({
      key: 'connect.cloud.quests.report.details_too_long',
      values: { max: 1000 },
    });
    // Spaces around are not counted (the database trims them).
    expect(reportProblem({ ...chosen, details: ` ${'x'.repeat(1000)} ` }, 0)).toBeNull();
    expect(reportProblem({ ...chosen, target: { ...QUEST_TARGET, own: true } }, 0)?.key).toBe('connect.cloud.error.own_record');
    expect(reportProblem({ ...chosen, target: { ...QUEST_TARGET, kind: 'invitation', own: true } }, 0)).toBeNull();
    expect(reportProblem(chosen, CONNECT_LIMITS.reports_per_day)?.key).toBe('connect.cloud.error.daily_limit');
    expect(reportProblem(chosen, CONNECT_LIMITS.reports_per_day - 1)).toBeNull();
  });

  it('details: blank is sent as null, anything else as written', () => {
    expect(detailsToSend('   ')).toBeNull();
    expect(detailsToSend(' asks for a fee ')).toBe(' asks for a fee ');
  });

  it('the daily limit sentence', () => {
    expect(say(reportLimitLine(3))).toBe('You can send up to 10 reports a day. You have sent 3 today.');
    expect(say(reportLimitLine(null))).toBe('You can send up to 10 reports a day.');
    expect(reportedTodayOf({ ok: true, value: { reports: 4 } })).toBe(4);
    expect(reportedTodayOf({ ok: true, value: { reports: -1 } })).toBeNull();
    expect(reportedTodayOf({ ok: false })).toBeNull();
  });
});

describe('your reports: Open or Closed only (decision 5)', () => {
  it('kind, reason, date and Open / Closed; no target id, decision or reviewer reason', () => {
    const views = ownReportViews([ownReport(), ownReport({ id: 'r2', status: 'closed', target_kind: 'invitation', reason: 'other' })]);
    expect(views).toEqual([
      {
        id: '00000000-0000-4000-8000-00000000d001',
        kind: 'connect.cloud.quests.reports.kind.quest',
        reason: 'connect.cloud.quests.report.reason.asks_for_payment',
        sentOn: '2026-12-05',
        status: 'connect.cloud.quests.reports.status.open',
      },
      {
        id: 'r2',
        kind: 'connect.cloud.quests.reports.kind.invitation',
        reason: 'connect.cloud.quests.report.reason.other',
        sentOn: '2026-12-05',
        status: 'connect.cloud.quests.reports.status.closed',
      },
    ]);
    expect(formatCloudMessage('connect.cloud.quests.reports.status.open')).toBe('Open');
    expect(formatCloudMessage('connect.cloud.quests.reports.status.closed')).toBe('Closed');
  });
});
