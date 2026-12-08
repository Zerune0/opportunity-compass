"use client";

/**
 * /connect/cloud 首页的容器（客户端组件）：只读身份（./use-identity：开关 → 登录 → fetchIdentity，都在挂载之后），
 * 界面全部在 ./hub-view。首页没有别的数据。
 */
import { HubView } from "./hub-view";
import { useIdentity } from "./use-identity";

export default function HubPage() {
  const { identity, retry } = useIdentity();
  return <HubView identity={identity} onRetry={retry} />;
}
