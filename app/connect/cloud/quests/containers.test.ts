/**
 * 两个学生页面的容器（./quests-page、../sharing/sharing-page）的源码检查（只读源码文本；../source.test.ts 的补充）：
 * - 是 "use client" 文件；视图、纯函数和服务器页面不是；服务器页面只给元数据、看开关、渲染容器。
 * - 每个读数据的 effect：没有账号（accountId 为 null，开关关着时一定如此）时在 getSupabase 之前就返回；
 *   读（client 的函数、lib/store 的 loadProfile）都在 window.setTimeout 里；离开时取消计时器、丢掉晚到的结果。
 * - cloudToday() 只在 effect 和事件处理里调用；浏览器存储只经 lib/store 的 loadProfile；不用 window.confirm。
 * - 容器按账号重新挂载（key），换了登录的人不会看到上一个人的数据。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
const isClient = (file: string) => /^\s*["']use client["']/.test(read(file));

const CONTAINERS = { quests: './quests-page.tsx', sharing: '../sharing/sharing-page.tsx' } as const;
const NOT_CLIENT = [
  './page.tsx',
  './present.ts',
  './ui.tsx',
  './quests-view.tsx',
  './same-account.ts',
  './hook-harness.ts',
  '../sharing/page.tsx',
  '../sharing/present.ts',
  '../sharing/sharing-view.tsx',
  '../sharing/inbox.tsx',
];
const EFFECTS: Record<keyof typeof CONTAINERS, number> = { quests: 2, sharing: 4 };

describe('student containers', () => {
  it('containers are client files; the views, pure modules and server pages are not', () => {
    for (const file of Object.values(CONTAINERS)) expect(isClient(file), file).toBe(true);
    for (const file of NOT_CLIENT) expect(isClient(file), file).toBe(false);
    for (const page of ['./page.tsx', '../sharing/page.tsx']) {
      const src = code(page);
      expect(src).toMatch(/if \(!connectCloudOpen\(\)\) return <ConnectUnavailable \/>;/);
      expect(src).not.toMatch(/getSupabase|useIdentity|cloudToday|loadProfile|@\/lib\/connect\/cloud\/client/);
    }
  });

  for (const [name, file] of Object.entries(CONTAINERS) as [keyof typeof CONTAINERS, string][]) {
    it(`${name}: every effect returns before getSupabase without an account, and reads inside setTimeout`, () => {
      const src = code(file);
      const effects = [...src.matchAll(/useEffect\(\(\) => \{([\s\S]*?)\n {2}\}, \[accountId, \w+\]\);/g)].map((m) => m[1]);
      expect(effects).toHaveLength(EFFECTS[name]);
      expect(src.match(/useEffect\(/g)).toHaveLength(EFFECTS[name]);
      for (const body of effects) {
        expect(body.indexOf('if (accountId === null) return;')).toBeGreaterThan(-1);
        expect(body.indexOf('if (accountId === null) return;')).toBeLessThan(body.indexOf('getSupabase()'));
        const timer = body.indexOf('window.setTimeout(() => {');
        expect(timer).toBeGreaterThan(body.indexOf('getSupabase()'));
        // Every read starts inside the timer.
        for (const m of body.matchAll(/\b(fetch[A-Z]\w*|loadProfile|cloudToday)\(/g)) expect(m.index, m[0]).toBeGreaterThan(timer);
        expect(body).toMatch(/let alive = true;/);
        expect(body).toMatch(/alive = false;\s*window\.clearTimeout\(timer\);/);
      }
      // Remount per account.
      expect(src).toMatch(/const key = identity\.kind === "ready" \? identity\.identity\.accountId : identity\.kind;/);
    });

    it(`${name}: the clock only inside effects and handlers; storage only through lib/store`, () => {
      const src = code(file);
      expect(src).not.toMatch(/new Date|Date\.now|localStorage|sessionStorage|\bconfirm\(/);
      // cloudToday() is never called while rendering: only inside a setTimeout callback (effects).
      for (const m of src.matchAll(/cloudToday\(\)/g)) {
        const before = src.slice(0, m.index);
        expect(before.lastIndexOf('window.setTimeout(() => {')).toBeGreaterThan(before.lastIndexOf('useEffect(() => {'));
      }
    });
  }

  it('sharing: loadProfile only after mount (inside the timer) and when saving', () => {
    const src = code(CONTAINERS.sharing);
    expect(src).toMatch(/import \{ loadProfile \} from "@\/lib\/store";/);
    expect(src.match(/loadProfile\(\)/g)).toHaveLength(2);
    expect(src).toMatch(/const save = async \(\) => \{[\s\S]*?const fresh = loadProfile\(\);/);
  });
});
