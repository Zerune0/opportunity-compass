/**
 * Supabase 客户端（上线版 L2）。只有同时配置了 NEXT_PUBLIC_SUPABASE_URL 和 NEXT_PUBLIC_SUPABASE_ANON_KEY 才启用；
 * 没配置时 cloudConfigured() 为 false，网站和以前完全一样（不登录、数据只在本机）。
 * anon key 是公开的浏览器密钥，安全靠数据库的行级权限（supabase/migrations/），不能放 service_role 密钥。
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// 必须逐字写 process.env.NEXT_PUBLIC_…，Next.js 才会在构建时把值内联进浏览器代码。
const URL_VALUE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export function cloudConfigured(): boolean {
  return typeof URL_VALUE === 'string' && URL_VALUE !== '' && typeof ANON_KEY === 'string' && ANON_KEY !== '';
}

let client: SupabaseClient | null = null;

/** 浏览器里的客户端；没配置或在服务端时返回 null。 */
export function getSupabase(): SupabaseClient | null {
  if (!cloudConfigured() || typeof window === 'undefined') return null;
  client ??= createClient(URL_VALUE as string, ANON_KEY as string, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  });
  return client;
}
