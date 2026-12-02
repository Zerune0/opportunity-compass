"use client";

/**
 * 导入名单上的障碍汇总（C2，客户端组件）。演示模式下 ?source=imported 时由 ../barriers/barrier-shell 渲染；
 * 正式模式下 /organizer/barriers 只有它（页面的大标题与返回链接由服务器端给）。
 *
 * - 名单：挂载后经 lib/store 读本机保存的名单（./saved-list）；没有名单时只有说明和去导入页的链接，没有表格。
 * - 学生参加什么与措施来自 What-if 第 1 步的设置（./settings，内存里、刷新后没有）：还没有设置或设置没填完时，
 *   说明一句并给去 What-if 第 1 步的链接，不计算。保存的名单本身不能用（saved_list_invalid 等）时说明并给去导入页的链接。
 * - 合格时先显示「Computing…」（role="status"，用 setTimeout 让浏览器先画出来），再算 summarizeImportedBarriers
 *   （lib/joint/barrier-report-imported）→ ./barrier-tables（每个格子都受保护）。设置变了（场景对象变了）时旧结果不再显示。
 * - 最小组规模的规则只在计数小节里说一次（./barrier-tables）。
 * - 名单状态小节下面总有去机会盲点报告（/organizer/blind-spots）的链接（没有名单也能看）。
 * 不 import lib/data、lib/joint/scenarios 或任何 data/*.json（目录机会由服务器端作为 prop 传入）。
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { summarizeImportedBarriers, type ProtectedBarrierSummary } from "@/lib/joint/barrier-report-imported";
import type { Opportunity, OrganizerImportRecord, Scenario } from "@/lib/types";
import { BlindSpotsLink } from "../blind-spots/entry-link";
import { useImportText } from "../import/use-import-text";
import { ImportedBarrierReport } from "./barrier-tables";
import { listProblemLines, needsReimport } from "./present";
import { resolveSettings, useImportedSettings } from "./settings";
import { useSavedList } from "./saved-list";
import { importedHref } from "./source";
import { Computing, ListPanel, ProblemText } from "./ui";

/** 同一个场景对象只算一次。 */
const summaryCache = new WeakMap<Scenario, ProtectedBarrierSummary>();
function summaryFor(scenario: Scenario): ProtectedBarrierSummary {
  let summary = summaryCache.get(scenario);
  if (summary === undefined) {
    summary = summarizeImportedBarriers(scenario);
    summaryCache.set(scenario, summary);
  }
  return summary;
}

export default function ImportedBarriers({ demo, catalog }: { demo: boolean; catalog: Opportunity[] }) {
  const t = useImportText();
  const saved = useSavedList();
  return (
    <div className="space-y-6">
      {demo && (
        <header className="space-y-3">
          <p>
            <Link href={importedHref("/organizer", demo)} className="inline-flex min-h-11 items-center underline">
              {t("import.barriers.back_link")}
            </Link>
          </p>
          <h1 className="text-2xl font-bold">{t("import.barriers.heading")}</h1>
        </header>
      )}
      <ListPanel saved={saved} />
      <BlindSpotsLink />
      {saved.status === "saved" && <BarrierBody demo={demo} catalog={catalog} record={saved.record} today={saved.today} />}
    </div>
  );
}

function BarrierBody({ demo, catalog, record, today }: { demo: boolean; catalog: Opportunity[]; record: OrganizerImportRecord; today: string }) {
  const t = useImportText();
  const settings = useImportedSettings();
  const resolved = useMemo(() => resolveSettings(settings, record.rows, today, catalog), [settings, record, today, catalog]);
  const scenario = resolved.scenario;
  const [computed, setComputed] = useState<{ scenario: Scenario; summary: ProtectedBarrierSummary } | null>(null);
  const summary = computed !== null && computed.scenario === scenario ? computed.summary : null;

  // 先让「Computing…」画出来（setTimeout），再算。
  useEffect(() => {
    if (scenario === null || computed?.scenario === scenario) return;
    const timer = window.setTimeout(() => setComputed({ scenario, summary: summaryFor(scenario) }));
    return () => window.clearTimeout(timer);
  }, [scenario, computed]);

  const listProblems = listProblemLines(resolved);
  return (
    <div className="space-y-6">
      <div role="note" className="rounded border-2 border-amber-600 bg-amber-50 p-3 text-amber-950">
        <p className="text-sm">{t("import.barriers.aggregate")}</p>
      </div>
      {listProblems.length > 0 ? (
        // 保存的名单本身不能用：说明（只有行数，不显示行内容），请主办方重新导入。
        <div className="space-y-2 rounded border-2 border-red-700 p-3">
          <ProblemText id="imported-barriers-list-problem" lines={listProblems} />
          {needsReimport(resolved) && (
            <p>
              <Link href="/organizer/import" className="inline-flex min-h-11 items-center font-semibold underline">
                {t("import.saved.reimport_link")}
              </Link>
            </p>
          )}
        </div>
      ) : scenario === null ? (
        <div className="space-y-2 rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900">
          <p className="font-semibold">{t(settings.edited ? "import.barriers.invalid_settings" : "import.barriers.no_settings")}</p>
          <p>
            <Link href={importedHref("/organizer", demo)} className="inline-flex min-h-11 items-center font-semibold underline">
              {t("import.barriers.step1_link")}
            </Link>
          </p>
        </div>
      ) : summary === null ? (
        <Computing />
      ) : (
        <ImportedBarrierReport summary={summary} evaluationDate={today} />
      )}
    </div>
  );
}
