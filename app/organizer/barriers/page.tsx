import type { Metadata } from "next";
import Link from "next/link";
import { isDemoMode } from "@/lib/data";
import { SCENARIOS } from "@/lib/joint/scenarios";
import { summarizeBarriers } from "@/lib/joint/barrier-report";
import { ImportT } from "../import/import-t";
import { importText } from "../import/text";
import ImportedBarriers from "../imported/barriers-imported";
import { sourceFromParam, type DataSource } from "../imported/source";
import { importedFlowOpportunities } from "../imported-catalog";
import BarrierShell from "./barrier-shell";
import SampleBarrierSummary, { type SampleSection } from "./sample-summary";
import { selectedScenarioId } from "./scenario-choice";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** 数据来源：正式模式只有导入的名单（不读 searchParams，页面保持静态）；演示模式按 ?source=（缺省示例场景）。 */
async function sourceOf(searchParams: SearchParams | undefined): Promise<DataSource> {
  if (!isDemoMode()) return "imported";
  return sourceFromParam((await searchParams)?.source);
}

/**
 * 元数据：示例场景（演示模式缺省）的标题带 (Sample)；导入的名单（正式模式，或演示模式的 ?source=imported）不叫 Sample。
 */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  if ((await sourceOf(searchParams)) === "imported") {
    return {
      title: importText("import.entry.barriers.meta_title"),
      description: importText("import.entry.barriers.meta_description"),
    };
  }
  return {
    title: "Barrier summary (Sample) · Opportunity Compass",
    description:
      "Aggregate counts of (student, opportunity) pairs on sample organizer scenarios: eligibility, real-world barriers (time, cost, transport, device), how many pairs approved support measures could help (upper bound), participation format, and team and materials demands. Sample data. Not a measure of real need.",
  };
}

/**
 * 主办方「障碍汇总」页面（server component；演示模式读 ?source=，所以按请求渲染）。
 * 示例场景一次只显示一个（?scenario=，缺省第一个；上面有选场景的 GET 表单），免得三个场景叠成很长的一页。
 * 在服务器端对每个演示场景调用 lib/joint/barrier-report 的 summarizeBarriers，只渲染它返回的人数与固定英文文字，
 * 外加场景标题、评估日期与（用真实机会的场景）realOpportunityNote。
 * 资格明细、参与形式、组队要求与材料负担也都来自 summarizeBarriers（口径见那个文件的文件头）；
 * 组队与材料放在「Other demands on students」下，明确不是障碍、措施去不掉。
 * 这四张表与共用的表格样式在 ./detail-tables（不读学生或场景对象）。
 * 渲染在客户端组件 ./sample-summary（跟随站点语言）：交给它的只有 summarizeBarriers 的人数与固定英文文字、场景 id、
 * 标题、评估日期与 realOpportunityNote，场景与学生对象不会进入浏览器。不渲染任何单个学生的信息。
 * lib/joint/scenarios 只在这里（服务器端）import，客户端组件不要 import 它。
 * 全部是示例 / 模拟数据；可达 ≠ 录取；「可去掉」的计数都是上界（不看名额、预算等）。
 * 演示模式下页面顶部还有数据来源选择（./barrier-shell）：示例场景（缺省，上面这些在服务器端渲染好、原样放出）
 * 或导入的名单（?source=imported，../imported/barriers-imported，客户端组件，每个格子都受最小组规模保护；
 * 这时不计算、不渲染示例场景）。
 * 正式模式（isDemoMode() 为 false）下不计算、不渲染任何示例场景，只有导入名单上的障碍汇总
 * （契约：正式模式下 Organizer 只显示导入的数据；没有保存的名单时只有说明和去导入页的链接）。
 */

/** 直接返回元素树（不另包一层组件），测试据此检查交给客户端组件的 props。 */
function productionNotice() {
  return (
    <div className="space-y-4">
      <p>
        <Link href="/organizer" className="inline-flex min-h-11 items-center underline">
          <ImportT id="import.entry.back_to_organizer" />
        </Link>
      </p>
      <h1 className="text-2xl font-bold"><ImportT id="import.entry.barriers.heading" /></h1>
      <ImportedBarriers demo={false} catalog={importedFlowOpportunities()} />
    </div>
  );
}

export default async function BarrierSummaryPage({ searchParams }: { searchParams: SearchParams }) {
  if (!isDemoMode()) return productionNotice();
  const catalog = importedFlowOpportunities();
  const params = await searchParams;
  if ((await sourceOf(searchParams)) === "imported") return <BarrierShell source="imported" sample={null} catalog={catalog} />;
  // 服务器端计算；只把人数与固定文字交给渲染。页面只显示选中的那个场景，但每个场景都算（很快），选场景的表单用它们的标题。
  const sections: SampleSection[] = SCENARIOS.map((e) => ({
    id: e.id,
    title: e.title,
    evaluationDate: e.scenario.evaluation_date,
    realOpportunityNote: e.realOpportunityNote ?? null,
    summary: summarizeBarriers(e.scenario),
  }));
  const selected = selectedScenarioId(
    sections.map((s) => s.id),
    params?.scenario,
  );
  return <BarrierShell source="sample" sample={<SampleBarrierSummary sections={sections} selected={selected} />} catalog={catalog} />;
}
