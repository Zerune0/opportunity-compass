"use client";

/**
 * 机会盲点报告（C3，客户端组件）：/organizer/blind-spots 的正文（演示模式与正式模式相同；页面的大标题与返回链接由
 * 服务器端的 ./page.tsx 给）。
 *
 * - 页头说明：只列「值得进一步了解的地方」，从不下结论（这句始终可见）；较长的两句——计数只含在官方网站上核对过的
 *   机会，没收录不等于没有；名单是自己的学生，不代表当地需求，这页也不拿本站的注册人数当需求——放进旁边的 InfoTip
 *   （内容一直在标记里，打印时完整显示）；评估日（读到今天的日期之后才显示日期）。
 * - 名单：挂载后经 lib/store 读本机保存的名单（../imported/saved-list，同时取今天的日期）。没有名单时照样出目录部分；
 *   名单状态小节（../imported/ui 的 ListPanel）有导入日期与人数，以及去导入页的链接。
 * - 读到之后先显示「Computing…」（role="status"），用 setTimeout 让浏览器先画出来，再算 buildBlindSpotReport →
 *   ./report-view。名单或日期变了（别的标签页改了存储、页面从往返缓存恢复）时旧结果不再显示、重新算。
 * 目录机会由服务器端精简后作为 prop 传入（./catalog-input）；本文件不 import lib/data、示例场景或 data/*.json，
 * 不直接碰浏览器存储，不读时钟。
 */
import { useEffect, useState } from "react";
import { InfoTip } from "@/components/rpg/InfoTip";
import { useTranslation } from "@/components/rpg/translation";
import { buildBlindSpotReport, type BlindSpotReport } from "@/lib/blind-spots";
import { renderLine } from "../import/present";
import { useImportText } from "../import/use-import-text";
import { useSavedList, type SavedListState } from "../imported/saved-list";
import { Computing, ListPanel } from "../imported/ui";
import type { BlindSpotOpportunity } from "./catalog-input";
import { deadlineIntroLine } from "./present";
import { BlindSpotReportView } from "./report-view";

type ReadState = Exclude<SavedListState, { status: "checking" }>;

function reportFor(catalog: readonly BlindSpotOpportunity[], saved: ReadState): BlindSpotReport {
  return buildBlindSpotReport({
    opportunities: catalog,
    evaluation_date: saved.today,
    roster: saved.status === "saved" ? saved.record : null,
  });
}

export default function BlindSpots({ catalog }: { catalog: BlindSpotOpportunity[] }) {
  const t = useImportText();
  const { t: ot } = useTranslation();
  const saved = useSavedList();
  // 算好的报告（连同算它用的名单状态）：名单状态变了，旧报告就不显示。
  const [computed, setComputed] = useState<{ saved: SavedListState; report: BlindSpotReport } | null>(null);
  const report = computed !== null && computed.saved === saved ? computed.report : null;

  // 先让「Computing…」画出来（setTimeout），再算。
  useEffect(() => {
    if (saved.status === "checking" || computed?.saved === saved) return;
    const timer = window.setTimeout(() => setComputed({ saved, report: reportFor(catalog, saved) }));
    return () => window.clearTimeout(timer);
  }, [saved, computed, catalog]);

  return (
    <div className="space-y-6">
      <div role="note" className="space-y-1 rounded border-2 border-amber-600 bg-amber-50 p-3 text-amber-950">
        <p className="font-semibold">
          {t("import.blindspots.intro.leads")}{" "}
          <InfoTip label={ot("organizer.ui.tip.blindspot_counts")} className="font-normal">
            {t("import.blindspots.intro.catalog_only")} {t("import.blindspots.intro.not_demand")}
          </InfoTip>
        </p>
        <p className="text-sm">{renderLine(t, deadlineIntroLine(saved.status === "checking" ? null : saved.today))}</p>
      </div>
      <ListPanel saved={saved} />
      {saved.status === "none" && <p className="text-sm">{t("import.blindspots.list.none_hint")}</p>}
      {saved.status !== "checking" && (report === null ? <Computing /> : <BlindSpotReportView report={report} />)}
    </div>
  );
}
