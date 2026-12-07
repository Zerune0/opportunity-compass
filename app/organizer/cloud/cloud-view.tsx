/**
 * 主办方云端页（C6，/organizer/cloud）的界面：只吃 ./present 的普通状态对象（CloudViewState）和操作回调（CloudActions），
 * 不碰 Supabase、lib/store、浏览器存储和时钟；输入框里正在打的字放在组件自己的 state 里。
 * 由客户端组件 ./cloud-page 渲染（本文件不加 use client）；测试直接用 renderToStaticMarkup 渲染。
 *
 * - 一个 h1；每个小节是 <section aria-labelledby> + h2；状态行在 role="status" 里（一直在页面上，内容变了读屏会读出）；
 *   出错的句子前面有加粗的「Problem:」，不只靠颜色；操作都是按钮，去别的页面才用链接；删除、移除、离开先在页面里确认
 *   （确认框由它的问题句命名：aria-labelledby）。
 * - 四个小节：保存（只说会保存什么：名单大小、评估日期、分档计数的个数，没有行、没有文件里的文字）、已保存的汇总、
 *   团队、学生自述的结果。打开的汇总是单独的一块（模拟结果，上界，不是结果），学生自述的结果是另一块（有自己的边框和
 *   标题，数字上面先说「学生自述、没有核实、不能说明是哪个项目带来的」，再是合同里的说明原文；表题本身不说来源，
 *   因为表里有自述和模拟两列）。
 * - 不是主办方的账号：只有一句；以前存的汇总（至少有一份时）列出来，只能删除。
 * - 成员只叫「Member n」，不显示账号；页面上没有任何账号 id。
 * - 用户打的字（标题、团队名）单独成一个元素时包 <bdi>，在下拉框里用 dir="auto"，嵌进句子时 ./present 已经包了
 *   FSI … PDI。
 * - 语言：useCloudText。整页的 lang 是 ./present 的 pageLang（本页的键全部翻译之前是 en）；每段文字按自己的键是否已翻译
 *   标 lang（keyLang），与所在位置的 lang 不同时才包一层；复用的其他页面的整块（导入名单的障碍汇总、Computing）放在
 *   站点语言的一层里（它们自己会把认不出的英文标成 en）。
 * - 窄屏：表格在可横向滚动、可聚焦的区域里（区域由表题命名），按钮会换行。
 */
import Link from "next/link";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "@/components/rpg/translation";
import { barrierSummaryFromCloud } from "@/lib/organizer-cloud/summary";
import { teamNameProblem, type TextProblem } from "@/lib/organizer-cloud/rules";
import { isSuppressed, type BandedCount, type OutcomeAggregate } from "@/lib/outcomes";
import { OUTCOME_STAGES } from "@/lib/types";
import type { Locale } from "@/messages/catalog";
import type { ImportMessageKey, ImportMessageValues } from "../import/messages.en";
import { bandLine, renderLine, type ImportLine } from "../import/present";
import { useImportText } from "../import/use-import-text";
import { ImportedBarrierReport } from "../imported/barrier-tables";
import { CAPTION_CLASS, Computing, FOCUS_RING, HEAD_ROW_CLASS, ROW_CLASS, TD_NUM, TH_COL, TH_COL_NUM, TH_ROW } from "../imported/ui";
import {
  autoTitleLine,
  bandNoteLine,
  capNoteLine,
  codeLine,
  confirmLines,
  deleteConfirmLine,
  effectiveTeamId,
  errorLine,
  hiddenLine,
  keyLang,
  memberCountLine,
  memberLine,
  monthAllHidden,
  monthCaptionLine,
  monthCountLine,
  monthLoadingLine,
  noMonthsLine,
  openHeadingLine,
  ownTitle,
  pageLang,
  removeLabelLine,
  savedOnLine,
  savePreviewLines,
  saveRequestOf,
  STAGE_KEY,
  teamNameProblemLine,
  titleHintLine,
  titleProblemLine,
  tooSmallLine,
  type CloudActions,
  type CloudAction,
  type CloudSummaryItem,
  type CloudTeam,
  type CloudViewState,
  type LeftoverView,
  type Loadable,
  type Notice,
  type OpenSummary,
  type OrganizerView,
  type SavePanel,
  type TeamConfirm,
} from "./present";

export const IMPORT_PATH = "/organizer/import";
export const ACCOUNT_PATH = "/account";

const SECTION_CLASS = "space-y-3 rounded border border-gray-300 p-3";
const INPUT_CLASS = "w-full max-w-full rounded border border-gray-400 px-2 py-1";
const BUTTON_ROW = "flex flex-wrap gap-2";
const PRIMARY = "rpg-button rpg-button--primary";
const SECONDARY = "rpg-button rpg-button--secondary";
const LINK_CLASS = "inline-flex min-h-11 items-center font-semibold underline";

// ───────────────────────────── 文字与语言 ─────────────────────────────

/**
 * 取文字并标语言。t 给属性用（字符串）；tx / ln 给内容用：这段文字的语言（keyLang）与所在位置的 lang（默认是整页的
 * root）不同时包 <span lang>；langFor 给带属性文字的元素自己标 lang。
 */
function useCloudText() {
  const { locale } = useTranslation();
  const t = useImportText();
  const root = pageLang(locale);
  const langFor = (key: ImportMessageKey, inherited: Locale = root): Locale | undefined => {
    const lang = keyLang(locale, key);
    return lang === inherited ? undefined : lang;
  };
  const mark = (key: ImportMessageKey, text: string, inherited: Locale = root): ReactNode => {
    const lang = langFor(key, inherited);
    return lang === undefined ? text : <span lang={lang}>{text}</span>;
  };
  return {
    t,
    locale,
    root,
    langFor,
    tx: (key: ImportMessageKey, values?: ImportMessageValues, inherited?: Locale) => mark(key, t(key, values), inherited),
    ln: (line: ImportLine, inherited?: Locale) => mark(line.key, renderLine(t, line), inherited),
  };
}

/** 复用的其他页面的整块（按站点语言写）：整页不是站点语言时包一层站点语言。 */
function InLocale({ children }: { children: ReactNode }) {
  const { locale, root } = useCloudText();
  return locale === root ? <>{children}</> : <div lang={locale}>{children}</div>;
}

/** 出错的句子前面的「Problem:」（导入页的键，已翻译）。 */
function ProblemPrefix() {
  const { t, langFor } = useCloudText();
  return (
    <span className="font-semibold" lang={langFor("import.form.problem")}>
      {t("import.form.problem")}
    </span>
  );
}

// ───────────────────────────── 整页 ─────────────────────────────

export function CloudView({ state, actions }: { state: CloudViewState; actions: CloudActions }) {
  const { tx, root } = useCloudText();
  return (
    <div lang={root} className="space-y-8">
      <header className="space-y-3">
        <p>
          <Link href={IMPORT_PATH} className="inline-flex min-h-11 items-center underline">
            {tx("import.cloud.back_link")}
          </Link>
        </p>
        <h1 className="text-2xl font-bold">{tx("import.cloud.heading")}</h1>
      </header>
      <Body state={state} actions={actions} />
    </div>
  );
}

function Body({ state, actions }: { state: CloudViewState; actions: CloudActions }) {
  const { tx } = useCloudText();
  switch (state.kind) {
    case "not_configured":
      return (
        <div className="space-y-2 rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900">
          <p className="font-semibold">{tx("import.cloud.not_configured")}</p>
          <p>
            <Link href={IMPORT_PATH} className={LINK_CLASS}>
              {tx("import.cloud.import_link")}
            </Link>
          </p>
        </div>
      );
    case "checking":
      return (
        <p role="status" className="rounded border border-gray-400 p-3">
          {tx("import.cloud.checking")}
        </p>
      );
    case "signed_out":
      return (
        <div className="space-y-2 rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900">
          <p>{tx("import.cloud.signed_out")}</p>
          <p>
            <Link href={ACCOUNT_PATH} className={LINK_CLASS}>
              {tx("import.cloud.sign_in_link")}
            </Link>
          </p>
        </div>
      );
    case "account_error":
      return (
        <div className="space-y-2 rounded border-2 border-red-700 p-3">
          <p role="status">
            <ProblemPrefix /> {tx("import.cloud.account_error")}
          </p>
          <button type="button" className={SECONDARY} onClick={() => actions.retryAccount()}>
            {tx("import.cloud.retry")}
          </button>
        </div>
      );
    case "not_organizer":
      return (
        <>
          <div className="rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900">
            <p className="font-semibold">{tx("import.cloud.not_organizer")}</p>
          </div>
          {state.leftover !== null && <LeftoverSection view={state.leftover} actions={actions} />}
        </>
      );
    case "organizer":
      return <OrganizerBody view={state.organizer} actions={actions} />;
  }
}

function OrganizerBody({ view, actions }: { view: OrganizerView; actions: CloudActions }) {
  const { tx } = useCloudText();
  const teams = view.teams.list.status === "ready" ? view.teams.list.value : [];
  return (
    <div className="space-y-8">
      <p>{tx("import.cloud.intro")}</p>
      <SaveSection view={view} teams={teams} actions={actions} />
      <SummariesSection view={view} teams={teams} actions={actions} />
      {view.summaries.open !== null && <OpenSummaryRegion open={view.summaries.open} actions={actions} />}
      <TeamsSection view={view} actions={actions} />
      <OutcomesSection view={view} actions={actions} />
    </div>
  );
}

// ───────────────────────────── 共用的小块 ─────────────────────────────

/** 小节的状态行（一直在页面上）。 */
function Status({ notice }: { notice: Notice }) {
  const { ln } = useCloudText();
  return (
    <p role="status" className="break-words text-sm">
      {notice !== null && notice.tone === "problem" && (
        <>
          <ProblemPrefix />{" "}
        </>
      )}
      {notice !== null && ln(notice.line)}
    </p>
  );
}

/** 输入框下、名单问题框里的问题（每行前面有「Problem:」）。 */
function Problems({ id, lines }: { id: string; lines: readonly ImportLine[] }) {
  const { ln } = useCloudText();
  if (lines.length === 0) return null;
  return (
    <div id={id} className="space-y-0.5 text-sm text-red-800">
      {lines.map((line, i) => (
        <p key={i}>
          <ProblemPrefix /> {ln(line)}
        </p>
      ))}
    </div>
  );
}

/** 读取中 / 读取失败（带重试）/ 读好了。 */
function LoadState<T>({
  data,
  loading,
  action,
  onRetry,
  children,
}: {
  data: Loadable<T>;
  loading: ReactNode;
  action: CloudAction;
  onRetry: () => void;
  children: (value: T) => ReactNode;
}) {
  const { tx, ln } = useCloudText();
  if (data.status === "loading") return <p role="status">{loading}</p>;
  if (data.status === "failed") {
    return (
      <div className="space-y-2">
        <p role="status" className="text-sm">
          <ProblemPrefix /> {ln(errorLine(action, data.code))}
        </p>
        <button type="button" className={SECONDARY} onClick={onRetry}>
          {tx("import.cloud.retry")}
        </button>
      </div>
    );
  }
  return <>{children(data.value)}</>;
}

/** 文字输入框：标签、说明、提醒、问题（aria-describedby 指向说明、提醒和问题）。 */
function TextField({
  label,
  hint,
  warning,
  value,
  onChange,
  problem,
}: {
  label: ReactNode;
  hint?: ReactNode;
  warning?: ReactNode;
  value: string;
  onChange: (v: string) => void;
  problem: ImportLine | null;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const warnId = `${id}-warn`;
  const problemId = `${id}-problem`;
  const describedBy = [hint !== undefined && hintId, warning !== undefined && warnId, problem !== null && problemId].filter(Boolean).join(" ");
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {hint !== undefined && (
        <p id={hintId} className="text-sm">
          {hint}
        </p>
      )}
      {warning !== undefined && (
        <p id={warnId} className="text-sm font-semibold">
          {warning}
        </p>
      )}
      <input
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={problem !== null}
        aria-describedby={describedBy === "" ? undefined : describedBy}
        className={`${INPUT_CLASS} ${problem !== null ? "border-red-700" : ""}`}
      />
      {problem !== null && <Problems id={problemId} lines={[problem]} />}
    </div>
  );
}

/** 选团队的下拉框（none：第一项「不分享」的键）。团队名是用户打的字：dir="auto"。 */
function TeamSelect({
  label,
  teams,
  value,
  onChange,
  none,
}: {
  label: ReactNode;
  teams: readonly CloudTeam[];
  value: string;
  onChange: (v: string) => void;
  none?: ImportMessageKey;
}) {
  const { t, langFor } = useCloudText();
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT_CLASS} bg-white`}>
        {none !== undefined && (
          <option value="" lang={langFor(none)}>
            {t(none)}
          </option>
        )}
        {teams.map((team) => (
          <option key={team.id} value={team.id} dir="auto">
            {team.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** 页面里的确认（不用 window.confirm），由问题句命名。 */
function ConfirmBox({
  question,
  yes,
  busy,
  onYes,
  onCancel,
}: {
  question: ImportLine;
  yes: ImportMessageKey;
  busy: boolean;
  onYes: () => void;
  onCancel: () => void;
}) {
  const { tx, ln } = useCloudText();
  const questionId = useId();
  return (
    <div role="group" aria-labelledby={questionId} className="space-y-2 rounded border-2 border-red-700 p-3">
      <p id={questionId} className="break-words font-semibold">
        {ln(question)}
      </p>
      <p className={BUTTON_ROW}>
        <button type="button" className={PRIMARY} disabled={busy} onClick={onYes}>
          {tx(yes)}
        </button>
        <button type="button" className={SECONDARY} onClick={onCancel}>
          {tx("import.cloud.cancel")}
        </button>
      </p>
    </div>
  );
}

// ───────────────────────────── a. 保存 ─────────────────────────────

function SaveSection({ view, teams, actions }: { view: OrganizerView; teams: readonly CloudTeam[]; actions: CloudActions }) {
  const { tx } = useCloudText();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={SECTION_CLASS}>
      <h2 id={headingId} className="text-lg font-semibold">
        {tx("import.cloud.save.heading")}
      </h2>
      <SavePanelBody panel={view.save.panel} teams={teams} busy={view.busy} formsVersion={view.formsVersion} actions={actions} />
      <Status notice={view.save.notice} />
    </section>
  );
}

function SavePanelBody({
  panel,
  teams,
  busy,
  formsVersion,
  actions,
}: {
  panel: SavePanel;
  teams: readonly CloudTeam[];
  busy: boolean;
  formsVersion: number;
  actions: CloudActions;
}) {
  const { tx, ln } = useCloudText();
  const problemId = useId();
  switch (panel.kind) {
    case "checking":
      return <p>{tx("import.saved.checking")}</p>;
    case "no_list":
      return (
        <>
          <p>{tx("import.cloud.save.no_list")}</p>
          <p>
            <Link href={IMPORT_PATH} className={LINK_CLASS}>
              {tx("import.cloud.import_link")}
            </Link>
          </p>
        </>
      );
    case "list_problem":
      return (
        <div className="space-y-2 rounded border-2 border-red-700 p-3">
          <Problems id={problemId} lines={panel.lines} />
          {panel.reimport && (
            <p>
              <Link href={IMPORT_PATH} className={LINK_CLASS}>
                {tx("import.saved.reimport_link")}
              </Link>
            </p>
          )}
        </div>
      );
    case "no_settings":
      return (
        <div className="space-y-2 rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900">
          <p className="font-semibold">{tx(panel.edited ? "import.barriers.invalid_settings" : "import.barriers.no_settings")}</p>
          <p>
            <Link href={panel.step1Href} className={LINK_CLASS}>
              {tx("import.barriers.step1_link")}
            </Link>
          </p>
        </div>
      );
    case "computing":
      return (
        <InLocale>
          <Computing />
        </InLocale>
      );
    case "too_small":
      return <p className="font-semibold">{ln(tooSmallLine())}</p>;
    case "cannot_build":
      return <p className="font-semibold">{tx("import.cloud.save.cannot_build")}</p>;
    case "ready":
      return (
        <div className="space-y-3">
          <div className="space-y-1">
            <h3 className="font-semibold">{tx("import.cloud.save.what_heading")}</h3>
            <ul className="list-disc space-y-1 pl-5">
              {savePreviewLines(panel.cloud).map((line) => (
                <li key={line.key}>{ln(line)}</li>
              ))}
            </ul>
            <p className="text-sm font-semibold">{tx("import.cloud.save.what.stays")}</p>
          </div>
          <SaveForm key={formsVersion} teams={teams} busy={busy} onSave={actions.save} />
        </div>
      );
  }
}

/**
 * 保存表单。选的团队之后不在清单里了（离开、删除），下拉框显示的和发出去的都是「不分享」（./present 的
 * effectiveTeamId / saveRequestOf），不会发出一个已经不显示的团队。
 */
function SaveForm({ teams, busy, onSave }: { teams: readonly CloudTeam[]; busy: boolean; onSave: CloudActions["save"] }) {
  const { tx, ln } = useCloudText();
  const [title, setTitle] = useState("");
  const [teamId, setTeamId] = useState("");
  const [problem, setProblem] = useState<TextProblem | null>(null);
  const shownTeam = effectiveTeamId(teams, teamId);
  function submit(e: FormEvent) {
    e.preventDefault();
    const request = saveRequestOf(title, teams, teamId);
    setProblem(request.problem);
    if (request.problem === null) onSave(request.title, request.teamId);
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <TextField
        label={tx("import.cloud.save.title_label")}
        hint={ln(titleHintLine())}
        warning={tx("import.cloud.save.title_private")}
        value={title}
        onChange={setTitle}
        problem={problem === null ? null : titleProblemLine(problem)}
      />
      {teams.length > 0 && (
        <TeamSelect label={tx("import.cloud.save.team_label")} none="import.cloud.save.team_none" teams={teams} value={shownTeam} onChange={setTeamId} />
      )}
      <button type="submit" className={PRIMARY} disabled={busy}>
        {tx("import.cloud.save.button")}
      </button>
    </form>
  );
}

// ───────────────────────────── b. 已保存的汇总 ─────────────────────────────

function SummariesSection({ view, teams, actions }: { view: OrganizerView; teams: readonly CloudTeam[]; actions: CloudActions }) {
  const { tx } = useCloudText();
  const headingId = useId();
  const { list, confirmDelete, notice } = view.summaries;
  return (
    <section aria-labelledby={headingId} className={SECTION_CLASS}>
      <h2 id={headingId} className="text-lg font-semibold">
        {tx("import.cloud.list.heading")}
      </h2>
      <LoadState data={list} loading={tx("import.cloud.list.loading")} action="list" onRetry={() => actions.reload("summaries")}>
        {(items) =>
          items.length === 0 ? (
            <p>{tx("import.cloud.list.empty")}</p>
          ) : (
            <ul className="space-y-3">
              {items.map((item) => (
                <SummaryItem
                  key={item.id}
                  item={item}
                  teams={teams}
                  busy={view.busy}
                  confirming={confirmDelete === item.id}
                  actions={actions}
                />
              ))}
            </ul>
          )
        }
      </LoadState>
      <Status notice={notice} />
    </section>
  );
}

function SummaryItem({
  item,
  teams,
  busy,
  confirming,
  actions,
}: {
  item: CloudSummaryItem;
  teams: readonly CloudTeam[];
  busy: boolean;
  confirming: boolean;
  actions: CloudActions;
}) {
  const { tx, ln } = useCloudText();
  const titleId = useId();
  const [shareTo, setShareTo] = useState(teams[0]?.id ?? "");
  const target = effectiveTeamId(teams, shareTo, teams[0]?.id ?? "");
  return (
    <li className="space-y-2 rounded border border-gray-300 p-3">
      <h3 id={titleId} className="break-words font-semibold">
        <SummaryName item={item} />
      </h3>
      <p className="text-sm">{ln(savedOnLine(item.savedOn))}</p>
      <p className="text-sm">{ln(item.whose)}</p>
      <p className={BUTTON_ROW}>
        <button type="button" className={SECONDARY} aria-describedby={titleId} disabled={busy} onClick={() => actions.openSummary(item.id)}>
          {tx("import.cloud.list.open")}
        </button>
        {item.mine && item.teamId !== null && (
          <button type="button" className={SECONDARY} aria-describedby={titleId} disabled={busy} onClick={() => actions.shareSummary(item.id, null)}>
            {tx("import.cloud.list.unshare")}
          </button>
        )}
        {item.mine && (
          <button type="button" className={SECONDARY} aria-describedby={titleId} disabled={busy} onClick={() => actions.askDeleteSummary(item.id)}>
            {tx("import.cloud.list.delete")}
          </button>
        )}
      </p>
      {item.mine &&
        item.teamId === null &&
        (teams.length === 0 ? (
          <p className="text-sm">{tx("import.cloud.list.no_teams")}</p>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1">
              <TeamSelect label={tx("import.cloud.list.share_label")} teams={teams} value={target} onChange={setShareTo} />
            </div>
            <button type="button" className={SECONDARY} aria-describedby={titleId} disabled={busy || target === ""} onClick={() => actions.shareSummary(item.id, target)}>
              {tx("import.cloud.list.share")}
            </button>
          </div>
        ))}
      {confirming && (
        <ConfirmBox
          question={deleteConfirmLine(ownTitle(item))}
          yes="import.cloud.list.delete_yes"
          busy={busy}
          onYes={() => actions.deleteSummary(item.id)}
          onCancel={() => actions.cancel()}
        />
      )}
    </li>
  );
}

/** 汇总的名字：自己的写自己打的标题（<bdi>），别人的写固定字段生成的标签（标题只有主人看得到）。 */
function SummaryName({ item }: { item: CloudSummaryItem }) {
  const { ln } = useCloudText();
  return item.title !== null ? <bdi>{item.title}</bdi> : <>{ln(autoTitleLine(item.label))}</>;
}

/** 打开的一份汇总：模拟结果（上界，不是结果），用导入名单障碍汇总的表格显示。 */
function OpenSummaryRegion({ open, actions }: { open: OpenSummary; actions: CloudActions }) {
  const { tx, ln } = useCloudText();
  const headingId = useId();
  const body = open.body;
  const report = body.status === "ready" && body.value !== null ? barrierSummaryFromCloud(body.value) : null;
  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded border-2 border-gray-700 p-3">
      <h2 id={headingId} className="break-words text-lg font-semibold">
        {ln(openHeadingLine(open))}
      </h2>
      <div role="note" className="rounded border-2 border-amber-600 bg-amber-50 p-3 text-amber-950">
        <p className="text-sm font-semibold">{tx("import.cloud.open.note")}</p>
      </div>
      <p>
        <button type="button" className={SECONDARY} onClick={() => actions.closeSummary()}>
          {tx("import.cloud.open.close")}
        </button>
      </p>
      {body.status === "loading" ? (
        <p role="status">{tx("import.cloud.open.loading")}</p>
      ) : body.status === "failed" ? (
        <p role="status">
          <ProblemPrefix /> {ln(errorLine("open", body.code))}
        </p>
      ) : report === null || body.value === null ? (
        <p className="font-semibold">{tx("import.cloud.open.cannot_display")}</p>
      ) : (
        <InLocale>
          <ImportedBarrierReport summary={report} evaluationDate={body.value.evaluation_date} />
        </InLocale>
      )}
    </section>
  );
}

// ───────────────────────────── 不再是主办方：以前存的汇总 ─────────────────────────────

function LeftoverSection({ view, actions }: { view: LeftoverView; actions: CloudActions }) {
  const { tx } = useCloudText();
  const headingId = useId();
  if (view.items.length === 0 && view.notice === null) return null;
  return (
    <section aria-labelledby={headingId} className={SECTION_CLASS}>
      <h2 id={headingId} className="text-lg font-semibold">
        {tx("import.cloud.leftover.heading")}
      </h2>
      {view.items.length > 0 && (
        <>
          <p>{tx("import.cloud.leftover.intro")}</p>
          <ul className="space-y-3">
            {view.items.map((item) => (
              <LeftoverItem key={item.id} item={item} busy={view.busy} confirming={view.confirmDelete === item.id} actions={actions} />
            ))}
          </ul>
        </>
      )}
      <Status notice={view.notice} />
    </section>
  );
}

function LeftoverItem({ item, busy, confirming, actions }: { item: CloudSummaryItem; busy: boolean; confirming: boolean; actions: CloudActions }) {
  const { tx, ln } = useCloudText();
  const titleId = useId();
  return (
    <li className="space-y-2 rounded border border-gray-300 p-3">
      <h3 id={titleId} className="break-words font-semibold">
        <SummaryName item={item} />
      </h3>
      <p className="text-sm">{ln(savedOnLine(item.savedOn))}</p>
      <p className={BUTTON_ROW}>
        <button type="button" className={SECONDARY} aria-describedby={titleId} disabled={busy} onClick={() => actions.askDeleteSummary(item.id)}>
          {tx("import.cloud.list.delete")}
        </button>
      </p>
      {confirming && (
        <ConfirmBox
          question={deleteConfirmLine(ownTitle(item))}
          yes="import.cloud.list.delete_yes"
          busy={busy}
          onYes={() => actions.deleteSummary(item.id)}
          onCancel={() => actions.cancel()}
        />
      )}
    </li>
  );
}

// ───────────────────────────── c. 团队 ─────────────────────────────

function TeamsSection({ view, actions }: { view: OrganizerView; actions: CloudActions }) {
  const { tx } = useCloudText();
  const headingId = useId();
  const { list, confirm, notice } = view.teams;
  return (
    <section aria-labelledby={headingId} className={SECTION_CLASS}>
      <h2 id={headingId} className="text-lg font-semibold">
        {tx("import.cloud.teams.heading")}
      </h2>
      <LoadState data={list} loading={tx("import.cloud.teams.loading")} action="teams" onRetry={() => actions.reload("teams")}>
        {(teams) =>
          teams.length === 0 ? (
            <p>{tx("import.cloud.teams.none")}</p>
          ) : (
            <ul className="space-y-3">
              {teams.map((team) => (
                <TeamItem key={team.id} team={team} busy={view.busy} confirm={confirm !== null && confirm.teamId === team.id ? confirm : null} actions={actions} />
              ))}
            </ul>
          )
        }
      </LoadState>
      <Status notice={notice} />
      <div className="grid gap-4 sm:grid-cols-2">
        <CreateTeamForm key={`create-${view.formsVersion}`} busy={view.busy} onCreate={actions.createTeam} />
        <JoinTeamForm key={`join-${view.formsVersion}`} busy={view.busy} onJoin={actions.joinTeam} />
      </div>
    </section>
  );
}

function TeamItem({ team, busy, confirm, actions }: { team: CloudTeam; busy: boolean; confirm: TeamConfirm | null; actions: CloudActions }) {
  const { t, tx, ln, langFor, root } = useCloudText();
  const nameId = useId();
  const membersId = useId();
  const owner = team.myRole === "owner";
  const asked = confirm === null ? null : confirmLines(confirm, team.name);
  // 移除按钮的名称（aria-label）是一整句；按钮自己标这一句的语言，按钮上的字相对它再标。
  const removeLang = langFor("import.cloud.teams.remove_label");
  return (
    <li className="space-y-2 rounded border border-gray-300 p-3">
      <h3 id={nameId} className="break-words font-semibold">
        <bdi>{team.name}</bdi>
      </h3>
      <p className="text-sm">{tx(owner ? "import.cloud.teams.role_owner" : "import.cloud.teams.role_member")}</p>
      <p id={membersId} className="text-sm font-medium">
        {ln(memberCountLine(team.members.length))}
      </p>
      <ul aria-labelledby={membersId} className="space-y-1 text-sm">
        {team.members.map((m) => (
          <li key={m.n} className="flex flex-wrap items-center gap-2">
            <span>{ln(memberLine(m))}</span>
            {owner && !m.you && !m.owner && (
              <button
                type="button"
                className={SECONDARY}
                disabled={busy}
                lang={removeLang}
                aria-label={renderLine(t, removeLabelLine(m))}
                onClick={() => actions.askTeam({ kind: "remove_member", teamId: team.id, n: m.n })}
              >
                {tx("import.cloud.teams.remove", undefined, removeLang ?? root)}
              </button>
            )}
          </li>
        ))}
      </ul>
      {owner ? (
        <div className="space-y-2">
          <p className="text-sm">{tx("import.cloud.teams.remove_note")}</p>
          <p className="text-sm">{tx("import.cloud.teams.leave_note")}</p>
          {team.code !== null && (
            <div className="space-y-1 rounded border border-gray-400 p-2">
              <p className="break-all font-mono text-sm">{ln(codeLine(team.code))}</p>
              <p className="text-sm">{tx("import.cloud.teams.code_hint")}</p>
            </div>
          )}
          <p className={BUTTON_ROW}>
            {team.code === null ? (
              <button type="button" className={SECONDARY} aria-describedby={nameId} disabled={busy} onClick={() => actions.showCode(team.id)}>
                {tx("import.cloud.teams.show_code")}
              </button>
            ) : (
              <button type="button" className={SECONDARY} aria-describedby={nameId} onClick={() => actions.hideCode(team.id)}>
                {tx("import.cloud.teams.hide_code")}
              </button>
            )}
            <button type="button" className={SECONDARY} aria-describedby={nameId} disabled={busy} onClick={() => actions.resetCode(team.id)}>
              {tx("import.cloud.teams.reset_code")}
            </button>
            <button type="button" className={SECONDARY} aria-describedby={nameId} disabled={busy} onClick={() => actions.askTeam({ kind: "delete_team", teamId: team.id })}>
              {tx("import.cloud.teams.delete")}
            </button>
          </p>
        </div>
      ) : (
        <p className={BUTTON_ROW}>
          <button type="button" className={SECONDARY} aria-describedby={nameId} disabled={busy} onClick={() => actions.askTeam({ kind: "leave_team", teamId: team.id })}>
            {tx("import.cloud.teams.leave")}
          </button>
        </p>
      )}
      {confirm !== null && asked !== null && (
        <ConfirmBox question={asked.question} yes={asked.yes} busy={busy} onYes={() => actions.confirmTeam(confirm)} onCancel={() => actions.cancel()} />
      )}
    </li>
  );
}

function CreateTeamForm({ busy, onCreate }: { busy: boolean; onCreate: CloudActions["createTeam"] }) {
  const { tx } = useCloudText();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<TextProblem | null>(null);
  function submit(e: FormEvent) {
    e.preventDefault();
    const p = teamNameProblem(name);
    setProblem(p);
    if (p === null) onCreate(name);
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-2">
      <TextField
        label={tx("import.cloud.teams.create_label")}
        warning={tx("import.cloud.teams.name_warning")}
        value={name}
        onChange={setName}
        problem={problem === null ? null : teamNameProblemLine(problem)}
      />
      <button type="submit" className={SECONDARY} disabled={busy}>
        {tx("import.cloud.teams.create")}
      </button>
    </form>
  );
}

function JoinTeamForm({ busy, onJoin }: { busy: boolean; onJoin: CloudActions["joinTeam"] }) {
  const { tx } = useCloudText();
  const [code, setCode] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    onJoin(code);
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-2">
      <TextField label={tx("import.cloud.teams.join_label")} hint={tx("import.cloud.teams.join_hint")} value={code} onChange={setCode} problem={null} />
      <button type="submit" className={SECONDARY} disabled={busy}>
        {tx("import.cloud.teams.join")}
      </button>
    </form>
  );
}

// ───────────────────────────── d. 学生自述的结果 ─────────────────────────────

function OutcomesSection({ view, actions }: { view: OrganizerView; actions: CloudActions }) {
  const { tx, ln } = useCloudText();
  const headingId = useId();
  const { months, month } = view.outcomes;
  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded border-2 border-blue-900 p-3">
      <h2 id={headingId} className="text-lg font-semibold">
        {tx("import.cloud.outcomes.heading")}
      </h2>
      <div role="note" className="space-y-1 rounded border-2 border-amber-600 bg-amber-50 p-3 text-amber-950">
        <p className="font-semibold">{tx("import.cloud.outcomes.label")}</p>
        <p className="text-sm">{tx("import.cloud.outcomes.disclaimer")}</p>
      </div>
      <LoadState data={months} loading={tx("import.cloud.outcomes.loading")} action="months" onRetry={() => actions.reload("months")}>
        {(periods) =>
          periods.length === 0 ? (
            <p>{ln(noMonthsLine())}</p>
          ) : (
            <MonthPicker key={month?.period ?? ""} periods={periods} current={month?.period ?? null} busy={view.busy} onShow={actions.showMonth} />
          )
        }
      </LoadState>
      {month !== null && <MonthResults period={month.period} data={month.data} actions={actions} />}
    </section>
  );
}

function MonthPicker({ periods, current, busy, onShow }: { periods: readonly string[]; current: string | null; busy: boolean; onShow: (period: string) => void }) {
  const { tx } = useCloudText();
  const id = useId();
  const [period, setPeriod] = useState(current ?? periods[0]);
  function submit(e: FormEvent) {
    e.preventDefault();
    onShow(period);
  }
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <div className="space-y-1">
        <label htmlFor={id} className="block font-medium">
          {tx("import.cloud.outcomes.month_label")}
        </label>
        <select id={id} value={period} onChange={(e) => setPeriod(e.target.value)} className={`${INPUT_CLASS} bg-white`}>
          {periods.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className={SECONDARY} disabled={busy}>
        {tx("import.cloud.outcomes.show")}
      </button>
    </form>
  );
}

function MonthResults({ period, data, actions }: { period: string; data: Loadable<OutcomeAggregate>; actions: CloudActions }) {
  const { t, tx, ln } = useCloudText();
  const captionId = useId();
  // 被压制的格子写「hidden: fewer than 10 students」，其余写档位（0、10–19……），不给确切数字。
  const cell = (v: BandedCount) => (isSuppressed(v) ? ln(hiddenLine()) : ln(bandLine(v)));
  return (
    <LoadState data={data} loading={ln(monthLoadingLine(period))} action="month" onRetry={() => actions.showMonth(period)}>
      {(aggregate) => (
        <div className="space-y-2">
          <p role="status" className="font-medium">
            {ln(monthCountLine(t, period, aggregate))}
          </p>
          {!monthAllHidden(aggregate) && (
            <>
              {/* 可横向滚动、可聚焦的区域，由表题命名。 */}
              <div className={`relative max-w-full overflow-x-auto ${FOCUS_RING}`} tabIndex={0} role="region" aria-labelledby={captionId}>
                <table className="min-w-[32rem] border-collapse text-sm">
                  <caption id={captionId} className={CAPTION_CLASS}>
                    {ln(monthCaptionLine(period))}
                  </caption>
                  <thead>
                    <tr className={HEAD_ROW_CLASS}>
                      <th scope="col" className={TH_COL}>
                        {tx("import.cloud.outcomes.col_stage")}
                      </th>
                      <th scope="col" className={TH_COL_NUM}>
                        {tx("import.cloud.outcomes.col_self")}
                      </th>
                      <th scope="col" className={TH_COL_NUM}>
                        {tx("import.cloud.outcomes.col_simulated")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {OUTCOME_STAGES.map((stage) => (
                      <tr key={stage} className={ROW_CLASS}>
                        <th scope="row" className={TH_ROW}>
                          {tx(STAGE_KEY[stage])}
                        </th>
                        <td className={TD_NUM}>{cell(aggregate.stages[stage].self_reported)}</td>
                        <td className={TD_NUM}>{cell(aggregate.stages[stage].simulated)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-sm">{ln(capNoteLine())}</p>
              <p className="text-sm">{ln(bandNoteLine())}</p>
            </>
          )}
        </div>
      )}
    </LoadState>
  );
}
