/**
 * 示例场景 What-if（./what-if.tsx）第 1 步的场景选择。纯函数，不碰存储、不读时钟、不用随机。
 *
 * - 缺省（服务器渲染与首次客户端渲染）选第一个场景，与以前相同。
 * - 挂载后读一次本浏览器里载入的档案（页面经 ./bridge-store 的 readLoadedProfileRef，只有 id 与 is_sample）：
 *   是示例档案、而且在某个场景的 roster 里时，改为选中包含它的场景（按场景顺序取第一个），并显示 AUTO_SELECTED_NOTE_KEY 那句话。
 *   没有档案、不是示例档案、不在任何场景的 roster 里时，选择不变，也不显示说明（与以前完全一样）。
 * - 用户自己换过场景之后不再自动改（以后再读到档案也不覆盖），说明随之消失。
 *
 * 「场景包含哪些示例学生」用的就是 ./client-entry 已经交给浏览器的「回到学生端的桥」的 roster
 * （可载入的示例档案 id → 匿名编号；场景专用的示例学生不在里面）。这里只看档案 id 在不在 roster 里，
 * 不读、不显示匿名编号，也不需要服务器多给任何信息。roster 正是第 3 步回写按钮判定「在不在本场景」用的那一份，
 * 所以自动选中的场景，第 3 步不会因为「不在本场景」而不可用。
 * 说明不说档案的姓名（契约：What-if 界面不显示单个学生的姓名；桥也只读档案的 id 与 is_sample）。
 */
import { rosterStudentId } from "@/lib/joint/bridge";
import type { BridgeProfileRef } from "@/lib/joint/bridge";

/** 场景选择：选中的场景 id，以及是怎么选中的。 */
export interface ScenarioChoice {
  id: string;
  /** default = 第一个场景（还没读本机数据，或没有可自动选中的）；auto = 按载入的示例档案选中；user = 用户自己选的。 */
  by: "default" | "auto" | "user";
}

/** 只用到场景的 id 与桥的 roster。 */
export interface ScenarioRosterRef {
  id: string;
  bridge: { roster: Readonly<Record<string, string>> };
}

/** 自动选中时显示在场景选择下面的一句话（role="status"）的目录键；文字在 messages/*.json（英文、中文、西班牙文）。 */
export const AUTO_SELECTED_NOTE_KEY = "organizer.ui.auto_selected";
export type AutoSelectedNoteKey = typeof AUTO_SELECTED_NOTE_KEY;

/**
 * 包含载入的示例档案的第一个场景的 id；没有档案、不是示例档案、不在任何场景的 roster 里时为 null。
 * roster 只认自有属性（rosterStudentId），档案 id 是 `__proto__`、`constructor` 之类时不会误中。
 */
export function scenarioForLoadedProfile(entries: readonly ScenarioRosterRef[], profile: BridgeProfileRef | null): string | null {
  if (profile == null || profile.is_sample !== true || typeof profile.id !== "string") return null;
  for (const e of entries) {
    if (rosterStudentId(e.bridge.roster, profile.id) !== null) return e.id;
  }
  return null;
}

/** 首次渲染的选择：第一个场景（没有场景时 id 为空串）。 */
export function initialScenarioChoice(entries: readonly { id: string }[]): ScenarioChoice {
  return { id: entries[0]?.id ?? "", by: "default" };
}

/**
 * 挂载后读到载入的档案时：还是缺省选择、而且档案在某个场景里 → 选中那个场景（auto）；
 * 否则原样返回（同一个对象），包括用户已经自己选过、或之前已经自动选过。
 */
export function withLoadedProfile(
  prev: ScenarioChoice,
  entries: readonly ScenarioRosterRef[],
  profile: BridgeProfileRef | null,
): ScenarioChoice {
  if (prev.by !== "default") return prev;
  const id = scenarioForLoadedProfile(entries, profile);
  return id === null ? prev : { id, by: "auto" };
}

/** 用户在下拉框里选了一个场景。 */
export function chooseScenario(id: string): ScenarioChoice {
  return { id, by: "user" };
}

/** 选中的场景；id 对不上时回到第一个（与以前相同）。 */
export function selectedEntry<T extends { id: string }>(entries: readonly T[], choice: ScenarioChoice): T | undefined {
  return entries.find((e) => e.id === choice.id) ?? entries[0];
}

/** 要显示的说明：只有自动选中、而且选中的就是现在显示的场景时才有。 */
export function autoSelectedNote(entries: readonly { id: string }[], choice: ScenarioChoice): AutoSelectedNoteKey | null {
  return choice.by === "auto" && selectedEntry(entries, choice)?.id === choice.id ? AUTO_SELECTED_NOTE_KEY : null;
}
