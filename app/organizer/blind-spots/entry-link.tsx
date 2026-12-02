/**
 * 去机会盲点报告（/organizer/blind-spots）的链接：/organizer（示例场景与导入的名单两种视图、正式模式）与导入名单上的
 * 障碍汇总都用它。文字经 ../import/text；不含「sample」「What-if」等字样（正式模式的页面检查这些词）。
 * 本文件没有状态、不读浏览器，服务器组件与客户端组件都能用。
 */
import Link from "next/link";
import { useImportText } from "../import/use-import-text";

export const BLIND_SPOTS_PATH = "/organizer/blind-spots";

export function BlindSpotsLink() {
  const t = useImportText();
  return (
    <p className="text-sm">
      <Link href={BLIND_SPOTS_PATH} className="inline-flex min-h-11 items-center underline">
        {t("import.blindspots.entry.link")}
      </Link>
    </p>
  );
}
