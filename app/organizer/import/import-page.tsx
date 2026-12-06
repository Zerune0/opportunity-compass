"use client";

/**
 * /organizer/import 的页面内容（客户端组件）。
 *
 * - 文件只在浏览器里读（File.text()），不发任何网络请求，从不上传。
 * - 导入成功（没有任何问题）的名单经 lib/store 的 saveOrganizerImport 保存在这台设备的浏览器里（只有这一个存储键，
 *   不同步、不进备份；「Delete everything」会清掉），报告（What-if、障碍汇总、机会盲点）从那里读。导入日期由这里
 *   （../today）取。存不下时（saveOrganizerImport 返回 false）名单只留在这一页，并明说；原来保存的名单也清掉，
 *   免得报告还在用旧名单。新选的文件只有导入成功才替换保存的名单（整份拒绝、有行内错误都不动它）。
 * - 打开页面时（挂载后，setTimeout）读保存的名单，作为「当前的名单」显示：导入日期、学生数、每列留空数（同样保护）。
 *   「Remove this list」经 clearOrganizerImport 删掉。浏览器存储只经 lib/store，本文件不直接碰存储。
 * - 文件内容、单元格的值、表头不进 console，也不放进抛出的错误（错误监控只抓未处理的错误，这里全部接住）。
 *   页面上也不显示文件名（文件名里可能有学生姓名）。
 * - 校验和全部规则在 lib/organizer-import；文字在 ./messages.en.ts，经 ./present 变成 { key, values }，
 *   再用 ./text 的 useImportText() 渲染（以后换成 useTranslation().t）。本文件里没有写死的界面文字。
 * - 结果区只给汇总（每列留空数，经 protectCount 做小组人数保护），不按取值分组、不显示单个学生。
 * - 每次出结果（或清除名单）后，焦点移到结果标题：在结果提交到页面之后的 effect 里做（按结果的序号触发）。
 * - 有一份能用的名单（刚导入成功，或打开页面时读到的保存的名单）时，选文件区收起成一行（学生数、导入日期）和
 *   「Replace file」按钮（chooserCollapsed）；点它重新打开选文件控件并把焦点放上去。导入出错、删掉名单后选文件区一直打开。
 *   结果区顶部是两个下一步（障碍汇总为主要按钮、What-if），只在名单已保存时出现（报告从保存的名单读）。
 * - 模板下载：在浏览器里用 Blob + 临时 object URL + <a download> 生成（与 /journal 的日历导出、/data 的备份相同），
 *   不经服务器。
 * - 表格样式在本文件里定义（与障碍汇总页相同的几个类名），不 import ../barriers/detail-tables，
 *   免得把服务器端渲染的表格组件打进客户端包。
 */
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { checkRosterFile, importRoster, type ImportResult } from "@/lib/organizer-import";
import { clearOrganizerImport, loadOrganizerImport, saveOrganizerImport } from "@/lib/store";
import type { OrganizerImportRecord, OrganizerImportRow } from "@/lib/types";
import { BLIND_SPOTS_PATH } from "../blind-spots/entry-link";
import { CloudEntryLink } from "../cloud/entry-link";
import { localToday } from "../today";
import {
  CSV_MIME_TYPE,
  columnGuide,
  bandLine,
  columnRules,
  downloadStartedLine,
  fileHintLine,
  importLine,
  loadedListLine,
  presentResult,
  readFailedView,
  renderLine,
  rosterDownloads,
  savedListView,
  savedUnchangedLine,
  type BlankCellsView,
  type ImportLine,
  type RosterDownload,
} from "./present";
import { useImportText } from "./use-import-text";
import { useTranslation } from "@/components/rpg/translation";
import { InfoTip, MoreInfo } from "@/components/rpg/InfoTip";

/** 结果区的状态（这一次打开页面之后选的文件的结果）。 */
export type ImportOutcome =
  | { kind: "none" }
  | { kind: "result"; result: ImportResult }
  | { kind: "read_failed" }
  | { kind: "removed" };

/**
 * 本机保存的名单：checking = 挂载后还没读；saved = 已保存（打开页面时读到的，或刚导入成功并存好的）；
 * page_only = 刚导入成功但浏览器存不下，只留在这一页。
 */
export type SavedList =
  | { status: "checking" }
  | { status: "none" }
  | { status: "saved"; record: OrganizerImportRecord }
  | { status: "page_only"; record: OrganizerImportRecord };

// 表格样式（与 ../barriers/detail-tables 的同名常量相同）。
const CAPTION_CLASS = "pb-1 text-left font-semibold";
const TH_COL = "py-1 pr-3 font-medium";
const TH_COL_NUM = "py-1 pr-3 text-right font-medium";
const TH_ROW = "py-1 pr-3 text-left font-normal";
const TD_NUM = "py-1 pr-3 text-right tabular-nums";
const ROW_CLASS = "border-b border-gray-200 align-top";
const HEAD_ROW_CLASS = "border-b border-gray-400 text-left";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]";
const SECTION_HEADING = "text-lg font-semibold";
/**
 * 选文件控件里的按钮：用主题的颜色（深色底、浅色字、看得见的边框）。
 * Tailwind 的 preflight 让按钮继承浅色的字，不能配白底（--color-white 是真正的白色）。
 */
const FILE_BUTTON =
  "file:mr-3 file:cursor-pointer file:rounded-[var(--radius-card)] file:border-2 file:border-solid file:border-[color:var(--color-ink)] file:bg-[color:var(--color-paper-3)] file:px-3 file:py-1 file:font-semibold file:text-[color:var(--color-ink)]";

export default function ImportPage() {
  const { locale } = useTranslation();
  const t = useImportText();
  return (
    <div lang={locale} className="space-y-8">
      <header className="space-y-3">
        <p>
          <Link href="/organizer" className="inline-flex min-h-11 items-center underline">
            {t("import.entry.back_to_organizer")}
          </Link>
        </p>
        <h1 className="text-2xl font-bold">{t("import.page.heading")}</h1>
        <div role="note" className="space-y-1 rounded border-2 border-amber-600 bg-amber-50 p-3 text-amber-950">
          <p className="font-semibold">{t("import.page.privacy.local")}</p>
          <p className="text-sm">{t("import.page.privacy.no_identifiers")}</p>
          <p className="text-sm">{t("import.page.privacy.one_row")}</p>
        </div>
        {/* C6：去主办方云端页的链接，只在网站配置了云端时出现。 */}
        <CloudEntryLink />
      </header>
      <TemplateDownloads />
      <ColumnGuide />
      <RosterImporter />
    </div>
  );
}

/** 两个下载按钮：空模板、12 名虚构学生的示例文件。 */
function TemplateDownloads() {
  const t = useImportText();
  const headingId = useId();
  const downloads = useMemo(() => rosterDownloads(), []);
  const [status, setStatus] = useState<ImportLine | null>(null);

  function download(d: RosterDownload) {
    try {
      const url = URL.createObjectURL(new Blob([d.content()], { type: CSV_MIME_TYPE }));
      const link = document.createElement("a");
      link.href = url;
      link.download = d.fileName;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      // 给浏览器一点时间开始下载，再释放临时地址。
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus(downloadStartedLine(d.fileName));
    } catch {
      setStatus(importLine("import.page.template.download_failed"));
    }
  }

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className={SECTION_HEADING}>
        {t("import.page.template.heading")}
      </h2>
      <p className="text-sm">{t("import.page.template.intro")}</p>
      <div className="flex flex-wrap gap-3">
        {downloads.map((d) => (
          <button key={d.id} type="button" className="rpg-button rpg-button--secondary" onClick={() => download(d)}>
            {renderLine(t, d.label)}
          </button>
        ))}
      </div>
      <p role="status" className="text-sm">
        {status === null ? "" : renderLine(t, status)}
      </p>
    </section>
  );
}

/** 每列填什么：规则 + 每列一张卡片（定义列表，不用表格，窄屏也不会出现一格很长、旁边一格很短的行）。 */
function ColumnGuide() {
  const t = useImportText();
  const { t: ot } = useTranslation();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className={SECTION_HEADING}>
        {t("import.page.columns.heading")}
      </h2>
      <p className="text-sm">{t("import.page.columns.intro")}</p>
      <p className="font-semibold">{t("import.page.columns.rule.empty")}</p>
      <MoreInfo summary={ot("organizer.import.column_reference")}>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {columnRules().map((line) => (
          <li key={line.key}>{renderLine(t, line)}</li>
        ))}
      </ul>
      <dl className="space-y-2">
        {columnGuide().map((c) => (
          <div key={c.name} className="space-y-1 rounded border border-gray-300 p-3">
            <dt>
              <code>{c.name}</code>
            </dt>
            <dd className="text-sm">{renderLine(t, c.help)}</dd>
            <dd className="text-sm">
              <span className="font-semibold">{t("import.page.columns.allowed_label")}</span>{" "}
              <span>{renderLine(t, c.allowed)}</span>
            </dd>
          </div>
        ))}
      </dl>
      </MoreInfo>
    </section>
  );
}

/**
 * 选文件区要不要收起：有一份能用的名单（保存了的，或只留在这一页的），而且这一次没有选出有问题的文件，
 * 也没有点「Replace file」。
 */
export function chooserCollapsed(outcome: ImportOutcome, saved: SavedList, replacing: boolean): boolean {
  if (replacing) return false;
  if (saved.status !== "saved" && saved.status !== "page_only") return false;
  return outcome.kind === "none" || (outcome.kind === "result" && outcome.result.status === "ok");
}

/** 结果区显示的内容 + 序号（每次出结果加一，焦点 effect 按它触发）。 */
interface Shown {
  outcome: ImportOutcome;
  seq: number;
}

/** 选文件 → 检查 → 结果区。 */
function RosterImporter() {
  const t = useImportText();
  const { t: ot } = useTranslation();
  const headingId = useId();
  const inputId = useId();
  const hintId = useId();
  const againId = useId();
  const resultHeading = useRef<HTMLHeadingElement>(null);
  /** 每次选文件（以及清除名单）加一；读文件期间又选了别的文件或清除了名单时，读完的结果作废。 */
  const run = useRef(0);
  const [shown, setShown] = useState<Shown>({ outcome: { kind: "none" }, seq: 0 });
  const [saved, setSaved] = useState<SavedList>({ status: "checking" });
  /** 点了「Replace file」：选文件区重新打开（选了文件之后再按结果决定）。 */
  const [replacing, setReplacing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const collapsed = chooserCollapsed(shown.outcome, saved, replacing);

  // 结果提交到页面之后再移焦点（标题这时一定在页面上）；序号 0 = 还没有结果。
  useEffect(() => {
    if (shown.seq === 0) return;
    resultHeading.current?.focus();
  }, [shown.seq]);

  // 挂载之后才读本机保存的名单（服务器渲染与首次客户端渲染一致）；读到之前用户已经导入或删除了，就不覆盖。
  useEffect(() => {
    const initialRead = window.setTimeout(() => {
      const record = loadOrganizerImport();
      setSaved((prev) => (prev.status !== "checking" ? prev : record === null ? { status: "none" } : { status: "saved", record }));
    });
    return () => window.clearTimeout(initialRead);
  }, []);

  // 点「Replace file」后，选文件控件出现在页面上了，把焦点放上去（不留在已经消失的按钮上）。
  useEffect(() => {
    if (replacing) fileInput.current?.focus();
  }, [replacing]);

  const show = (outcome: ImportOutcome) => setShown((prev) => ({ outcome, seq: prev.seq + 1 }));

  /** 导入成功：整份替换保存的名单。存不下时只留在这一页，原来保存的名单也清掉（报告不再用旧名单）。 */
  function keep(rows: OrganizerImportRow[]) {
    const record: OrganizerImportRecord = { imported_on: localToday(), rows };
    if (saveOrganizerImport(record)) {
      setSaved({ status: "saved", record });
    } else {
      clearOrganizerImport();
      setSaved({ status: "page_only", record });
    }
  }

  async function handleFile(input: HTMLInputElement) {
    const file = input.files?.[0] ?? null;
    // 清空选择：改完同一个文件再选一次也会重新检查；页面上也不留下文件名。
    input.value = "";
    if (file === null) return;
    const id = ++run.current;
    let next: ImportOutcome;
    const early = checkRosterFile({ name: file.name, size: file.size });
    if (early !== null) {
      next = { kind: "result", result: early };
    } else {
      try {
        const text = await file.text();
        next = { kind: "result", result: importRoster(text) };
      } catch {
        // 读不了文件或检查时出了意外：不显示、不记录任何细节。
        next = { kind: "read_failed" };
      }
    }
    if (id !== run.current) return;
    // 选文件区按这次的结果决定：成功就收起，有问题就开着。
    setReplacing(false);
    if (next.kind === "result" && next.result.status === "ok") keep(next.result.rows);
    show(next);
  }

  function removeList() {
    // 让还在读的文件作废，免得它读完后把「List removed」换掉。
    run.current += 1;
    clearOrganizerImport();
    setSaved({ status: "none" });
    setReplacing(false);
    show({ kind: "removed" });
  }

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className={SECTION_HEADING}>
        {t("import.page.file.heading")}
      </h2>
      {collapsed && (saved.status === "saved" || saved.status === "page_only") ? (
        <div className="org-settings-summary">
          <p>{renderLine(t, loadedListLine(saved.record))}</p>
          <button type="button" className="rpg-button rpg-button--secondary" onClick={() => setReplacing(true)}>
            {t("import.page.file.replace")}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <label htmlFor={inputId} className="block font-medium">
            {t("import.page.file.label")}
          </label>
          <p id={hintId} className="text-sm text-gray-700">
            {renderLine(t, fileHintLine())}
          </p>
          <p className="text-sm text-gray-700">
            {ot("organizer.import.file_again_short")}
            <InfoTip label={ot("organizer.import.tip.file_again")}>
              <span id={againId}>{t("import.page.file.hint_again")}</span>
            </InfoTip>
          </p>
          <input
            ref={fileInput}
            id={inputId}
            type="file"
            accept=".csv,text/csv"
            aria-describedby={`${hintId} ${againId}`}
            onChange={(event) => {
              void handleFile(event.currentTarget);
            }}
            className={`block max-w-full text-sm ${FILE_BUTTON} ${FOCUS_RING}`}
          />
        </div>
      )}
      <section aria-label={t("import.sr.result_region")} className="space-y-3 rounded border border-gray-400 p-3">
        <ImportResultArea outcome={shown.outcome} saved={saved} headingRef={resultHeading} onRemove={removeList} />
      </section>
    </section>
  );
}

const RESULT_HEADING = `text-lg font-semibold ${FOCUS_RING}`;

/** 结果区（导出给测试：用固定的结果与保存状态渲染，检查文字全部来自目录）。 */
export function ImportResultArea({
  outcome,
  saved,
  headingRef,
  onRemove,
}: {
  outcome: ImportOutcome;
  saved: SavedList;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onRemove: () => void;
}) {
  const t = useImportText();
  if (outcome.kind === "none") {
    // 这一次还没选文件：显示本机保存的名单（有的话）。
    if (saved.status === "checking") return <p className="text-sm">{t("import.saved.checking")}</p>;
    if (saved.status === "saved") {
      const view = savedListView(saved.record);
      return (
        <ListDetails
          title={view.title}
          notices={view.notices}
          blankCells={view.blankCells}
          smallList={view.smallList}
          saved={saved}
          headingRef={headingRef}
          onRemove={onRemove}
        />
      );
    }
    return <p className="text-sm">{t("import.page.result.empty")}</p>;
  }
  if (outcome.kind === "removed") {
    return (
      <>
        <h3 ref={headingRef} tabIndex={-1} className={RESULT_HEADING}>
          {t("import.page.result.removed_heading")}
        </h3>
        <p>{t("import.page.result.removed")}</p>
      </>
    );
  }
  const view = outcome.kind === "read_failed" ? readFailedView() : presentResult(outcome.result, t);
  // 新文件没导入成功：保存的名单没动，说一句。
  const unchanged = view.kind !== "ok" && saved.status === "saved" ? savedUnchangedLine(saved.record) : null;
  const heading = (
    <h3 ref={headingRef} tabIndex={-1} className={RESULT_HEADING}>
      {renderLine(t, view.title)}
    </h3>
  );

  if (view.kind === "rejected") {
    return (
      <div className="space-y-2 border-l-4 border-red-700 pl-3">
        {heading}
        {view.lines.map((line, i) => (
          <p key={i}>{renderLine(t, line)}</p>
        ))}
        {unchanged !== null && <p className="font-semibold">{renderLine(t, unchanged)}</p>}
      </div>
    );
  }

  if (view.kind === "row_errors") {
    return (
      <div className="space-y-3">
        <div className="space-y-2 border-l-4 border-red-700 pl-3">
          {heading}
          <p className="font-semibold">{renderLine(t, view.summary)}</p>
          <p className="text-sm">{t("import.page.row_errors.nothing_imported")}</p>
          {unchanged !== null && <p className="font-semibold">{renderLine(t, unchanged)}</p>}
        </div>
        {/* 宽表放进横向滚动区域（与障碍汇总页相同做法）：窄屏上「Problem」栏不会被挤成很多行。 */}
        <div className={`relative max-w-full overflow-x-auto ${FOCUS_RING}`} tabIndex={0} role="region" aria-label={t("import.sr.problems_region")}>
          <table className="min-w-[44rem] border-collapse text-sm">
            <caption className={CAPTION_CLASS}>{t("import.page.row_errors.caption")}</caption>
            <thead>
              <tr className={HEAD_ROW_CLASS}>
                <th scope="col" className={TH_COL_NUM}>
                  {t("import.page.row_errors.col_row")}
                </th>
                <th scope="col" className={TH_COL}>
                  {t("import.page.row_errors.col_column")}
                </th>
                <th scope="col" className={TH_COL}>
                  {t("import.page.row_errors.col_problem")}
                </th>
              </tr>
            </thead>
            <tbody>
              {view.rows.map((r, i) => (
                <tr key={i} className={ROW_CLASS}>
                  <th scope="row" className={`${TH_ROW} text-right tabular-nums`}>
                    {r.row}
                  </th>
                  <td className="py-1 pr-3">{r.column === null ? t("import.page.row_errors.whole_row") : <code>{r.column}</code>}</td>
                  <td className="py-1 pr-3">{renderLine(t, r.problem)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {view.more !== null && <p className="text-sm font-semibold">{renderLine(t, view.more)}</p>}
      </div>
    );
  }

  return (
    <ListDetails
      title={view.title}
      notices={view.notices}
      blankCells={view.blankCells}
      smallList={view.smallList}
      saved={saved}
      headingRef={headingRef}
      onRemove={onRemove}
    />
  );
}

/** 当前的名单（刚导入的，或打开页面时读到的保存的名单）：提示、保存说明、删除按钮、去报告的链接、每列留空数。 */
function ListDetails({
  title,
  notices,
  blankCells,
  smallList,
  saved,
  headingRef,
  onRemove,
}: {
  title: ImportLine;
  notices: readonly ImportLine[];
  blankCells: BlankCellsView;
  smallList: ImportLine | null;
  saved: SavedList;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onRemove: () => void;
}) {
  const t = useImportText();
  const blank = blankCells;
  return (
    <div className="space-y-3">
      <h3 ref={headingRef} tabIndex={-1} className={RESULT_HEADING}>
        {renderLine(t, title)}
      </h3>
      {/* 下一步放在最上面（报告从保存的名单读，所以只在已保存时出现）。 */}
      {saved.status === "saved" && (
        <div className="space-y-2">
          <h4 className="font-semibold">{t("import.saved.reports_heading")}</h4>
          <p className="flex flex-wrap gap-3">
            <Link href="/organizer/barriers?source=imported" className="rpg-button rpg-button--primary">
              {t("import.saved.next.barriers")}
            </Link>
            <Link href="/organizer?source=imported" className="rpg-button rpg-button--secondary">
              {t("import.saved.next.whatif")}
            </Link>
            <Link href={BLIND_SPOTS_PATH} className="rpg-button rpg-button--secondary">
              {t("import.blindspots.entry.for_list")}
            </Link>
          </p>
        </div>
      )}
      <ul className="list-disc space-y-1 pl-5">
        {notices.map((line, i) => (
          <li key={i}>{renderLine(t, line)}</li>
        ))}
      </ul>
      {saved.status === "page_only" ? (
        <p className="text-sm font-semibold">{t("import.saved.page_only")}</p>
      ) : (
        <p className="text-sm">{t("import.saved.stored")}</p>
      )}
      <p>
        <button type="button" className="rpg-button rpg-button--secondary" onClick={onRemove}>
          {t("import.page.ok.remove")}
        </button>
      </p>
      {blank.kind === "hidden" ? (
        <p className="text-sm">{renderLine(t, blank.reason)}</p>
      ) : (
        <table className="w-full border-collapse text-sm">
          <caption className={CAPTION_CLASS}>{t("import.page.ok.blank_caption")}</caption>
          <thead>
            <tr className={HEAD_ROW_CLASS}>
              <th scope="col" className={TH_COL}>
                {t("import.page.ok.blank_col_column")}
              </th>
              <th scope="col" className={TH_COL_NUM}>
                {t("import.page.ok.blank_col_count")}
              </th>
            </tr>
          </thead>
          <tbody>
            {blank.rows.map((c) => (
              <tr key={c.column} className={ROW_CLASS}>
                <th scope="row" className={TH_ROW}>
                  <code>{c.column}</code>
                  {c.missing && (
                    <>
                      {" "}
                      <span className="text-gray-700">{t("import.page.ok.blank_not_in_file")}</span>
                    </>
                  )}
                </th>
                <td className={TD_NUM}>{renderLine(t, bandLine(c.count))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {blank.kind === "table" && <p className="text-sm text-gray-700">{renderLine(t, blank.bands)}</p>}
      <p className="text-sm text-gray-700">{t("import.page.ok.no_breakdown")}</p>
      {smallList !== null && <p>{renderLine(t, smallList)}</p>}
      <div>
        <h4 className="font-semibold">{t("import.page.ok.missing_heading")}</h4>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
          <li>{t("import.page.ok.missing.citizenship")}</li>
          <li>{t("import.page.ok.missing.age")}</li>
          <li>{t("import.page.ok.missing.past_work")}</li>
        </ul>
      </div>
    </div>
  );
}
