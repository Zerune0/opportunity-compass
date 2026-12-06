/**
 * 保存汇总的唯一出口（C6）：页面调 lib/organizer-cloud/client 的 saveSummary 只经过这里。
 * 交出去的只有三样：标题（原样，不加任何双向文字的隔离字符）、buildCloudSummary 的结果、可选的团队 id。
 * 发出之前：
 * - 标题不合法（titleProblem）→ invalid_input，不调用 send；
 * - 汇总先用 JSON 来回一遍做成普通的副本（原型上的 toJSON、getter、多出来的不可枚举的东西都变成副本里看得见的字段，
 *   或者消失），再用 isOrganizerCloudSummary 查这个副本（键集合必须完全一致，带名单行、多一个字段的都不算）；
 *   不合法或做不成副本（循环引用、BigInt）→ not_summary，不调用 send；
 * - 发出去的正是查过的那个副本（不是传进来的对象），所以查过之后再也加不进字段。
 * 纯函数（send 由页面给，测试给一个记录调用的假函数）。
 */
import type { OrganizerResult, SaveSummaryInput } from '@/lib/organizer-cloud/client';
import { titleProblem } from '@/lib/organizer-cloud/rules';
import { isOrganizerCloudSummary, type OrganizerCloudSummary } from '@/lib/organizer-cloud/summary';

export type SendSummary = (input: SaveSummaryInput) => Promise<OrganizerResult<{ id: string }>>;

/** JSON 来回一遍的副本；做不成时为 undefined。 */
function plainCopy(value: unknown): unknown {
  try {
    const json = JSON.stringify(value);
    return json === undefined ? undefined : (JSON.parse(json) as unknown);
  } catch {
    return undefined;
  }
}

export async function saveCloudSummary(
  send: SendSummary,
  title: string,
  summary: OrganizerCloudSummary,
  teamId: string | null,
): Promise<OrganizerResult<{ id: string }>> {
  if (typeof title !== 'string' || titleProblem(title) !== null) return { ok: false, code: 'invalid_input' };
  const copy = plainCopy(summary);
  if (!isOrganizerCloudSummary(copy)) return { ok: false, code: 'not_summary' };
  return send({ title, summary: copy, teamId });
}
