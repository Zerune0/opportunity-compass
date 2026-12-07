"use client";

import { useTranslation } from "@/components/rpg/translation";
import { cloudKeyLang, formatCloudMessageIn, type CloudLine, type CloudMessageKey, type CloudMessageValues } from "./text";

/**
 * 跟随站点语言的一小段文字（客户端叶子），和共用的 <T> 一样，只是键来自 Connect 云端的目录（./messages）：
 * 还没并入字典、或译文已过期的键显示英文源，并标 lang="en"（同 app/organizer/import/import-t.tsx）。
 * 服务器组件和客户端组件里都能用。
 */
export function CloudT({ id, values }: { id: CloudMessageKey; values?: CloudMessageValues }) {
  const { locale } = useTranslation();
  return <span lang={cloudKeyLang(locale, id)}>{formatCloudMessageIn(locale, id, values)}</span>;
}

/** 一句 CloudLine（纯呈现函数返回的键 + 参数）。 */
export function CloudLineT({ line }: { line: CloudLine }) {
  return <CloudT id={line.key} values={line.values} />;
}
