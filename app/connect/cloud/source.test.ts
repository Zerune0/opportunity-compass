/**
 * 源码检查（只读源码文本）：
 * - 调用 React hook 的文件（useIdentity、useCloudText、useState……）只在客户端运行：它自己是 "use client" 文件，或者只被
 *   客户端文件 import（同 app/organizer/import/client-boundary.test.ts）。服务器组件（page.tsx）只给元数据和开关。
 * - 容器是客户端文件；界面、框架和纯函数不是。
 * - 只有 ./today 读系统时钟；没有 window.confirm、console、浏览器存储。
 * - 只有 ./use-identity 碰 Supabase（loadSupabase、lib/connect/cloud/client 的函数）；其余只 import 类型。
 *   读身份在挂载之后（setTimeout 里），开关关着时两个 effect 在 loadSupabase 之前就返回。
 * - Supabase 按需加载：只有 ./supabase-client 提到 @/lib/auth/supabase，而且只在 import() 里。
 * - /connect/cloud 之外没有任何地方链接到 /connect/cloud（站点导航、本地演示页面都没有）。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../../..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === 'node_modules' || name.startsWith('.') ? [] : sourceFiles(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !/\.d\.ts$/.test(name) ? [full] : [];
  });
}

const FILES = sourceFiles(HERE);
const TEXT = new Map(FILES.map((file) => [file, readFileSync(file, 'utf8')]));
const code = (file: string) => TEXT.get(file)!.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
const at = (name: string) => join(HERE, name);
const isClient = (file: string) => /^\s*["']use client["']/.test(TEXT.get(file) ?? readFileSync(file, 'utf8'));
const callsHook = (file: string) => /\buse[A-Z][A-Za-z]*\(/.test(code(file));
const name = (file: string) => relative(HERE, file).replace(/\\/g, '/');

/** Relative imports of a file that are not type-only, resolved to files in this folder. */
function importsOf(file: string): string[] {
  const found: string[] = [];
  for (const m of TEXT.get(file)!.matchAll(/^import\s+(type\s+)?[^;]*?from\s+["'](\.{1,2}\/[^"']+)["']/gm)) {
    if (m[1]) continue;
    const base = resolve(dirname(file), m[2]);
    const hit = [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')].find((c) => TEXT.has(c));
    if (hit) found.push(hit);
  }
  return found;
}

const IMPORTERS = new Map<string, string[]>();
for (const file of FILES) for (const dep of importsOf(file)) IMPORTERS.set(dep, [...(IMPORTERS.get(dep) ?? []), file]);

function serverPathTo(file: string, seen = new Set<string>()): string[] | null {
  if (isClient(file) || seen.has(file)) return null;
  seen.add(file);
  const importers = IMPORTERS.get(file) ?? [];
  if (importers.length === 0) return [file];
  for (const importer of importers) {
    const path = serverPathTo(importer, seen);
    if (path) return [...path, file];
  }
  return null;
}

describe('client and server', () => {
  it('finds the files to check', () => {
    expect(FILES.filter(callsHook).map(name).sort()).toEqual(
      [
        'cloud-t.tsx', 'hub-page.tsx', 'hub-view.tsx', 'shell.tsx', 'use-cloud-text.ts', 'use-identity.ts',
        // The step bar and (i) buttons of the long pages.
        'step-flow.tsx',
        // P1: the publisher pages (containers, views and their shared parts).
        'publisher/publisher-page.tsx', 'publisher/publisher-view.tsx', 'publisher/ui.tsx', 'talent/talent-page.tsx', 'talent/talent-view.tsx',
        // P2: the student pages (containers, views and their shared parts).
        'quests/quests-page.tsx', 'quests/quests-view.tsx', 'quests/ui.tsx', 'sharing/sharing-page.tsx', 'sharing/sharing-view.tsx',
        // P3: the reviewer page (container, view and its shared parts).
        'review/review-page.tsx', 'review/review-view.tsx', 'review/ui.tsx',
      ].sort(),
    );
  });

  it('no server component reaches a file that calls a hook', () => {
    const problems = FILES.filter(callsHook)
      .map((file) => serverPathTo(file))
      .filter((path): path is string[] => path !== null)
      .map((path) => path.map(name).join(' -> '));
    expect(problems).toEqual([]);
  });

  it('the container and the hooks are client files; the server page, the views and the pure modules are not', () => {
    for (const f of ['hub-page.tsx', 'use-identity.ts', 'use-cloud-text.ts', 'cloud-t.tsx']) expect(isClient(at(f)), f).toBe(true);
    for (const f of ['page.tsx', 'hub-view.tsx', 'shell.tsx', 'access.ts', 'errors.ts', 'text.ts', 'today.ts', 'messages/index.ts']) {
      expect(isClient(at(f)), f).toBe(false);
    }
    // The server page gives metadata, checks the gate and renders the container; nothing else.
    expect(code(at('page.tsx'))).not.toMatch(/getSupabase|fetchIdentity|useIdentity|cloudToday/);
    expect(isClient(join(ROOT, 'app/connect/ConnectFrame.tsx'))).toBe(true);
    expect(isClient(join(ROOT, 'app/connect/layout.tsx'))).toBe(false);
  });
});

describe('clock, storage and dialogs', () => {
  it('only today.ts reads the clock; nothing uses window.confirm, console or browser storage', () => {
    for (const file of FILES) {
      const src = code(file);
      if (name(file) !== 'today.ts') expect(src, name(file)).not.toMatch(/new Date\b|Date\.now|performance\.now/);
      expect(src, name(file)).not.toMatch(/window\.confirm|\bconfirm\(|console\.|localStorage|sessionStorage|indexedDB|document\.cookie/);
    }
    expect(code(at('today.ts'))).toMatch(/getUTCFullYear\(\)/);
    const gate = readFileSync(join(ROOT, 'lib/connect/cloud/gate.ts'), 'utf8');
    expect(gate).not.toMatch(/new Date|Date\.now|localStorage/);
  });
});

describe('Supabase stays in one place', () => {
  it('only use-identity.ts calls getSupabase or a client function; the others import types only', () => {
    for (const file of FILES) {
      const src = code(file);
      const runtimeClient = [...src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+["']@\/lib\/connect\/cloud\/client["']/gm)].filter((m) => !m[1]);
      // Supabase is loaded on demand: only supabase-client.ts names @/lib/auth/supabase, inside import() (checked below).
      if (name(file) !== 'supabase-client.ts') expect(src, name(file)).not.toMatch(/@\/lib\/auth\/supabase|from ["']@supabase\//);
      const supabase = /from ["'](\.|\.\.)\/supabase-client["']/.test(src);
      // P1: the two publisher containers read their page's data the same way (checked in publisher/source.test.ts).
      // P2: the two student containers too (checked in quests/containers.test.ts).
      // P3: the reviewer container too (checked in review/source.test.ts).
      if (['use-identity.ts', 'publisher/publisher-page.tsx', 'talent/talent-page.tsx', 'quests/quests-page.tsx', 'sharing/sharing-page.tsx', 'review/review-page.tsx'].includes(name(file))) {
        expect(runtimeClient).toHaveLength(1);
        expect(supabase).toBe(true);
      } else {
        expect(runtimeClient, name(file)).toHaveLength(0);
        expect(supabase, name(file)).toBe(false);
      }
    }
  });

  it('use-identity: with the gate closed both effects return before loading Supabase; it loads and reads inside setTimeout', () => {
    const src = code(at('use-identity.ts'));
    const effects = [...src.matchAll(/useEffect\(\(\) => \{([\s\S]*?)\n {2}\}, \[/g)].map((m) => m[1]);
    expect(effects).toHaveLength(2);
    for (const body of effects) {
      expect(body.indexOf('if (!open')).toBeGreaterThan(-1);
      expect(body.indexOf('if (!open')).toBeLessThan(body.indexOf('loadSupabase()'));
    }
    expect(src).toMatch(/const open = connectCloudOpen\(\);/);
    // A client that could not be loaded is an error (with Try again), never "loading" forever (use-identity.test.ts).
    const loadThen = String.raw`window\.setTimeout\(\(\) => \{\s*void loadSupabase\(\)\.then\(\(sb\) => \{\s*if \(!alive\) return;\s*if \(sb === null\) \{\s*setClientFailed\(true\);\s*return;\s*\}\s*`;
    expect(src).toMatch(new RegExp(`${loadThen}sb\\.auth\\.getSession\\(\\)`));
    expect(src).toMatch(new RegExp(`${loadThen}fetchIdentity\\(sb\\)`));
    expect(src.match(/\bfetchIdentity\(/g)).toHaveLength(1);
    expect(src.match(/\bloadSupabase\(/g)).toHaveLength(2);
    expect(src).not.toMatch(/\bgetSupabase\(/);
  });

  it('supabase-client: @/lib/auth/supabase only through import() (so @supabase/supabase-js is a separate chunk loaded on demand)', () => {
    const src = code(at('supabase-client.ts'));
    expect(src).toMatch(/import\("@\/lib\/auth\/supabase"\)/);
    expect(src).not.toMatch(/^import\s+(?!type\b)[^;]*from\s+["'](@\/lib\/auth\/supabase|@supabase\/)/m);
    for (const file of FILES) {
      if (name(file) === 'supabase-client.ts') continue;
      expect(code(file), name(file)).not.toMatch(/import\(["']@\/lib\/auth\/supabase["']\)/);
    }
    // Only use-identity loads; the containers read the client it loaded.
    for (const file of FILES) {
      if (name(file) !== 'use-identity.ts' && name(file) !== 'supabase-client.ts') expect(code(file), name(file)).not.toMatch(/\bloadSupabase\(/);
    }
  });
});

describe('no link to /connect/cloud outside app/connect/cloud', () => {
  it('only ConnectFrame names the path (to recognise it), and nothing links to it', () => {
    const outside = ['app', 'components', 'lib']
      .flatMap((d) => sourceFiles(join(ROOT, d)))
      .filter((f) => relative(HERE, f).startsWith('..'));
    expect(outside.length).toBeGreaterThan(50);
    const naming = outside
      // A string that starts with the path /connect/cloud (module paths such as @/lib/connect/cloud/… do not count).
      .filter((f) => /["'`]\/connect\/cloud\b/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')))
      .map((f) => relative(ROOT, f).replace(/\\/g, '/'));
    expect(naming).toEqual(['app/connect/ConnectFrame.tsx']);
    const frame = readFileSync(join(ROOT, 'app/connect/ConnectFrame.tsx'), 'utf8');
    expect(frame).not.toMatch(/href|<Link|next\/link/);
    for (const demo of ['app/connect/page.tsx', 'app/connect/create/page.tsx', 'app/connect/talent/page.tsx', 'app/connect/ConnectNav.tsx']) {
      expect(readFileSync(join(ROOT, demo), 'utf8'), demo).not.toMatch(/connect\/cloud/);
    }
  });
});
