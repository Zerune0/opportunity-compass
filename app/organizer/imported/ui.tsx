/**
 * 导入名单上的两份报告共用的小组件：名单状态、受保护的格子、横向滚动的表格外层、控件旁边的问题。
 * 文字全部经 ../import/text（目录 ../import/messages.en.ts）。由客户端组件 import（本文件不加 use client）。
 */
import Link from "next/link";
import { useId, type ReactNode } from "react";
import type { ProtectedCount } from "@/lib/joint/small-cells";
import { renderLine, type ImportLine } from "../import/present";
import { useImportText } from "../import/use-import-text";
import { savedSummaryLine, shownCount, type ProtectedShown } from "./present";
import type { SavedListState } from "./saved-list";

// 表格样式（与 ../barriers/detail-tables 的同名常量相同）。
export const CAPTION_CLASS = "pb-1 text-left font-semibold";
export const TH_COL = "py-1 pr-3 font-medium";
export const TH_COL_NUM = "py-1 pr-3 text-right font-medium";
export const TH_ROW = "py-1 pr-3 text-left font-normal";
export const TD_NUM = "py-1 pr-3 text-right tabular-nums";
export const ROW_CLASS = "border-b border-gray-200 align-top";
export const HEAD_ROW_CLASS = "border-b border-gray-400 text-left";
export const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]";

/**
 * 可能比窄屏宽的表格外层：横向滚动（与障碍汇总页相同做法）。
 * `relative`：表格里读屏用的 sr-only 文字是绝对定位，没有定位祖先时会跑出滚动框、把整页撑宽。
 */
export function ScrollRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={`relative max-w-full overflow-x-auto ${FOCUS_RING}`} tabIndex={0} role="region" aria-label={label}>
      {children}
    </div>
  );
}

function Shown({ shown }: { shown: ProtectedShown }) {
  const t = useImportText();
  // 不显示数字的格子：固定文字（不是数字，也不是空白）。
  return shown.kind === "number" ? <>{shown.text}</> : <span className="text-gray-700">{renderLine(t, shown.line)}</span>;
}

/** 受保护的计数格子（对数或人数）：只接受 ProtectedCount，不显示时是「Too few to show」。 */
export function ProtectedCountText({ cell }: { cell: ProtectedCount }) {
  return <Shown shown={shownCount(cell)} />;
}

/** 计算期间的状态（读屏会读出）。 */
export function Computing() {
  const t = useImportText();
  return (
    <p role="status" className="rounded border border-gray-400 p-3 font-medium">
      {t("import.report.computing")}
    </p>
  );
}

/** 名单状态：检查中 / 没有保存的名单 / 导入日期与学生数；下面是去导入页的链接（页面上只有这一个）。 */
export function ListPanel({ saved }: { saved: SavedListState }) {
  const t = useImportText();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-2 rounded border border-gray-300 p-3">
      <h2 id={headingId} className="text-lg font-semibold">
        {t("import.saved.panel_heading")}
      </h2>
      {saved.status === "checking" ? (
        <p>{t("import.saved.checking")}</p>
      ) : saved.status === "none" ? (
        <p>{t("import.saved.none")}</p>
      ) : (
        <>
          <p>{renderLine(t, savedSummaryLine(saved.record))}</p>
          <p className="text-sm text-gray-700">{t("import.saved.local_only")}</p>
        </>
      )}
      <p>
        <Link href="/organizer/import" className="inline-flex min-h-11 items-center font-semibold underline">
          {t(saved.status === "saved" ? "import.saved.manage_link" : "import.entry.import_link")}
        </Link>
      </p>
    </section>
  );
}

/** 控件旁边的问题（id 给控件的 aria-describedby 用）。前面有加粗的「Problem:」，不只靠颜色表示出错。 */
export function ProblemText({ id, lines }: { id: string; lines: readonly ImportLine[] }) {
  const t = useImportText();
  if (lines.length === 0) return null;
  return (
    <div id={id} className="space-y-0.5 text-sm text-red-800">
      {lines.map((line, i) => (
        <p key={i}>
          <span className="font-semibold">{t("import.form.problem")}</span> {renderLine(t, line)}
        </p>
      ))}
    </div>
  );
}
