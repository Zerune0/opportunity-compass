/**
 * 导入名单上的 What-if 第 2、3 步：只接受 lib/joint/whatif-imported 的 ImportedWhatIfView 与 ImportedBaselinesResult
 * （受保护的视图类型），不接受示例场景的 WhatIfView，也不 import 未保护的 computeWhatIf / tallyBarriers。
 * - 名单级的方案总数（方案前后可达、新增 G、失去 L、净值 N、每项措施服务的人数与名额占用、会带出人数的金额、
 *   「仍未覆盖」的总对数、基线对比各行）也是受保护的：不显示时写「Too few to show」（lib 已决定，页面只照着显示）。
 *   求解状态、独立复核是否通过与各项检查的名称照常显示。达到搜索上限（SEARCH_LIMIT_REACHED）时在状态框里醒目地说
 *   「搜索提前停止，这是找到的最好方案，没有证明最优」；显示的是贪心方案时再补一句；规模超过测试过的范围时提醒一句。
 * - 说一次「每次改第 1 步的设置都是一次新的查询」。
 * - 受保护的格子经 ./ui 的 ProtectedCountText：「仍未覆盖」每个原因一个数（对数），以及「方案后没有任何可达机会的
 *   学生数」；不显示时是固定文字「Too few to show」，旁边一句说明规则（min_group_size）。没有按原因的学生数。
 * - 假设、求解器说明、基线说明里导入名单专用的部分是 lib 的说明代码（assumption_codes、solver_note_codes、
 *   baselines.note_codes），文字从目录 import.note.<代码> 取；其余是 lib 已有的通用英文，原样显示。
 * - 基线对比单独计算（runImportedBaselines，见 ./what-if-imported）：null = 还在计算；too_large = 名单太大不做。
 *   只显示复核后重算的整份方案总数；各做法自己声称的可达对数（claimed）不显示（可能露出小群体，lib 也不给），
 *   带声称计数的说明不给，只说一句不给了几条。
 * - 没有「回到学生端的桥」（导入的名单不写任何学生档案）。不出现「sample」：这是主办方导入的名单。
 * 由客户端组件 ./what-if-imported 渲染（本文件不加 use client）；测试直接用 renderToStaticMarkup 渲染。
 */
import { DetailDialog } from "@/components/rpg/DetailDialog";
import { useId } from "react";
import type { ImportedBaselineRow, ImportedBaselinesResult, ImportedWhatIfBaselines, ImportedWhatIfView } from "@/lib/joint/whatif-imported";
import type { JointStatus } from "@/lib/types";
import { renderLine } from "../import/present";
import { useImportText } from "../import/text";
import {
  baselineWhyLine,
  baselineWhyTitleLine,
  baselinesTooLargeLine,
  baselinesWithheldLine,
  budgetLine,
  capacityLines,
  allSuppressedLine,
  checkLine,
  checksSummaryLine,
  coordinationLine,
  costLine,
  liveLine,
  modeLine,
  noteLine,
  perQueryLine,
  pnum,
  protectedRuleLine,
  psigned,
  pusd,
  repairedNetLine,
  repairedTitleLine,
  repairedValuesLine,
  selectedLine,
  sizeWarningLine,
  statusLine,
  uncoveredCauseLine,
  uncoveredKindKey,
  withheldLine,
} from "./present";
import { CAPTION_CLASS, Computing, HEAD_ROW_CLASS, ProtectedCountText, ROW_CLASS, ScrollRegion, TD_NUM, TH_COL, TH_COL_NUM, TH_ROW } from "./ui";

/** 结果标题的 id：算完后焦点移到这里（./what-if-imported）。 */
export const RESULTS_HEADING_ID = "imported-results-heading";

const STATUS_STYLE: Record<JointStatus, string> = {
  OPTIMAL: "border-green-700 bg-green-50 text-green-900",
  INFEASIBLE: "border-red-700 bg-red-50 text-red-900",
  SEARCH_LIMIT_REACHED: "border-amber-700 bg-amber-50 text-amber-900",
  UNSUPPORTED_INPUT: "border-gray-700 bg-gray-100 text-gray-900",
};

function BigNumber({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="min-w-0 rounded border border-gray-300 p-3 text-center">
      <p className="text-sm text-gray-700">{label}</p>
      <p className="text-3xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-gray-600">{hint}</p>
    </div>
  );
}

/** 第 2 步：结果。names = 措施 id → 名称（主办方写的名称原样，或「Support measure N: 类型」）。 */
export function ImportedResults({ view, names }: { view: ImportedWhatIfView; names: Readonly<Record<string, string>> }) {
  const t = useImportText();
  const tooFew = t("import.protected.too_few");
  const cost = costLine(view, tooFew);
  const sizeWarning = sizeWarningLine(view);
  return (
    <section aria-labelledby={RESULTS_HEADING_ID} className="min-w-0 space-y-5">
      <h2 id={RESULTS_HEADING_ID} tabIndex={-1} className="text-lg font-semibold">
        {t("import.whatif.results_heading")}{" "}
        <span className="inline-block text-sm font-normal text-gray-600">{t("import.whatif.results_heading_note")}</span>
      </h2>

      {/* 读屏播报只放「求解状态 + 三个数」这一小段。 */}
      <p aria-live="polite" aria-atomic="true" className="sr-only">
        {renderLine(t, liveLine(view, tooFew))}
      </p>

      <div className={"rounded border-2 p-3 " + STATUS_STYLE[view.status]}>
        <p className="font-semibold">{renderLine(t, statusLine(view))}</p>
        <p className="mt-1 text-sm">{view.status_explanation}</p>
        {view.search.limit_reached && <p className="mt-2 font-semibold">{t("import.whatif.search_limit")}</p>}
        {view.search.greedy_used && <p className="mt-1 text-sm">{t("import.whatif.search_limit_greedy")}</p>}
        {sizeWarning && <p className="mt-1 text-sm">{renderLine(t, sizeWarning)}</p>}
        {view.status === "UNSUPPORTED_INPUT" && (
          <ul className="mt-1 list-disc pl-5 text-sm">
            {view.solver_note_codes.map((n) => (
              <li key={n.code}>{renderLine(t, noteLine(n))}</li>
            ))}
            {view.solver_notes.map((n) => (
              <li key={n} className="break-words">
                {n}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-1 text-sm text-gray-700">
        <p className="font-medium">{renderLine(t, modeLine(view))}</p>
        <p>{view.mode_explanation}</p>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <BigNumber label={t("import.whatif.g")} value={pnum(view.G, tooFew)} hint={t("import.whatif.g_hint")} />
        <BigNumber label={t("import.whatif.l")} value={pnum(view.L, tooFew)} hint={t("import.whatif.l_hint")} />
        <BigNumber label={t("import.whatif.n")} value={psigned(view.N, tooFew)} hint={t("import.whatif.n_hint")} />
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-gray-700">{t("import.whatif.r0")}</dt>
        <dd>{pnum(view.R0_count, tooFew)}</dd>
        <dt className="text-gray-700">{t("import.whatif.r1")}</dt>
        <dd>{pnum(view.R1_count, tooFew)}</dd>
        <dt className="text-gray-700">{t("import.whatif.total_cost")}</dt>
        <dd>{cost === null ? t("import.whatif.not_evaluated") : renderLine(t, cost)}</dd>
        <dt className="text-gray-700">{t("import.whatif.budget")}</dt>
        <dd>{renderLine(t, budgetLine(view, tooFew))}</dd>
      </dl>
      <p className="text-xs text-gray-600">{renderLine(t, protectedRuleLine(view.min_group_size))}</p>
      {view.all_suppressed && <p className="text-sm font-semibold">{renderLine(t, allSuppressedLine(view.min_group_size))}</p>}
      <p className="text-xs text-gray-600">{renderLine(t, perQueryLine())}</p>

      {view.loss?.protect_note && (
        <div className="rounded border border-gray-300 p-3 text-sm">
          <h3 className="font-semibold">{t("import.whatif.l")}</h3>
          <p className="mt-1">{view.loss.protect_note}</p>
        </div>
      )}

      <div>
        <h3 className="font-semibold">{t("import.whatif.selected_heading")}</h3>
        {view.selected.length === 0 ? (
          <p className="text-sm text-gray-700">{t("import.whatif.selected_none")}</p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm">
            {view.selected.map((s) => (
              <li key={s.id} className="break-words">
                {renderLine(t, selectedLine(s, names, tooFew))}
              </li>
            ))}
          </ul>
        )}
        {view.capacity_usage.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-sm text-gray-700">
            {view.capacity_usage.flatMap((c) =>
              capacityLines(c, names, tooFew).map((line, i) => (
                <li key={`${c.id}-${i}`} className="break-words">
                  {renderLine(t, line)}
                </li>
              )),
            )}
          </ul>
        )}
      </div>

      <div className="rounded border border-gray-300 p-3">
        <h3 className="font-semibold">{t(view.verification.passed ? "import.whatif.verification_passed" : "import.whatif.verification_failed")}</h3>
        <p className="text-sm text-gray-700">{t("import.whatif.verification_intro")}</p>
        {view.verification.note && <p className="mt-1 text-sm text-gray-700">{view.verification.note}</p>}
        <details className="mt-2">
          <summary className="cursor-pointer text-sm">{renderLine(t, checksSummaryLine(view.verification.checks.length))}</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {view.verification.checks.map((c) => (
              <li key={c.name} className="break-words font-medium">
                {renderLine(t, checkLine(c.passed, c.label))}
              </li>
            ))}
          </ul>
        </details>
      </div>

      {view.withheld_text_count > 0 && <p className="text-sm text-gray-700">{renderLine(t, withheldLine(view))}</p>}

      {view.uncovered && <Uncovered view={view} />}
    </section>
  );
}

/** 「仍未覆盖」：总对数照常；没有可达机会的学生数与各原因的对数受保护。 */
function Uncovered({ view }: { view: ImportedWhatIfView }) {
  const t = useImportText();
  const u = view.uncovered!;
  const causes = u.reasons.filter((r) => r.cause !== null);
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">{t("import.whatif.uncovered_heading")}</h3>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
        <dt className="text-gray-700">{t("import.whatif.uncovered_pairs_label")}</dt>
        <dd className="text-right tabular-nums">
          <ProtectedCountText cell={u.pairs} />
        </dd>
        <dt className="text-gray-700">{t("import.whatif.uncovered_none_label")}</dt>
        <dd className="text-right tabular-nums">
          <ProtectedCountText cell={u.students_with_none_reachable} />
        </dd>
      </dl>
      <table className="w-full border-collapse text-sm">
        <caption className={CAPTION_CLASS}>{t("import.whatif.uncovered_caption")}</caption>
        <thead>
          <tr className={HEAD_ROW_CLASS}>
            <th scope="col" className={TH_COL}>
              {t("import.whatif.uncovered_col.reason")}
            </th>
            <th scope="col" className={TH_COL_NUM}>
              {t("import.report.pairs")}
            </th>
          </tr>
        </thead>
        <tbody>
          {u.reasons.map((r) => (
            <tr key={r.kind} className={ROW_CLASS}>
              <th scope="row" className={TH_ROW}>
                {t(uncoveredKindKey(r.kind))}
              </th>
              <td className={TD_NUM}>
                <ProtectedCountText cell={r.pairs} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {causes.length > 0 && (
        <ul className="list-disc pl-5 text-sm text-gray-700">
          {causes.map((r) => (
            <li key={r.kind}>{renderLine(t, uncoveredCauseLine(t(uncoveredKindKey(r.kind)), r.cause ?? ""))}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-gray-600">{t("import.whatif.uncovered_note")}</p>
    </div>
  );
}

// ───────────────────────────── 第 3 步：对比与假设 ─────────────────────────────

/** baselines：null = 还在计算（显示「Computing…」）；not_available 时不显示基线对比（同以前没有基线对比时）。 */
export function ImportedReference({ view, baselines }: { view: ImportedWhatIfView; baselines: ImportedBaselinesResult | null }) {
  const t = useImportText();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-5">
      <h2 id={headingId} className="max-w-none text-lg font-semibold">
        {t("import.whatif.reference_heading")}
      </h2>
      {baselines === null ? (
        <Computing />
      ) : baselines.status === "ok" ? (
        <Baselines b={baselines.baselines} />
      ) : baselines.status === "too_large" ? (
        <div className="rounded border border-gray-300 p-3">
          <h3 className="font-semibold">{t("import.whatif.baselines_heading")}</h3>
          <p className="text-sm">{renderLine(t, baselinesTooLargeLine(baselines.pairs, baselines.limit))}</p>
        </div>
      ) : null}
      <div className="rounded border border-gray-300 p-3">
        <h3 className="font-semibold">{t("import.whatif.assumptions_heading")}</h3>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-gray-700">
          {view.assumption_codes.map((n) => (
            <li key={n.code}>{renderLine(t, noteLine(n))}</li>
          ))}
          {view.assumptions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
        {view.status !== "UNSUPPORTED_INPUT" && view.solver_notes.length + view.solver_note_codes.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-sm">{t("import.whatif.solver_notes")}</summary>
            <ul className="mt-1 list-disc pl-5 text-sm text-gray-600">
              {view.solver_notes.map((n) => (
                <li key={n} className="break-words">
                  {n}
                </li>
              ))}
              {view.solver_note_codes.map((n) => (
                <li key={n.code}>{renderLine(t, noteLine(n))}</li>
              ))}
            </ul>
          </details>
        )}
        {view.withheld_text_count > 0 && <p className="mt-2 text-sm text-gray-700">{renderLine(t, withheldLine(view))}</p>}
      </div>
    </section>
  );
}

/** 一行：只有复核后的整份方案总数；没有各做法自己声称的对数（lib 的 ImportedBaselineRow 里本来就没有）。 */
function BaselineRowView({ r }: { r: ImportedBaselineRow }) {
  const t = useImportText();
  const tooFew = t("import.protected.too_few");
  return (
    <tr className={ROW_CLASS}>
      <th scope="row" className="whitespace-nowrap py-1 pr-3 text-left font-medium">
        {r.label}
        {r.coordination_label && <span className="block text-xs font-normal text-gray-600">{renderLine(t, coordinationLine(r.coordination_label))}</span>}
      </th>
      <td className="py-1 pr-3">{t(r.executable ? "import.whatif.passed" : "import.whatif.failed")}</td>
      {r.verified ? (
        <>
          <td className={TD_NUM}>{pnum(r.verified.R1_count, tooFew)}</td>
          <td className={TD_NUM}>{pnum(r.verified.G, tooFew)}</td>
          <td className={TD_NUM}>{pnum(r.verified.L, tooFew)}</td>
          <td className={TD_NUM}>{psigned(r.verified.N, tooFew)}</td>
          <td className={TD_NUM}>{pusd(r.verified.total_usd, tooFew)}</td>
        </>
      ) : (
        <td colSpan={5} className="py-1 pr-3 font-medium text-red-900">
          {t("import.whatif.not_executable")}{" "}
          <DetailDialog label={t("import.report.read_why")} subject={r.label} title={renderLine(t, baselineWhyTitleLine(r))}>
            <p>{renderLine(t, baselineWhyLine(r))}</p>
            <p>{t("import.whatif.baseline_why_hidden")}</p>
          </DetailDialog>
        </td>
      )}
      <td className="py-1 pr-3 tabular-nums">
        {r.repaired ? (
          <>
            {renderLine(t, repairedNetLine(r.repaired.N, tooFew))}{" "}
            <DetailDialog label={t("import.whatif.details")} subject={r.label} title={renderLine(t, repairedTitleLine(r))}>
              <p>{t("import.whatif.repaired_intro")}</p>
              <p>{renderLine(t, repairedValuesLine(r.repaired, tooFew))}</p>
            </DetailDialog>
          </>
        ) : (
          "—"
        )}
      </td>
      <td className="py-1">{r.soft_label}</td>
    </tr>
  );
}

function Baselines({ b }: { b: ImportedWhatIfBaselines }) {
  const t = useImportText();
  return (
    <div className="rounded border border-gray-300 p-3">
      <h3 className="font-semibold">{t("import.whatif.baselines_heading")}</h3>
      <p className="text-sm text-gray-700">{t("import.whatif.baselines_intro")}</p>
      {b.rows.length === 0 ? (
        <p className="mt-2 text-sm">{t("import.whatif.baselines_none")}</p>
      ) : (
        <div className="mt-2">
          <ScrollRegion label={t("import.whatif.baselines_region")}>
            <table className="min-w-[64rem] border-collapse text-sm">
              <caption className={CAPTION_CLASS}>{t("import.whatif.baselines_caption")}</caption>
              <thead>
                <tr className={HEAD_ROW_CLASS}>
                  <th scope="col" className={TH_COL}>
                    {t("import.whatif.baseline_col.approach")}
                  </th>
                  <th scope="col" className={TH_COL}>
                    {t("import.whatif.baseline_col.executable")}
                  </th>
                  <th scope="col" className={TH_COL_NUM}>
                    {t("import.whatif.baseline_col.verified")}
                  </th>
                  <th scope="col" className={TH_COL_NUM}>
                    {t("import.whatif.baseline_col.g")}
                  </th>
                  <th scope="col" className={TH_COL_NUM}>
                    {t("import.whatif.l")}
                  </th>
                  <th scope="col" className={TH_COL_NUM}>
                    {t("import.whatif.n")}
                  </th>
                  <th scope="col" className={TH_COL_NUM}>
                    {t("import.whatif.baseline_col.cost")}
                  </th>
                  <th scope="col" className={TH_COL}>
                    {t("import.whatif.baseline_col.repaired")}
                  </th>
                  <th scope="col" className="py-1 font-medium">
                    {t("import.whatif.baseline_col.requirements")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r) => (
                  <BaselineRowView key={r.id} r={r} />
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </div>
      )}
      {b.rows.length > 0 && (
        <dl className="mt-2 space-y-1 text-sm">
          {b.rows.map((r) => (
            <div key={r.id}>
              <dt className="font-medium">{r.label}</dt>
              <dd className="text-gray-700">{r.description}</dd>
              {r.repaired && r.repaired.note !== "" && <dd className="text-gray-700">{r.repaired.note}</dd>}
            </div>
          ))}
        </dl>
      )}
      <ul className="mt-2 list-disc pl-5 text-xs text-gray-600">
        {b.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
        {b.note_codes.map((n) => (
          <li key={n.code}>{renderLine(t, noteLine(n))}</li>
        ))}
      </ul>
      {b.withheld_note_count > 0 && <p className="mt-1 text-xs text-gray-600">{renderLine(t, baselinesWithheldLine(b.withheld_note_count))}</p>}
    </div>
  );
}
