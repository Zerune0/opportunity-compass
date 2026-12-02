/**
 * 正式模式（NEXT_PUBLIC_DEMO_MODE=0，lib/data 的 isDemoMode）下 /organizer 与 /organizer/barriers 不显示任何示例场景
 * （契约：正式模式下 Organizer 只显示导入的数据）；演示模式（默认）照旧，另加一个去导入页的链接。
 *
 * 做法：设好环境变量、重新载入页面模块（元数据在模块载入时按模式定下），再把 server component 渲染成静态 HTML。
 * 这里检查的是服务器端渲染的结果；交给浏览器的 RSC 数据和浏览器里的样子，由正式模式的浏览器测试确认。
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCENARIOS } from '@/lib/joint/scenarios';
import { formatImportMessage } from './import/text';

type PageModule = { default: () => ReactElement; metadata: { title?: unknown; description?: unknown } };

async function loadPages(demoMode: string) {
  vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', demoMode);
  vi.resetModules();
  const organizer = (await import('./page')) as unknown as PageModule;
  const barriers = (await import('./barriers/page')) as unknown as PageModule;
  return {
    organizer: { html: renderToStaticMarkup(createElement(organizer.default)), metadata: organizer.metadata },
    barriers: { html: renderToStaticMarkup(createElement(barriers.default)), metadata: barriers.metadata },
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** renderToStaticMarkup 的转义（标题里可能有撇号、引号）。 */
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

/** 示例场景会带出来的文字：场景标题、说明、机会标题。 */
function scenarioTexts(): string[] {
  return SCENARIOS.flatMap((e) => [e.title, e.description, ...e.scenario.opportunities.map((o) => o.title)]);
}

describe('正式模式（NEXT_PUBLIC_DEMO_MODE=0）', () => {
  it('/organizer：只有说明、去导入页的链接和「报告还不可用」；没有 What-if、没有任何示例场景', async () => {
    const { organizer } = await loadPages('0');
    const { html, metadata } = organizer;
    expect(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1].replace(/<[^>]*>/g, '')).toBe(formatImportMessage('import.entry.organizer.heading'));
    expect(html).toContain('href="/organizer/import"');
    expect(html).toContain(escapeHtml(formatImportMessage('import.entry.organizer.not_available')));
    expect(html).not.toContain('Organizer What-if');
    expect(html).not.toContain('What-if steps');
    expect(html).not.toMatch(/sample|simulat/i);
    for (const text of scenarioTexts()) expect(html, text).not.toContain(escapeHtml(text));
    expect(metadata.title).toBe(formatImportMessage('import.entry.organizer.meta_title'));
    expect(JSON.stringify(metadata)).not.toMatch(/sample|simulat/i);
  });

  it('/organizer/barriers：只有一句「还不可用」和去导入页的链接；没有任何场景、表格或示例说明', async () => {
    const { barriers } = await loadPages('false');
    const { html, metadata } = barriers;
    expect(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1].replace(/<[^>]*>/g, '')).toBe(formatImportMessage('import.entry.barriers.heading'));
    expect(html).toContain(escapeHtml(formatImportMessage('import.entry.barriers.not_available')));
    expect(html).toContain('href="/organizer/import"');
    expect(html).not.toContain('<table');
    expect(html).not.toContain('id="barriers-');
    expect(html).not.toMatch(/sample|simulat/i);
    for (const text of scenarioTexts()) expect(html, text).not.toContain(escapeHtml(text));
    expect(metadata.title).toBe(formatImportMessage('import.entry.barriers.meta_title'));
    expect(JSON.stringify(metadata)).not.toMatch(/sample|simulat/i);
  });
});

describe('演示模式（默认）照旧', () => {
  it('/organizer：What-if 页（标题、示例说明、场景选择）照旧，页头多一个去导入页的链接', async () => {
    const { organizer } = await loadPages('1');
    const { html, metadata } = organizer;
    expect(html).toContain('>Organizer What-if</h1>');
    expect(html).toContain('Demo scenario (Sample)');
    expect(html).toContain(escapeHtml(SCENARIOS[0].title));
    expect(html).toContain('href="/organizer/barriers"');
    expect(html).toMatch(new RegExp(`href="/organizer/import"[^>]*>${formatImportMessage('import.entry.demo_link')}</a>`));
    expect(metadata.title).toBe('Organizer What-if (Simulated) · Opportunity Compass');
  });

  it('/organizer/barriers：示例场景的障碍汇总照旧', async () => {
    const { barriers } = await loadPages('');
    const { html, metadata } = barriers;
    expect(html).toContain('>Barrier summary (Sample)</h1>');
    for (const e of SCENARIOS) expect(html).toContain(`id="barriers-${e.id}"`);
    expect(metadata.title).toBe('Barrier summary (Sample) · Opportunity Compass');
  });
});
