/**
 * lib/connect/cloud/client 的每个错误代码（ConnectClientError = 数据库的 connect:<code>、'error'、'bad_response'）一句话，
 * 键是 connect.cloud.error.<code>（./messages/common.en.ts）。纯函数，不读浏览器、不读时钟。
 *
 * - 读的时候（after = 'read'，默认）：'error' 是网络或其他问题，'bad_response' 是回答的形状不对（什么都不显示）。
 * - 写的时候（after = 'write'）：这两个代码说明「不知道做没做成」，用另外两句（error_write、bad_response_write），
 *   页面应当重读当前的状态再让人决定。
 * - 句子只说发生了什么，不猜原因；审核人写的说明在这里永远读不到（决定 1）。suspended：connect_0004 起发布者自己的
 *   页面显示记下的固定原因，所以这一句说「原因在你的发布者页面上」；sharing_locked：锁定卡片不记原因，所以说
 *   「原因不在这里显示」。各页面需要更具体的说法时在自己的目录里另写一句。
 * - 审核页面上 own_record 与 not_found 指同一件事时应当显示同一句（接口说明第 7 节第 24 条），由审核页面自己处理。
 */
import type { ConnectClientError } from '@/lib/connect/cloud/client';
import type { CloudMessageKey } from './messages';

export const CLOUD_ERROR_KEYS: Readonly<Record<ConnectClientError, CloudMessageKey>> = {
  not_signed_in: 'connect.cloud.error.not_signed_in',
  no_account: 'connect.cloud.error.no_account',
  adults_only: 'connect.cloud.error.adults_only',
  reviewers_cannot_publish: 'connect.cloud.error.reviewers_cannot_publish',
  already_registered: 'connect.cloud.error.already_registered',
  invalid_input: 'connect.cloud.error.invalid_input',
  not_publisher: 'connect.cloud.error.not_publisher',
  suspended: 'connect.cloud.error.suspended',
  not_verified: 'connect.cloud.error.not_verified',
  not_reviewer: 'connect.cloud.error.not_reviewer',
  own_record: 'connect.cloud.error.own_record',
  not_found: 'connect.cloud.error.not_found',
  bad_transition: 'connect.cloud.error.bad_transition',
  stale: 'connect.cloud.error.stale',
  note_required: 'connect.cloud.error.note_required',
  incomplete: 'connect.cloud.error.incomplete',
  deadline_passed: 'connect.cloud.error.deadline_passed',
  daily_limit: 'connect.cloud.error.daily_limit',
  tag_not_allowed: 'connect.cloud.error.tag_not_allowed',
  contact_details: 'connect.cloud.error.contact_details',
  adult_confirmation_required: 'connect.cloud.error.adult_confirmation_required',
  sharing_locked: 'connect.cloud.error.sharing_locked',
  quest_required: 'connect.cloud.error.quest_required',
  own_card: 'connect.cloud.error.own_card',
  nothing_shared: 'connect.cloud.error.nothing_shared',
  already_invited: 'connect.cloud.error.already_invited',
  pending_exists: 'connect.cloud.error.pending_exists',
  bad_action: 'connect.cloud.error.bad_action',
  adults_only_accept: 'connect.cloud.error.adults_only_accept',
  no_longer_available: 'connect.cloud.error.no_longer_available',
  bad_target: 'connect.cloud.error.bad_target',
  already_reported: 'connect.cloud.error.already_reported',
  reason_required: 'connect.cloud.error.reason_required',
  draft_limit: 'connect.cloud.error.draft_limit',
  error: 'connect.cloud.error.error',
  bad_response: 'connect.cloud.error.bad_response',
};

/** 这个代码的那句话的键。不认识的代码（不应出现）按 'error' 处理。 */
export function cloudErrorKey(code: ConnectClientError, after: 'read' | 'write' = 'read'): CloudMessageKey {
  if (after === 'write' && code === 'error') return 'connect.cloud.error.error_write';
  if (after === 'write' && code === 'bad_response') return 'connect.cloud.error.bad_response_write';
  return Object.prototype.hasOwnProperty.call(CLOUD_ERROR_KEYS, code) ? CLOUD_ERROR_KEYS[code] : CLOUD_ERROR_KEYS.error;
}
