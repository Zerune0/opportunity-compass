import type { Metadata } from "next";
import ImportPage from "./import-page";
import { importText } from "./text";

export const metadata: Metadata = {
  title: importText("import.page.meta_title"),
  description: importText("import.page.meta_description"),
};

/**
 * 主办方导入匿名学生名单（C1）。演示模式和正式模式都有这一页。
 * server component 只给元数据；页面内容（下载模板、列说明、选文件与结果区）在客户端组件 ./import-page：
 * 文件只在浏览器里读、不上传；导入成功的名单经 lib/store 只保存在这台设备的浏览器里（C2 的两份报告从那里读）。
 * 这里不 import lib/data、lib/joint/scenarios 或任何示例数据。
 */
export default function OrganizerImportPage() {
  return <ImportPage />;
}
