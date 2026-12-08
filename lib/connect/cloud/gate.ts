/**
 * Connect 云端页面（/connect/cloud/*）的总开关：安全先于功能，默认关闭。
 *
 * 只有同时满足两条才打开：
 * - 网站配置了云端（lib/auth/cloud-config 的 cloudConfigured()：URL 和 anon key 都有；从这里引用而不是 lib/auth/supabase，
 *   开关本身就不会把 @supabase/supabase-js 带进页面的 JS）；
 * - 构建时的环境变量 NEXT_PUBLIC_CONNECT_CLOUD 正好是 '1'（其余任何值，包括没设置、'true'、' 1'，都是关闭）。
 *
 * 关闭时每个 /connect/cloud/* 页面显示的就是正式模式今天的 Connect（app/connect/unavailable 的 ConnectUnavailable：
 * 「Connect is not available yet」和回 Quest Board 的链接），元数据是 CONNECT_UNAVAILABLE_METADATA，而且不发任何
 * Supabase 请求（页面在服务器端就不渲染容器；app/connect/cloud/use-identity 和 shell 也各自再查一次）。
 * 演示模式也一样：演示模式只保留 /connect、/connect/create、/connect/talent 的本地示例。
 *
 * 必须逐字写 process.env.NEXT_PUBLIC_CONNECT_CLOUD，Next.js 才会在构建时把值内联进浏览器代码（服务器与浏览器一样）。
 * 纯函数，不读时钟、不读写存储。
 */
import { cloudConfigured } from '@/lib/auth/cloud-config';

export function connectCloudOpen(): boolean {
  return cloudConfigured() && process.env.NEXT_PUBLIC_CONNECT_CLOUD === '1';
}
