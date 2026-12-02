/**
 * 机会盲点报告的渲染（C3）：只接受 lib/blind-spots 的 BlindSpotReport（代码 + 参数 + 计数），文字经 ./present 与
 * ../import/text。由客户端组件 ./blind-spots 渲染（本文件不加 use client）；测试直接用 renderToStaticMarkup 渲染。
 *
 * 顺序：
 * 1. 结论框：目录数据不足时是「Not enough data to point to any gap yet」（不显示任何发现，写明依据：计入几条、至少
 *    要几条、评估日、没计入的条数）；数据够时是「Places worth a closer look」，每条发现下面有「Based on」逐条依据。
 * 2. 名单的地区对照（有名单时）：名单不到 10 人只说明不做；否则每个地区一行，学生数经 ../imported/ui 的
 *    ProtectedCountText（不显示时是「Too few to show」），表下是最小人数规则（import.protected.rule）。
 * 3. 不下结论的地方（not_concluded 逐条）。
 * 4. 目录分布表（总是给出，如实的计数）：按形式、类别 × 形式、按地区（+ 线上机会按地区要求）、没计入的。
 * 每张表都有 caption、表头有 scope；可能比窄屏宽的表放在横向滚动区域里（../imported/ui 的 ScrollRegion）。
 */
import { useId } from "react";
import type { Basis, BlindSpotReport, CatalogDistribution, Finding, NotConcluded, RegionRef, RosterComparison } from "@/lib/blind-spots";
import { renderLine } from "../import/present";
import { useImportText } from "../import/use-import-text";
import { protectedRuleLine } from "../imported/present";
import { CAPTION_CLASS, HEAD_ROW_CLASS, ProtectedCountText, ROW_CLASS, ScrollRegion, TD_NUM, TH_COL, TH_COL_NUM, TH_ROW } from "../imported/ui";
import {
  EXCLUDED_ORDER,
  FORMAT_KEY,
  FORMAT_ORDER,
  ONLINE_REQUIREMENT_KEY,
  ONLINE_REQUIREMENT_ORDER,
  ROSTER_STATUS_KEY,
  basisLine,
  catalogBasis,
  catalogTotalsLine,
  categoryLabel,
  excludedLabelLine,
  findingDetailLines,
  findingTitleLine,
  notConcludedLine,
  placeTable,
  placeText,
  rosterTooSmallLine,
  zeroStatesLine,
} from "./present";

const SECTION_HEADING = "text-lg font-semibold";
const TH_ROW_TOTAL = "py-1 pr-3 text-left font-semibold";
const TD_NUM_TOTAL = "py-1 pr-3 text-right font-semibold tabular-nums";

/** 整份报告。 */
export function BlindSpotReportView({ report }: { report: BlindSpotReport }) {
  return (
    <div className="space-y-8">
      {report.catalog.status === "insufficient" ? <NotEnoughData report={report} /> : <Findings findings={report.findings} />}
      {report.roster !== null && <RosterSection roster={report.roster} />}
      {report.not_concluded.length > 0 && <NotConcludedSection items={report.not_concluded} />}
      <CatalogTables report={report} />
    </div>
  );
}

/** 「Based on:」与逐条依据（列表由标签命名）。 */
function BasisList({ basis }: { basis: Basis[] }) {
  const t = useImportText();
  const labelId = useId();
  return (
    <div className="space-y-1">
      <p id={labelId} className="text-sm font-semibold">
        {t("import.blindspots.based_on")}
      </p>
      <ul aria-labelledby={labelId} className="list-disc space-y-1 pl-5 text-sm">
        {basis.map((b, i) => (
          <li key={`${b.code}-${i}`}>{renderLine(t, basisLine(b, t))}</li>
        ))}
      </ul>
    </div>
  );
}

/** 目录数据不足：醒目但不吓人（灰框、没有警告色），不显示任何发现，写明依据。 */
function NotEnoughData({ report }: { report: BlindSpotReport }) {
  const t = useImportText();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-2 rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900">
      <h2 id={headingId} className={SECTION_HEADING}>
        {t("import.blindspots.insufficient.heading")}
      </h2>
      <p>{t("import.blindspots.insufficient.body")}</p>
      <BasisList basis={catalogBasis(report)} />
      <p className="text-sm">{t("import.blindspots.insufficient.tables")}</p>
    </section>
  );
}

/** 数据够：值得进一步了解的地方（每条一个列表项，标题 + 说明 + 依据）。 */
function Findings({ findings }: { findings: Finding[] }) {
  const t = useImportText();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className={SECTION_HEADING}>
        {t("import.blindspots.findings.heading")}
      </h2>
      {findings.length === 0 ? (
        <p>{t("import.blindspots.findings.none")}</p>
      ) : (
        <>
          <p className="text-sm">{t("import.blindspots.findings.intro")}</p>
          <ul className="space-y-3">
            {findings.map((f, i) => (
              <FindingItem key={`${f.code}-${i}`} finding={f} />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function FindingItem({ finding }: { finding: Finding }) {
  const t = useImportText();
  return (
    <li className="space-y-2 rounded border border-gray-300 p-3">
      <h3 className="font-semibold">{renderLine(t, findingTitleLine(finding, t))}</h3>
      {findingDetailLines(finding).map((line, i) => (
        <p key={i} className="text-sm">
          {renderLine(t, line)}
        </p>
      ))}
      <BasisList basis={finding.basis} />
    </li>
  );
}

const regionKeyOf = (r: RegionRef): string => (r.kind === "us_state" ? `us_state:${r.state}` : r.kind === "country" ? `country:${r.country}` : "unknown");

/** 名单的地区对照（有名单时）。 */
function RosterSection({ roster }: { roster: RosterComparison }) {
  const t = useImportText();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h2 id={headingId} className={SECTION_HEADING}>
        {t("import.blindspots.roster.heading")}
      </h2>
      <p className="text-sm">{t("import.blindspots.roster.intro")}</p>
      {roster.status === "insufficient" ? (
        <p className="font-medium">{renderLine(t, rosterTooSmallLine(roster))}</p>
      ) : (
        <>
          <ScrollRegion label={t("import.blindspots.roster.region")}>
            <table className="min-w-[44rem] border-collapse text-sm">
              <caption className={CAPTION_CLASS}>{t("import.blindspots.roster.caption")}</caption>
              <thead>
                <tr className={HEAD_ROW_CLASS}>
                  <th scope="col" className={TH_COL}>
                    {t("import.blindspots.roster.col_place")}
                  </th>
                  <th scope="col" className={TH_COL_NUM}>
                    {t("import.blindspots.roster.col_students")}
                  </th>
                  <th scope="col" className={TH_COL_NUM}>
                    {t("import.blindspots.roster.col_in_person")}
                  </th>
                  <th scope="col" className={TH_COL_NUM}>
                    {t("import.blindspots.roster.col_hybrid")}
                  </th>
                  <th scope="col" className={TH_COL_NUM}>
                    {t("import.blindspots.roster.col_unknown")}
                  </th>
                  <th scope="col" className={TH_COL}>
                    {t("import.blindspots.roster.col_status")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {roster.regions.map((row) => (
                  <tr key={regionKeyOf(row.region)} className={ROW_CLASS}>
                    <th scope="row" className={TH_ROW}>
                      {placeText(t, row.region)}
                    </th>
                    <td className={TD_NUM}>
                      <ProtectedCountText cell={row.students} />
                    </td>
                    {row.catalog_local === null ? (
                      <>
                        <NotApplicable />
                        <NotApplicable />
                        <NotApplicable />
                      </>
                    ) : (
                      <>
                        <td className={TD_NUM}>{row.catalog_local.in_person}</td>
                        <td className={TD_NUM}>{row.catalog_local.hybrid}</td>
                        <td className={TD_NUM}>{row.catalog_local.format_unknown}</td>
                      </>
                    )}
                    <td className="py-1 pr-3">{t(ROSTER_STATUS_KEY[row.status])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
          <p className="text-sm font-medium">{renderLine(t, protectedRuleLine(roster.min_group_size))}</p>
        </>
      )}
    </section>
  );
}

/** 地区不明的一行没有目录计数：写「Not applicable」（文字，不是空白也不是 0）。 */
function NotApplicable() {
  const t = useImportText();
  return <td className={`${TD_NUM} text-gray-700`}>{t("import.blindspots.roster.not_applicable")}</td>;
}

/** 不下结论的地方与原因（逐条）。 */
function NotConcludedSection({ items }: { items: NotConcluded[] }) {
  const t = useImportText();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h2 id={headingId} className={SECTION_HEADING}>
        {t("import.blindspots.not_concluded.heading")}
      </h2>
      <p className="text-sm">{t("import.blindspots.not_concluded.intro")}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {items.map((n, i) => (
          <li key={`${n.code}-${i}`}>{renderLine(t, notConcludedLine(n, t))}</li>
        ))}
      </ul>
    </section>
  );
}

/** 目录分布表（总是给出）。 */
function CatalogTables({ report }: { report: BlindSpotReport }) {
  const t = useImportText();
  const headingId = useId();
  const catalog = report.catalog;
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div className="space-y-1">
        <h2 id={headingId} className={SECTION_HEADING}>
          {t("import.blindspots.catalog.heading")}
        </h2>
        <p className="text-sm">{t("import.blindspots.catalog.as_listed")}</p>
        <p className="text-sm">{renderLine(t, catalogTotalsLine(catalog))}</p>
      </div>
      <FormatTable catalog={catalog} />
      <CategoryTable catalog={catalog} />
      <PlaceTable catalog={catalog} />
      <OnlineTable catalog={catalog} />
      <ExcludedTable report={report} />
    </section>
  );
}

/** 两列的表格不会比窄屏宽，不加滚动外层。 */
function CountTable({ caption, firstColumn, rows }: { caption: string; firstColumn: string; rows: { key: string; label: string; count: number; total?: boolean }[] }) {
  const t = useImportText();
  return (
    <table className="w-full border-collapse text-sm">
      <caption className={CAPTION_CLASS}>{caption}</caption>
      <thead>
        <tr className={HEAD_ROW_CLASS}>
          <th scope="col" className={TH_COL}>
            {firstColumn}
          </th>
          <th scope="col" className={TH_COL_NUM}>
            {t("import.blindspots.catalog.col_count")}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className={ROW_CLASS}>
            <th scope="row" className={r.total ? TH_ROW_TOTAL : TH_ROW}>
              {r.label}
            </th>
            <td className={r.total ? TD_NUM_TOTAL : TD_NUM}>{r.count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FormatTable({ catalog }: { catalog: CatalogDistribution }) {
  const t = useImportText();
  return (
    <CountTable
      caption={t("import.blindspots.format.caption")}
      firstColumn={t("import.blindspots.format.col")}
      rows={[
        ...FORMAT_ORDER.map((f) => ({ key: f, label: t(FORMAT_KEY[f]), count: catalog.by_format[f] })),
        { key: "total", label: t("import.blindspots.format.total"), count: catalog.counted, total: true },
      ]}
    />
  );
}

function CategoryTable({ catalog }: { catalog: CatalogDistribution }) {
  const t = useImportText();
  return (
    <ScrollRegion label={t("import.blindspots.category.region")}>
      <table className="min-w-[36rem] border-collapse text-sm">
        <caption className={CAPTION_CLASS}>{t("import.blindspots.category.caption")}</caption>
        <thead>
          <tr className={HEAD_ROW_CLASS}>
            <th scope="col" className={TH_COL}>
              {t("import.blindspots.category.col")}
            </th>
            <th scope="col" className={TH_COL_NUM}>
              {t("import.blindspots.category.col_all")}
            </th>
            {FORMAT_ORDER.map((f) => (
              <th key={f} scope="col" className={TH_COL_NUM}>
                {t(FORMAT_KEY[f])}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {catalog.by_category.map((row) => (
            <tr key={row.category} className={ROW_CLASS}>
              <th scope="row" className={TH_ROW}>
                {categoryLabel(row.category)}
              </th>
              <td className={TD_NUM}>{row.total}</td>
              {FORMAT_ORDER.map((f) => (
                <td key={f} className={TD_NUM}>
                  {row[f]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function PlaceTable({ catalog }: { catalog: CatalogDistribution }) {
  const t = useImportText();
  const { rows, listedStates, zeroStates } = placeTable(catalog);
  const zero = zeroStatesLine(listedStates, zeroStates);
  return (
    <div className="space-y-1">
      <ScrollRegion label={t("import.blindspots.places.region")}>
        <table className="w-full min-w-[22rem] border-collapse text-sm">
          <caption className={CAPTION_CLASS}>{t("import.blindspots.places.caption")}</caption>
          <thead>
            <tr className={HEAD_ROW_CLASS}>
              <th scope="col" className={TH_COL}>
                {t("import.blindspots.roster.col_place")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.blindspots.format.in_person")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.blindspots.format.hybrid")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.blindspots.format.unknown")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={ROW_CLASS}>
                <th scope="row" className={TH_ROW}>
                  {renderLine(t, r.label)}
                </th>
                <td className={TD_NUM}>{r.in_person}</td>
                <td className={TD_NUM}>{r.hybrid}</td>
                <td className={TD_NUM}>{r.format_unknown}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
        {zero !== null && <li>{renderLine(t, zero)}</li>}
        <li>{t("import.blindspots.places.online_note")}</li>
      </ul>
    </div>
  );
}

function OnlineTable({ catalog }: { catalog: CatalogDistribution }) {
  const t = useImportText();
  return (
    <CountTable
      caption={t("import.blindspots.online.caption")}
      firstColumn={t("import.blindspots.online.col")}
      rows={ONLINE_REQUIREMENT_ORDER.map((k) => ({ key: k, label: t(ONLINE_REQUIREMENT_KEY[k]), count: catalog.regions.online[k] }))}
    />
  );
}

function ExcludedTable({ report }: { report: BlindSpotReport }) {
  const t = useImportText();
  return (
    <CountTable
      caption={t("import.blindspots.excluded.caption")}
      firstColumn={t("import.blindspots.excluded.col")}
      rows={EXCLUDED_ORDER.map((k) => ({
        key: k,
        label: renderLine(t, excludedLabelLine(k, report.evaluation_date)),
        count: report.catalog.excluded[k],
      }))}
    />
  );
}
