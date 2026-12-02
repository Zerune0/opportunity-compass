"use client";

/**
 * 示例场景的障碍汇总（客户端组件，跟随站点语言）。./page.tsx（服务器组件）在服务器端算好每个场景的
 * summarizeBarriers 结果（只有人数与固定英文文字），连同场景标题、评估日期与 realOpportunityNote 作为 props 传进来；
 * 这里只渲染。场景与学生对象不会进入浏览器（props 里没有）。
 *
 * 多语言：界面文字是目录键 organizer.barriers.*（与导入名单障碍汇总相同的文字直接用 import.barriers.* 键）；
 * lib 的固定英文（行标签、说明、注意事项）经 ../sample-text 的呈现层翻译，认不出的原样显示、标 lang="en"。
 * 场景标题按 id 查目录。英文页面的标记与以前相同（lib/joint/barrier-report.test.ts 检查）。
 */
import { InfoTip, MoreInfo } from "@/components/rpg/InfoTip";
import { DetailDialog } from "@/components/rpg/DetailDialog";
import Link from "next/link";
import { NOT_REMOVABLE_REASONS, NOT_REMOVABLE_REASON_TEXT } from "@/lib/joint/barrier-report";
import type { BarrierRow, BarrierSummary } from "@/lib/joint/barrier-report";
import { useImportText } from "../import/use-import-text";
import { byId } from "../sample-text";
import { useSampleText } from "../use-sample-text";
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

export interface SampleSection {
  id: string;
  title: string;
  evaluationDate: string;
  realOpportunityNote: string | null;
  summary: BarrierSummary;
}

function EligibilityTable({ title, summary }: { title: string; summary: BarrierSummary }) {
  const { t, lib, libString } = useSampleText();
  const importT = useImportText();
  return (
    <div className="space-y-1">
      <ScrollTable label={t("organizer.barriers.eligibility_region", { title })}>
        <table className="min-w-[44rem] border-collapse text-sm">
          <caption className={CAPTION_CLASS}>{importT("import.barriers.eligibility.caption")}</caption>
          <thead>
            <tr className={HEAD_ROW_CLASS}>
              <th scope="col" className={TH_COL}>
                {importT("import.barriers.eligibility.col_status")}
              </th>
              <th scope="col" className={`${TH_COL_NUM} whitespace-nowrap`}>
                {t("organizer.barriers.pairs")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {importT("import.barriers.eligibility.col_unresolved")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("organizer.barriers.col_could")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("organizer.barriers.col_cannot")}
              </th>
              <th scope="col" className={`${TH_COL} whitespace-nowrap`}>
                {importT("import.barriers.eligibility.col_why")}
              </th>
            </tr>
          </thead>
          <tbody>
            {summary.eligibility.map((e) => (
              <tr key={e.status} className={ROW_CLASS}>
                <th scope="row" className={TH_ROW}>
                  {lib(e.label)}
                </th>
                <td className={TD_NUM}>{e.pairs}</td>
                <td className={TD_NUM}>{e.with_unresolved_barrier}</td>
                <td className={TD_NUM}>{e.could_become_reachable}</td>
                <td className={TD_NUM}>{e.not_removable}</td>
                <td className="py-1">
                  {e.not_removable > 0 ? (
                    <DetailDialog
                      label={t("organizer.ui.read_why")}
                      subject={libString(e.label)}
                      title={t("organizer.barriers.why_title", { status: libString(e.label) })}
                    >
                      <p>{lib(e.not_removable_reason)}</p>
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
      <MoreInfo summary={t("organizer.barriers.how_to_read")} className="text-sm text-gray-700"><p>{lib(summary.eligibility_note)}</p></MoreInfo>
    </div>
  );
}

function BarrierTable({ title, summary }: { title: string; summary: BarrierSummary }) {
  const { t, lib } = useSampleText();
  const importT = useImportText();
  return (
    <div className="space-y-1">
      <ScrollTable label={t("organizer.barriers.barrier_region", { title })}>
        <table className="min-w-[40rem] border-collapse text-sm">
          <caption className={CAPTION_CLASS}>{importT("import.barriers.barrier.caption")}</caption>
          <thead>
            <tr className={HEAD_ROW_CLASS}>
              <th scope="col" className={TH_COL}>
                {importT("import.barriers.barrier.col_barrier")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {importT("import.barriers.barrier.col_affected")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("organizer.barriers.col_removable")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("organizer.barriers.col_not_removable")}
              </th>
            </tr>
          </thead>
          <tbody>
            {summary.barrier_rows.map((r) => (
              <tr key={r.key} className={ROW_CLASS}>
                <th scope="row" className={TH_ROW}>
                  <span className="font-medium">{lib(r.label)}</span>
                  <span className="block text-xs text-gray-600">{lib(r.description)}</span>
                </th>
                <td className={TD_NUM}>{r.affected_pairs}</td>
                <td className={TD_NUM}>{r.removable_by_approved_measure}</td>
                <td className={TD_NUM}>{r.not_removable}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollTable>
      <p className="text-sm font-medium text-amber-950">
        {t("organizer.barriers.upper_bound_short")}
        <InfoTip label={t("organizer.barriers.tip.upper_bound")}>{lib(summary.upper_bound_note)}</InfoTip>
      </p>
    </div>
  );
}

/** 每行障碍按原因键取数（不靠数组下标）。 */
function reasonCount(row: BarrierRow, reason: (typeof NOT_REMOVABLE_REASONS)[number]): number {
  return row.not_removable_by_reason.find((x) => x.reason === reason)?.pairs ?? 0;
}

/** 不可去掉的原因：行 = 原因，列 = 障碍类型（每个受影响的对在每一行障碍里只落入一个原因）。 */
function ReasonTable({ title, rows }: { title: string; rows: BarrierRow[] }) {
  const { t, lib } = useSampleText();
  const importT = useImportText();
  const heading = importT("import.barriers.reason.caption");
  const affected = rows.reduce((n, r) => n + r.affected_pairs, 0);
  const notRemovable = rows.reduce((n, r) => n + r.not_removable, 0);
  if (affected === 0 || notRemovable === 0) {
    return (
      <p className="text-sm">
        <span className="font-semibold">{t("organizer.barriers.heading_colon", { heading })}</span>
        {affected === 0 ? t("organizer.barriers.reason_none") : t("organizer.barriers.reason_all_removable")}
      </p>
    );
  }
  return (
    <ScrollTable label={t("organizer.barriers.reason_region", { title })}>
      <table className="min-w-[44rem] border-collapse text-sm">
        <caption className={CAPTION_CLASS}>{heading}</caption>
        <thead>
          <tr className={HEAD_ROW_CLASS}>
            <th scope="col" className={TH_COL}>
              {importT("import.barriers.reason.col_reason")}
            </th>
            {rows.map((r) => (
              <th key={r.key} scope="col" className={TH_COL_NUM}>
                {lib(r.label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {NOT_REMOVABLE_REASONS.map((reason) => (
            <tr key={reason} className={ROW_CLASS}>
              <th scope="row" className={TH_ROW}>
                {lib(NOT_REMOVABLE_REASON_TEXT[reason])}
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
  const { t } = useSampleText();
  const importT = useImportText();
  const m = summary.summary;
  const items: { key: string; label: string; value: number }[] = [
    { key: "reachable", label: t("organizer.barriers.summary.reachable"), value: m.reachable_now },
    { key: "not-eligible", label: importT("import.barriers.summary.not_eligible"), value: m.not_eligible },
    { key: "unknown", label: importT("import.barriers.summary.unknown"), value: m.reachability_unknown },
    { key: "unresolved", label: importT("import.barriers.summary.unresolved"), value: m.with_unresolved_barrier },
    { key: "resolved", label: t("organizer.barriers.summary.resolved"), value: m.with_barrier_resolved_by_existing_support },
    { key: "could-become", label: t("organizer.barriers.summary.could"), value: m.could_become_reachable },
  ];
  return (
    <table className="w-full border-collapse text-sm">
      <caption className={CAPTION_CLASS}>{importT("import.barriers.summary.caption")}</caption>
      <thead>
        <tr className={HEAD_ROW_CLASS}>
          <th scope="col" className={TH_COL}>
            {t("organizer.barriers.summary.col_what")}
          </th>
          <th scope="col" className={`${TH_COL_NUM} whitespace-nowrap`}>
            {t("organizer.barriers.pairs")}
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
  const { t, lib } = useSampleText();
  const importT = useImportText();
  const m = summary.summary;
  const heading = importT("import.barriers.missing.caption");
  if (m.reachability_unknown_by_category.every((c) => c.pairs === 0)) {
    return (
      <p className="text-sm">
        <span className="font-semibold">{t("organizer.barriers.heading_colon", { heading })}</span>{t("organizer.barriers.no_pairs")}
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
              {importT("import.barriers.missing.col")}
            </th>
            <th scope="col" className={`${TH_COL_NUM} whitespace-nowrap`}>
              {t("organizer.barriers.pairs")}
            </th>
          </tr>
        </thead>
        <tbody>
          {m.reachability_unknown_by_category.map((c) => (
            <tr key={c.category} className={ROW_CLASS}>
              <th scope="row" className={TH_ROW}>
                {lib(c.label)}
              </th>
              <td className={TD_NUM}>{c.pairs}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <MoreInfo summary={t("organizer.barriers.how_to_read")} className="text-sm text-gray-700"><p>{lib(m.reachability_unknown_note)}</p></MoreInfo>
    </div>
  );
}

function ScenarioSection({ id, title: englishTitle, evaluationDate, realOpportunityNote, summary }: SampleSection) {
  const { t, locale, lib } = useSampleText();
  const title = byId(locale, `organizer.scenario.${id}.title`, englishTitle).text;
  const headingId = `barriers-${id}`;
  return (
    <section aria-labelledby={headingId} className="space-y-4 rounded border border-gray-300 p-3">
      <div className="space-y-2">
        <h2 id={headingId} className="text-lg font-semibold">
          {title}
        </h2>
        <p className="text-sm">
          {t("organizer.barriers.counts_line", {
            students: summary.student_count,
            opportunities: summary.opportunity_count,
            pairs: summary.pair_count,
            date: evaluationDate,
          })}
        </p>
        {realOpportunityNote !== null && (
          <p role="note" className="rounded border border-amber-700 p-2 text-sm text-amber-950">
            {lib(realOpportunityNote)}
          </p>
        )}
        <ul className="list-disc space-y-1 rounded border border-amber-600 bg-amber-50 py-2 pl-6 pr-2 text-sm text-amber-950">
          {summary.short_caveats.map((c) => (
            <li key={c}>{lib(c)}</li>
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
        <summary className="cursor-pointer py-3 font-semibold">{t("organizer.barriers.caveats", { count: summary.caveats.length })}</summary>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-gray-700">
          {summary.caveats.map((c) => (
            <li key={c}>{lib(c)}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

/**
 * 选场景：普通的 GET 表单（?scenario=），不需要 JavaScript；场景列表与文字与 What-if 的「Demo scenario (Sample)」相同。
 * 不在改变选择时自动跳转（键盘用户用方向键浏览选项时不会被带走），按「Show scenario」才换。
 */
function ScenarioPicker({ sections, selected }: { sections: SampleSection[]; selected: string }) {
  const { t, locale } = useSampleText();
  const position = sections.findIndex((s) => s.id === selected) + 1;
  return (
    <form method="get" action="/organizer/barriers" className="space-y-1">
      <label htmlFor="barriers-scenario" className="block font-medium">
        {t("organizer.ui.scenario_select")}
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
              {byId(locale, `organizer.scenario.${s.id}.title`, s.title).text}
            </option>
          ))}
        </select>
        <button type="submit" className="rpg-button rpg-button--secondary">
          {t("organizer.barriers.show_scenario")}
        </button>
      </div>
      <p id="barriers-scenario-count" className="text-sm text-gray-700">
        {t("organizer.barriers.showing", { position, total: sections.length })}
      </p>
    </form>
  );
}

/** 示例场景的障碍汇总：一次只显示一个场景（?scenario=，缺省第一个），上面是选场景的表单。 */
export default function SampleBarrierSummary({ sections, selected }: { sections: SampleSection[]; selected: string | null }) {
  const { t, locale } = useSampleText();
  const shown = sections.find((s) => s.id === selected) ?? null;
  return (
    <div className="space-y-6" lang={locale === "en" ? undefined : locale}>
      <header className="space-y-3">
        <p>
          <Link href="/organizer" className="underline">
            {t("organizer.barriers.back")}
          </Link>
        </p>
        <h1 className="text-2xl font-bold">{t("organizer.barriers.heading")}</h1>
        <div role="note" className="space-y-1 rounded border-2 border-amber-600 bg-amber-50 p-3 text-amber-950">
          <p className="font-semibold">{t("organizer.barriers.sample_note")}</p>
          <p className="text-sm">{t("organizer.barriers.aggregate")}</p>
          {/* 用于真实数据前的小数字提醒：收在 <details> 里（页面变短），文字不变。 */}
          <details className="text-sm">
            <summary className="cursor-pointer py-3 font-semibold">{t("organizer.barriers.small_counts")}</summary>
            <p className="text-sm">
              {t("organizer.barriers.small_counts_1")}
            </p>
            <p className="mt-1 text-sm">
              {t("organizer.barriers.small_counts_2")}
            </p>
          </details>
        </div>
        {shown !== null && sections.length > 1 && <ScenarioPicker sections={sections} selected={shown.id} />}
      </header>
      {shown === null ? <p>{t("organizer.ui.no_scenarios")}</p> : <ScenarioSection key={shown.id} {...shown} />}
    </div>
  );
}
