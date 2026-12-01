/**
 * 使用条款和隐私政策的版本（上线版 L3）。条款改动后换版本号，已登录的学生需要重新同意。
 * 现在是草稿：上线前必须请律师或学校法务审阅，审阅后去掉 "-draft"。
 */
export const TERMS_VERSION = '2026-11-30-draft-2';
export const PRIVACY_VERSION = '2026-11-30-draft-3';
/**
 * 改成 false 之前全部完成（docs/operations.md「开放账号前的检查清单」）：
 * - 律师或学校法务审阅两份文本；补上联系方式；
 * - 写明数据所在地区、备份保留期；
 * - Sentry 的 IP / 地理位置清理设置已打开（docs/operations.md「接入 Sentry」）；
 * - Supabase Auth 审计日志与会话记录的保留期、未完成注册的邮箱清理期限已决定并写进隐私政策；
 * - 版本号去掉 "-draft"。
 */
export const LEGAL_IS_DRAFT = true;

/**
 * 「愿意匿名分享结果」同意文本的版本（L6）。分享的内容（AnonymizedOutcomeSummary 的字段）或说明文字有变化时换版本号；
 * 同意记录写在 consents 表（document = 'share_outcomes'）。客户端（lib/outcomes/cloud.ts）只把当前版本的同意算作同意：
 * 换版本后界面会重新询问，同意后新增一条当前版本的记录。数据库只要求有任何一条未撤回的 share_outcomes 同意，
 * 旧版本下已提交的内容保留，直到学生撤回（撤回会删除全部提交）。
 */
export const SHARE_OUTCOMES_VERSION = '2026-11-30-1';
