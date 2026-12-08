/**
 * Connect 云端页面拿 Supabase 客户端的唯一入口：按需加载（动态 import），不静态引用 @/lib/auth/supabase。
 *
 * 为什么：@supabase/supabase-js 很大（约 240 KB 未压缩）。静态引用时，开关关着（默认、正式网站今天的样子）的
 * /connect/cloud/* 页面也会下载它。现在只有开关开着、页面挂载之后，./use-identity 调用 loadSupabase() 时才下载。
 *
 * - loadSupabase()：第一次调用时加载 @/lib/auth/supabase，返回 getSupabase()（没配置、在服务端时是 null）。
 *   加载失败（例如断网时下载不到这块 JS）返回 null，页面按「读不到」处理。只有 ./use-identity 调用它。
 * - getSupabase()：已经加载好的客户端（还没加载时是 null）。页面容器用它：容器只在身份是 ready 之后才读写数据，
 *   而身份要 ready，./use-identity 必须已经用 loadSupabase() 拿到了客户端，所以这时一定已经加载好。
 */
import type { SupabaseClient } from "@supabase/supabase-js";

let loaded: SupabaseClient | null = null;
let loading: Promise<SupabaseClient | null> | null = null;

export function loadSupabase(): Promise<SupabaseClient | null> {
  loading ??= import("@/lib/auth/supabase").then(
    (m) => {
      loaded = m.getSupabase();
      if (loaded === null) loading = null;
      return loaded;
    },
    () => {
      loading = null;
      return null;
    },
  );
  return loading;
}

export function getSupabase(): SupabaseClient | null {
  return loaded;
}
