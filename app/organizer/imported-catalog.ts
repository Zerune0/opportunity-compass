/**
 * 服务器端用：导入名单上的报告可以选的目录机会——只有通过校验的真实机会，演示模式下也不含示例机会
 * （catalogOpportunities({ demo: false })），也不含被判为占位的机会。/organizer、/organizer/barriers 与
 * /organizer/blind-spots（C3，精简后）的 server component 调用它，把结果作为 prop 交给客户端组件（客户端组件不 import lib/data）。
 */
import { catalogOpportunities } from "@/lib/data";
import { isPlaceholderOpportunity } from "@/lib/joint/scenario-utils";
import type { Opportunity } from "@/lib/types";

export function importedFlowOpportunities(): Opportunity[] {
  return catalogOpportunities({ demo: false }).filter((o) => o.is_sample !== true && !isPlaceholderOpportunity(o));
}
