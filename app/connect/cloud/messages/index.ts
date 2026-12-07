/**
 * Connect 云端页面的全部英文源文字：每个包一个文件，这里合并成 CONNECT_CLOUD_MESSAGES（../text 用它取文字）。
 *
 * | 文件 | 包 | 键 |
 * |---|---|---|
 * | ./common.en.ts | F2 | connect.cloud.common.* / connect.cloud.hub.* / connect.cloud.error.* |
 * | ./publisher.en.ts | P1 | connect.cloud.publisher.* |
 * | ./talent.en.ts | P1 | connect.cloud.talent.* |
 * | ./student.en.ts | P2 | connect.cloud.quests.* / connect.cloud.sharing.* |
 * | ./review.en.ts | P3 | connect.cloud.review.* |
 *
 * 一个键只能在一个文件里（../messages.test.ts 检查：合并时后面的不会悄悄盖掉前面的）。
 * CONNECT_CLOUD_META 是合并后的说明（示例参数与给译者的说明），只给测试和整理翻译清单用。
 */
import { CLOUD_COMMON_MESSAGES, CLOUD_COMMON_META, type CloudMessageMeta } from './common.en';
import { CLOUD_PUBLISHER_MESSAGES, CLOUD_PUBLISHER_META } from './publisher.en';
import { CLOUD_REVIEW_MESSAGES, CLOUD_REVIEW_META } from './review.en';
import { CLOUD_STUDENT_MESSAGES, CLOUD_STUDENT_META } from './student.en';
import { CLOUD_TALENT_MESSAGES, CLOUD_TALENT_META } from './talent.en';

export type { CloudMessageMeta } from './common.en';

/** 每个文件的目录（按文件分开，测试用它检查键不重复、各自的说明齐全）。 */
export const CLOUD_CATALOGS = {
  common: { messages: CLOUD_COMMON_MESSAGES, meta: CLOUD_COMMON_META },
  publisher: { messages: CLOUD_PUBLISHER_MESSAGES, meta: CLOUD_PUBLISHER_META },
  talent: { messages: CLOUD_TALENT_MESSAGES, meta: CLOUD_TALENT_META },
  student: { messages: CLOUD_STUDENT_MESSAGES, meta: CLOUD_STUDENT_META },
  review: { messages: CLOUD_REVIEW_MESSAGES, meta: CLOUD_REVIEW_META },
} as const;

export type CloudCatalogName = keyof typeof CLOUD_CATALOGS;

export const CONNECT_CLOUD_MESSAGES = {
  ...CLOUD_COMMON_MESSAGES,
  ...CLOUD_PUBLISHER_MESSAGES,
  ...CLOUD_TALENT_MESSAGES,
  ...CLOUD_STUDENT_MESSAGES,
  ...CLOUD_REVIEW_MESSAGES,
} as const;

export type CloudMessageKey = keyof typeof CONNECT_CLOUD_MESSAGES;

/** 与 messages/catalog.ts 的 MessageValues 相同。 */
export type CloudMessageValues = Record<string, string | number>;

export const CONNECT_CLOUD_META: Readonly<Record<CloudMessageKey, CloudMessageMeta>> = {
  ...CLOUD_COMMON_META,
  ...CLOUD_PUBLISHER_META,
  ...CLOUD_TALENT_META,
  ...CLOUD_STUDENT_META,
  ...CLOUD_REVIEW_META,
};

/** 是不是目录里的键。 */
export function isCloudMessageKey(key: string): key is CloudMessageKey {
  return Object.prototype.hasOwnProperty.call(CONNECT_CLOUD_MESSAGES, key);
}
