import { ArcadeHeading } from "@/components/rpg/ArcadeHeading";
import type { Metadata } from "next";
import { SCENARIOS } from "@/lib/joint/scenarios";
import { findCatalogOpportunity, isDemoMode, sampleProfiles } from "@/lib/data";
import type { ClientScenarioEntry } from "./what-if";
import { toClientScenarioEntry } from "./client-entry";
import { ImportT } from "./import/import-t";
import { importText } from "./import/text";
import ImportedWhatIf from "./imported/what-if-imported";
import { sourceFromParam, type DataSource } from "./imported/source";
import { importedFlowOpportunities } from "./imported-catalog";
import OrganizerShell from "./organizer-shell";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * 这一页的数据来源：正式模式只有导入的名单（不读 searchParams，页面保持静态）；演示模式按 ?source=（缺省示例场景）。
 * 演示模式读 searchParams，所以演示模式下这一页按请求渲染。
 */
async function sourceOf(searchParams: SearchParams | undefined): Promise<DataSource> {
  if (!isDemoMode()) return "imported";
  return sourceFromParam((await searchParams)?.source);
}

/**
 * 元数据：示例场景（演示模式缺省）提 sample / simulated；导入的名单（正式模式，或演示模式的 ?source=imported）
 * 用导入名单的说法，不叫 Sample。
 */
export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  if ((await sourceOf(searchParams)) === "imported") {
    return {
      title: importText("import.entry.organizer.meta_title"),
      description: importText("import.entry.organizer.meta_description"),
    };
  }
  return {
    title: "Organizer What-if (Simulated) · Opportunity Compass",
    description:
      "Simulated organizer resource allocation on sample scenarios: newly reachable, lost, net change, cost, fairness floors and baseline comparison. Simulated results. They do not represent real-world impact.",
  };
}

/**
 * 正式模式的 /organizer（契约：正式模式下 Organizer 只显示导入的数据，不显示示例场景）：
 * 说明这一区是做什么的，下面是导入名单上的 What-if（客户端组件；没有保存的名单时只有说明和去导入页的链接）。
 * 不计算、不传任何示例场景，所以没有示例场景进入页面或交给浏览器；交给浏览器的只有目录里的真实机会。
 * 直接返回元素树（不另包一层组件），测试据此检查交给客户端组件的 props。
 */
function productionStart() {
  return (
    <div className="arcade-screen arcade-ground rpg-stack organizer-workspace">
      <ArcadeHeading icon="cubes" title={<ImportT id="import.entry.organizer.heading" />}
        description={<ImportT id="import.entry.organizer.intro" />} />
      <ImportedWhatIf demo={false} catalog={importedFlowOpportunities()} />
    </div>
  );
}

/**
 * Server component：在服务器端把每个演示场景匿名化（学生 id → s1…sN，按场景人数补零，如 10 人时为 s01…s10；
 * 去掉姓名 / 学校 / 出生日期 / 自由文本），
 * 连同各自的预设公平底线（示例）与「回到学生端的桥」所需的信息一起作为 props 传给客户端组件
 * （整理过程在 ./client-entry 的 toClientScenarioEntry，测试检查的就是它的输出）。
 * 场景专用的示例学生保持匿名：他们的 id、姓名、学校不会进入浏览器 JS。
 * 进入浏览器的原始 id 只有「可载入的示例档案」（data/profiles.json，本来就在 Skill Passport 公开）的 id，
 * 而且只有当它们是该场景的学生时才出现（桥的 roster：原始 id → 匿名编号）。
 * device-loan 与 venue-tradeoff 用占位机会、只有场景专用学生，roster 为空；
 * 共享支持场景（lib/joint/scenarios 的 sharedSupportScenario，两个 ref 都填好后才出现）目前引用的是
 * device-loan 场景里的示例机会 placeholder-inperson-event（页面照常标 Placeholder，不显示「真实机会」说明），
 * 演示学生在 roster 里；模板支持以后把 ref 换成已核实目录里的真实机会，那时页面才显示
 * 「真实机会 + 示例学生 + 模拟支持方」的说明。
 * 演示模式下页面顶部还有数据来源选择（./organizer-shell）：示例场景（缺省，与以前相同）或导入的名单
 * （?source=imported，./imported/what-if-imported；这时不整理、不传示例场景）。
 * lib/data 与 lib/joint/scenarios 只在这里（服务器端）import，客户端组件不要 import 它们。
 * 正式模式下不走这条路（见 productionStart）。
 */
export default async function OrganizerPage({ searchParams }: { searchParams: SearchParams }) {
  if (!isDemoMode()) return productionStart();
  const source = await sourceOf(searchParams);
  const catalog = importedFlowOpportunities();
  if (source === "imported") return <OrganizerShell source="imported" entries={[]} catalog={catalog} />;
  const loadableProfileIds = sampleProfiles().map((p) => p.id);
  const entries: ClientScenarioEntry[] = SCENARIOS.map((e) =>
    toClientScenarioEntry(e, {
      loadableProfileIds,
      catalogOpportunityIds: e.scenario.opportunities.filter((o) => findCatalogOpportunity(o.id) !== null).map((o) => o.id),
    }),
  );
  return <OrganizerShell source="sample" entries={entries} catalog={catalog} />;
}
