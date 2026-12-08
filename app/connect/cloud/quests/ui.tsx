/**
 * 两个学生页面（./quests-view、../sharing/sharing-view）共用的界面小件（纯视图：只吃普通 props 和回调，
 * 不碰 Supabase、浏览器存储和时钟；本文件不加 use client，由客户端容器渲染，测试直接渲染）：
 * - Field / UserText：「标签：值」一行；用户写的文字单独成段，加 dir="auto"；
 * - UserPostedMarker（决定 8 的文字标记）、OfficialLink（新标签页、rel="noopener noreferrer"、地址看得见）；
 * - useFocusRequest：容器要求把焦点移到某个元素（操作的结果、打开的表单、「Show more」之后的第一条新内容）；
 * - ProblemPrefix / LoadProblem / NoticeLine：出错的句子前面有加粗的「Problem:」（不只靠颜色），读失败有「Try again」；
 *   结果一行在 role="status"，问题在 role="alert"，都可以聚焦；
 * - ShowMore：「Showing 20 of 45 …」和「Show more …」按钮（决定 11）；
 * - ReportArea / ReportFormView：「举报这个任务 / 发布者 / 邀请」的按钮和就地展开的表单（理由单选、补充说明、
 *   每日上限、发送前检查的问题、发送 / 取消）；
 * - YourReports：自己的举报，只有 Open / Closed（决定 5），不说结果，也没有审核人的理由（决定 1）。
 * DOM 的 id 都由 ./present 用任务 id、邀请 id 或固定的名字拼成，没有任何账号 id。
 */
import { useEffect, type ReactNode } from "react";
import { T } from "@/components/rpg/translation";
import type { ConnectClientError, OwnReportRow } from "@/lib/connect/cloud/client";
import { CONNECT_MAX } from "@/lib/connect/cloud/rules";
import { CloudLineT, CloudT } from "../cloud-t";
import { CloudInfo } from "../step-flow";
import { cloudErrorKey } from "../errors";
import type { CloudMessageKey } from "../messages";
import { safeHttpsUrl } from "../safe-link";
import type { CloudLine } from "../text";
import {
  countLine,
  headingId,
  linkAddressLine,
  noticeId,
  ownReportViews,
  paged,
  REPORT_HEADING_KEYS,
  REPORT_REASON_KEYS,
  REPORT_REASON_LIST,
  reportButtonId,
  reportDetailsHintLine,
  reportFormId,
  reportLimitLine,
  sameTarget,
  type FocusRequest,
  type Loadable,
  type Notice,
  type ReportActions,
  type ReportForm,
  type ReportState,
  type ReportTarget,
} from "./present";

export const PRIMARY = "rpg-button rpg-button--primary min-h-11";
export const SECONDARY = "rpg-button rpg-button--secondary min-h-11";
export const BUTTON_ROW = "flex flex-wrap gap-2";
export const SECTION = "space-y-3 rounded border border-gray-300 p-3";
export const NOTE_BOX = "space-y-1 rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900";
export const LINK = "inline-flex min-h-11 items-center font-semibold underline";

/** 一行「标签：值」（放在 <dl> 里；窄屏上下排，宽屏两列）。 */
export function Field({ label, children }: { label: CloudMessageKey; children: ReactNode }) {
  return (
    <div className="sm:contents">
      <dt className="font-medium">
        <CloudT id={label} />
      </dt>
      <dd className="mb-1 min-w-0 break-words sm:mb-0">{children}</dd>
    </div>
  );
}

/** 用户写的一段文字：方向由它自己决定，保留换行。 */
export function UserText({ text }: { text: string }) {
  return (
    <span dir="auto" className="whitespace-pre-line">
      {text}
    </span>
  );
}

/** 决定 8：任务是用户发的、没有经过 Opportunity Compass 官方核实——文字标记，一直看得见（不只靠颜色）。 */
export function UserPostedMarker() {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <span className="rounded border border-gray-700 px-1.5 font-semibold">
        <T id="connect.common.user_posted" />
      </span>
      <CloudT id="connect.cloud.quests.not_verified" />
    </p>
  );
}

/**
 * 官方链接（新标签页打开，链接文字里说会在新标签页打开）和链接的地址。地址先经 ../safe-link 的 safeHttpsUrl（审核 A 的 L6）：
 * 不是 https、有空格或可打印 ASCII 以外的字符（方向控制、零宽字符、像拉丁字母的别的文字……）时不画链接、不显示地址，
 * 只说一句「地址看起来不安全，所以不显示链接」。
 */
export function OfficialLink({ url }: { url: string }) {
  const safe = safeHttpsUrl(url);
  if (safe === null) {
    return (
      <p className="font-semibold">
        <CloudT id="connect.cloud.quests.link_unsafe" />
      </p>
    );
  }
  return (
    <div className="space-y-1">
      <p>
        <a href={safe} target="_blank" rel="noopener noreferrer" className={LINK}>
          <CloudT id="connect.cloud.quests.official_link" />
        </a>
      </p>
      <p className="text-sm break-all">
        <CloudLineT line={linkAddressLine(safe)} />
      </p>
    </div>
  );
}

/** 容器要求移动焦点时（n 变了），把焦点移到那个 id 的元素上（元素要有 tabIndex 或本身可聚焦）。 */
export function useFocusRequest(focus: FocusRequest | null): void {
  useEffect(() => {
    if (focus === null) return;
    document.getElementById(focus.id)?.focus();
  }, [focus]);
}

/** 出错的句子前面的「Problem:」。 */
export function ProblemPrefix() {
  return (
    <span className="font-semibold">
      <CloudT id="connect.cloud.common.problem" />
    </span>
  );
}

/** 读失败：那个代码的一句（读的说法）和「Try again」。 */
export function LoadProblem({ code, onRetry, id }: { code: ConnectClientError; onRetry: () => void; id?: string }) {
  return (
    <div className="space-y-2 rounded border-2 border-red-700 p-3">
      <p role="alert" id={id} tabIndex={id === undefined ? undefined : -1}>
        <ProblemPrefix /> <CloudT id={cloudErrorKey(code)} />
      </p>
      <button type="button" className={SECONDARY} onClick={onRetry}>
        <CloudT id="connect.cloud.common.retry" />
      </button>
    </div>
  );
}

/** 一个操作的结果（做成了 → status；问题 → alert，前面有「Problem:」）。id 由 anchor 决定，容器把焦点移过来。 */
export function NoticeLine({ notice }: { notice: Notice }) {
  const problem = notice.tone === "problem";
  return (
    <p
      id={noticeId(notice.anchor)}
      tabIndex={-1}
      role={problem ? "alert" : "status"}
      className={problem ? "rounded border-2 border-red-700 p-2 font-medium" : "rounded border-2 border-gray-700 p-2 font-medium"}
    >
      {problem && (
        <>
          <ProblemPrefix />{" "}
        </>
      )}
      <CloudLineT line={notice.line} />
    </p>
  );
}

/** 某个位置（anchor）有通知时显示它。 */
export function NoticeAt({ notice, anchor }: { notice: Notice | null; anchor: string }) {
  return notice !== null && notice.anchor === anchor ? <NoticeLine notice={notice} /> : null;
}

/** 「Showing 20 of 45 …」和「Show more …」（还有没显示的时才有按钮）。 */
export function ShowMore({
  shown,
  total,
  countKey,
  buttonKey,
  onShowMore,
}: {
  shown: number;
  total: number;
  countKey: CloudMessageKey;
  buttonKey: CloudMessageKey;
  onShowMore: () => void;
}) {
  if (total <= shown) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm">
        <CloudLineT line={countLine(countKey, shown, total)} />
      </p>
      <button type="button" className={SECONDARY} onClick={onShowMore}>
        <CloudT id={buttonKey} />
      </button>
    </div>
  );
}

// ───────────────────────────── 举报 ─────────────────────────────

/**
 * 一张卡片上的举报按钮，和打开时就地展开的表单。表单开着的那个目标不再显示按钮（表单的标题就是按钮的文字）。
 * 举报的结果显示在卡片的通知行里（NoticeAt），不在这里。
 */
export function ReportArea({ targets, state, actions }: { targets: ReportTarget[]; state: ReportState; actions: ReportActions }) {
  const open = targets.find((t) => sameTarget(state.form?.target, t)) ?? null;
  return (
    <div className="space-y-3">
      <div className={BUTTON_ROW}>
        {targets
          .filter((t) => t !== open)
          .map((t) => (
            <button
              key={t.kind}
              id={reportButtonId(t)}
              type="button"
              className={SECONDARY}
              disabled={state.busy}
              onClick={() => actions.open(t)}
            >
              <CloudT id={REPORT_HEADING_KEYS[t.kind]} />
            </button>
          ))}
      </div>
      {open !== null && state.form !== null && (
        <ReportFormView form={state.form} reportedToday={state.reportedToday} busy={state.busy} actions={actions} />
      )}
    </div>
  );
}

/** 就地展开的举报表单。标题是 h4（卡片的标题是 h3）。 */
export function ReportFormView({
  form,
  reportedToday,
  busy,
  actions,
}: {
  form: ReportForm;
  reportedToday: number | null;
  busy: boolean;
  actions: ReportActions;
}) {
  const id = reportFormId(form.target);
  return (
    <form
      id={id}
      noValidate
      aria-labelledby={`${id}-heading`}
      className="space-y-3 rounded border-2 border-gray-700 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        actions.submit();
      }}
    >
      <h4 id={`${id}-heading`} tabIndex={-1} className="font-semibold">
        <CloudT id={REPORT_HEADING_KEYS[form.target.kind]} />
      </h4>
      <p className="text-sm">
        <CloudT id="connect.cloud.quests.report.about" />
      </p>
      <fieldset className="min-w-0 space-y-1">
        <legend className="mb-1 font-medium">
          <CloudT id="connect.cloud.quests.report.reason_legend" />
        </legend>
        {REPORT_REASON_LIST.map((reason) => (
          <label key={reason} className="flex min-h-11 cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={`${id}-reason`}
              value={reason}
              checked={form.reason === reason}
              disabled={busy}
              onChange={() => actions.reason(reason)}
            />
            <CloudT id={REPORT_REASON_KEYS[reason]} />
          </label>
        ))}
      </fieldset>
      <div className="space-y-1">
        <label htmlFor={`${id}-details`} className="block font-medium">
          <CloudT id="connect.cloud.quests.report.details_label" />
        </label>
        <textarea
          id={`${id}-details`}
          rows={3}
          maxLength={CONNECT_MAX.report_details}
          value={form.details}
          disabled={busy}
          aria-describedby={`${id}-hint`}
          onChange={(event) => actions.details(event.target.value)}
          className="w-full max-w-full rounded border border-gray-400 px-2 py-1"
        />
        <p id={`${id}-hint`} className="text-sm">
          <CloudLineT line={reportDetailsHintLine()} />
        </p>
      </div>
      <p className="text-sm">
        <CloudLineT line={reportLimitLine(reportedToday)} />
      </p>
      {form.problem !== null && <FormProblem id={`${id}-problem`} line={form.problem} />}
      <div className={BUTTON_ROW}>
        <button type="submit" className={PRIMARY} disabled={busy}>
          <CloudT id="connect.cloud.quests.report.send" />
        </button>
        <button type="button" className={SECONDARY} disabled={busy} onClick={actions.cancel}>
          <CloudT id="connect.cloud.quests.report.cancel" />
        </button>
      </div>
    </form>
  );
}

/** 表单里的问题一句（alert，可聚焦）。 */
export function FormProblem({ id, line }: { id: string; line: CloudLine }) {
  return (
    <p id={id} role="alert" tabIndex={-1} className="rounded border-2 border-red-700 p-2">
      <ProblemPrefix /> <CloudLineT line={line} />
    </p>
  );
}

// ───────────────────────────── 你的举报 ─────────────────────────────

export const YOUR_REPORTS_ID = "your-reports";
/** 「Your reports」第 i 条的 DOM id（「Show more」之后焦点去第一条新的）。 */
export const ownReportId = (index: number): string => `${YOUR_REPORTS_ID}-${index}`;

/** 自己的举报（h2 小节）：种类、理由、日期、Open / Closed。 */
export function YourReports({
  reports,
  shown,
  onShowMore,
  onRetry,
}: {
  reports: Loadable<readonly OwnReportRow[]>;
  shown: number;
  onShowMore: () => void;
  onRetry: () => void;
}) {
  const heading = headingId(YOUR_REPORTS_ID);
  return (
    <section id={YOUR_REPORTS_ID} aria-labelledby={heading} className={SECTION}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={heading} tabIndex={-1} className="text-lg font-semibold">
          <CloudT id="connect.cloud.quests.reports.heading" />
        </h2>
        <CloudInfo topic="connect.cloud.quests.reports.heading">
          <CloudT id="connect.cloud.quests.reports.intro" />
        </CloudInfo>
      </div>
      {reports.kind === "loading" ? (
        <p role="status">
          <CloudT id="connect.cloud.quests.reports.loading" />
        </p>
      ) : reports.kind === "error" ? (
        <LoadProblem code={reports.code} onRetry={onRetry} />
      ) : reports.value.length === 0 ? (
        <p>
          <CloudT id="connect.cloud.quests.reports.empty" />
        </p>
      ) : (
        <OwnReportList rows={reports.value} shown={shown} onShowMore={onShowMore} />
      )}
    </section>
  );
}

function OwnReportList({ rows, shown, onShowMore }: { rows: readonly OwnReportRow[]; shown: number; onShowMore: () => void }) {
  const page = paged(ownReportViews(rows), shown);
  return (
    <>
      <ul className="space-y-2">
        {page.items.map((r, i) => (
          <li key={r.id} id={ownReportId(i)} tabIndex={-1} className="space-y-1 rounded border border-gray-300 p-2">
            <p className="font-semibold">
              <CloudT id={r.kind} />
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="font-medium">
                <CloudT id="connect.cloud.quests.reports.field.reason" />
              </dt>
              <dd>
                <CloudT id={r.reason} />
              </dd>
              <dt className="font-medium">
                <CloudT id="connect.cloud.quests.reports.field.sent" />
              </dt>
              <dd>{r.sentOn}</dd>
              <dt className="font-medium">
                <CloudT id="connect.cloud.quests.reports.field.status" />
              </dt>
              <dd className="font-semibold">
                <CloudT id={r.status} />
              </dd>
            </dl>
          </li>
        ))}
      </ul>
      <ShowMore
        shown={page.items.length}
        total={page.total}
        countKey="connect.cloud.quests.reports.count"
        buttonKey="connect.cloud.quests.reports.show_more"
        onShowMore={onShowMore}
      />
    </>
  );
}
