/**
 * 测试用的身份（全部虚构，只给 app/connect/cloud 的测试用；页面不要 import 本文件）。
 */
import type { PublisherRow } from '@/lib/connect/cloud/client';
import type { ReadyIdentity } from './access';

export const ME = '00000000-0000-4000-8000-0000000000a1';

export function publisherRow(over: Partial<PublisherRow> = {}): PublisherRow {
  return {
    account_id: ME,
    display_name: 'Riverside Robotics Club',
    kind: 'student_club',
    organization_url: 'https://example.org/robotics',
    description: 'A school robotics club.',
    status: 'unverified',
    status_reason: null,
    verified_at: null,
    suspended_at: null,
    created_at: '2026-12-01T10:00:00.123456+00:00',
    updated_at: '2026-12-01T10:00:00.123456+00:00',
    ...over,
  };
}

function identity(over: Partial<ReadyIdentity> & Pick<ReadyIdentity, 'account'>): ReadyIdentity {
  return { signedIn: true, accountId: ME, publisher: null, reviewer: false, activePublisher: false, ...over };
}

export const STUDENT_13_17 = identity({ account: { ageBand: '13_17', roles: ['student'] } });
export const STUDENT_18_PLUS = identity({ account: { ageBand: '18_plus', roles: ['student'] } });
export const PUBLISHER_UNVERIFIED = identity({ account: { ageBand: '18_plus', roles: ['student'] }, publisher: publisherRow() });
export const PUBLISHER_VERIFIED = identity({
  account: { ageBand: '18_plus', roles: ['student'] },
  publisher: publisherRow({ status: 'verified', verified_at: '2026-12-02T10:00:00.5+00:00' }),
  activePublisher: true,
});
export const PUBLISHER_SUSPENDED = identity({
  account: { ageBand: '18_plus', roles: ['student'] },
  publisher: publisherRow({ status: 'suspended', suspended_at: '2026-12-03T10:00:00+00:00' }),
});
/** 年龄段被改成 13–17 之后（发布者被自动暂停）。 */
export const PUBLISHER_13_17 = identity({
  account: { ageBand: '13_17', roles: ['student'] },
  publisher: publisherRow({ status: 'suspended', suspended_at: '2026-12-03T10:00:00+00:00' }),
});
export const REVIEWER = identity({ account: { ageBand: '18_plus', roles: ['student', 'reviewer'] }, reviewer: true });
/** 有 reviewer 角色但数据库说不是审核人（例如角色和年龄段对不上）：既不能审核，也不能注册成发布者。 */
export const REVIEWER_ROLE_ONLY = identity({ account: { ageBand: '18_plus', roles: ['student', 'reviewer'] } });
/** 有 reviewer 角色、也有发布者资料（只有服务密钥能造出来）：数据库说不是审核人，是发布者。 */
export const REVIEWER_ROLE_PUBLISHER = identity({
  account: { ageBand: '18_plus', roles: ['reviewer'] },
  publisher: publisherRow({ status: 'verified' }),
  activePublisher: true,
});
export const ORGANIZER_ADULT = identity({ account: { ageBand: '18_plus', roles: ['student', 'organizer'] } });

export const ALL_READY: Readonly<Record<string, ReadyIdentity>> = {
  STUDENT_13_17,
  STUDENT_18_PLUS,
  PUBLISHER_UNVERIFIED,
  PUBLISHER_VERIFIED,
  PUBLISHER_SUSPENDED,
  PUBLISHER_13_17,
  REVIEWER,
  REVIEWER_ROLE_ONLY,
  REVIEWER_ROLE_PUBLISHER,
  ORGANIZER_ADULT,
};
