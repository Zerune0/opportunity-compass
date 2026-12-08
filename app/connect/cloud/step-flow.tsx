"use client";

/**
 * Connect 云端长页面的「分步 / 分块」（同 app/organizer/steps.ts 与 step-bar.tsx 的做法，GOV.UK / USWDS 的 step indicator）。
 *
 * - 一次只显示当前这一块：其余的块还在页面里，但带 hidden（屏幕上看不到、读屏也读不到；打过的字、勾过的选项都留着）。
 * - 上面一条 <nav><ol>：做过的、可以去的块是按钮（当前的带 aria-current），还不能去的块只是文字（虚线框，读屏文字
 *   「Not available yet」，不是灰掉的禁用按钮）。
 * - 换块：URL 的 hash 跟着变（#<prefix>-<块>，pushState，浏览器「后退」回到上一块），document.title 前面加上块名，
 *   焦点移到新块的标题（h2，tabIndex=-1）。
 * - 打开页面时 hash 是某一块（或块里的某个元素，例如邀请的锚点）：挂载之后切到那一块。
 * - 页面要把焦点移到某个元素（present 的焦点请求），而它在藏着的块里：先切到那一块，渲染之后再移焦点。
 *   所以保存、关掉表单之后的焦点规则不用改，块会自己跟上。
 *
 * 纯函数 cloudStepStates、stepOfHash 有测试；hook 和组件只在客户端组件里用（视图由客户端容器渲染）。
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { InfoTip } from "@/components/rpg/InfoTip";
import { CloudT } from "./cloud-t";
import type { CloudMessageKey, CloudMessageValues } from "./messages";
import { formatCloudMessage } from "./text";
import { useCloudLang, useCloudText } from "./use-cloud-text";

/** completed：做过的（可以回去）；current：现在这一块；available：不分先后的块，随时可以去；upcoming：还不能去。 */
export type CloudStepState = "completed" | "current" | "available" | "upcoming";

export interface CloudStepDef<K extends string> {
  key: K;
  /** 步骤条上的名字（跟随站点语言）。 */
  label: CloudMessageKey;
  values?: CloudMessageValues;
  /** 还不能去（例如还没打开的表单）。 */
  locked?: boolean;
}

/**
 * 每一块的状态。ordered（有先后的步骤）：当前之前的是 completed，之后的是 available（能去）或 upcoming（locked）。
 * 不分先后（!ordered）：除了当前的和 locked 的，都是 available。
 */
export function cloudStepStates<K extends string>(steps: readonly CloudStepDef<K>[], current: K, ordered: boolean): CloudStepState[] {
  const at = steps.findIndex((s) => s.key === current);
  return steps.map((s, i) => {
    if (s.key === current) return "current";
    if (s.locked) return "upcoming";
    return ordered && i < at ? "completed" : "available";
  });
}

/** hash（含或不含 #）→ 块名；不是这一组的块时为 null。 */
export function stepOfHash<K extends string>(hash: string, prefix: string, keys: readonly K[]): K | null {
  const h = hash.replace(/^#/, "");
  if (!h.startsWith(`${prefix}-`)) return null;
  const key = h.slice(prefix.length + 1);
  return (keys as readonly string[]).includes(key) ? (key as K) : null;
}

const panelAttr = (prefix: string) => `data-cloud-step-${prefix}`;

/** 元素 id 在哪一块里（onlyHidden：只在那一块藏着时才给）；不在任何块里时为 null。 */
function ownerOf(prefix: string, id: string, onlyHidden = false): string | null {
  const panel = document.getElementById(id)?.closest<HTMLElement>(`[${panelAttr(prefix)}]`);
  if (!panel || (onlyHidden && !panel.hidden)) return null;
  return panel.getAttribute(panelAttr(prefix));
}

/**
 * 现在是哪一块。
 * - initial：服务器渲染与第一次客户端渲染用的块（挂载之后再看 hash）。
 * - fallback：当前块变成 locked 时（例如表单关了）退回到哪一块。
 * - focus：页面的焦点请求（目标元素 id 与请求本身；请求变了才看）。
 * - title：英文的块名，给 document.title 用（与元数据一样用英文）。
 */
export function useCloudSteps<K extends string>({
  prefix,
  steps,
  initial,
  fallback,
  focusTarget,
  focusRequest,
  ordered,
}: {
  prefix: string;
  steps: readonly CloudStepDef<K>[];
  initial: K;
  fallback: K;
  focusTarget: string | null;
  focusRequest: unknown;
  ordered: boolean;
}) {
  const keyList = steps.map((s) => s.key).join(" ");
  const [chosen, setChosen] = useState<K>(initial);
  const lockedNow = steps.find((s) => s.key === chosen)?.locked === true;
  const current: K = lockedNow ? fallback : chosen;
  const [headingRequest, setHeadingRequest] = useState(0);
  /** 切块之后要移焦点（focus）或滚到眼前（scroll）的元素；revealRequest 加一时、渲染之后处理。 */
  const pending = useRef<{ id: string; focus: boolean } | null>(null);
  const [revealRequest, setRevealRequest] = useState(0);
  const baseTitle = useRef<string | null>(null);

  // 打开页面时的 hash，与浏览器的「后退 / 前进」。
  useEffect(() => {
    const keys = keyList.split(" ") as K[];
    const sync = (moveFocus: boolean) => {
      const hash = window.location.hash;
      const key = stepOfHash(hash, prefix, keys);
      if (key !== null) {
        setChosen(key);
        if (moveFocus) setHeadingRequest((n) => n + 1);
        return;
      }
      // 块里的某个元素（例如 #invitation-…）：切到那一块，再把它滚到眼前。
      const id = decodeURIComponent(hash.replace(/^#/, ""));
      const owner = id === "" ? null : ownerOf(prefix, id);
      if (owner !== null && (keys as readonly string[]).includes(owner)) {
        setChosen(owner as K);
        pending.current = { id, focus: false };
        setRevealRequest((n) => n + 1);
      }
    };
    // 挂载之后才看 hash（服务器渲染与第一次客户端渲染一样，用 initial）。不用计时器：页面读数据的计时器才是「挂载之后的事」。
    let alive = true;
    queueMicrotask(() => {
      if (alive) sync(false);
    });
    const onPop = () => sync(true);
    window.addEventListener("popstate", onPop);
    return () => {
      alive = false;
      window.removeEventListener("popstate", onPop);
    };
  }, [prefix, keyList]);

  // 焦点请求的目标在藏着的块里：先切过去，渲染之后再移焦点。
  useEffect(() => {
    if (focusTarget === null) return;
    const owner = ownerOf(prefix, focusTarget, true);
    if (owner === null) return;
    queueMicrotask(() => {
      setChosen(owner as K);
      pending.current = { id: focusTarget, focus: true };
      setRevealRequest((n) => n + 1);
      window.history.replaceState(null, "", `#${prefix}-${owner}`);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在新的焦点请求时看（同一个目标也会再请求一次）
  }, [focusRequest]);

  useEffect(() => {
    const target = pending.current;
    if (revealRequest === 0 || target === null) return;
    pending.current = null;
    const el = document.getElementById(target.id);
    if (!el) return;
    if (target.focus) el.focus();
    else el.scrollIntoView({ block: "start" });
  }, [revealRequest]);

  // 换块之后：焦点到新块的标题。
  useEffect(() => {
    if (headingRequest === 0) return;
    const panel = document.querySelector<HTMLElement>(`[${panelAttr(prefix)}="${current}"]`);
    const heading = panel?.querySelector<HTMLElement>("h2, h3");
    if (!heading) return;
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在换块的请求时
  }, [headingRequest]);

  // document.title：「Step 2 of 3: Your quests – <页面标题>」或「Invitations – <页面标题>」。
  const step = steps.find((s) => s.key === current);
  const index = steps.findIndex((s) => s.key === current);
  const englishLabel = step ? formatCloudMessage(step.label, step.values) : "";
  useEffect(() => {
    if (typeof document === "undefined") return;
    baseTitle.current ??= document.title;
    const label = ordered
      ? formatCloudMessage("connect.cloud.common.step_title", { step: index + 1, count: steps.length, label: englishLabel })
      : englishLabel;
    document.title = `${label} – ${baseTitle.current}`;
  }, [englishLabel, index, ordered, steps.length]);
  useEffect(
    () => () => {
      if (baseTitle.current !== null && typeof document !== "undefined") document.title = baseTitle.current;
    },
    [],
  );

  const goTo = useCallback(
    (key: K) => {
      if (key === current) return;
      window.history.pushState(null, "", `#${prefix}-${key}`);
      setChosen(key);
      setHeadingRequest((n) => n + 1);
      // 新的一块从头看：步骤条还在眼前（不滚到页面最上面的导航）。
      document.getElementById(`${prefix}-steps`)?.scrollIntoView({ block: "start" });
    },
    [current, prefix],
  );

  return { current, goTo, states: cloudStepStates(steps, current, ordered) };
}

/** 与 .org-steps button（app/globals.css）同样的版面，但虚线框、没有指针：看得出是「还不能去」，不像被禁用。 */
const UPCOMING_CLASS =
  "flex min-h-11 w-full items-center gap-[var(--space-xs)] rounded-[var(--radius-card)] border border-dashed border-[color:var(--color-ink-2)] px-[var(--space-sm)] py-[var(--space-xs)] font-bold text-[color:var(--color-ink-2)] max-sm:flex-col max-sm:justify-center max-sm:gap-[2px] max-sm:p-[var(--space-xs)] max-sm:text-center max-sm:text-[length:var(--text-sm)] max-sm:leading-[1.2]";

/**
 * 按钮：至少 44px 高。.org-steps 的样式只给 aria-current="step" 画出「当前」；不分先后的块用 aria-current="true"，
 * 这里画成一样（边框、底线、底色），不改 app/globals.css。
 */
const CURRENT_PART_CLASS =
  "min-h-11 aria-[current=true]:border-[color:var(--color-accent)] aria-[current=true]:bg-[color:var(--color-paper-3)] aria-[current=true]:text-[color:var(--color-ink)] aria-[current=true]:shadow-[inset_0_-3px_0_var(--color-accent)]";

export function CloudStepBar<K extends string>({
  prefix,
  steps,
  states,
  onGo,
  ordered,
}: {
  prefix: string;
  steps: readonly CloudStepDef<K>[];
  states: readonly CloudStepState[];
  onGo: (key: K) => void;
  ordered: boolean;
}) {
  const text = useCloudText();
  const lang = useCloudLang();
  return (
    <nav id={`${prefix}-steps`} aria-label={text("connect.cloud.common.steps_label")} lang={lang("connect.cloud.common.steps_label")} className="org-steps scroll-mt-4">
      <ol style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => {
          const state = states[i];
          const inner = (
            <>
              {ordered && (
                <span className="org-steps__num" aria-hidden="true">
                  {i + 1}
                </span>
              )}
              <span>
                <CloudT id={s.label} values={s.values} />
              </span>
              {(state === "completed" || state === "upcoming") && (
                <span className="sr-only">
                  {" ("}
                  <CloudT id={state === "completed" ? "connect.cloud.common.step_state.completed" : "connect.cloud.common.step_state.upcoming"} />
                  {")"}
                </span>
              )}
            </>
          );
          return (
            <li key={s.key} data-state={state} className="relative">
              {state === "upcoming" ? (
                <span className={UPCOMING_CLASS}>{inner}</span>
              ) : (
                <button
                  type="button"
                  className={CURRENT_PART_CLASS}
                  aria-current={state === "current" ? (ordered ? "step" : "true") : undefined}
                  onClick={() => onGo(s.key)}
                >
                  {inner}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** 一块：不是当前的块带 hidden（还在页面里，打过的字不丢）。 */
export function CloudStepPanel({ prefix, step, current, children }: { prefix: string; step: string; current: string; children: ReactNode }) {
  return (
    <div {...{ [panelAttr(prefix)]: step }} hidden={step !== current} className="space-y-4">
      {children}
    </div>
  );
}

/** 做过的一步收起成一行摘要和「Change」（GOV.UK 的 summary + change link）。 */
export function CloudStepSummary({ heading, children, onChange }: { heading: CloudMessageKey; children: ReactNode; onChange: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-gray-400 p-3">
      <div className="min-w-0 space-y-1">
        <p className="font-semibold">
          <CloudT id={heading} />
        </p>
        {children}
      </div>
      <button type="button" className="rpg-button rpg-button--secondary min-h-11" onClick={onChange}>
        <CloudT id="connect.cloud.common.change" />
        <span className="sr-only">
          {": "}
          <CloudT id={heading} />
        </span>
      </button>
    </div>
  );
}

/** 解释性的长段落收进 ⓘ（components/rpg/InfoTip：点、Enter 打开，Esc 关上，手机上能用）。topic 是它解释的标题或标签。 */
export function CloudInfo({ topic, children }: { topic: CloudMessageKey; children: ReactNode }) {
  const text = useCloudText();
  return <InfoTip label={text("connect.cloud.common.more_about", { topic: text(topic) })}>{children}</InfoTip>;
}
