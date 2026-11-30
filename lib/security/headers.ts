/**
 * 安全响应头（上线版 L4）。纯函数，next.config.ts 在构建时调用；规则见 CONTRACT.md「⑧ 上线版契约」。
 *
 * 网站不加载任何外部脚本、样式或字体（next/font 在构建时把字体存到本站），所以默认只允许本站（'self'）。
 * 外部连接只有 Supabase（账号与同步）和 Sentry（错误监控），各自没设变量时不放行。
 * script-src 需要 'unsafe-inline'：Next.js App Router 用内联脚本传递页面数据；改用 nonce 会让所有页面变成按请求渲染，
 * 这个站点没有服务器端数据，不值得。开发模式另外需要 'unsafe-eval' 和 ws:（热更新）。
 */

export interface SecurityHeaderOptions {
  /** NEXT_PUBLIC_SUPABASE_URL；没设或格式不对时不放行任何外部连接。 */
  supabaseUrl?: string;
  /** NEXT_PUBLIC_SENTRY_DSN（错误监控）；没设时不放行。 */
  sentryDsn?: string;
  /** next dev：放行热更新需要的 eval 和 websocket。 */
  dev?: boolean;
}

export interface Header {
  key: string;
  value: string;
}

/** 只取 origin（协议 + 域名 + 端口），防止变量里带路径或别的协议。只接受 https；开发模式也接受 http（本机 Supabase CLI，如 http://127.0.0.1:54321）。 */
export function supabaseOrigin(url: string | undefined, allowHttp = false): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' || (allowHttp && u.protocol === 'http:') ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * Sentry 上报地址的 origin。DSN 形如 https://<公开 key>@o123.ingest.us.sentry.io/456，上报发到 @ 后面的主机。
 * 只接受 https 和 sentry.io 的子域，防止变量写错时放行任意网站。
 */
export function sentryOrigin(dsn: string | undefined): string | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn.trim());
    if (u.protocol !== 'https:') return null;
    return u.hostname === 'sentry.io' || u.hostname.endsWith('.sentry.io') ? u.origin : null;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy({ supabaseUrl, sentryDsn, dev = false }: SecurityHeaderOptions = {}): string {
  const supabase = supabaseOrigin(supabaseUrl, dev);
  const connect = ["'self'"];
  if (supabase) connect.push(supabase, supabase.replace(/^http(s?):/, 'ws$1:'));
  const sentry = sentryOrigin(sentryDsn);
  if (sentry) connect.push(sentry);
  if (dev) connect.push('ws:');
  const directives: [string, string[]][] = [
    ['default-src', ["'self'"]],
    ['script-src', ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : [])]],
    ['style-src', ["'self'", "'unsafe-inline'"]],
    ['img-src', ["'self'", 'data:', 'blob:']],
    ['font-src', ["'self'", 'data:']],
    ['connect-src', connect],
    ['worker-src', ["'self'", 'blob:']],
    ['manifest-src', ["'self'"]],
    ['frame-src', ["'none'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', ["'none'"]],
  ];
  const parts = directives.map(([name, values]) => `${name} ${values.join(' ')}`);
  if (!dev) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}

/** 每个页面都带的安全响应头。 */
export function securityHeaders(options: SecurityHeaderOptions = {}): Header[] {
  return [
    { key: 'Content-Security-Policy', value: contentSecurityPolicy(options) },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // 网站不用摄像头、麦克风、定位、支付等；学生资料也不该被别的站点嵌入。
    {
      key: 'Permissions-Policy',
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), browsing-topics=()',
    },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  ];
}
