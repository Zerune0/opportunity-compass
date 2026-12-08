/**
 * 只给 ./ 和 ../sharing 的渲染测试用（不是 *.test.ts；页面不要 import 本文件）：把 renderToStaticMarkup 的 HTML 变成文字，
 * 列出链接，检查无障碍的几条规则。
 */
import { expect } from 'vitest';

export const decode = (s: string): string =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** 页面上看得到的文字（去掉标签和 isolate 的 U+2068 / U+2069，空白合并）。 */
export const textOf = (html: string): string =>
  decode(html.replace(/<[^>]*>/g, ' '))
    .replace(/[⁨⁩]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export interface LinkInfo {
  href: string;
  text: string;
  tag: string;
}

export function links(html: string): LinkInfo[] {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((m) => ({
    href: decode(/href="([^"]*)"/.exec(m[1])?.[1] ?? ''),
    text: textOf(m[2]),
    tag: m[0].slice(0, m[0].indexOf('>') + 1),
  }));
}

/**
 * 一个 h1，标题往下不跳级；按钮都有 type；每个链接有文字和 min-h-11（站外的链接新标签页打开、rel="noopener noreferrer"，
 * 文字里说会在新标签页打开）；每个 input / textarea 都有标签（包在 label 里，或者有 label for）；每个 section 由它的标题命名；
 * aria-labelledby / aria-describedby 指向的元素都在页面上；id 不重复。
 */
export function expectAccessible(html: string): void {
  expect((html.match(/<h1[\s>]/g) ?? []).length).toBe(1);
  const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]));
  for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], levels.join(',')).toBeLessThanOrEqual(1);
  for (const b of html.match(/<button\b[^>]*>/g) ?? []) {
    expect(b).toMatch(/type="(button|submit)"/);
    if (/class="info-tip__button"/.test(b)) {
      // The (i) buttons of InfoTip (components/rpg/InfoTip, 24 px like every InfoTip on the site; e2e/info-tip.spec.ts):
      // named by what they explain, with aria-expanded and the panel they control.
      expect(b).toMatch(/aria-label="More about: [^"]+"/);
      expect(b).toMatch(/aria-expanded="false"/);
      expect(html).toContain(`id="${/aria-controls="([^"]+)"/.exec(b)?.[1]}"`);
      continue;
    }
    // Every other button, the shell's own "Try again" included, is at least 44px high.
    expect(b, b).toMatch(/min-h-11/);
  }
  for (const a of links(html)) {
    expect(a.text.length, a.tag).toBeGreaterThan(0);
    expect(a.tag, a.tag).toMatch(/min-h-11/);
    if (/^https?:/.test(a.href)) {
      expect(a.tag).toMatch(/target="_blank"/);
      expect(a.tag).toMatch(/rel="noopener noreferrer"/);
      expect(a.text).toMatch(/opens in a new tab/);
    } else {
      expect(a.href, a.tag).toMatch(/^\/[a-z]/);
    }
  }
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  for (const m of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) {
    for (const id of m[1].split(' ')) expect(ids, id).toContain(id);
  }
  for (const m of html.matchAll(/<section\b[^>]*>/g)) expect(m[0]).toMatch(/aria-labelledby="/);
  // Every form control has a label: wrapped in <label>, or named by <label for>.
  const controls = [...html.matchAll(/<(input|textarea|select)\b[^>]*>/g)];
  for (const c of controls) {
    const id = /\sid="([^"]+)"/.exec(c[0])?.[1];
    const before = html.slice(0, c.index);
    const wrapped = before.lastIndexOf('<label') > before.lastIndexOf('</label>');
    expect(wrapped || (id !== undefined && html.includes(`for="${id}"`)), c[0]).toBe(true);
  }
}

/** 页面上没有这些值（账号 id 之类）。 */
export function expectAbsent(html: string, values: readonly string[]): void {
  for (const v of values) expect(html, v).not.toContain(v);
}
