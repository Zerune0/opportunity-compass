/**
 * ./client 的单元测试，用 lib/connect/cloud/client-fixtures 的记录调用的假 Supabase：每个函数调哪个数据库函数、传什么参数；
 * 本机能判断的问题不发请求；数据库的代码原样交回、不认识的错误和网络错误是 'error'；读回来的数据形状不对是 'bad_response'。
 * 全部是虚构数据。经由真正的迁移走一遍在 ./evidence-review.db.test.ts。
 */
import { describe, expect, it } from 'vitest';
import { fakeSupabase, type Answer, type QueryCall } from '@/lib/connect/cloud/client-fixtures';
import {
  decideRequest,
  fetchEvidenceLog,
  fetchLimits,
  fetchMyRequests,
  fetchQueue,
  submitRequest,
  withdrawAllRequests,
  withdrawRequest,
} from './client';
import { GOOD_SNAPSHOT } from './test-fixtures';

const ID = '00000000-0000-4000-8000-000000000001';
const ID2 = '00000000-0000-4000-8000-000000000002';
const FP = 'c'.repeat(64);
const T = '2026-12-08T10:00:00.123456+00:00';

const ok = (data: unknown): Answer => ({ data, error: null });
const err = (message: string): Answer => ({ data: null, error: { message } });

function fake(answer: Answer | ((c: QueryCall) => Answer)) {
  return fakeSupabase((c) => (typeof answer === 'function' ? answer(c) : answer));
}

describe('submitRequest', () => {
  it('calls evidence_review_submit with the evidence id and the snapshot as is', async () => {
    const f = fake(ok({ id: ID, fingerprint: FP, status: 'pending', submitted_at: T }));
    expect(await submitRequest(f.sb, 'ev-1', GOOD_SNAPSHOT)).toEqual({ ok: true, value: { id: ID, fingerprint: FP, status: 'pending', submitted_at: T } });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]).toMatchObject({ kind: 'rpc', target: 'evidence_review_submit', args: { p_evidence_id: 'ev-1', p_snapshot: GOOD_SNAPSHOT } });
  });

  it('an existing reviewed request comes back as reviewed', async () => {
    const f = fake(ok({ id: ID, fingerprint: FP, status: 'reviewed', submitted_at: T }));
    expect(await submitRequest(f.sb, 'ev-1', GOOD_SNAPSHOT)).toMatchObject({ ok: true, value: { status: 'reviewed' } });
  });

  it('does not send what the database would refuse', async () => {
    const f = fake(ok(null));
    expect(await submitRequest(f.sb, '', GOOD_SNAPSHOT)).toEqual({ ok: false, code: 'invalid_input' });
    expect(await submitRequest(f.sb, 'ev', { ...GOOD_SNAPSHOT, url: 'http://x.example.org' })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await submitRequest(f.sb, 'ev', { ...GOOD_SNAPSHOT, title: 'jane@example.org' })).toEqual({ ok: false, code: 'contact_in_title' });
    expect(await submitRequest(f.sb, 'ev', { ...GOOD_SNAPSHOT, description: 'call 555 123 4567' })).toEqual({ ok: false, code: 'contact_in_description' });
    expect(f.calls).toHaveLength(0);
  });

  it('passes database codes through; unknown errors and thrown errors are "error"', async () => {
    for (const code of ['adults_only', 'already_pending', 'limit_reached', 'not_signed_in', 'no_account']) {
      expect(await submitRequest(fake(err(`evidence_review:${code}`)).sb, 'ev', GOOD_SNAPSHOT)).toEqual({ ok: false, code });
    }
    expect(await submitRequest(fake(err('connect:daily_limit')).sb, 'ev', GOOD_SNAPSHOT)).toEqual({ ok: false, code: 'error' });
    expect(await submitRequest(fakeSupabase(undefined, { throws: true }).sb, 'ev', GOOD_SNAPSHOT)).toEqual({ ok: false, code: 'error' });
  });

  it('a malformed answer is bad_response', async () => {
    for (const data of [null, 'x', { id: 'nope', fingerprint: FP, status: 'pending', submitted_at: T }, { id: ID, fingerprint: 'F'.repeat(64), status: 'pending', submitted_at: T }, { id: ID, fingerprint: FP, status: 'withdrawn', submitted_at: T }, { id: ID, fingerprint: FP, status: 'pending', submitted_at: 'today' }]) {
      expect(await submitRequest(fake(ok(data)).sb, 'ev', GOOD_SNAPSHOT), JSON.stringify(data)).toEqual({ ok: false, code: 'bad_response' });
    }
  });
});

describe('withdrawRequest / withdrawAllRequests', () => {
  it('withdraw one: uuid only, void answer', async () => {
    const f = fake(ok(null));
    expect(await withdrawRequest(f.sb, ID)).toEqual({ ok: true, value: null });
    expect(f.calls[0]).toMatchObject({ target: 'evidence_review_withdraw', args: { p_request: ID } });
    expect(await withdrawRequest(f.sb, 'not-a-uuid')).toEqual({ ok: false, code: 'not_found' });
    expect(f.calls).toHaveLength(1);
    expect(await withdrawRequest(fake(err('evidence_review:bad_transition')).sb, ID)).toEqual({ ok: false, code: 'bad_transition' });
  });

  it('withdraw all: a non-negative count', async () => {
    const f = fake(ok(3));
    expect(await withdrawAllRequests(f.sb)).toEqual({ ok: true, value: 3 });
    expect(f.calls[0]).toMatchObject({ target: 'evidence_review_withdraw_all', args: {} });
    expect(await withdrawAllRequests(fake(ok(-1)).sb)).toEqual({ ok: false, code: 'bad_response' });
    expect(await withdrawAllRequests(fake(ok('3')).sb)).toEqual({ ok: false, code: 'bad_response' });
  });
});

describe('fetchMyRequests', () => {
  const pending = { id: ID, evidence_id: 'ev-1', fingerprint: FP, status: 'pending', not_confirmed_reason: null, submitted_at: T, decided_at: null };
  const nc = { ...pending, id: ID2, status: 'not_confirmed', not_confirmed_reason: 'link_unavailable', decided_at: T };

  it('returns the rows as they are', async () => {
    const f = fake(ok([pending, nc]));
    expect(await fetchMyRequests(f.sb)).toEqual({ ok: true, value: [pending, nc] });
    expect(f.calls[0]).toMatchObject({ target: 'evidence_review_my_requests', args: {} });
    expect(await fetchMyRequests(fake(ok(null)).sb)).toEqual({ ok: true, value: [] });
  });

  it('any malformed row is bad_response', async () => {
    for (const bad of [
      { ...pending, status: 'approved' },
      { ...pending, not_confirmed_reason: 'link_unavailable' },
      { ...nc, not_confirmed_reason: null },
      { ...nc, decided_at: null },
      { ...pending, decided_at: T },
      { ...pending, fingerprint: 'x' },
      { ...pending, evidence_id: '' },
      { ...pending, submitted_at: '2026-12-08' },
    ]) {
      expect(await fetchMyRequests(fake(ok([pending, bad])).sb), JSON.stringify(bad)).toEqual({ ok: false, code: 'bad_response' });
    }
  });
});

describe('fetchLimits', () => {
  it('reads each limit by key', async () => {
    const f = fake(ok(5));
    expect(await fetchLimits(f.sb)).toEqual({ ok: true, value: { requests_per_day: 5 } });
    expect(f.calls.map((c) => c.args)).toEqual([{ p_key: 'requests_per_day' }]);
    expect(await fetchLimits(fake(ok(0)).sb)).toEqual({ ok: false, code: 'bad_response' });
  });
});

describe('fetchQueue', () => {
  it('returns the snapshots; a malformed snapshot is bad_response', async () => {
    const row = { id: ID, snapshot: GOOD_SNAPSHOT, submitted_at: T };
    const f = fake(ok([row]));
    expect(await fetchQueue(f.sb)).toEqual({ ok: true, value: [row] });
    expect(f.calls[0]).toMatchObject({ target: 'evidence_review_queue', args: {} });
    for (const bad of [{ ...row, snapshot: null }, { ...row, snapshot: { ...GOOD_SNAPSHOT, account_id: ID } }, { ...row, id: 'x' }, { ...row, submitted_at: null }]) {
      expect(await fetchQueue(fake(ok([bad])).sb), JSON.stringify(bad)).toEqual({ ok: false, code: 'bad_response' });
    }
    expect(await fetchQueue(fake(err('evidence_review:not_reviewer')).sb)).toEqual({ ok: false, code: 'not_reviewer' });
  });
});

describe('decideRequest', () => {
  const input = { requestId: ID, decision: 'not_confirmed' as const, reason: 'content_mismatch' as const, note: 'Different page.', seenSubmittedAt: T };

  it('sends the seen submitted_at exactly as read', async () => {
    const f = fake(ok(null));
    expect(await decideRequest(f.sb, input)).toEqual({ ok: true, value: null });
    expect(f.calls[0]).toMatchObject({
      target: 'evidence_review_decide',
      args: { p_request: ID, p_decision: 'not_confirmed', p_reason: 'content_mismatch', p_note: 'Different page.', p_seen_submitted_at: T },
    });
  });

  it('does not send what the database would refuse', async () => {
    const f = fake(ok(null));
    expect(await decideRequest(f.sb, { ...input, requestId: 'x' })).toEqual({ ok: false, code: 'not_found' });
    expect(await decideRequest(f.sb, { ...input, seenSubmittedAt: 'yesterday' })).toEqual({ ok: false, code: 'stale' });
    expect(await decideRequest(f.sb, { ...input, decision: 'approve' as never })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await decideRequest(f.sb, { ...input, decision: 'reviewed' })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await decideRequest(f.sb, { ...input, reason: null })).toEqual({ ok: false, code: 'reason_required' });
    expect(await decideRequest(f.sb, { ...input, note: 'x'.repeat(1001) })).toEqual({ ok: false, code: 'invalid_input' });
    expect(await decideRequest(f.sb, null as never)).toEqual({ ok: false, code: 'invalid_input' });
    expect(f.calls).toHaveLength(0);
  });

  it('passes database codes through', async () => {
    for (const code of ['own_record', 'stale', 'bad_transition', 'not_found', 'not_reviewer']) {
      expect(await decideRequest(fake(err(`evidence_review:${code}`)).sb, input)).toEqual({ ok: false, code });
    }
  });
});

describe('fetchEvidenceLog', () => {
  it('validates each row', async () => {
    const row = { id: 7, request_id: ID, decision: 'reviewed', reason: null, note: null, reviewer_id: ID2, created_at: T };
    const f = fake(ok([row]));
    expect(await fetchEvidenceLog(f.sb)).toEqual({ ok: true, value: [row] });
    expect(f.calls[0]).toMatchObject({ target: 'evidence_review_log', args: {} });
    for (const bad of [{ ...row, decision: 'pending' }, { ...row, reason: 'link_unavailable' }, { ...row, id: 0 }, { ...row, reviewer_id: 'x' }, { ...row, note: 3 }]) {
      expect(await fetchEvidenceLog(fake(ok([bad])).sb), JSON.stringify(bad)).toEqual({ ok: false, code: 'bad_response' });
    }
    const nc = { ...row, decision: 'not_confirmed', reason: 'content_unavailable', note: 'Login wall.', reviewer_id: null };
    expect(await fetchEvidenceLog(fake(ok([nc])).sb)).toEqual({ ok: true, value: [nc] });
  });
});
