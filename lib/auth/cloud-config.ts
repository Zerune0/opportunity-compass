/**
 * 网站有没有配置云端（Supabase 的 URL 和 anon key 都有）。从 ./supabase 拆出来，不引入 @supabase/supabase-js：
 * 只想知道「配置了没有」的地方（例如 lib/connect/cloud/gate 的开关）引用这里，页面的 JS 就不会带上 Supabase 客户端。
 * ./supabase 原样再导出 cloudConfigured，已有的引用不用改。
 */

// 必须逐字写 process.env.NEXT_PUBLIC_…，Next.js 才会在构建时把值内联进浏览器代码。
const URL_VALUE = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export function cloudConfigured(): boolean {
  return typeof URL_VALUE === 'string' && URL_VALUE !== '' && typeof ANON_KEY === 'string' && ANON_KEY !== '';
}
