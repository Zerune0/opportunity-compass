/**
 * Connect 云端页面的容器（../quests/quests-page、../sharing/sharing-page、./publisher/publisher-page、
 * ./talent/talent-page、./review/review-page）在发出写请求之前、和收到回答之后用（审核 A 的 L2、审核 R2-1）：
 * 浏览器里登录的人还是不是这个操作开始时的那个账号。换了人（在别的标签页退出又用另一个账号登录）或者退出了时，
 * 操作不再继续（不把上一个人页面上的选择用新的人的身份发出去），收到的回答也不再显示（页面马上要为新的人重新挂载）。
 *
 * getSession 只读本机保存的会话，不发请求。会话读不出来（出错）时不算换了人：照常发请求，由数据库回答
 * （没登录时它说 not_signed_in，页面显示那一句）。
 * 本来在 ../quests/same-account.ts（学生页面用），现在几个页面共用；那个文件只是转出这里的函数。
 */
import type { ConnectSupabase } from '@/lib/connect/cloud/client';

export async function accountChanged(sb: Pick<ConnectSupabase, 'auth'>, accountId: string): Promise<boolean> {
  try {
    const { data, error } = await sb.auth.getSession();
    if (error) return false;
    const user: unknown = data?.session?.user?.id ?? null;
    return user !== accountId;
  } catch {
    return false;
  }
}
