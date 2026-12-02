/**
 * 演示模式下两份报告顶部的数据来源选择：「Sample scenarios」/「My imported list」。
 * - 来源记在 URL 的 ?source=imported，由服务器端的页面读 searchParams 决定（sourceFromParam）：直接打开
 *   ?source=imported 时服务器只渲染导入的名单，不先渲染、水合整份示例报告再切换；不带参数时示例场景照旧在服务器端渲染。
 * - 选择是两个链接（next/link，客户端导航），当前的那个 aria-current="page"；浏览器的「后退」回到上一个来源。
 *   换来源时回到第 1 步（链接不带 ?step=）。
 * - 正式模式不渲染这个选择（只有导入的名单）。
 * 本文件只有类型与纯函数（不读浏览器、不用 hook），服务器组件与客户端组件都能用。
 * 选择本身的组件在 ./source-choice（客户端组件：文字跟随站点语言，要读语言的 context）。
 */

export type DataSource = "sample" | "imported";

/** 读 searchParams 的 source（imported 以外都是 sample；重复的参数取第一个）。 */
export function sourceFromParam(value: string | string[] | undefined): DataSource {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "imported" ? "imported" : "sample";
}

/** 导入名单上的两份报告的地址（演示模式带 ?source=imported；正式模式只有导入的名单，不用带）。 */
export function importedHref(path: "/organizer" | "/organizer/barriers", demo: boolean): string {
  return demo ? `${path}?source=imported` : path;
}
