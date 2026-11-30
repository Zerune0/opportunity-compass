/**
 * 浏览器端错误监控（上线版 L4，Sentry）。没设 NEXT_PUBLIC_SENTRY_DSN 时什么都不做，也不下载 SDK。
 * 只在正式构建里开启；只上报错误，不做性能追踪、不录会话、不记点击和控制台；上报前经过 scrubEvent。
 */
import { scrubEvent, type ScrubbableEvent } from './scrub';

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
const ENVIRONMENT = process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV;

export function monitoringConfigured(): boolean {
  return Boolean(DSN) && process.env.NODE_ENV === 'production';
}

type SentryModule = typeof import('@sentry/browser');
type InitOptions = NonNullable<Parameters<SentryModule['init']>[0]>;

/** 发给 Sentry.init 的设置（单独导出，测试用真实 SDK 检查实际发出的内容）。 */
export function sentryOptions(Sentry: SentryModule, dsn: string, environment: string | undefined): InitOptions {
  return {
    dsn,
    environment,
    // 不收集用户信息（也不让 Sentry 按 IP 推断）、cookie、请求内容、网址参数；请求头只留浏览器类型（User-Agent）。
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ['user-agent'] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
    },
    sendClientReports: false,
    tracesSampleRate: 0,
    maxBreadcrumbs: 0,
    // 只保留抓错误需要的部分：不记点击、输入、控制台、会话，不收集语言和时区。
    defaultIntegrations: false,
    integrations: [
      Sentry.eventFiltersIntegration(),
      Sentry.functionToStringIntegration(),
      Sentry.browserApiErrorsIntegration(),
      Sentry.globalHandlersIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.dedupeIntegration(),
      Sentry.httpContextIntegration(),
    ],
    beforeSend: (event) => scrubEvent(event as unknown as ScrubbableEvent) as unknown as typeof event,
    beforeBreadcrumb: () => null,
  };
}

let loading: Promise<SentryModule | null> | null = null;

/** 第一次调用时才下载并启动 SDK。 */
export function startMonitoring(): Promise<SentryModule | null> {
  if (typeof window === 'undefined' || !monitoringConfigured()) return Promise.resolve(null);
  loading ??= import('@sentry/browser')
    .then((Sentry) => {
      Sentry.init(sentryOptions(Sentry, DSN as string, ENVIRONMENT));
      return Sentry;
    })
    .catch(() => null);
  return loading;
}

/** 错误页面调用：把错误交给监控（没配置时什么都不做）。只带 digest，不带页面数据。 */
export function reportError(error: Error & { digest?: string }): void {
  void startMonitoring().then((Sentry) => {
    if (!Sentry) return;
    Sentry.captureException(error, error.digest ? { tags: { digest: error.digest } } : undefined);
  });
}
