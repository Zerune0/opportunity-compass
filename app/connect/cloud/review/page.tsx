import type { Metadata } from "next";
import { connectCloudOpen } from "@/lib/connect/cloud/gate";
import { CONNECT_UNAVAILABLE_METADATA, ConnectUnavailable } from "../../unavailable";
import { cloudText } from "../text";
import ReviewPage from "./review-page";

/**
 * /connect/cloud/review：审核人的页面（server component，只给元数据并决定渲染什么）。
 * 开关关着（lib/connect/cloud/gate，默认）：ConnectUnavailable 与 CONNECT_UNAVAILABLE_METADATA，客户端容器根本不渲染，
 * 所以不会调用 getSupabase，也不发任何请求。开关开着：客户端容器 ./review-page 在挂载之后读身份，是审核人时再读数据。
 */
export const metadata: Metadata = connectCloudOpen()
  ? { title: cloudText("connect.cloud.review.meta_title"), description: cloudText("connect.cloud.review.meta_description") }
  : CONNECT_UNAVAILABLE_METADATA;

export default function ConnectCloudReviewPage() {
  if (!connectCloudOpen()) return <ConnectUnavailable />;
  return <ReviewPage />;
}
