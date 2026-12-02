/**
 * 去机会盲点报告（/organizer/blind-spots）的链接：/organizer（示例场景与导入的名单两种视图、正式模式）与导入名单上的
 * 障碍汇总都用它。文字经 ../import/use-import-text；不含「sample」「What-if」等字样（正式模式的页面检查这些词）。
 * useImportText 只能在客户端调用：BlindSpotsLink 只给客户端组件用（../what-if、../imported/what-if-imported、
 * ../imported/barriers-imported）；服务器组件要放这个链接时用 BLIND_SPOTS_PATH 加 ../import/import-t 的 <ImportT>。
 * 本文件不加 use client，所以服务器组件也能直接拿 BLIND_SPOTS_PATH 这个字符串。
 */
import Link from "next/link";
import { isImportKeyTranslated } from "../import/text";
import { useImportText } from "../import/use-import-text";

export const BLIND_SPOTS_PATH = "/organizer/blind-spots";

export function BlindSpotsLink() {
  const t = useImportText();
  return (
    <p className="text-sm">
      {/* 还没有译文时显示英文源，标 lang="en"（读屏按英文读）。 */}
      <Link
        href={BLIND_SPOTS_PATH}
        lang={isImportKeyTranslated("import.blindspots.entry.link") ? undefined : "en"}
        className="inline-flex min-h-11 items-center underline"
      >
        {t("import.blindspots.entry.link")}
      </Link>
    </p>
  );
}
