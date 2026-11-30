/**
 * 错误监控上报前的清理（上线版 L4）。纯函数、有测试；规则见 docs/operations.md「错误监控的规则」。
 * 只留下：错误类型和信息、调用栈、页面路径、浏览器类型、发生时间、版本和环境。
 * 去掉：网址参数和 # 后的内容（登录链接里有一次性代码）、请求头（只留浏览器类型）、cookie、用户信息、IP、
 * 面包屑（点击和输入记录）、额外数据；错误信息里引号中的内容、「非 Error 的拒绝值」，以及像邮箱、长串数字、
 * 长串令牌的内容一律换成占位符，并截到 MAX_TEXT 个字符。
 */

/** 只用到的那一部分事件结构，避免依赖 SDK 的类型。 */
export interface ScrubbableEvent {
  message?: string;
  request?: { url?: string; headers?: Record<string, string>; cookies?: unknown; data?: unknown; query_string?: unknown };
  user?: unknown;
  breadcrumbs?: unknown;
  extra?: unknown;
  contexts?: Record<string, unknown>;
  tags?: Record<string, unknown>;
  exception?: { values?: { type?: string; value?: string; stacktrace?: { frames?: { filename?: string; abs_path?: string }[] } }[] };
  [key: string]: unknown;
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LONG_DIGITS = /\d{6,}/g;
/** 长串字母数字（令牌、密钥、一次性代码），至少 24 位且同时含字母和数字。 */
const TOKEN = /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{24,}\b/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/** 引号里的内容（JSON.parse 等错误会引用输入片段）。 */
const QUOTED = /"[^"\n]*"|'[^'\n]*'|`[^`\n]*`|“[^”\n]*”/g;
/** Sentry 对 reject 了非 Error 值的 Promise，会把那个值写进信息里。 */
const NON_ERROR_VALUE = /(captured (?:as exception )?with (?:value|keys)):[\s\S]*$/;
export const MAX_TEXT = 200;

/** 错误信息里可能混进学生输入的内容，换成占位符并截短。 */
export function scrubText(text: string): string {
  const cleaned = text
    .replace(NON_ERROR_VALUE, '$1: [text]')
    .replace(QUOTED, '[text]')
    .replace(EMAIL, '[email]')
    .replace(UUID, '[id]')
    .replace(TOKEN, '[token]')
    .replace(LONG_DIGITS, '[number]');
  return cleaned.length > MAX_TEXT ? `${cleaned.slice(0, MAX_TEXT)}…` : cleaned;
}

/** 去掉网址的参数和 # 后的部分；不是网址时原样清理文字。 */
export function stripUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return scrubText(url.split(/[?#]/)[0]);
  }
}

export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  const out = { ...event };
  delete out.user;
  delete out.breadcrumbs;
  delete out.extra;
  if (out.message) out.message = scrubText(out.message);
  if (out.request) {
    const ua = out.request.headers?.['User-Agent'] ?? out.request.headers?.['user-agent'];
    out.request = {
      ...(out.request.url ? { url: stripUrl(out.request.url) } : {}),
      ...(ua ? { headers: { 'User-Agent': ua } } : {}),
    };
  }
  if (out.contexts) {
    // 只留运行环境（浏览器、系统、设备类型）；其他上下文可能带页面状态。
    const keep = ['browser', 'os', 'device', 'runtime'];
    out.contexts = Object.fromEntries(Object.entries(out.contexts).filter(([k]) => keep.includes(k)));
  }
  if (out.exception?.values) {
    out.exception = {
      ...out.exception,
      values: out.exception.values.map((v) => ({
        ...v,
        ...(v.value ? { value: scrubText(v.value) } : {}),
        ...(v.stacktrace?.frames
          ? {
              stacktrace: {
                ...v.stacktrace,
                frames: v.stacktrace.frames.map((f) => ({
                  ...f,
                  ...(f.filename ? { filename: stripUrl(f.filename) } : {}),
                  ...(f.abs_path ? { abs_path: stripUrl(f.abs_path) } : {}),
                })),
              },
            }
          : {}),
      })),
    };
  }
  return out;
}
