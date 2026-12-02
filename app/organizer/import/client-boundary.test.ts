/**
 * useImportText() reads the site language from React context, so it lives in a "use client" file. A server component
 * that calls it fails at request time ("Attempted to call useImportText() from the server"), and neither the build nor
 * a static render in a unit test notices: the build does not render the dynamic demo-mode pages, and
 * renderToStaticMarkup has no server/client boundary.
 *
 * This test walks the import graph under app/organizer: a file that calls the hook must be a client file itself, or be
 * imported only by client files (directly or through other such files). Server components show translated text with
 * <ImportT> (./import-t) or importText (./text) instead.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const FILES = sourceFiles(ROOT);
const TEXT = new Map(FILES.map((file) => [file, readFileSync(file, 'utf8')]));
const isClient = (file: string) => /^\s*(?:\/\*[\s\S]*?\*\/\s*)?["']use client["']/.test(TEXT.get(file)!);
const callsHook = (file: string) => /\buseImportText\(\)/.test(TEXT.get(file)!.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''));

/** Relative imports of a file that are not type-only, resolved to files under app/organizer. */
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

/** The chain from a server file down to `file`, or null when every path to it goes through a client file. */
function serverPathTo(file: string, seen = new Set<string>()): string[] | null {
  if (isClient(file)) return null;
  if (seen.has(file)) return null;
  seen.add(file);
  const importers = IMPORTERS.get(file) ?? [];
  // A non-client file nobody imports is an entry (page.tsx, layout.tsx): it runs on the server.
  if (importers.length === 0) return [file];
  for (const importer of importers) {
    const path = serverPathTo(importer, seen);
    if (path) return [...path, file];
  }
  return null;
}

describe('useImportText() is only called on the client', () => {
  it('finds the files to check', () => {
    expect(FILES.filter(callsHook).length).toBeGreaterThan(5);
    expect(isClient(join(ROOT, 'import', 'use-import-text.ts'))).toBe(true);
  });

  it('no server component reaches a file that calls the hook', () => {
    const problems = FILES.filter(callsHook)
      .map((file) => serverPathTo(file))
      .filter((path): path is string[] => path !== null)
      .map((path) => path.map((file) => relative(ROOT, file).replace(/\\/g, '/')).join(' -> '));
    expect(problems).toEqual([]);
  });
});
