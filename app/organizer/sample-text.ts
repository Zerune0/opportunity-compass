/**
 * 示例场景（What-if 与障碍汇总）的呈现层翻译（纯函数，服务器端与客户端都能用）。
 *
 * lib/joint 的输出逐字节不变（sample-output-fingerprint.test.ts）：这里只在显示时把 lib 产生的英文句子换成目录里的译文。
 * - 目录键 `organizer.lib.*` 的英文值就是 lib 的原句（或句型）。没有占位符的键按原句整句匹配；有占位符的键
 *   按句型匹配（整句、锚定）。句型里的 `[s]` = 可有可无的 s，`[a|b]` = a 或 b（英文单复数），只用来匹配。
 * - 占位符按名字决定取值方式（PARAM_KIND）：数字、日期、id 原样；措施名称（`title` / `titles`）按场景的
 *   措施名称表翻译（键按场景 id 与措施 id）；`text` / `cause` 再翻译一次（句中句）；底线标签按底线表翻译。
 * - 认不出的句子原样返回（translated: false），页面给它标 lang="en"：不猜。
 * - 英文（locale = en）一律原样返回，所以英文页面与以前逐字节相同。
 * 不要在这里放官方原文或用户输入；机会标题不翻译（页面标 lang="en"）。
 */
import { dictionaries, translate, type Locale, type MessageKey } from "@/messages/catalog";

export interface SampleText {
  text: string;
  /** false = 不认识的英文（原样显示，标 lang="en"）。 */
  translated: boolean;
}

/** 措施名称、底线标签等：英文 → 当前语言（由场景的 id 查目录得到）。 */
export interface SampleNames {
  measures: Readonly<Record<string, string>>;
  floors: Readonly<Record<string, string>>;
}

export const NO_NAMES: SampleNames = { measures: {}, floors: {} };

type ParamKind = "literal" | "title" | "titles" | "text" | "floor" | "floors" | "barrier" | "reqs";

const PARAM_KIND: Record<string, ParamKind> = {
  title: "title",
  title2: "title",
  by: "title",
  titles: "titles",
  text: "text",
  cause: "text",
  status: "text",
  floor: "floor",
  floors: "floors",
  barrier: "barrier",
  reqs: "reqs",
};

const BARRIER_WORD: Record<string, MessageKey> = {
  "a device": "organizer.lib.barrier_word.device",
  transport: "organizer.lib.barrier_word.transport",
  "funding for costs": "organizer.lib.barrier_word.cost",
  time: "organizer.lib.barrier_word.time",
};

const en = dictionaries.en as Record<string, string>;
const LIB_KEYS = (Object.keys(en) as MessageKey[]).filter((k) => k.startsWith("organizer.lib."));

/** 整句：英文原句 → 键（没有占位符的键）。 */
const EXACT = new Map<string, MessageKey>();
/** 句型：正则 + 占位符名字。 */
const PATTERNS: { key: MessageKey; re: RegExp; names: string[]; literal: number }[] = [];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

for (const key of LIB_KEYS) {
  const source = en[key];
  if (!/\{\w+\}|\[[^\]]*\]/.test(source)) {
    EXACT.set(source, key);
    continue;
  }
  const names: string[] = [];
  let re = "";
  for (const part of source.split(/(\{\w+\}|\[[^\]]*\])/)) {
    if (part === "") continue;
    const ph = /^\{(\w+)\}$/.exec(part);
    const alt = /^\[([^\]]*)\]$/.exec(part);
    if (ph) {
      names.push(ph[1]);
      re += "(.+?)";
    } else if (alt) {
      const options = alt[1].split("|");
      re += options.length === 1 ? `(?:${escapeRe(options[0])})?` : `(?:${options.map(escapeRe).join("|")})`;
    } else re += escapeRe(part);
  }
  PATTERNS.push({ key, re: new RegExp(`^${re}$`), names, literal: source.replace(/\{\w+\}/g, "").length });
}
// 固定文字多的句型先试：一个句型是另一个的前缀时（如「…total cost {cost}.」与「…total cost {cost} (same net change …).」），
// 更具体的那个先匹配，占位符不会吞掉后面的固定文字。
PATTERNS.sort((a, b) => b.literal - a.literal);

const QUOTES: Record<Locale, [string, string]> = { en: ['"', '"'], zh: ["“", "”"], es: ['"', '"'] };
const LIST_SEPARATOR: Record<Locale, string> = { en: ", ", zh: "、", es: ", " };

function nameOf(names: Readonly<Record<string, string>>, value: string): string {
  return Object.prototype.hasOwnProperty.call(names, value) ? names[value] : value;
}

/** `"A", "B"` → 每个名称翻译后按当前语言重新加引号连起来。不是这种形式时原样。 */
function quotedList(locale: Locale, value: string, names: Readonly<Record<string, string>>): string {
  const items = [...value.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  if (items.length === 0 || value.replace(/"[^"]*"/g, "").replace(/,\s*/g, "").trim() !== "") return value;
  const [open, close] = QUOTES[locale];
  return items.map((t) => `${open}${nameOf(names, t)}${close}`).join(LIST_SEPARATOR[locale]);
}

function paramValue(locale: Locale, name: string, value: string, names: SampleNames): string {
  switch (PARAM_KIND[name] ?? "literal") {
    case "title":
      return nameOf(names.measures, value);
    case "titles":
      return quotedList(locale, value, names.measures);
    case "floor":
      return nameOf(names.floors, value);
    case "floors":
      return quotedList(locale, value, names.floors);
    case "text":
      return sampleText(locale, value, names).text;
    case "reqs":
      // 「; 」分隔的几项要求，逐项翻译后按当前语言重新连起来。
      return value.split("; ").map((part) => sampleText(locale, part, names).text).join(locale === "zh" ? "；" : "; ");
    case "barrier":
      return BARRIER_WORD[value] ? translate(locale, BARRIER_WORD[value]) : value;
    default:
      return value;
  }
}

/** 一句 lib 英文 → 当前语言。认不出时原样（translated: false）。 */
export function sampleText(locale: Locale, text: string, names: SampleNames = NO_NAMES): SampleText {
  if (locale === "en") return { text, translated: true };
  if (Object.prototype.hasOwnProperty.call(names.measures, text)) return { text: names.measures[text], translated: true };
  if (Object.prototype.hasOwnProperty.call(names.floors, text)) return { text: names.floors[text], translated: true };
  const exact = EXACT.get(text);
  if (exact) return { text: translate(locale, exact), translated: true };
  for (const p of PATTERNS) {
    const m = p.re.exec(text);
    if (!m) continue;
    const values = Object.fromEntries(p.names.map((n, i) => [n, paramValue(locale, n, m[i + 1], names)]));
    return { text: translate(locale, p.key, values), translated: true };
  }
  return { text, translated: false };
}

/** 目录里有这个键、而且它的英文就是 english（译文没有过期）时用译文；否则原样。 */
function current(locale: Locale, key: string, english: string): string | null {
  return Object.prototype.hasOwnProperty.call(en, key) && en[key] === english ? translate(locale, key as MessageKey) : null;
}

/** 场景的措施名称与底线标签表（英文 → 当前语言）。键：organizer.measure.<场景 id>.<措施 id>、organizer.floor.<底线 id>.label。 */
export function sampleNames(
  locale: Locale,
  scenarioId: string,
  measures: readonly { id: string; title: string }[],
  floors: readonly { id: string; label: string }[],
): SampleNames {
  if (locale === "en") return NO_NAMES;
  return {
    measures: Object.fromEntries(measures.map((m) => [m.title, current(locale, `organizer.measure.${scenarioId}.${m.id}`, m.title) ?? m.title])),
    floors: Object.fromEntries(floors.map((f) => [f.label, current(locale, `organizer.floor.${f.id}.label`, f.label) ?? f.label])),
  };
}

/**
 * 按 id 的表（场景标题、说明）：依次试 keys，英文与 english 一致的那个键给出译文；都不一致时原样（translated: false）。
 * 英文页面原样（translated: true）。
 */
export function byId(locale: Locale, keys: string | readonly string[], english: string): SampleText {
  if (locale === "en") return { text: english, translated: true };
  for (const key of typeof keys === "string" ? [keys] : keys) {
    const text = current(locale, key, english);
    if (text !== null) return { text, translated: true };
  }
  return { text: english, translated: false };
}
