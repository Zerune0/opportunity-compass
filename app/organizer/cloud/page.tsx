import type { Metadata } from "next";
import { isDemoMode } from "@/lib/data";
import { importText } from "../import/text";
import { importedFlowOpportunities } from "../imported-catalog";
import CloudPage from "./cloud-page";

export const metadata: Metadata = {
  title: importText("import.cloud.meta_title"),
  description: importText("import.cloud.meta_description"),
};

/**
 * 主办方云端（C6）：保存导入名单的分组汇总（没有行）、分享给团队、看学生自述的每月结果。演示模式和正式模式都有这一页，
 * 两种模式都没有示例数据。server component 只给元数据，并把导入名单的报告可以选的目录机会（../imported-catalog，
 * 与障碍汇总页相同）和是否演示模式（去 What-if 第 1 步的链接）作为 prop 交给客户端组件 ./cloud-page；
 * 登录、账号、本机的名单和云端的数据都在浏览器里挂载之后读。
 */
export default function OrganizerCloudPage() {
  return <CloudPage demo={isDemoMode()} catalog={importedFlowOpportunities()} />;
}
