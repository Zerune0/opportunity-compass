import type { Metadata } from "next";
import { connectCloudOpen } from "@/lib/connect/cloud/gate";
import { CONNECT_UNAVAILABLE_METADATA, ConnectUnavailable } from "../../unavailable";
import { cloudText } from "../text";
import TalentPage from "./talent-page";

/**
 * /connect/cloud/talent：有效的发布者看学生分享的卡片、邀请、举报（server component，只给元数据并决定渲染什么）。
 * 开关关着（默认）：ConnectUnavailable 与 CONNECT_UNAVAILABLE_METADATA，客户端容器根本不渲染，不发任何请求。
 * 开关开着：客户端容器 ./talent-page 在挂载之后读身份和数据。
 */
export const metadata: Metadata = connectCloudOpen()
  ? { title: cloudText("connect.cloud.talent.meta_title"), description: cloudText("connect.cloud.talent.meta_description") }
  : CONNECT_UNAVAILABLE_METADATA;

export default function ConnectCloudTalentPage() {
  if (!connectCloudOpen()) return <ConnectUnavailable />;
  return <TalentPage />;
}
