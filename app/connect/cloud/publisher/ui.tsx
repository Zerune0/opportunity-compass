/**
 * 发布者两个页面（./publisher-view、../talent/talent-view）共用的小部件（纯界面：只吃普通的 props，不碰 Supabase、
 * 浏览器存储和时钟）。本文件不加 use client：由客户端容器渲染，测试直接用 renderToStaticMarkup 渲染。
 *
 * - 文字：TextOf 渲染一个 TextKey（词典键用共用的 <T>，跟随站点语言；本页目录的键用 <CloudT>，没翻译时标 lang="en"）。
 * - 状态行：做成了在 role="status" 里；有问题在 role="alert" 里，前面有加粗的「Problem:」（不只靠颜色）。
 *   状态行可以拿到焦点（tabIndex -1），动作之后容器请求把焦点移到这里。
 * - 确认：页面里的问题句 + 两个按钮（不用 window 的确认框），由问题句命名（role="group" + aria-labelledby）。
 * - 触摸目标：按钮和链接都有 min-h-11。
 */
import { useEffect, useId, type ReactNode } from "react";
import { T, useTranslation } from "@/components/rpg/translation";
import { CloudLineT, CloudT } from "../cloud-t";
import type { CloudMessageKey } from "../messages";
import type { CloudLine } from "../text";
import { useCloudLang, useCloudText } from "../use-cloud-text";
import { readProblemLine, type FocusRequest, type Loadable, type Notice, type TextKey } from "./present";

export const SECTION = "min-w-0 space-y-3 rounded border border-gray-300 p-3";
export const PRIMARY = "rpg-button rpg-button--primary min-h-11";
export const SECONDARY = "rpg-button rpg-button--secondary min-h-11";
export const BUTTON_ROW = "flex flex-wrap gap-2";
export const INPUT = "min-h-11 w-full max-w-full rounded border px-2 py-1";
export const LINK = "inline-flex min-h-11 items-center font-semibold underline";
export const CHOICE = "flex min-h-11 cursor-pointer items-start gap-2 py-1.5";

/** 一段文字：词典键或本页目录的键。 */
export function TextOf({ text }: { text: TextKey }) {
  return "dict" in text ? <T id={text.dict} /> : <CloudT id={text.cloud} />;
}

/** 加粗的「Problem:」。 */
export function ProblemPrefix() {
  return (
    <span className="font-semibold">
      <CloudT id="connect.cloud.common.problem" />
    </span>
  );
}

/** 一个小节的状态行（一直在页面上；内容为空时也在）。 */
export function StatusLine({ id, notice }: { id: string; notice: Notice }) {
  const problem = notice !== null && notice.tone === "problem";
  return (
    <div id={id} tabIndex={-1} role={problem ? "alert" : "status"} className="space-y-1 break-words text-sm font-medium">
      {notice?.lines.map((line, i) => (
        <p key={i}>
          {problem && i === 0 && (
            <>
              <ProblemPrefix />{" "}
            </>
          )}
          <CloudLineT line={line} />
        </p>
      ))}
    </div>
  );
}

/** 页面里的确认。 */
export function ConfirmBox({
  id,
  question,
  yes,
  cancel,
  busy,
  onYes,
  onCancel,
}: {
  id: string;
  question: CloudLine;
  yes: CloudMessageKey;
  cancel: CloudMessageKey;
  busy: boolean;
  onYes: () => void;
  onCancel: () => void;
}) {
  const questionId = useId();
  return (
    <div id={id} tabIndex={-1} role="group" aria-labelledby={questionId} className="space-y-2 rounded border-2 border-red-700 p-3">
      <p id={questionId} className="break-words font-semibold">
        <CloudLineT line={question} />
      </p>
      <div className={BUTTON_ROW}>
        <button type="button" className={PRIMARY} disabled={busy} onClick={onYes}>
          <CloudT id={yes} />
        </button>
        <button type="button" className={SECONDARY} onClick={onCancel}>
          <CloudT id={cancel} />
        </button>
      </div>
    </div>
  );
}

/** 读取中（role="status"）/ 读失败（role="alert" + 「Try again」）/ 读好了。 */
export function LoadState<T>({
  data,
  loading,
  onRetry,
  children,
}: {
  data: Loadable<T>;
  loading: CloudMessageKey;
  onRetry: () => void;
  children: (value: T) => ReactNode;
}) {
  if (data.status === "loading") {
    return (
      <p role="status">
        <CloudT id={loading} />
      </p>
    );
  }
  if (data.status === "failed") {
    return (
      <div className="space-y-2">
        <p role="alert">
          <ProblemPrefix /> <CloudLineT line={readProblemLine(data.code)} />
        </p>
        <button type="button" className={SECONDARY} onClick={onRetry}>
          <CloudT id="connect.cloud.common.retry" />
        </button>
      </div>
    );
  }
  return <>{children(data.value)}</>;
}

/** 一个字段下面的问题（每行前面有「Problem:」）和提醒。 */
export function FieldNotes({ id, problems, warnings = [] }: { id: string; problems: readonly CloudLine[]; warnings?: readonly CloudLine[] }) {
  if (problems.length === 0 && warnings.length === 0) return null;
  return (
    <div id={id} className="space-y-0.5 text-sm">
      {problems.map((line, i) => (
        <p key={`p${i}`} className="text-red-800">
          <ProblemPrefix /> <CloudLineT line={line} />
        </p>
      ))}
      {warnings.map((line, i) => (
        <p key={`w${i}`} className="font-semibold text-amber-900">
          <CloudLineT line={line} />
        </p>
      ))}
    </div>
  );
}

/** 列表太长、只读了前面一部分时的一句（capped 时才有）。 */
export function CappedNote({ capped, text }: { capped: boolean; text: CloudMessageKey }) {
  if (!capped) return null;
  return (
    <p className="text-sm font-semibold">
      <CloudT id={text} />
    </p>
  );
}

/** 「Show more」：还有没显示的才出现。 */
export function ShowMore({ label, hidden, onClick }: { label: CloudMessageKey; hidden: number; onClick: () => void }) {
  if (hidden <= 0) return null;
  return (
    <button type="button" className={SECONDARY} onClick={onClick}>
      <CloudT id={label} />
    </button>
  );
}

/**
 * 一个表单字段：标签（label for）、说明、控件、下面的问题和提醒。控件由 children 渲染，拿到 aria-describedby
 * （说明 + 问题）和 aria-invalid。
 */
export function Field({
  id,
  label,
  hint,
  problems,
  warnings = [],
  children,
}: {
  id: string;
  label: TextKey;
  hint?: TextKey;
  problems: readonly CloudLine[];
  warnings?: readonly CloudLine[];
  children: (control: { "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode;
}) {
  const notes = problems.length > 0 || warnings.length > 0;
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="block font-semibold">
        <TextOf text={label} />
      </label>
      {hint !== undefined && (
        <p id={`${id}-hint`} className="text-sm text-gray-700">
          <TextOf text={hint} />
        </p>
      )}
      {children(describedBy(id, hint !== undefined, notes, problems.length > 0))}
      <FieldNotes id={`${id}-notes`} problems={problems} warnings={warnings} />
    </div>
  );
}

/** 控件的 aria-describedby / aria-invalid。 */
export function describedBy(id: string, hint: boolean, notes: boolean, invalid: boolean): { "aria-describedby"?: string; "aria-invalid"?: true } {
  const ids = [hint ? `${id}-hint` : null, notes ? `${id}-notes` : null].filter((x): x is string => x !== null);
  return {
    ...(ids.length > 0 ? { "aria-describedby": ids.join(" ") } : {}),
    ...(invalid ? { "aria-invalid": true as const } : {}),
  };
}

/** 选项里的文字（<option> 里只能放文字，不能放 <span lang>，所以取成字符串，语言标在 option 上）。 */
export function useTextString(): (text: TextKey) => { text: string; lang: string } {
  const { locale, t } = useTranslation();
  const cloudT = useCloudText();
  const cloudLang = useCloudLang();
  return (text: TextKey) => ("dict" in text ? { text: t(text.dict), lang: locale } : { text: cloudT(text.cloud), lang: cloudLang(text.cloud) });
}

/** 容器请求时把焦点移到那个元素上（n 变了就再移一次）。 */
export function useFocusRequest(focus: FocusRequest | null) {
  useEffect(() => {
    if (focus === null || typeof document === "undefined") return;
    document.getElementById(focus.target)?.focus();
  }, [focus]);
}
