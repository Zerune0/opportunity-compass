/**
 * 审核页面的源码检查（只读源码文本；../source.test.ts 的补充）：
 * - 容器（./review-page）是 "use client" 文件；视图、界面小件、纯函数和服务器页面不是；服务器页面只给元数据、看开关、渲染容器。
 * - Supabase 只在容器里：getSupabase 只在 effect（账号准备好之后）和事件处理里；读数据的 effect 在没有账号时
 *   getSupabase 之前就返回，读都在 window.setTimeout 里，离开时取消计时器、丢掉晚到的结果。页面从不直接 sb.from / sb.rpc。
 * - cloudToday() 只在读任务的那个加载函数里（只在计时器里调用）和事件处理里（打开决定、重读任务、发送之前，connect_0004）；
 *   没有 Date、浏览器存储、window.confirm。
 * - 写（reviewPublisher / reviewQuest / handleReport / unlockTalent）只在 send 里，看到的那一版原样传回（第 1 条）。
 * - 容器按账号重新挂载（key）；只有审核人才读。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(join(HERE, file), 'utf8');
const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
const isClient = (file: string) => /^\s*["']use client["']/.test(read(file));
const SOURCES = readdirSync(HERE).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
const PAGE_FILES = ['page.tsx', 'review-page.tsx', 'review-view.tsx', 'reports-view.tsx', 'content.tsx', 'ui.tsx', 'present.ts'];

describe('the reviewer page files', () => {
  it('has exactly these source files (plus test helpers)', () => {
    expect([...SOURCES].sort()).toEqual([...PAGE_FILES, 'fixtures.ts', 'render-helpers.ts', 'container-harness.ts'].sort());
  });

  it('no page file imports the test helpers', () => {
    for (const file of PAGE_FILES) expect(read(file), file).not.toMatch(/from ["']\.\/(fixtures|render-helpers|container-harness)["']/);
  });

  it('only the container is a client file; the server page gives metadata, checks the gate and renders the container', () => {
    expect(isClient('review-page.tsx')).toBe(true);
    for (const file of PAGE_FILES.filter((f) => f !== 'review-page.tsx')) expect(isClient(file), file).toBe(false);
    const page = code('page.tsx');
    expect(page).toMatch(/if \(!connectCloudOpen\(\)\) return <ConnectUnavailable \/>;/);
    expect(page).toMatch(/: CONNECT_UNAVAILABLE_METADATA;/);
    expect(page).not.toMatch(/getSupabase|useIdentity|cloudToday|@\/lib\/connect\/cloud\/client/);
  });

  it('the page code never touches Supabase tables or rpc directly, the clock, storage or window.confirm', () => {
    for (const file of PAGE_FILES) {
      const src = code(file);
      expect(src, file).not.toMatch(/\bsb\.(from|rpc)\(|\.from\(["']connect_|\.rpc\(/);
      expect(src, file).not.toMatch(/new Date|Date\.now|performance\.now|localStorage|sessionStorage|indexedDB|document\.cookie|\bconfirm\(|console\./);
      if (file !== 'review-page.tsx') {
        expect(src, file).not.toMatch(/getSupabase|@\/lib\/auth\/supabase|cloudToday/);
        expect([...src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+["']@\/lib\/connect\/cloud\/client["']/gm)].filter((m) => !m[1]), file).toEqual([]);
      }
    }
  });
});

describe('the container', () => {
  const src = code('review-page.tsx');

  it('one effect (useLoad): no account → returns before getSupabase; reads inside setTimeout; cleanup', () => {
    expect(src.match(/useEffect\(/g)).toHaveLength(1);
    const body = /function useLoad\([\s\S]*?useEffect\(\(\) => \{([\s\S]*?)\n {2}\}, \[accountId, request, load\]\);/.exec(src)?.[1] ?? '';
    expect(body).not.toBe('');
    const guard = body.indexOf('if (accountId === null) return;');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(body.indexOf('getSupabase()'));
    const timer = body.indexOf('window.setTimeout(() => {');
    expect(timer).toBeGreaterThan(body.indexOf('getSupabase()'));
    expect(body.indexOf('load(sb, () => alive)')).toBeGreaterThan(timer);
    expect(body).toMatch(/let alive = true;/);
    expect(body).toMatch(/alive = false;\s*window\.clearTimeout\(timer\);/);
    // Five reads, each through useLoad, only for reviewers.
    expect(src.match(/\buseLoad\(accountId, \w+Request, load\w+\);/g)).toHaveLength(5);
    expect(src).toMatch(/const accountId = me !== null && me\.reviewer === true \? me\.accountId : null;/);
  });

  it('getSupabase only in the effect and in event handlers, always checked for null', () => {
    const calls = [...src.matchAll(/const sb = getSupabase\(\);\s*if \(sb === null\) return(?: null)?;/g)];
    expect(src.match(/getSupabase\(\)/g)).toHaveLength(calls.length);
    expect(calls).toHaveLength(4);
    // The handlers that get it: recheck, decide, openEvidence (not during render).
    for (const handler of ['const recheck = async', 'const decide = async', 'const openEvidence = async']) {
      const start = src.indexOf(handler);
      expect(start, handler).toBeGreaterThan(-1);
      expect(src.indexOf('getSupabase()', start)).toBeGreaterThan(start);
    }
  });

  it('client reads live in module-level readers; writes only in send, seen values passed through unchanged (trap 1)', () => {
    const area = src.slice(src.indexOf('function ReviewArea('));
    expect(area).not.toMatch(/\bfetch[A-Z]\w*\(/);
    const writes = [...src.matchAll(/\b(reviewPublisher|reviewQuest|handleReport|unlockTalent)\(sb/g)];
    expect(writes).toHaveLength(4);
    const send = src.slice(src.indexOf('const send = ('), src.indexOf('const problemInPanel'));
    for (const w of writes) expect(send).toContain(w[0]);
    expect(send).toMatch(/seenUpdatedAt: d\.seen/);
    expect(send).toMatch(/seenSubmittedAt: d\.seen/);
    // The log read is bounded.
    expect(src).toMatch(/fetchReviewLog\(sb, \{ targetKind: null, targetId: null, limit: LOG_LIMIT \}\)/);
  });

  it('cloudToday() only in the quests loader (inside its timer) and in event handlers: ask, the quest re-read and decide (connect_0004)', () => {
    expect(src.match(/cloudToday\(\)/g)).toHaveLength(4);
    expect(src).toMatch(/const loadQuests = useCallback\(\(sb: ConnectSupabase, alive: \(\) => boolean\) => \{\s*setToday\(cloudToday\(\)\);/);
    expect(src.match(/\bloadQuests\b/g)).toHaveLength(2);
    const handler = (name: string) => new RegExp(`const ${name} = (?:async )?\\([^)]*\\)[^=]*=> \\{([\\s\\S]*?)\\n {2}\\};`).exec(src)?.[1] ?? '';
    expect(handler('ask')).toMatch(/const day = cloudToday\(\);\s*setToday\(day\);\s*if \(decisionBlocked\(target, lists, day\)\)/);
    expect(handler('decide')).toMatch(/const day = cloudToday\(\);\s*setToday\(day\);\s*const refusal = decisionRefusal\(d, me, lists, day\);/);
    expect(handler('recheck')).toMatch(/target\.kind === "quest"\) \{\s*setToday\(cloudToday\(\)\);\s*const q = await readQuests\(sb\)/);
  });

  it('remounts per account; one write at a time', () => {
    expect(src).toMatch(/const key = identity\.kind === "ready" \? identity\.identity\.accountId : identity\.kind;/);
    expect(src).toMatch(/busyRef\.current = true;[\s\S]*?busyRef\.current = false;/);
  });
});
