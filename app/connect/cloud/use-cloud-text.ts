"use client";

import { useCallback } from "react";
import { useTranslation } from "@/components/rpg/translation";
import type { Locale } from "@/messages/catalog";
import { cloudKeyLang, formatCloudMessageIn, type CloudMessageKey, type CloudText } from "./text";

/**
 * 客户端组件取文字：跟随站点语言（共用的语言 store，切换语言不会重新挂载页面）。
 * 还没并入字典、或译文已过期的键显示英文源（见 ./text）。同一种语言下返回的函数保持不变。
 * 用在属性里（aria-label、placeholder）时，同一个元素再用 useCloudLang() 标 lang。
 */
export function useCloudText(): CloudText {
  const { locale } = useTranslation();
  return useCallback<CloudText>((key, values) => formatCloudMessageIn(locale, key, values), [locale]);
}

/** 这个键的文字现在显示成什么语言（已翻译 = 站点语言，否则 en），给带属性文字的元素标 lang 用。 */
export function useCloudLang(): (key: CloudMessageKey) => Locale {
  const { locale } = useTranslation();
  return useCallback((key: CloudMessageKey) => cloudKeyLang(locale, key), [locale]);
}
