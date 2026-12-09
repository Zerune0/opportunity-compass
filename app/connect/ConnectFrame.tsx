"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** /connect/cloud 和它下面的路径（/connect/cloudy 之类不算）。 */
export const CONNECT_CLOUD_PATH = "/connect/cloud";

/**
 * 路径按段比较，不按字符串前缀：以 / 开头，按 / 切开，去掉空段（结尾的 /、连着的 //），每段按百分号编码解码
 * （解不开的段照原样）。所以 /connect/cloud/、/connect//cloud、/connect/%63loud 都是云端路径；
 * /connect/cloudy、/connect/cloud%2Fx（解码后是一段「cloud/x」，Next 也把它当成一段）不是。
 */
export function pathSegments(pathname: string): string[] {
  return pathname
    .split("/")
    .filter((segment) => segment !== "")
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
}

const CLOUD_SEGMENTS = pathSegments(CONNECT_CLOUD_PATH);

export function isCloudPath(pathname: string | null | undefined): boolean {
  if (typeof pathname !== "string" || !pathname.startsWith("/")) return false;
  const segments = pathSegments(pathname);
  return CLOUD_SEGMENTS.every((segment, i) => segments[i] === segment);
}

/**
 * Connect 布局（./layout，server component）的各块交给这个客户端小组件，按路径决定显示哪些（usePathname 只能在客户端组件里用）：
 *
 * - /connect/cloud 及其下面：只渲染 children。云端页面不是演示，不显示本地演示的提示和演示页面之间的导航；
 *   开关关着时由页面自己显示 ConnectUnavailable（app/connect/cloud/page.tsx、shell.tsx）。
 * - 其余 Connect 路径（以及拿不到路径时，例如单元测试里没有 Next 的路由）：和以前的 layout 逐字节相同——
 *   正式模式只有 unavailable；演示模式是 <div className="space-y-6"> 里的演示提示、导航和 children。
 *
 * 各块都在 ./layout 里写好再传进来（服务器组件可以作为 prop 传给客户端组件），这里不加任何文字。
 */
export function ConnectFrame({
  demo,
  unavailable,
  demoNotice,
  demoNav,
  children,
}: {
  demo: boolean;
  unavailable: ReactNode;
  demoNotice: ReactNode;
  demoNav: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  if (isCloudPath(pathname)) return <>{children}</>;
  if (!demo) return <>{unavailable}</>;
  if (pathname === "/connect") return <div className="connect-home-frame rpg-stack">
    {children}
    {demoNotice}
  </div>;
  return (
    <div className="space-y-6">
      {demoNotice}
      {demoNav}
      {children}
    </div>
  );
}
