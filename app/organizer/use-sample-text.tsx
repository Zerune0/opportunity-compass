"use client";

/**
 * 示例场景页面（What-if、障碍汇总）取文字：界面文字用 t(organizer.* 键)；lib/joint 产生的英文句子用 lib(text)
 * （./sample-text 的呈现层翻译，认不出的句子原样显示并标 lang="en"）。跟随站点语言（共用的语言 store，切换不重新挂载）。
 */
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "@/components/rpg/translation";
import { NO_NAMES, sampleNames, sampleText, type SampleNames } from "./sample-text";

export function useSampleText(scenario?: {
  id: string;
  measures: readonly { id: string; title: string }[];
  floors: readonly { id: string; label: string }[];
}) {
  const { t, locale } = useTranslation();
  const scenarioId = scenario?.id ?? "";
  const measures = scenario?.measures;
  const floors = scenario?.floors;
  const names: SampleNames = useMemo(
    () => (measures && floors ? sampleNames(locale, scenarioId, measures, floors) : NO_NAMES),
    [locale, scenarioId, measures, floors],
  );
  /** lib 的一句英文：翻译成字符串（属性、拼接用）。认不出时是英文。 */
  const libString = (text: string) => sampleText(locale, text, names).text;
  /** lib 的一句英文作为节点：认不出时包一层 lang="en"（英文页面不加，标记与以前相同）。 */
  const lib = (text: string): ReactNode => {
    const r = sampleText(locale, text, names);
    return r.translated ? r.text : <span lang="en">{r.text}</span>;
  };
  /** 措施名称（英文 → 当前语言）。 */
  const measure = (title: string) => (Object.prototype.hasOwnProperty.call(names.measures, title) ? names.measures[title] : title);
  return { t, locale, lib, libString, measure, names };
}
