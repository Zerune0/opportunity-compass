"use client";

import { useTranslation } from "@/components/rpg/translation";
import { formatImportMessageIn, isImportKeyTranslated, type ImportMessageKey, type ImportMessageValues } from "./text";

/**
 * 服务器组件里跟随站点语言的一小段文字（客户端叶子）。和共用的 <T> 一样，只是键来自主办方的文案目录：
 * 还没并入字典、或译文已过期的键显示英文源，并标 lang="en"。
 */
export function ImportT({ id, values }: { id: ImportMessageKey; values?: ImportMessageValues }) {
  const { locale } = useTranslation();
  return <span lang={isImportKeyTranslated(id) ? locale : "en"}>{formatImportMessageIn(locale, id, values)}</span>;
}
