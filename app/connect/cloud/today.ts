/**
 * Connect 云端页面的「今天」：浏览器时钟的 **UTC** 日期 `YYYY-MM-DD`（数据库用它自己的 UTC 日期判断截止日期和每日上限，
 * 页面只用这个日期做预先检查和标签；页面的预先检查与数据库不一致时，以数据库的回答为准）。
 *
 * 这是 /connect/cloud 下唯一读系统时钟的地方。只在容器的 effect（挂载之后）或事件处理里调用，作为 prop 往下传；
 * 界面组件和 lib 的函数都把 today 当参数，不在渲染时调用（服务器渲染与首次客户端渲染要一致）。
 * now 参数只给测试用。
 */
export function cloudToday(now: Date = new Date()): string {
  return [
    String(now.getUTCFullYear()).padStart(4, "0"),
    String(now.getUTCMonth() + 1).padStart(2, "0"),
    String(now.getUTCDate()).padStart(2, "0"),
  ].join("-");
}
