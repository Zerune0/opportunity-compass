/**
 * 源码检查（只读源码文本），/connect/cloud/publisher：
 * - 服务器页面（page.tsx）只给元数据、看开关、渲染容器；容器是客户端文件；界面、共用部件和纯函数不是。
 * - 只有容器碰 Supabase（getSupabase、lib/connect/cloud/client 的函数），而且只在 effect 和事件处理里；
 *   读数据的 effect 在身份准备好之前（accountId 为 null）就在 getSupabase 之前返回，读在 setTimeout 里。
 * - 页面里没有 sb.from / sb.rpc（都经 lib/connect/cloud/client）。
 * - 界面不读时钟（今天由容器用 ../today 的 cloudToday() 取）；纯函数不调用 hook。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const source = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
const code = (file: string) => source(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
const isClient = (file: string) => /^\s*["']use client["']/.test(source(file));
const runtimeClientImports = (src: string) =>
  [...src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+["']@\/lib\/connect\/cloud\/client["']/gm)].filter((m) => !m[1]).length;

const FILES = ['./page.tsx', './publisher-page.tsx', './publisher-view.tsx', './ui.tsx', './present.ts', './fixtures.ts'];

describe('publisher page sources', () => {
  it('only the container is a client file', () => {
    expect(isClient('./publisher-page.tsx')).toBe(true);
    for (const f of ['./page.tsx', './publisher-view.tsx', './ui.tsx', './present.ts']) expect(isClient(f), f).toBe(false);
  });

  it('the server page gives metadata, checks the gate and renders the container; nothing else', () => {
    const page = code('./page.tsx');
    expect(page).not.toMatch(/getSupabase|@\/lib\/connect\/cloud\/client|useIdentity|cloudToday|use[A-Z]\w*\(/);
    expect(page).toMatch(/export const metadata: Metadata = connectCloudOpen\(\)/);
    expect(page).toMatch(/if \(!connectCloudOpen\(\)\) return <ConnectUnavailable \/>;\s*return <PublisherPage \/>;/);
  });

  it('only the container reaches Supabase; the views, parts and pure functions import types only', () => {
    for (const f of FILES) {
      const src = code(f);
      // Supabase is loaded on demand through ../supabase-client; nothing here imports it statically.
      expect(src, f).not.toMatch(/@\/lib\/auth\/supabase|@supabase\//);
      const supabase = /from ["']\.\.\/supabase-client["']/.test(src);
      if (f === './publisher-page.tsx') {
        expect(runtimeClientImports(src), f).toBe(1);
        expect(supabase, f).toBe(true);
      } else {
        expect(runtimeClientImports(src), f).toBe(0);
        expect(supabase, f).toBe(false);
      }
      expect(src, f).not.toMatch(/\bsb\.(from|rpc)\(/);
    }
  });

  it('the container reads after mount: the effect returns before getSupabase until the identity is ready, and reads in a timer', () => {
    const src = code('./publisher-page.tsx');
    const effects = [...src.matchAll(/useEffect\(\(\) => \{([\s\S]*?)\n {2}\}, \[/g)].map((m) => m[1]);
    expect(effects).toHaveLength(1);
    const body = effects[0];
    expect(body.indexOf('if (accountId === null || !hasPublisher) return;')).toBeGreaterThan(-1);
    expect(body.indexOf('if (accountId === null || !hasPublisher) return;')).toBeLessThan(body.indexOf('getSupabase()'));
    expect(body).toMatch(/window\.setTimeout\(\(\) => \{\s*const today = cloudToday\(\);\s*Promise\.all\(\[fetchMyQuests\(sb, accountId\), fetchLimits\(sb\), fetchDailyCounts\(sb, today\)\]\)/);
    // Every other getSupabase call is in an event handler (the write helper), never during render.
    expect(src.match(/\bgetSupabase\(\)/g)).toHaveLength(2);
    expect(src).toMatch(
      /const run = \(work: \(sb: ConnectSupabase, switched: \(\) => Promise<boolean>\) => Promise<void>[^)]*\) => \{\s*if \(busyRef\.current \|\| accountId === null\) return;\s*const startedFor = accountId;\s*const sb = getSupabase\(\);/,
    );
    // R2-1: every write goes through run, which asks "still the same account?" before and after each request.
    expect(src).toMatch(/work\(sb, \(\) => accountChanged\(sb, startedFor\)\)/);
  });

  it('no clock outside cloudToday, no hooks in the pure functions, no dialogs or storage', () => {
    for (const f of FILES) {
      const src = code(f);
      expect(src, f).not.toMatch(/new Date\b|Date\.now|performance\.now/);
      expect(src, f).not.toMatch(/window\.confirm|\bconfirm\(|\balert\(|console\.|localStorage|sessionStorage|indexedDB|document\.cookie/);
    }
    expect(code('./present.ts')).not.toMatch(/\buse[A-Z]\w*\(/);
    for (const f of ['./publisher-view.tsx', './ui.tsx', './present.ts']) expect(code(f), f).not.toMatch(/cloudToday/);
  });
});
