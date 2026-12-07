import type { Metadata } from "next";
import { connectCloudOpen } from "@/lib/connect/cloud/gate";
import { CONNECT_UNAVAILABLE_METADATA, ConnectUnavailable } from "../unavailable";
import HubPage from "./hub-page";
import { cloudText } from "./text";

/**
 * /connect/cloud：Connect 云端的首页（server component，只给元数据并决定渲染什么）。
 * 开关关着（lib/connect/cloud/gate，默认）：和正式模式今天的 Connect 一样——ConnectUnavailable 与
 * CONNECT_UNAVAILABLE_METADATA，客户端容器根本不渲染，所以不会调用 getSupabase，也不发任何请求。
 * 开关开着：客户端容器 ./hub-page 在挂载之后读身份。
 */
export const metadata: Metadata = connectCloudOpen()
  ? { title: cloudText("connect.cloud.hub.meta_title"), description: cloudText("connect.cloud.hub.meta_description") }
  : CONNECT_UNAVAILABLE_METADATA;

export default function ConnectCloudHubPage() {
  if (!connectCloudOpen()) return <ConnectUnavailable />;
  return <HubPage />;
}
