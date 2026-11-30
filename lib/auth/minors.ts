/**
 * 13–17 岁账号的更严格默认值（上线版 L3）。与 Talent Board 的规则（lib/connect/protection.ts）口径一致：
 * 未成年人修改「分享出去的内容」之前，要先确认和家长 / 监护人 / 老师谈过；确认只放在页面状态里，不存储。
 *
 * 账号这一侧现在唯一会把内容送出浏览器的开关是「同步敏感字段」（出生日期、身份标签、交通备注、规划快照），
 * 所以 13–17 岁账号打开它之前要先勾选确认；关掉随时可以，不需要确认。
 * 年龄段读取失败或不认识时按未成年处理（宁严勿松，和 isUnprotected 的做法一样）。
 *
 * 纯函数，不读时钟、不读写存储。
 */
import type { AgeBand } from '../types';

/** 只有明确是 18_plus 才不按未成年处理；缺失、损坏或不认识的值一律按未成年。 */
export function isMinorBand(band: AgeBand | null | undefined): boolean {
  return band !== '18_plus';
}

/**
 * 能否打开敏感字段同步：成年账号随时可以；13–17 岁（或年龄段未知）要先确认和可信任的大人谈过。
 * 关闭同步不走这里，始终允许。
 */
export function canTurnOnSensitiveSync(band: AgeBand | null | undefined, confirmedTalkedWithAdult: boolean): boolean {
  return !isMinorBand(band) || confirmedTalkedWithAdult === true;
}

/** 13–17 岁账号在 /account 看到的确认复选框文字（与 Talent Board 的 SHARING_CONFIRM_LABEL 同一个意思）。 */
export const MINOR_SENSITIVE_CONFIRM_LABEL =
  'I have talked with a parent, guardian or teacher about syncing these details to my account.';
