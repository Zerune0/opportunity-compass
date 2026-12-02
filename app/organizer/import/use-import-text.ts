"use client";

import { useCallback } from "react";
import { useTranslation } from "@/components/rpg/translation";
import { formatImportMessageIn, type ImportText } from "./text";

/**
 * 客户端组件取文字：跟随站点语言（共用的语言 store，切换语言不会重新挂载页面，页面内存里的名单和设置都留着）。
 * 还没并入字典、或译文已过期的键显示英文源（见 ./text）。同一种语言下返回的函数保持不变。
 */
export function useImportText(): ImportText {
  const { locale } = useTranslation();
  return useCallback<ImportText>((key, values) => formatImportMessageIn(locale, key, values), [locale]);
}
