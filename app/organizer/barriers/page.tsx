import { DetailDialog } from "@/components/rpg/DetailDialog";
import type { Metadata } from "next";
import Link from "next/link";
import { isDemoMode } from "@/lib/data";
import { SCENARIOS } from "@/lib/joint/scenarios";
import { NOT_REMOVABLE_REASONS, NOT_REMOVABLE_REASON_TEXT, summarizeBarriers } from "@/lib/joint/barrier-report";
import type { BarrierRow, BarrierSummary } from "@/lib/joint/barrier-report";
import {
  CAPTION_CLASS,
  EligibilityDetailTable,
  HEAD_ROW_CLASS,
  OtherDemands,
  ParticipationTable,
  ROW_CLASS,
  ScrollTable,
  TD_NUM,
  TH_COL,
  TH_COL_NUM,
  TH_ROW,
} from "./detail-tables";
import { ImportT } from "../import/import-t";
import { importText } from "../import/text";
import ImportedBarriers from "../imported/barriers-imported";
import { sourceFromParam, type DataSource } from "../imported/source";
import { importedFlowOpportunities } from "../imported-catalog";
import BarrierShell from "./barrier-shell";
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
 * 这四张表与共用的表格样式在 ./detail-tables（同样是服务器端渲染，不读学生或场景对象）。
 * 不渲染任何单个学生的信息；不使用客户端组件（Link 只拿到固定的 href 与文字），场景与学生对象不会进入浏览器。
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

function EligibilityTable({ title, summary }: { title: string; summary: BarrierSummary }) {
  return (
    <div className="space-y-1">
      <ScrollTable label={`Eligibility table for ${title}`}>
        <table className="min-w-[44rem] border-collapse text-sm">
          <caption className={CAPTION_CLASS}>Eligibility (pairs)</caption>
          <thead>
            <tr className={HEAD_ROW_CLASS}>
              <th scope="col" className={TH_COL}>
                Eligibility
              </th>
              <th scope="col" className={TH_COL_NUM}>
                Pairs
              </th>
              <th scope="col" className={TH_COL_NUM}>
                With an unresolved barrier
              </th>
              <th scope="col" className={TH_COL_NUM}>
                Could become reachable with approved measures (upper bound)
              </th>
              <th scope="col" className={TH_COL_NUM}>
                Cannot become reachable with approved measures
              </th>
              <th scope="col" className={TH_COL}>
                Why not
              </th>
            </tr>
          </thead>
          <tbody>
            {summary.eligibility.map((e) => (
              <tr key={e.status} className={ROW_CLASS}>
                <th scope="row" className={TH_ROW}>
                  {e.label}
                </th>
                <td className={TD_NUM}>{e.pairs}</td>
                <td className={TD_NUM}>{e.with_unresolved_barrier}</td>
                <td className={TD_NUM}>{e.could_become_reachable}</td>
                <td className={TD_NUM}>{e.not_removable}</td>
                <td className="py-1">
                  {e.not_removable > 0 ? (
                    <DetailDialog label="Read why" subject={e.label} title={`${e.label}: why approved measures cannot help`}>
                      <p>{e.not_removable_reason}</p>
                    </DetailDialog>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      <p className="text-sm text-gray-700">{summary.eligibility_note}</p>
    </div>
  );
}

function BarrierTable({ title, summary }: { title: string; summary: BarrierSummary }) {
  return (
    <div className="space-y-1">
      <ScrollTable label={`Barrier table for ${title}`}>
        <table className="min-w-[40rem] border-collapse text-sm">
          <caption className={CAPTION_CLASS}>Real-world barriers (pairs)</caption>
          <thead>
            <tr className={HEAD_ROW_CLASS}>
              <th scope="col" className={TH_COL}>
                Barrier
              </th>
              <th scope="col" className={TH_COL_NUM}>
                Affected pairs
              </th>
              <th scope="col" className={TH_COL_NUM}>
                An approved measure could remove it (upper bound)
              </th>
              <th scope="col" className={TH_COL_NUM}>
                Not removable by any approved measure
              </th>
            </tr>
          </thead>
          <tbody>
            {summary.barrier_rows.map((r) => (
              <tr key={r.key} className={ROW_CLASS}>
                <th scope="row" className={TH_ROW}>
                  <span className="font-medium">{r.label}</span>
                  <span className="block text-xs text-gray-600">{r.description}</span>
                </th>
                <td className={TD_NUM}>{r.affected_pairs}</td>
                <td className={TD_NUM}>{r.removable_by_approved_measure}</td>
                <td className={TD_NUM}>{r.not_removable}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      <p className="text-sm font-medium text-amber-950">{summary.upper_bound_note}</p>
    </div>
  );
}

/** 每行障碍按原因键取数（不靠数组下标）。 */
function reasonCount(row: BarrierRow, reason: (typeof NOT_REMOVABLE_REASONS)[number]): number {
  return row.not_removable_by_reason.find((x) => x.reason === reason)?.pairs ?? 0;
}

/** 不可去掉的原因：行 = 原因，列 = 障碍类型（每个受影响的对在每一行障碍里只落入一个原因）。 */
function ReasonTable({ title, rows }: { title: string; rows: BarrierRow[] }) {
  const heading = "Why barriers are not removable (pairs)";
  const affected = rows.reduce((n, r) => n + r.affected_pairs, 0);
  const notRemovable = rows.reduce((n, r) => n + r.not_removable, 0);
  if (affected === 0 || notRemovable === 0) {
    return (
      <p className="text-sm">
        <span className="font-semibold">{heading}: </span>
        {affected === 0
          ? "No pair in this scenario has an unresolved barrier."
          : "Every affected pair has an approved measure that could remove the barrier (upper bound)."}
      </p>
    );
  }
  return (
    <ScrollTable label={`Reasons table for ${title}`}>
      <table className="min-w-[44rem] border-collapse text-sm">
        <caption className={CAPTION_CLASS}>{heading}</caption>
        <thead>
          <tr className={HEAD_ROW_CLASS}>
            <th scope="col" className={TH_COL}>
              Reason
            </th>
            {rows.map((r) => (
              <th key={r.key} scope="col" className={TH_COL_NUM}>
                {r.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {NOT_REMOVABLE_REASONS.map((reason) => (
            <tr key={reason} className={ROW_CLASS}>
              <th scope="row" className={TH_ROW}>
                {NOT_REMOVABLE_REASON_TEXT[reason]}
              </th>
              {rows.map((r) => (
                <td key={r.key} className={TD_NUM}>
                  {reasonCount(r, reason)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
  );
}

/** 两列的表格不会比窄屏宽，不加滚动外层。 */
function SummaryTable({ summary }: { summary: BarrierSummary }) {
  const m = summary.summary;
  const items: { key: string; label: string; value: number }[] = [
    { key: "reachable", label: "Reachable now, with support already given (reachable does not mean admitted)", value: m.reachable_now },
    { key: "not-eligible", label: "Not eligible", value: m.not_eligible },
    { key: "unknown", label: "Reachability unknown (eligibility to confirm or information missing)", value: m.reachability_unknown },
    { key: "unresolved", label: "With at least one unresolved barrier", value: m.with_unresolved_barrier },
    {
      key: "resolved",
      label: "With at least one barrier already resolved by support already given (sample)",
      value: m.with_barrier_resolved_by_existing_support,
    },
    {
      key: "could-become",
      label:
        "Could become reachable with approved measures in this scenario (upper bound: ignores capacity, budget, prerequisites and mutual exclusions, including measures that would mean stopping support already given)",
      value: m.could_become_reachable,
    },
  ];
  return (
    <table className="w-full border-collapse text-sm">
      <caption className={CAPTION_CLASS}>Summary (pairs)</caption>
      <thead>
        <tr className={HEAD_ROW_CLASS}>
          <th scope="col" className={TH_COL}>
            Count
          </th>
          <th scope="col" className={TH_COL_NUM}>
            Pairs
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.key} className={ROW_CLASS}>
            <th scope="row" className={TH_ROW}>
              {item.label}
            </th>
            <td className={TD_NUM}>{item.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MissingInfoTable({ summary }: { summary: BarrierSummary }) {
  const m = summary.summary;
  const heading = "What is missing (pairs where reachability is unknown)";
  if (m.reachability_unknown_by_category.every((c) => c.pairs === 0)) {
    return (
      <p className="text-sm">
        <span className="font-semibold">{heading}: </span>No pairs in this scenario.
      </p>
    );
  }
  return (
    <div className="space-y-1">
      <table className="w-full border-collapse text-sm">
        <caption className={CAPTION_CLASS}>{heading}</caption>
        <thead>
          <tr className={HEAD_ROW_CLASS}>
            <th scope="col" className={TH_COL}>
              Kind of information
            </th>
            <th scope="col" className={TH_COL_NUM}>
              Pairs
            </th>
          </tr>
        </thead>
        <tbody>
          {m.reachability_unknown_by_category.map((c) => (
            <tr key={c.category} className={ROW_CLASS}>
              <th scope="row" className={TH_ROW}>
                {c.label}
              </th>
              <td className={TD_NUM}>{c.pairs}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-gray-700">{m.reachability_unknown_note}</p>
    </div>
  );
}

function ScenarioSection({
  id,
  title,
  evaluationDate,
  realOpportunityNote,
  summary,
}: {
  id: string;
  title: string;
  evaluationDate: string;
  realOpportunityNote: string | null;
  summary: BarrierSummary;
}) {
  const headingId = `barriers-${id}`;
  return (
    <section aria-labelledby={headingId} className="space-y-4 rounded border border-gray-300 p-3">
      <div className="space-y-2">
        <h2 id={headingId} className="text-lg font-semibold">
          {title}
        </h2>
        <p className="text-sm">
          Sample students: {summary.student_count}. Opportunities: {summary.opportunity_count}. (Student, opportunity) pairs:{" "}
          {summary.pair_count}. Evaluation date: {evaluationDate}.
        </p>
        {realOpportunityNote !== null && (
          <p role="note" className="rounded border border-amber-700 p-2 text-sm text-amber-950">
            {realOpportunityNote}
          </p>
        )}
        <ul className="list-disc space-y-1 rounded border border-amber-600 bg-amber-50 py-2 pl-6 pr-2 text-sm text-amber-950">
          {summary.short_caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
      <EligibilityTable title={title} summary={summary} />
      <EligibilityDetailTable summary={summary} />
      <div className="space-y-3">
        <BarrierTable title={title} summary={summary} />
        <ReasonTable title={title} rows={summary.barrier_rows} />
      </div>
      <ParticipationTable title={title} summary={summary} />
      <OtherDemands summary={summary} />
      <SummaryTable summary={summary} />
      <MissingInfoTable summary={summary} />
      {/* 完整的注意事项收在 <details> 里；最要紧的几条（short_caveats）在本节顶部一直显示。 */}
      <details>
        <summary className="cursor-pointer py-3 font-semibold">Caveats ({summary.caveats.length})</summary>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-gray-700">
          {summary.caveats.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

type SampleSection = Parameters<typeof ScenarioSection>[0];

/**
 * 选场景：普通的 GET 表单（?scenario=），不需要 JavaScript；场景列表与文字与 What-if 的「Demo scenario (Sample)」相同。
 * 不在改变选择时自动跳转（键盘用户用方向键浏览选项时不会被带走），按「Show scenario」才换。
 */
function ScenarioPicker({ sections, selected }: { sections: SampleSection[]; selected: string }) {
  const position = sections.findIndex((s) => s.id === selected) + 1;
  return (
    <form method="get" action="/organizer/barriers" className="space-y-1">
      <label htmlFor="barriers-scenario" className="block font-medium">
        Demo scenario (Sample)
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <select
          id="barriers-scenario"
          name="scenario"
          defaultValue={selected}
          aria-describedby="barriers-scenario-count"
          className="w-full max-w-full rounded border border-gray-400 bg-white px-2 py-1.5 sm:w-auto sm:flex-1"
        >
          {sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
        <button type="submit" className="rpg-button rpg-button--secondary">
          Show scenario
        </button>
      </div>
      <p id="barriers-scenario-count" className="text-sm text-gray-700">
        Showing scenario {position} of {sections.length}. Each scenario has its own counts.
      </p>
    </form>
  );
}

/** 示例场景的障碍汇总：一次只显示一个场景（?scenario=，缺省第一个），上面是选场景的表单。 */
function SampleBarrierSummary({ sections, selected }: { sections: SampleSection[]; selected: string | null }) {
  const shown = sections.find((s) => s.id === selected) ?? null;
  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <p>
          <Link href="/organizer" className="underline">
            Back to Organizer What-if
          </Link>
        </p>
        <h1 className="text-2xl font-bold">Barrier summary (Sample)</h1>
        <div role="note" className="space-y-1 rounded border-2 border-amber-600 bg-amber-50 p-3 text-amber-950">
          <p className="font-semibold">Sample data. Not a measure of real need.</p>
          <p className="text-sm">This page shows only aggregate counts of (student, opportunity) pairs, never any individual student.</p>
          {/* 用于真实数据前的小数字提醒：收在 <details> 里（页面变短），文字不变。 */}
          <details className="text-sm">
            <summary className="cursor-pointer py-3 font-semibold">Before using real data: small counts</summary>
            <p className="text-sm">
              Counts here are small. With real data, small counts could identify individual students, so a real version would
              need a minimum group size before showing a number.
            </p>
            <p className="mt-1 text-sm">
              The eligibility detail, participation format, team and materials tables would also need small-count suppression
              before any use with real data: they group pairs by profile details and sensitive traits such as citizenship, age,
              student status and home internet, and counting pairs instead of people does not protect them.
            </p>
          </details>
        </div>
        {shown !== null && sections.length > 1 && <ScenarioPicker sections={sections} selected={shown.id} />}
      </header>
      {shown === null ? <p>No sample scenarios available.</p> : <ScenarioSection key={shown.id} {...shown} />}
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
