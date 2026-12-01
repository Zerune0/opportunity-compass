/**
 * 本地日历日期 `YYYY-MM-DD`（同 app/connect/today.ts）。会读系统时钟，所以只在事件处理里或挂载之后调用，不在渲染时调用
 * （服务器渲染与首次客户端渲染要一致）。主办方区（导入页的导入日期、导入名单报告的评估日期）都由这里取日期，
 * 再传给 lib 的纯函数（lib 不读时钟）。
 */
export function localToday(): string {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}
