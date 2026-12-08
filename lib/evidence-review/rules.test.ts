/**
 * ./rules 的单元测试：码位排序、快照与它的问题、谁能提交、提交 / 撤回 / 决定的拒绝顺序、学生端显示什么（reviewStateOf）。
 * 与数据库的对照在 ./evidence-review.db.test.ts（同样的输入，数据库给同样的代码）。全部是虚构数据。
 */
import { describe, expect, it } from 'vitest';
import type { EvidenceItem } from '@/lib/types';
import { EVIDENCE_KINDS } from '@/lib/validation';
import {
  EVIDENCE_REVIEW_ERROR_CODES,
  EVIDENCE_REVIEW_KINDS,
  EVIDENCE_REVIEWER_LABEL,
  canRequestReview,
  canonicalSkills,
  compareCodePoints,
  decideRefusal,
  evidenceIdProblem,
  evidenceReviewErrorCode,
  isBlankText,
  isStorableText,
  pendingRequestIdFor,
  reviewStateOf,
  snapshotOf,
  snapshotProblems,
  snapshotShapeProblems,
  submitRefusal,
  timestampMicros,
  urlProblem,
  withdrawRefusal,
  type DecideFacts,
  type MyRequest,
  type SubmitFacts,
} from './rules';
import { GOOD_ITEM, GOOD_SNAPSHOT, ORDER_SENSITIVE_SKILLS, ORDER_SENSITIVE_SORTED } from './test-fixtures';

const FP = 'a'.repeat(64);
const FP2 = 'b'.repeat(64);
const ID1 = '00000000-0000-4000-8000-000000000001';
const ID2 = '00000000-0000-4000-8000-000000000002';
const ID3 = '00000000-0000-4000-8000-000000000003';

describe('compareCodePoints / canonicalSkills', () => {
  it('orders by code point, unlike the default UTF-16 sort', () => {
    expect([...ORDER_SENSITIVE_SKILLS].sort(compareCodePoints)).toEqual(ORDER_SENSITIVE_SORTED);
    expect([...ORDER_SENSITIVE_SKILLS].sort()).not.toEqual(ORDER_SENSITIVE_SORTED);
    expect(compareCodePoints('a', 'a')).toBe(0);
    expect(compareCodePoints('a', 'ab')).toBe(-1);
    expect(compareCodePoints('ab', 'a')).toBe(1);
    expect(compareCodePoints('', '')).toBe(0);
    expect(compareCodePoints('B', 'a')).toBe(-1); // 不分大小写的排序不用
  });

  it('dedupes exactly and drops non-strings', () => {
    expect(canonicalSkills(['b', 'a', 'b', 'A'])).toEqual(['A', 'a', 'b']);
    expect(canonicalSkills('python')).toEqual([]);
    expect(canonicalSkills(['x', 3, null])).toEqual(['x']);
  });
});

describe('text helpers', () => {
  it('blank = only the listed whitespace code points', () => {
    for (const s of [null, undefined, '', ' ', '\t\n\u3000\u00a0\ufeff\u2028']) expect(isBlankText(s), JSON.stringify(s)).toBe(true);
    for (const s of ['a', ' a ', '\u200b', '\u00ad', '_']) expect(isBlankText(s), JSON.stringify(s)).toBe(false);
    expect(isBlankText(3)).toBe(false);
  });

  it('storable text has no NUL and no lone surrogate', () => {
    expect(isStorableText('ok 😀')).toBe(true);
    expect(isStorableText('a\u0000b')).toBe(false);
    expect(isStorableText('\ud83d')).toBe(false);
    expect(isStorableText('\ude00x')).toBe(false);
    expect(isStorableText(5)).toBe(false);
  });

  it('urls: https only, 9–300 characters, no whitespace or control characters', () => {
    expect(urlProblem('https://a')).toBeNull();
    expect(urlProblem(`https://${'a'.repeat(292)}`)).toBeNull();
    expect(urlProblem(`https://${'a'.repeat(293)}`)).toBe('invalid_input');
    for (const bad of ['https://', 'http://a.example.org', 'HTTPS://a.example.org', 'https://a b', 'https://a\u3000b', 'https://a\u0001', 'https://a\u007f', ' https://a', 'javascript:alert(1)', null, 3]) {
      expect(urlProblem(bad), JSON.stringify(bad)).toBe('invalid_input');
    }
  });

  it('evidence ids: 1–64 characters, not blank', () => {
    expect(evidenceIdProblem('ev-1')).toBeNull();
    expect(evidenceIdProblem('x'.repeat(64))).toBeNull();
    for (const bad of ['', '  ', 'x'.repeat(65), null, 7, 'a\u0000']) expect(evidenceIdProblem(bad), JSON.stringify(bad)).toBe('invalid_input');
  });

  it('error codes are read from anywhere in the message', () => {
    expect(evidenceReviewErrorCode('evidence_review:adults_only')).toBe('adults_only');
    expect(evidenceReviewErrorCode('ERROR: evidence_review:stale (P0001)')).toBe('stale');
    expect(evidenceReviewErrorCode('evidence_review:nope')).toBe('unknown');
    expect(evidenceReviewErrorCode('connect:stale')).toBe('unknown');
    expect(evidenceReviewErrorCode(null)).toBe('unknown');
    expect(new Set(EVIDENCE_REVIEW_ERROR_CODES).size).toBe(EVIDENCE_REVIEW_ERROR_CODES.length);
  });

  it('timestamps keep microseconds and accept the database spellings', () => {
    const a = timestampMicros('2026-12-08T10:00:00.123456+00:00');
    expect(a).toBe(timestampMicros('2026-12-08 10:00:00.123456+00'));
    expect(a).toBe(timestampMicros('2026-12-08T05:00:00.123456-05:00'));
    expect(a).not.toBe(timestampMicros('2026-12-08T10:00:00.123Z'));
    expect(timestampMicros('2026-02-30T10:00:00Z')).toBeNull();
    expect(timestampMicros('2026-12-08T10:00:00')).toBeNull();
    expect(timestampMicros('2026-12-08T10:00:00.1234567Z')).toBeNull();
  });
});

describe('snapshotOf', () => {
  it('takes exactly the five fields, sorted unique skills, blank url / description as null', () => {
    const snap = snapshotOf({ ...GOOD_ITEM, url: '  ', description: '\n', prep_item_ids: ['x'] });
    expect(Object.keys(snap).sort()).toEqual(['description', 'kind', 'skills', 'title', 'url']);
    expect(snap).toEqual({ title: GOOD_ITEM.title, kind: 'project', skills: ['data_analysis', 'python'], url: null, description: null });
    expect(snapshotOf(GOOD_ITEM)).toEqual(GOOD_SNAPSHOT);
    const item: EvidenceItem = { ...GOOD_ITEM, url: undefined, description: undefined };
    expect(snapshotOf(item)).toMatchObject({ url: null, description: null });
  });

  it('does not trim or fold text and does not share arrays with the input', () => {
    const item = { ...GOOD_ITEM, title: '  Tide  ' };
    const snap = snapshotOf(item);
    expect(snap.title).toBe('  Tide  ');
    snap.skills.push('zzz');
    expect(item.skills).toEqual(GOOD_ITEM.skills);
  });
});

describe('snapshotProblems', () => {
  it('a good snapshot has no problems', () => {
    expect(snapshotProblems(GOOD_SNAPSHOT)).toEqual([]);
    expect(snapshotProblems({ ...GOOD_SNAPSHOT, url: null, description: null, skills: [] })).toEqual([]);
    expect(snapshotProblems({ ...GOOD_SNAPSHOT, description: '   ' })).toEqual([]);
  });

  it('shape: exactly five keys, none undefined', () => {
    for (const bad of [null, [], 'x', { ...GOOD_SNAPSHOT, extra: 1 }, { ...GOOD_SNAPSHOT, url: undefined }]) {
      expect(snapshotProblems(bad), JSON.stringify(bad)).toEqual([{ field: 'snapshot', code: 'invalid_input' }]);
    }
    const { url: _u, ...missing } = GOOD_SNAPSHOT;
    void _u;
    expect(snapshotProblems(missing)).toEqual([{ field: 'snapshot', code: 'invalid_input' }]);
  });

  it('field limits', () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ title: '' }, 'title'],
      [{ title: '   ' }, 'title'],
      [{ title: 'x'.repeat(121) }, 'title'],
      [{ title: 5 }, 'title'],
      [{ kind: 'essay' }, 'kind'],
      [{ kind: null }, 'kind'],
      [{ skills: 'python' }, 'skills'],
      [{ skills: ['ok', 3] }, 'skills'],
      [{ skills: [''] }, 'skills'],
      [{ skills: [' '] }, 'skills'],
      [{ skills: ['x'.repeat(61)] }, 'skills'],
      [{ skills: Array.from({ length: 21 }, (_, i) => `s${i}`) }, 'skills'],
      [{ url: 'http://x.example.org' }, 'url'],
      [{ url: '' }, 'url'],
      [{ description: 'x'.repeat(1001) }, 'description'],
      [{ description: 7 }, 'description'],
      [{ description: 'a\u0000' }, 'description'],
    ];
    for (const [change, field] of cases) {
      expect(snapshotProblems({ ...GOOD_SNAPSHOT, ...change }), JSON.stringify(change)).toEqual([{ field, code: 'invalid_input' }]);
    }
    // 边界上的值是合格的；去重后 20 项也合格。
    expect(snapshotProblems({ ...GOOD_SNAPSHOT, title: '中'.repeat(120), description: '𝒜'.repeat(1000), skills: ['x'.repeat(60)] })).toEqual([]);
    expect(snapshotProblems({ ...GOOD_SNAPSHOT, skills: [...Array.from({ length: 20 }, (_, i) => `s${i}`), 's0'] })).toEqual([]);
  });

  it('contact details in title and description are reported per field', () => {
    expect(snapshotProblems({ ...GOOD_SNAPSHOT, title: 'Email me at jane@example.org' })).toEqual([{ field: 'title', code: 'contact_in_title' }]);
    expect(snapshotProblems({ ...GOOD_SNAPSHOT, description: 'Call 555 123 4567' })).toEqual([{ field: 'description', code: 'contact_in_description' }]);
    expect(snapshotProblems({ ...GOOD_SNAPSHOT, title: 'jane at gmail dot com', description: 'see www.example.com/me', kind: 'x' })).toEqual([
      { field: 'title', code: 'contact_in_title' },
      { field: 'kind', code: 'invalid_input' },
      { field: 'description', code: 'contact_in_description' },
    ]);
    // 只看结构的版本不报联系方式（技能里的也不报），结构问题照报。
    const contactLike = { ...GOOD_SNAPSHOT, title: 'jane@example.org', skills: ['me@example.org'], description: 'call 555 123 4567' };
    expect(snapshotProblems(contactLike).length).toBe(2);
    expect(snapshotShapeProblems(contactLike)).toEqual([]);
    expect(snapshotShapeProblems({ ...contactLike, kind: 'x' })).toEqual([{ field: 'kind', code: 'invalid_input' }]);
    expect(snapshotShapeProblems(null)).toEqual([{ field: 'snapshot', code: 'invalid_input' }]);
    // 技能不查联系方式：ASP.NET、Socket.IO 这类技能名照收；标题里的联系方式照样拒绝。
    expect(snapshotProblems({ ...GOOD_SNAPSHOT, skills: ['ASP.NET', 'Socket.IO', 'node.js'] })).toEqual([]);
    expect(snapshotProblems({ ...GOOD_SNAPSHOT, skills: ['ASP.NET'], title: 'Mail jane@example.org' })).toEqual([{ field: 'title', code: 'contact_in_title' }]);
    // 链接本身不按联系方式检查（它就是证据的链接）。
    expect(snapshotProblems({ ...GOOD_SNAPSHOT, url: 'https://example.com/jane' })).toEqual([]);
  });
});

describe('who can submit', () => {
  it('only 18_plus', () => {
    expect(canRequestReview('18_plus')).toBe(true);
    expect(canRequestReview('13_17')).toBe(false);
    expect(canRequestReview(null)).toBe(false);
    expect(canRequestReview(undefined)).toBe(false);
    expect(canRequestReview('under_13' as never)).toBe(false);
  });

  it('the kinds are exactly EvidenceKind', () => {
    expect([...EVIDENCE_REVIEW_KINDS]).toEqual([...EVIDENCE_KINDS]);
    expect(EVIDENCE_REVIEWER_LABEL).toBe('Opportunity Compass reviewer');
  });
});

describe('submitRefusal (same order as evidence_review_submit)', () => {
  const ok: SubmitFacts = {
    signedIn: true,
    hasAccount: true,
    ageBand: '18_plus',
    evidenceId: 'ev-1',
    snapshot: GOOD_SNAPSHOT,
    reviewedSameFingerprint: false,
    pendingForEvidence: false,
    usedToday: 0,
  };

  it('walks the order', () => {
    expect(submitRefusal(ok)).toBeNull();
    expect(submitRefusal({ ...ok, signedIn: false, hasAccount: false })).toBe('not_signed_in');
    expect(submitRefusal({ ...ok, hasAccount: false, ageBand: '13_17' })).toBe('no_account');
    expect(submitRefusal({ ...ok, ageBand: '13_17', evidenceId: '' })).toBe('adults_only');
    expect(submitRefusal({ ...ok, ageBand: null })).toBe('adults_only');
    expect(submitRefusal({ ...ok, evidenceId: '', snapshot: { ...GOOD_SNAPSHOT, title: 'me@example.org' } })).toBe('invalid_input');
    expect(submitRefusal({ ...ok, snapshot: { ...GOOD_SNAPSHOT, title: 'me@example.org', kind: 'x' } })).toBe('invalid_input');
    expect(submitRefusal({ ...ok, snapshot: { ...GOOD_SNAPSHOT, title: 'me@example.org', description: 'me@example.org' } })).toBe('contact_in_title');
    expect(submitRefusal({ ...ok, snapshot: { ...GOOD_SNAPSHOT, description: 'me@example.org' }, pendingForEvidence: true })).toBe('contact_in_description');
    expect(submitRefusal({ ...ok, pendingForEvidence: true, usedToday: 5 })).toBe('already_pending');
    expect(submitRefusal({ ...ok, usedToday: 4 })).toBeNull();
    expect(submitRefusal({ ...ok, usedToday: 5 })).toBe('limit_reached');
    expect(submitRefusal({ ...ok, usedToday: -1 })).toBe('limit_reached');
  });

  it('an existing reviewed request with the same fingerprint is returned, not refused', () => {
    expect(submitRefusal({ ...ok, reviewedSameFingerprint: true, pendingForEvidence: true, usedToday: 99 })).toBeNull();
  });

  it('fails closed on missing facts', () => {
    expect(submitRefusal(null as never)).toBe('not_signed_in');
    const { pendingForEvidence: _p, ...rest } = ok;
    void _p;
    expect(submitRefusal(rest as SubmitFacts)).toBe('already_pending');
  });
});

describe('withdrawRefusal', () => {
  it('walks the order', () => {
    expect(withdrawRefusal({ signedIn: true, request: { mine: true, status: 'pending' } })).toBeNull();
    expect(withdrawRefusal({ signedIn: false, request: null })).toBe('not_signed_in');
    expect(withdrawRefusal({ signedIn: true, request: null })).toBe('not_found');
    expect(withdrawRefusal({ signedIn: true, request: { mine: false, status: 'pending' } })).toBe('not_found');
    for (const status of ['reviewed', 'not_confirmed', 'withdrawn'] as const) {
      expect(withdrawRefusal({ signedIn: true, request: { mine: true, status } })).toBe('bad_transition');
    }
  });
});

describe('decideRefusal (same order as evidence_review_decide)', () => {
  const T = '2026-12-08T10:00:00.123456+00:00';
  const ok: DecideFacts = {
    isReviewer: true,
    request: { status: 'pending', submitted_at: T, mine: false, ownerEligible: true },
    decision: 'reviewed',
    reason: null,
    note: null,
    seenSubmittedAt: T,
  };
  const req = (r: Partial<NonNullable<DecideFacts['request']>>) => ({ ...ok, request: { ...(ok.request as NonNullable<DecideFacts['request']>), ...r } });

  it('walks the order', () => {
    expect(decideRefusal(ok)).toBeNull();
    expect(decideRefusal({ ...ok, decision: 'not_confirmed', reason: 'content_mismatch', note: '  Checked twice.  ' })).toBeNull();
    expect(decideRefusal({ ...ok, isReviewer: false, request: null })).toBe('not_reviewer');
    expect(decideRefusal({ ...ok, request: null })).toBe('not_found');
    expect(decideRefusal(req({ mine: true, ownerEligible: false, status: 'reviewed' }))).toBe('own_record');
    expect(decideRefusal(req({ ownerEligible: false, status: 'reviewed' }))).toBe('not_found');
    expect(decideRefusal({ ...req({ status: 'withdrawn' }), seenSubmittedAt: null })).toBe('bad_transition');
    expect(decideRefusal({ ...ok, seenSubmittedAt: '2026-12-08T10:00:00.123Z', decision: 'x' })).toBe('stale');
    expect(decideRefusal({ ...ok, seenSubmittedAt: '2026-12-08 10:00:00.123456+00' })).toBeNull();
    expect(decideRefusal({ ...ok, decision: 'approve' })).toBe('invalid_input');
    expect(decideRefusal({ ...ok, reason: 'content_mismatch' })).toBe('invalid_input');
    expect(decideRefusal({ ...ok, decision: 'not_confirmed', reason: null })).toBe('reason_required');
    expect(decideRefusal({ ...ok, decision: 'not_confirmed', reason: 'other' })).toBe('reason_required');
    expect(decideRefusal({ ...ok, note: 'x'.repeat(1001) })).toBe('invalid_input');
    expect(decideRefusal({ ...ok, note: ` ${'x'.repeat(1000)} ` })).toBeNull();
    expect(decideRefusal({ ...ok, note: 5 })).toBe('invalid_input');
  });
});

describe('reviewStateOf', () => {
  const row = (r: Partial<MyRequest>): MyRequest => ({
    id: ID1,
    evidence_id: 'ev-1',
    fingerprint: FP,
    status: 'pending',
    not_confirmed_reason: null,
    submitted_at: '2026-12-01T10:00:00+00:00',
    decided_at: null,
    ...r,
  });

  it('none without requests or with a malformed local fingerprint', () => {
    expect(reviewStateOf(FP, 'ev-1', [])).toEqual({ state: 'none' });
    expect(reviewStateOf('A'.repeat(64), 'ev-1', [row({ fingerprint: 'A'.repeat(64) })])).toEqual({ state: 'none' });
    expect(reviewStateOf(FP, 'ev-1', null as never)).toEqual({ state: 'none' });
  });

  it('reviewed: same fingerprint and status reviewed, whatever the evidence id', () => {
    const reviewed = row({ evidence_id: 'other', status: 'reviewed', decided_at: '2026-12-03T09:00:00+00:00' });
    expect(reviewStateOf(FP, 'ev-1', [reviewed])).toEqual({ state: 'reviewed', decidedAt: '2026-12-03T09:00:00+00:00' });
    // 一条更新的 pending 不会盖住已经 reviewed 的同一内容。
    expect(reviewStateOf(FP, 'ev-1', [row({ id: ID2, submitted_at: '2026-12-05T10:00:00+00:00' }), reviewed]).state).toBe('reviewed');
    // 指纹变了：原来的审核不再对应。
    expect(reviewStateOf(FP2, 'ev-1', [reviewed])).toEqual({ state: 'none' });
    // 有几条时取决定最晚的那一条的日期。
    const later = row({ id: ID3, status: 'reviewed', decided_at: '2026-12-04T09:00:00+00:00' });
    expect(reviewStateOf(FP, 'ev-1', [reviewed, later])).toEqual({ state: 'reviewed', decidedAt: '2026-12-04T09:00:00+00:00' });
  });

  it('pending / not_confirmed: the latest request for this evidence id with the same fingerprint', () => {
    expect(reviewStateOf(FP, 'ev-1', [row({})])).toEqual({ state: 'pending', requestId: ID1 });
    expect(reviewStateOf(FP, 'ev-2', [row({})])).toEqual({ state: 'none' });
    const nc = row({ status: 'not_confirmed', not_confirmed_reason: 'link_unavailable', decided_at: '2026-12-02T08:00:00+00:00' });
    expect(reviewStateOf(FP, 'ev-1', [nc])).toEqual({ state: 'not_confirmed', reason: 'link_unavailable', decidedAt: '2026-12-02T08:00:00+00:00' });
    // 内容改过：不论 pending 还是 not_confirmed 都是 none（可以重新提交）。
    expect(reviewStateOf(FP2, 'ev-1', [nc])).toEqual({ state: 'none' });
    expect(reviewStateOf(FP2, 'ev-1', [row({})])).toEqual({ state: 'none' });
    // 最新的是撤回：none。
    const withdrawn = row({ id: ID2, status: 'withdrawn', submitted_at: '2026-12-04T10:00:00+00:00' });
    expect(reviewStateOf(FP, 'ev-1', [nc, withdrawn])).toEqual({ state: 'none' });
    // 最新的一条说了算（不看数组顺序）：not_confirmed 之后重新提交 → pending。
    const again = row({ id: ID3, submitted_at: '2026-12-05T10:00:00+00:00' });
    expect(reviewStateOf(FP, 'ev-1', [nc, again])).toEqual({ state: 'pending', requestId: ID3 });
    expect(reviewStateOf(FP, 'ev-1', [again, nc])).toEqual({ state: 'pending', requestId: ID3 });
  });

  it('pendingRequestIdFor finds the pending request of this evidence id whatever its fingerprint', () => {
    expect(pendingRequestIdFor('ev-1', [row({ fingerprint: FP2 })])).toBe(ID1);
    expect(pendingRequestIdFor('ev-1', [row({ status: 'withdrawn' })])).toBeNull();
    expect(pendingRequestIdFor('ev-2', [row({})])).toBeNull();
  });
});
