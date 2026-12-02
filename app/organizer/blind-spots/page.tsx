import type { Metadata } from "next";
import Link from "next/link";
import { ImportT } from "../import/import-t";
import { importText } from "../import/text";
import { importedFlowOpportunities } from "../imported-catalog";
import BlindSpots from "./blind-spots";
import { slimOpportunity } from "./catalog-input";

export const metadata: Metadata = {
  title: importText("import.blindspots.meta_title"),
  description: importText("import.blindspots.meta_description"),
};

/**
 * 主办方的机会盲点报告（C3，server component）。演示模式和正式模式内容一样：
 * - 目录口径与 C2 的两份报告相同（../imported-catalog 的 importedFlowOpportunities：只有通过校验的真实机会，
 *   演示模式下也不含示例机会，也不含占位机会），在服务器端精简成报告要用的字段（./catalog-input），作为 prop 交给
 *   客户端组件 ./blind-spots——标题、简介、官网链接等长文本不进页面；
 * - 不读 searchParams，页面保持静态；名单（可能没有）和今天的日期由客户端组件在挂载后读，再算报告。
 * 页面只给「值得进一步了解的地方」（线索），从不下结论；数据不足时直接说不指出任何可能的空白（规则在 lib/blind-spots）。
 * 直接返回元素树（不另包一层组件），测试据此检查交给客户端组件的 props。
 */
export default function BlindSpotsPage() {
  return (
    <div className="space-y-4">
      <p>
        <Link href="/organizer" className="inline-flex min-h-11 items-center underline">
          <ImportT id="import.entry.back_to_organizer" />
        </Link>
      </p>
      <h1 className="text-2xl font-bold">
        <ImportT id="import.blindspots.heading" />
      </h1>
      <BlindSpots catalog={importedFlowOpportunities().map(slimOpportunity)} />
    </div>
  );
}
