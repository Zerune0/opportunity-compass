import type { Metadata } from "next";
import { connectCloudOpen } from "@/lib/connect/cloud/gate";
import { CONNECT_UNAVAILABLE_METADATA, ConnectUnavailable } from "../../unavailable";
import { cloudText } from "../text";
import SharingPage from "./sharing-page";

/**
 * /connect/cloud/sharing：学生分享什么、收到的邀请、屏蔽和举报（server component，只给元数据并决定渲染什么）。
 * 开关关着（lib/connect/cloud/gate，默认）：ConnectUnavailable 与 CONNECT_UNAVAILABLE_METADATA，客户端容器根本不渲染，
 * 所以不会调用 getSupabase、不读这台设备上的档案，也不发任何请求。开关开着：客户端容器 ./sharing-page 在挂载之后读。
 */
export const metadata: Metadata = connectCloudOpen()
  ? { title: cloudText("connect.cloud.sharing.meta_title"), description: cloudText("connect.cloud.sharing.meta_description") }
  : CONNECT_UNAVAILABLE_METADATA;

export default function ConnectCloudSharingPage() {
  if (!connectCloudOpen()) return <ConnectUnavailable />;
  return <SharingPage />;
}
