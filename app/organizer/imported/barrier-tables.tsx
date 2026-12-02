/**
 * 导入名单上的障碍汇总的表格：只接受 lib/joint/barrier-report-imported 的 ProtectedBarrierSummary（受保护的视图类型），
 * 每个计数格子都经 ./ui 的 BandText——只有档位（0、fewer than 10、10–19……），没有确切数。
 * 表与示例页面（../barriers/page.tsx、../barriers/detail-tables.tsx）相同，区别：
 * - 表的形状固定：资格明细、不可去掉的原因、缺失信息三张表总是列出（看不出哪一格是 0）；「为什么」的弹窗每行都有；
 * - 表头不写「共 N 对」之类会带出分组人数的数字；名单的大小（学生、项目与机会、对数）在小节开头照常显示；
 *   现在可达的对数 R0_count（与 What-if 的「Reachable before」、汇总表的「现在可达」同一个档位）也在总数行；
 *   名单不到 10 人时每个计数都是 0 或 fewer than 10；
 * - 说一次「每次改第 1 步的设置都是一次新的查询」（两次查询相比仍可能缩小到小组）；
 * - 每个格子只有一个档位（对数），没有学生数；
 * - 新的文字经 ../import/text；lib 的行名、说明与注意事项经 ../use-sample-text 的 lib()（organizer.lib.* 键，与示例页面同一套
 *   呈现层翻译）显示，认不出的句子（例如导入名单特有的说法）原样显示并标 lang="en"（已去掉「Sample data」两句）。
 * 由客户端组件 ./barriers-imported 渲染（本文件不加 use client）；测试直接用 renderToStaticMarkup 渲染。
 */
import { InfoTip, MoreInfo } from "@/components/rpg/InfoTip";
import { DetailDialog } from "@/components/rpg/DetailDialog";
import { useId } from "react";
import { NOT_REMOVABLE_REASONS, NOT_REMOVABLE_REASON_TEXT } from "@/lib/joint/barrier-report";
import type { ProtectedBarrierRow, ProtectedBarrierSummary } from "@/lib/joint/barrier-report-imported";
import type { CountBand } from "@/lib/joint/bands";
import { renderLine } from "../import/present";
import { useImportText } from "../import/use-import-text";
import { useSampleText } from "../use-sample-text";
import { allSuppressedLine, barrierTotalsLine, eligibilityWhyTitleLine, perQueryLine, protectedRuleLine, reachableNowTotalLine } from "./present";
import { CAPTION_CLASS, HEAD_ROW_CLASS, BandText, ROW_CLASS, ScrollRegion, TD_NUM, TH_COL, TH_COL_NUM, TH_ROW } from "./ui";

/** 没有列出的原因 = 0 个对。 */
const ZERO: CountBand = { kind: "zero" };

/** 整份报告（计数小节）。 */
export function ImportedBarrierReport({ summary, evaluationDate }: { summary: ProtectedBarrierSummary; evaluationDate: string }) {
  const t = useImportText();
  const { lib } = useSampleText();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-4 rounded border border-gray-300 p-3">
      <div className="space-y-2">
        <h2 id={headingId} className="text-lg font-semibold">
          {t("import.barriers.section_heading")}
        </h2>
        <p className="text-sm">{renderLine(t, barrierTotalsLine(summary, evaluationDate))}</p>
        <p className="text-sm">{renderLine(t, reachableNowTotalLine(summary, t))}</p>
        <p className="text-sm font-medium">{renderLine(t, protectedRuleLine())}</p>
        {summary.small_list && <p className="text-sm font-semibold">{renderLine(t, allSuppressedLine(summary.band_width))}</p>}
        <p className="text-sm">{renderLine(t, perQueryLine())}</p>
        {summary.short_caveats.length > 0 && (
          <ul className="list-disc space-y-1 rounded border border-amber-600 bg-amber-50 py-2 pl-6 pr-2 text-sm text-amber-950">
            {summary.short_caveats.map((c) => (
              <li key={c}>{lib(c)}</li>
            ))}
          </ul>
        )}
      </div>
      <EligibilityTable summary={summary} />
      <EligibilityDetailTable summary={summary} />
      <div className="space-y-3">
        <BarrierTable summary={summary} />
        <ReasonTable rows={summary.barrier_rows} />
      </div>
      <ParticipationTable summary={summary} />
      <OtherDemands summary={summary} />
      <SummaryTable summary={summary} />
      <MissingInfoTable summary={summary} />
      <div>
        <h3 className="font-semibold">{t("import.barriers.caveats")}</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-gray-700">
          {summary.caveats.map((c) => (
            <li key={c}>{lib(c)}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Num({ cell }: { cell: CountBand }) {
  return (
    <td className={TD_NUM}>
      <BandText cell={cell} />
    </td>
  );
}

function EligibilityTable({ summary }: { summary: ProtectedBarrierSummary }) {
  const t = useImportText();
  const { lib, libString, t: ot } = useSampleText();
  return (
    <div className="space-y-1">
      <ScrollRegion label={t("import.barriers.eligibility.region")}>
        <table className="min-w-[44rem] border-collapse text-sm">
          <caption className={CAPTION_CLASS}>{t("import.barriers.eligibility.caption")}</caption>
          <thead>
            <tr className={HEAD_ROW_CLASS}>
              <th scope="col" className={TH_COL}>
                {t("import.barriers.eligibility.col_status")}
              </th>
              <th scope="col" className={`${TH_COL_NUM} whitespace-nowrap`}>
                {t("import.report.pairs")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.barriers.eligibility.col_unresolved")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.barriers.eligibility.col_could")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.barriers.eligibility.col_cannot")}
              </th>
              <th scope="col" className={`${TH_COL} whitespace-nowrap`}>
                {t("import.barriers.eligibility.col_why")}
              </th>
            </tr>
          </thead>
          <tbody>
            {summary.eligibility.map((e) => (
              <tr key={e.status} className={ROW_CLASS}>
                <th scope="row" className={TH_ROW}>
                  {lib(e.label)}
                </th>
                <Num cell={e.pairs} />
                <Num cell={e.with_unresolved_barrier} />
                <Num cell={e.could_become_reachable} />
                <Num cell={e.not_removable} />
                <td className="py-1">
                  {/* 每行都有（有没有这个按钮不能透露这一格是不是 0）。 */}
                  <DetailDialog label={t("import.report.read_why")} subject={libString(e.label)} title={renderLine(t, eligibilityWhyTitleLine(libString(e.label)))}>
                    <p>{lib(e.not_removable_reason)}</p>
                  </DetailDialog>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <MoreInfo summary={ot("organizer.barriers.how_to_read")} className="text-sm text-gray-700"><p>{lib(summary.eligibility_note)}</p></MoreInfo>
    </div>
  );
}

function EligibilityDetailTable({ summary }: { summary: ProtectedBarrierSummary }) {
  const t = useImportText();
  const { lib, t: ot } = useSampleText();
  return (
    <div className="space-y-1">
      <table className="w-full border-collapse text-sm">
        <caption className={CAPTION_CLASS}>{t("import.barriers.detail.caption")}</caption>
        <thead>
          <tr className={HEAD_ROW_CLASS}>
            <th scope="col" className={TH_COL}>
              {t("import.barriers.detail.col_type")}
            </th>
            <th scope="col" className={TH_COL_NUM}>
              {t("import.barriers.detail.col_not_eligible")}
            </th>
            <th scope="col" className={TH_COL_NUM}>
              {t("import.barriers.detail.col_unknown")}
            </th>
          </tr>
        </thead>
        <tbody>
          {summary.eligibility_detail.map((d) => (
            <tr key={d.requirement_type} className={ROW_CLASS}>
              <th scope="row" className={TH_ROW}>
                {lib(d.label)}
              </th>
              <Num cell={d.not_eligible_pairs} />
              <Num cell={d.unknown_pairs} />
            </tr>
          ))}
        </tbody>
      </table>
      <MoreInfo summary={ot("organizer.barriers.how_to_read")} className="text-sm text-gray-700"><p>{lib(summary.eligibility_detail_note)}</p></MoreInfo>
    </div>
  );
}

function BarrierTable({ summary }: { summary: ProtectedBarrierSummary }) {
  const t = useImportText();
  const { lib, t: ot } = useSampleText();
  return (
    <div className="space-y-1">
      <ScrollRegion label={t("import.barriers.barrier.region")}>
        <table className="min-w-[40rem] border-collapse text-sm">
          <caption className={CAPTION_CLASS}>{t("import.barriers.barrier.caption")}</caption>
          <thead>
            <tr className={HEAD_ROW_CLASS}>
              <th scope="col" className={TH_COL}>
                {t("import.barriers.barrier.col_barrier")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.barriers.barrier.col_affected")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.barriers.barrier.col_removable")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.barriers.barrier.col_not_removable")}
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
                <Num cell={r.affected_pairs} />
                <Num cell={r.removable_by_approved_measure} />
                <Num cell={r.not_removable} />
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <p className="text-sm font-medium text-amber-950">
        {ot("organizer.barriers.upper_bound_short")}
        <InfoTip label={ot("organizer.barriers.tip.upper_bound")}>{lib(summary.upper_bound_note)}</InfoTip>
      </p>
    </div>
  );
}

/** 每行障碍按原因键取格子（不靠数组下标）；找不到时当作不显示。 */
function reasonCell(row: ProtectedBarrierRow, reason: (typeof NOT_REMOVABLE_REASONS)[number]): CountBand {
  return row.not_removable_by_reason.find((x) => x.reason === reason)?.pairs ?? ZERO;
}

/** 不可去掉的原因：行 = 原因，列 = 障碍类型。总是列出（形状固定）。 */
function ReasonTable({ rows }: { rows: ProtectedBarrierRow[] }) {
  const t = useImportText();
  const { lib } = useSampleText();
  return (
    <ScrollRegion label={t("import.barriers.reason.region")}>
      <table className="min-w-[44rem] border-collapse text-sm">
        <caption className={CAPTION_CLASS}>{t("import.barriers.reason.caption")}</caption>
        <thead>
          <tr className={HEAD_ROW_CLASS}>
            <th scope="col" className={TH_COL}>
              {t("import.barriers.reason.col_reason")}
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
                <Num key={r.key} cell={reasonCell(r, reason)} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

/** 不适用的格子：屏幕上显示「—」，读屏软件读「not applicable」。 */
function NotApplicable() {
  const t = useImportText();
  return (
    <td className={TD_NUM}>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{t("import.barriers.not_applicable")}</span>
    </td>
  );
}

function OptionalNum({ cell }: { cell: CountBand | undefined }) {
  return cell === undefined ? <NotApplicable /> : <Num cell={cell} />;
}

function ParticipationTable({ summary }: { summary: ProtectedBarrierSummary }) {
  const t = useImportText();
  const { lib, t: ot } = useSampleText();
  const p = summary.participation;
  return (
    <div className="space-y-1">
      <ScrollRegion label={t("import.barriers.participation.region")}>
        <table className="min-w-[44rem] border-collapse text-sm">
          <caption className={CAPTION_CLASS}>{t("import.barriers.participation.caption")}</caption>
          <thead>
            <tr className={HEAD_ROW_CLASS}>
              <th scope="col" className={TH_COL}>
                {t("import.barriers.participation.col_format")}
              </th>
              <th scope="col" className={`${TH_COL_NUM} whitespace-nowrap`}>
                {t("import.report.pairs")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.barriers.participation.col_transport_limited")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.barriers.participation.col_transport_missing")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.barriers.participation.col_internet")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.barriers.participation.col_devices")}
              </th>
            </tr>
          </thead>
          <tbody>
            {p.rows.map((r) => (
              <tr key={r.format} className={ROW_CLASS}>
                <th scope="row" className={TH_ROW}>
                  {lib(r.label)}
                </th>
                <Num cell={r.pairs} />
                <OptionalNum cell={r.transport_limited_or_none} />
                <OptionalNum cell={r.transport_not_recorded} />
                <OptionalNum cell={r.home_internet_not_listed} />
                <OptionalNum cell={r.devices_not_recorded} />
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <MoreInfo summary={ot("organizer.barriers.how_to_read")} className="text-sm text-gray-700">
        <ul className="list-disc space-y-1 pl-5">
          <li>{lib(p.note)}</li>
          <li>{t("import.barriers.participation.dash")}</li>
          <li>{lib(p.transport_note)}</li>
          <li>{lib(p.internet_note)}</li>
        </ul>
      </MoreInfo>
    </div>
  );
}

function DemandTable({
  caption,
  firstColumn,
  rows,
  note,
}: {
  caption: string;
  firstColumn: string;
  rows: { key: string; label: string; pairs: CountBand; eligible_pairs: CountBand }[];
  note: string;
}) {
  const t = useImportText();
  const { lib, t: ot } = useSampleText();
  return (
    <div className="space-y-1">
      <table className="w-full border-collapse text-sm">
        <caption className={CAPTION_CLASS}>{caption}</caption>
        <thead>
          <tr className={HEAD_ROW_CLASS}>
            <th scope="col" className={TH_COL}>
              {firstColumn}
            </th>
            <th scope="col" className={`${TH_COL_NUM} whitespace-nowrap`}>
              {t("import.report.pairs")}
            </th>
            <th scope="col" className={TH_COL_NUM}>
              {t("import.barriers.col_of_which_eligible")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className={ROW_CLASS}>
              <th scope="row" className={TH_ROW}>
                {lib(r.label)}
              </th>
              <Num cell={r.pairs} />
              <Num cell={r.eligible_pairs} />
            </tr>
          ))}
        </tbody>
      </table>
      <MoreInfo summary={ot("organizer.barriers.how_to_read")} className="text-sm text-gray-700"><p>{lib(note)}</p></MoreInfo>
    </div>
  );
}

function OtherDemands({ summary }: { summary: ProtectedBarrierSummary }) {
  const t = useImportText();
  const { lib, t: ot } = useSampleText();
  const d = summary.other_demands;
  return (
    <div className="space-y-3">
      <div>
        <h3 className="font-semibold">{t("import.barriers.other.heading")}</h3>
        <p className="text-sm text-gray-700">
          {ot("organizer.barriers.other_short")}
          <InfoTip label={ot("organizer.barriers.tip.other")}>{lib(d.note)}</InfoTip>
        </p>
      </div>
      <DemandTable
        caption={t("import.barriers.team.caption")}
        firstColumn={t("import.barriers.team.col")}
        rows={d.team_requirement.map((r) => ({ key: r.status, label: r.label, pairs: r.pairs, eligible_pairs: r.eligible_pairs }))}
        note={d.team_requirement_note}
      />
      <DemandTable
        caption={t("import.barriers.materials.caption")}
        firstColumn={t("import.barriers.materials.col")}
        rows={d.materials.map((r) => ({ key: r.band, label: r.label, pairs: r.pairs, eligible_pairs: r.eligible_pairs }))}
        note={d.materials_note}
      />
    </div>
  );
}

/** 两列的表格不会比窄屏宽，不加滚动外层。 */
function SummaryTable({ summary }: { summary: ProtectedBarrierSummary }) {
  const t = useImportText();
  const m = summary.summary;
  const items: { key: string; label: string; cell: CountBand }[] = [
    { key: "reachable", label: t("import.barriers.summary.reachable"), cell: m.reachable_now },
    { key: "not-eligible", label: t("import.barriers.summary.not_eligible"), cell: m.not_eligible },
    { key: "unknown", label: t("import.barriers.summary.unknown"), cell: m.reachability_unknown },
    { key: "unresolved", label: t("import.barriers.summary.unresolved"), cell: m.with_unresolved_barrier },
    { key: "resolved", label: t("import.barriers.summary.resolved"), cell: m.with_barrier_resolved_by_existing_support },
    { key: "could-become", label: t("import.barriers.summary.could"), cell: m.could_become_reachable },
  ];
  return (
    <table className="w-full border-collapse text-sm">
      <caption className={CAPTION_CLASS}>{t("import.barriers.summary.caption")}</caption>
      <thead>
        <tr className={HEAD_ROW_CLASS}>
          <th scope="col" className={TH_COL}>
            {t("import.barriers.summary.col_count")}
          </th>
          <th scope="col" className={`${TH_COL_NUM} whitespace-nowrap`}>
            {t("import.report.pairs")}
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.key} className={ROW_CLASS}>
            <th scope="row" className={TH_ROW}>
              {item.label}
            </th>
            <Num cell={item.cell} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 缺失信息：总是列出（形状固定）。 */
function MissingInfoTable({ summary }: { summary: ProtectedBarrierSummary }) {
  const t = useImportText();
  const { lib, t: ot } = useSampleText();
  const m = summary.summary;
  return (
    <div className="space-y-1">
      <table className="w-full border-collapse text-sm">
        <caption className={CAPTION_CLASS}>{t("import.barriers.missing.caption")}</caption>
        <thead>
          <tr className={HEAD_ROW_CLASS}>
            <th scope="col" className={TH_COL}>
              {t("import.barriers.missing.col")}
            </th>
            <th scope="col" className={`${TH_COL_NUM} whitespace-nowrap`}>
              {t("import.report.pairs")}
            </th>
          </tr>
        </thead>
        <tbody>
          {m.reachability_unknown_by_category.map((c) => (
            <tr key={c.category} className={ROW_CLASS}>
              <th scope="row" className={TH_ROW}>
                {lib(c.label)}
              </th>
              <Num cell={c.pairs} />
            </tr>
          ))}
        </tbody>
      </table>
      <MoreInfo summary={ot("organizer.barriers.how_to_read")} className="text-sm text-gray-700"><p>{lib(m.reachability_unknown_note)}</p></MoreInfo>
    </div>
  );
}
