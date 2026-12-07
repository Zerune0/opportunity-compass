/**
 * /connect/cloud/review 的界面小件（纯视图：只吃普通 props 和回调，不碰 Supabase、浏览器存储和时钟；本文件不加
 * use client，由客户端容器经 ./review-view 渲染，测试直接渲染）：
 * - Field / UserText：「标签：值」一行；用户写的文字单独成段，加 dir="auto"；
 * - ExternalLink：站外链接（新标签页、rel="noopener noreferrer"，链接文字里说会在新标签页打开），地址另外以文字显示；
 *   地址先经过 ../safe-link 的 safeHttpsUrl：看起来不安全的不画链接、也不显示地址，只说一句；
 * - ListNotes：列表有几条读不了、是不是只显示了一部分（B1、B5）；
 * - useFocusRequest：容器要求把焦点移到某个元素（操作的结果、打开的面板、「Show more」之后的第一条新内容）；
 * - LoadProblem / NoticeAt / FormProblem：问题前面有加粗的「Problem:」（不只靠颜色），读失败有「Try again」；
 *   结果在 role="status"，问题在 role="alert"，都可以聚焦；
 * - ShowMore：「Showing 20 of 45.」和「Show more …」按钮（决定 11）；
 * - DecisionButtons / DecisionPanel：卡片上的决定按钮，和就地展开的确认面板（决定 10：面板在这一行的卡片里，
 *   上面就是刚重读到的这一行；会怎样、说明框（要写时标明必须写）、不要写学生名字或联系方式的提醒、确认 / 取消）。
 */
import { useEffect, type ReactNode } from "react";
import type { ConnectClientError } from "@/lib/connect/cloud/client";
import { CONNECT_MAX } from "@/lib/connect/cloud/rules";
import { CloudLineT, CloudT } from "../cloud-t";
import { cloudErrorKey } from "../errors";
import type { CloudMessageKey } from "../messages";
import { safeHttpsUrl } from "../safe-link";
import type { CloudLine } from "../text";
import {
  addressLine,
  countLine,
  DECISION_BUTTON_KEYS,
  DECISION_EFFECT_KEYS,
  DECISION_YES_KEYS,
  decisionButtonId,
  decisionChangedId,
  decisionFormId,
  decisionName,
  decisionProblemId,
  decisionQuestionId,
  decisionWaitId,
  listNoteLines,
  noteHintLine,
  noteRequired,
  noticeId,
  questionLine,
  sameItem,
  SECTION_IDS,
  type DecisionActions,
  type DecisionState,
  type DecisionTarget,
  type FocusRequest,
  type ListNote,
  type Notice,
  type ReviewSection,
} from "./present";

export const PRIMARY = "rpg-button rpg-button--primary min-h-11";
export const SECONDARY = "rpg-button rpg-button--secondary min-h-11";
export const BUTTON_ROW = "flex flex-wrap gap-2";
export const SECTION = "space-y-3 rounded border border-gray-300 p-3";
export const CARD = "min-w-0 space-y-3 rounded border border-gray-400 p-3";
export const NOTE_BOX = "space-y-1 rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900";
export const WARNING_BOX = "space-y-1 rounded border-2 border-red-700 p-3";
export const LINK = "inline-flex min-h-11 items-center font-semibold underline";
export const DL = "grid gap-x-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-y-1";

/** 一行「标签：值」（放在 <dl> 里；窄屏上下排，宽屏两列）。 */
export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="sm:contents">
      <dt className="font-medium">{label}</dt>
      <dd className="mb-1 min-w-0 break-words sm:mb-0">{children}</dd>
    </div>
  );
}

/** 标签是本页目录里的键的一行。 */
export function KeyField({ label, children }: { label: CloudMessageKey; children: ReactNode }) {
  return <Field label={<CloudT id={label} />}>{children}</Field>;
}

/** 用户写的一段文字：方向由它自己决定，保留换行。 */
export function UserText({ text }: { text: string }) {
  return (
    <span dir="auto" className="whitespace-pre-line break-words">
      {text}
    </span>
  );
}

/** 用户写的文字，没有（null 或只有空白）时说一句。 */
export function MaybeText({ text, none }: { text: string | null; none: CloudMessageKey }) {
  return text !== null && text.trim() !== "" ? <UserText text={text} /> : <CloudT id={none} />;
}

/**
 * 站外链接（新标签页）和它的地址（文字，打开之前看得到要去哪里）。地址看起来不安全时（../safe-link）不画链接、
 * 不显示地址，只说一句。
 */
export function ExternalLink({ url, label }: { url: string; label: CloudMessageKey }) {
  const safe = safeHttpsUrl(url);
  if (safe === null) {
    return (
      <span className="block">
        <CloudT id="connect.cloud.review.unsafe_link" />
      </span>
    );
  }
  return (
    <span className="block space-y-1">
      <span className="block break-all">
        <CloudLineT line={addressLine(safe)} />
      </span>
      <a href={safe} target="_blank" rel="noopener noreferrer" className={LINK}>
        <CloudT id={label} />
      </a>
    </span>
  );
}

/** 列表开头：有几条读不了（没有显示）、只显示了一部分（都没有时什么都不画）。 */
export function ListNotes({ note }: { note: ListNote | undefined }) {
  return (
    <>
      {listNoteLines(note).map((line) => (
        <p key={line.key} className="text-sm font-semibold">
          <CloudLineT line={line} />
        </p>
      ))}
    </>
  );
}

/** 容器要求移动焦点时（n 变了），把焦点移到那个 id 的元素上（元素要有 tabIndex 或本身可聚焦）。 */
export function useFocusRequest(focus: FocusRequest | null): void {
  useEffect(() => {
    if (focus === null) return;
    document.getElementById(focus.id)?.focus();
  }, [focus]);
}

/** 警告前面加粗的「Warning:」（不只靠颜色）。 */
export function Warning() {
  return (
    <span className="font-semibold">
      <CloudT id="connect.cloud.review.warning" />
    </span>
  );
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
export function LoadProblem({ code, onRetry }: { code: ConnectClientError; onRetry: () => void }) {
  return (
    <div className="space-y-2 rounded border-2 border-red-700 p-3">
      <p role="alert">
        <ProblemPrefix /> <CloudT id={cloudErrorKey(code)} />
      </p>
      <button type="button" className={SECONDARY} onClick={onRetry}>
        <CloudT id="connect.cloud.common.retry" />
      </button>
    </div>
  );
}

/** 还在读一个列表。 */
export function Loading({ id = "connect.cloud.review.loading" }: { id?: CloudMessageKey }) {
  return (
    <p role="status">
      <CloudT id={id} />
    </p>
  );
}

/** 某一节有通知时显示它（做成了 → status；问题 → alert，前面有「Problem:」）。 */
export function NoticeAt({ notice, section }: { notice: Notice | null; section: ReviewSection }) {
  if (notice === null || notice.section !== section) return null;
  const problem = notice.tone === "problem";
  return (
    <p
      id={noticeId(section)}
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

/** 表单里的问题一句（alert，可聚焦）。 */
export function FormProblem({ id, line }: { id: string; line: CloudLine }) {
  return (
    <p id={id} role="alert" tabIndex={-1} className="rounded border-2 border-red-700 p-2">
      <ProblemPrefix /> <CloudLineT line={line} />
    </p>
  );
}

/** 「Showing 20 of 45.」和「Show more …」（还有没显示的时才有按钮）。 */
export function ShowMore({ shown, total, buttonKey, onShowMore }: { shown: number; total: number; buttonKey: CloudMessageKey; onShowMore: () => void }) {
  if (total <= shown) return null;
  return (
    <div className="space-y-2">
      <p className="text-sm">
        <CloudLineT line={countLine(shown, total)} />
      </p>
      <button type="button" className={SECONDARY} onClick={onShowMore}>
        <CloudT id={buttonKey} />
      </button>
    </div>
  );
}

/** 一节（h2 + 介绍 + 通知 + 内容）。 */
export function Section({
  section,
  heading,
  intro,
  notice,
  children,
}: {
  section: ReviewSection;
  heading: CloudMessageKey;
  intro?: ReactNode;
  notice: Notice | null;
  children: ReactNode;
}) {
  const id = SECTION_IDS[section];
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={SECTION}>
      <h2 id={`${id}-heading`} className="text-lg font-semibold">
        <CloudT id={heading} />
      </h2>
      {intro}
      <NoticeAt notice={notice} section={section} />
      {children}
    </section>
  );
}

// ───────────────────────────── 决定 ─────────────────────────────

/**
 * 卡片上的决定按钮。这张卡片的面板开着时不显示（面板里有确认和取消）。
 * wait：还不能决定的原因（举报的「Now」还在读，审核 R2-6）：按钮是灰的，原因写在按钮上方，按钮用 aria-describedby 指向它。
 */
export function DecisionButtons({
  anchor,
  targets,
  decision,
  busy,
  onAsk,
  wait = null,
}: {
  anchor: string;
  targets: readonly DecisionTarget[];
  decision: DecisionState | null;
  busy: boolean;
  onAsk: (target: DecisionTarget) => void;
  wait?: CloudMessageKey | null;
}) {
  if (targets.length === 0) return null;
  if (decision !== null && targets.some((t) => sameItem(t, decision.target))) return null;
  const waitId = decisionWaitId(anchor);
  const buttons = (
    <div className={BUTTON_ROW}>
      {targets.map((t) => {
        const name = decisionName(t);
        return (
          <button
            key={name}
            id={decisionButtonId(anchor, name)}
            type="button"
            className={SECONDARY}
            disabled={busy || wait !== null}
            aria-describedby={wait === null ? undefined : waitId}
            onClick={() => onAsk(t)}
          >
            <CloudT id={DECISION_BUTTON_KEYS[name]} />
          </button>
        );
      })}
    </div>
  );
  if (wait === null) return buttons;
  return (
    <>
      <p id={waitId} role="status" className="text-sm">
        <CloudT id={wait} />
      </p>
      {buttons}
    </>
  );
}

/**
 * 就地展开的确认面板（在这一行的卡片里，紧接着这一行的内容）：问题、会怎样、（verify 时）要核对的几件事、
 * 「正在重读」或「上面就是刚读到的这一版」、变了的提醒、说明框、问题、确认 / 取消。重读完之前不能确认。
 */
export function DecisionPanel({
  decision,
  name,
  busy,
  actions,
  children,
}: {
  decision: DecisionState;
  name: string | null;
  busy: boolean;
  actions: DecisionActions;
  children?: ReactNode;
}) {
  const anchor = decision.anchor;
  const id = decisionFormId(anchor);
  const decisionKey = decisionName(decision.target);
  const required = noteRequired(decision.target);
  const checking = decision.phase === "checking";
  return (
    <form
      id={id}
      noValidate
      aria-labelledby={decisionQuestionId(anchor)}
      className="space-y-3 rounded border-2 border-gray-700 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        actions.decide();
      }}
    >
      <p id={decisionQuestionId(anchor)} tabIndex={-1} className="font-semibold">
        <CloudLineT line={questionLine(decision.target, name)} />
      </p>
      <p className="text-sm">
        <CloudT id={DECISION_EFFECT_KEYS[decisionKey]} />
      </p>
      {children}
      {checking ? (
        <p role="status" className="text-sm">
          <CloudT id="connect.cloud.review.panel.checking" />
        </p>
      ) : (
        <p className="text-sm">
          <CloudT id="connect.cloud.review.panel.current" />
        </p>
      )}
      {!checking && decision.changed && (
        <p id={decisionChangedId(anchor)} role="alert" tabIndex={-1} className="rounded border-2 border-red-700 p-2 font-medium">
          <CloudT id="connect.cloud.review.panel.changed" />
        </p>
      )}
      <div className="space-y-1">
        <label htmlFor={`${id}-note`} className="block font-medium">
          <CloudT id={required ? "connect.cloud.review.note.label_required" : "connect.cloud.review.note.label_optional"} />
        </label>
        <textarea
          id={`${id}-note`}
          rows={3}
          maxLength={CONNECT_MAX.review_note}
          value={decision.note}
          disabled={busy}
          aria-required={required}
          aria-describedby={`${id}-note-warning ${id}-note-hint`}
          onChange={(event) => actions.note(event.target.value)}
          className="w-full max-w-full rounded border border-gray-400 px-2 py-1"
        />
        <p id={`${id}-note-warning`} className="text-sm font-semibold">
          <CloudT id="connect.cloud.review.note.warning" />
        </p>
        <p id={`${id}-note-hint`} className="text-sm">
          <CloudLineT line={noteHintLine()} />
        </p>
      </div>
      {decision.problem !== null && <FormProblem id={decisionProblemId(anchor)} line={decision.problem} />}
      <div className={BUTTON_ROW}>
        <button type="submit" className={PRIMARY} disabled={busy || checking}>
          <CloudT id={DECISION_YES_KEYS[decisionKey]} />
        </button>
        <button type="button" className={SECONDARY} disabled={busy} onClick={actions.cancel}>
          <CloudT id="connect.cloud.review.cancel" />
        </button>
      </div>
    </form>
  );
}

/** 这张卡片的面板开着时显示它。 */
export function PanelFor({
  targets,
  decision,
  name,
  busy,
  actions,
  children,
}: {
  targets: readonly DecisionTarget[];
  decision: DecisionState | null;
  name: string | null;
  busy: boolean;
  actions: DecisionActions;
  children?: ReactNode;
}) {
  if (decision === null || !targets.some((t) => sameItem(t, decision.target) && decisionName(t) === decisionName(decision.target))) return null;
  return (
    <DecisionPanel decision={decision} name={name} busy={busy} actions={actions}>
      {children}
    </DecisionPanel>
  );
}
