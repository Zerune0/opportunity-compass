/**
 * 正式模式（NEXT_PUBLIC_DEMO_MODE=0，lib/data 的 isDemoMode）下 /organizer 与 /organizer/barriers 不显示任何示例场景
 * （契约：正式模式下 Organizer 只显示导入的数据）；演示模式（默认）照旧，另加数据来源选择与去导入页的链接。
 *
 * 做法：设好环境变量、重新载入页面模块（元数据在模块载入时按模式定下），再
 * 1. 把 server component 渲染成静态 HTML（服务器端渲染的结果；客户端组件此时还没读本机数据）；
 * 2. 把 server component 返回的元素树里交给客户端组件的 props 全部序列化，检查里面没有任何示例场景的内容
 *    （交给浏览器的 RSC 数据就是这些 props）。
 * C2 之后正式模式下这两页有导入名单上的报告，结果里出现「simulated」是正当的（导入的名单的结果照样是模拟）；
 * 这里检查的是没有示例场景、没有「sample」。浏览器里的样子由正式模式的浏览器测试确认。
 */
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SCENARIOS } from '@/lib/joint/scenarios';
import { formatImportMessage } from './import/text';

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type PageModule = {
  default: (props: PageProps) => ReactElement | Promise<ReactElement>;
  generateMetadata: (props: PageProps) => Promise<{ title?: unknown; description?: unknown }>;
};

/** 按模式载入两页，并用给定的查询参数（如 { source: 'imported' }）渲染。 */
async function loadPages(demoMode: string, search: Record<string, string> = {}) {
  vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', demoMode);
  vi.resetModules();
  const organizer = (await import('./page')) as unknown as PageModule;
  const barriers = (await import('./barriers/page')) as unknown as PageModule;
  const props = (): PageProps => ({ searchParams: Promise.resolve(search) });
  const organizerTree = await organizer.default(props());
  const barriersTree = await barriers.default(props());
  return {
    organizer: { html: renderToStaticMarkup(organizerTree), metadata: await organizer.generateMetadata(props()), tree: organizerTree },
    barriers: { html: renderToStaticMarkup(barriersTree), metadata: await barriers.generateMetadata(props()), tree: barriersTree },
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** renderToStaticMarkup 的转义（标题里可能有撇号、引号）。 */
const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

/** 示例场景会带出来的文字：场景标题、说明、机会标题、学生姓名、措施标题。 */
function scenarioTexts(): string[] {
  return SCENARIOS.flatMap((e) => [
    e.title,
    e.description,
    ...e.scenario.opportunities.map((o) => o.title),
    ...e.scenario.students.map((s) => s.display_name).filter((n): n is string => typeof n === 'string' && n !== ''),
    ...e.scenario.interventions.map((iv) => iv.title),
  ]);
}

/**
 * server component 的元素树里，交给组件（函数组件 / 客户端组件）的 props（不含 children 里的元素本身，children 另外递归）。
 * 只看可序列化的部分（函数去掉）。
 */
function componentProps(node: ReactNode, out: unknown[] = []): unknown[] {
  if (Array.isArray(node)) {
    for (const n of node) componentProps(n, out);
    return out;
  }
  if (!isValidElement(node)) return out;
  const props = node.props as Record<string, unknown>;
  if (typeof node.type !== 'string') {
    const { children, ...rest } = props;
    void children;
    out.push(rest);
  }
  componentProps(props.children as ReactNode, out);
  for (const value of Object.values(props)) if (isValidElement(value)) componentProps(value, out);
  return out;
}

describe('正式模式（NEXT_PUBLIC_DEMO_MODE=0）', () => {
  it('/organizer：大标题、说明，下面是导入名单上的 What-if（服务器端渲染时还在读本机数据，有去导入页的链接）；没有任何示例场景', async () => {
    const { organizer } = await loadPages('0');
    const { html, metadata, tree } = organizer;
    expect(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1].replace(/<[^>]*>/g, '')).toBe(formatImportMessage('import.entry.organizer.heading'));
    expect(html).toContain(escapeHtml(formatImportMessage('import.entry.organizer.intro')));
    expect(html).toContain(escapeHtml(formatImportMessage('import.saved.checking')));
    expect(html).toContain('href="/organizer/import"');
    expect(html).toContain(formatImportMessage('import.entry.import_link'));
    // 没有示例场景的 What-if（标题、步骤、场景选择），也没有数据来源选择（正式模式只有导入的名单）。
    expect(html).not.toContain('Organizer What-if');
    expect(html).not.toContain('What-if steps');
    expect(html).not.toContain('Demo scenario');
    expect(html).not.toContain(formatImportMessage('import.source.sample'));
    expect(html).not.toMatch(/sample/i);
    for (const text of scenarioTexts()) expect(html, text).not.toContain(escapeHtml(text));
    // 交给浏览器的 props：只有模式与目录里的真实机会，没有任何示例场景或示例机会。
    const props = JSON.stringify(componentProps(tree));
    expect(props).toContain('"demo":false');
    expect(props).not.toContain('"entries"');
    expect(props).not.toContain('"is_sample":true');
    for (const text of scenarioTexts()) expect(props, text).not.toContain(JSON.stringify(text).slice(1, -1));
    expect(metadata.title).toBe(formatImportMessage('import.entry.organizer.meta_title'));
    expect(JSON.stringify(metadata)).not.toMatch(/sample|simulat/i);
  });

  it('/organizer/barriers：返回链接、大标题，下面是导入名单上的障碍汇总（还没有表格）；没有任何示例场景', async () => {
    const { barriers } = await loadPages('false');
    const { html, metadata, tree } = barriers;
    expect(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1].replace(/<[^>]*>/g, '')).toBe(formatImportMessage('import.entry.barriers.heading'));
    expect(html).toContain(escapeHtml(formatImportMessage('import.saved.checking')));
    expect(html).toContain('href="/organizer/import"');
    expect(html).toContain(formatImportMessage('import.entry.import_link'));
    expect(html).not.toContain('<table');
    expect(html).not.toContain('id="barriers-');
    expect(html).not.toMatch(/sample/i);
    for (const text of scenarioTexts()) expect(html, text).not.toContain(escapeHtml(text));
    const props = JSON.stringify(componentProps(tree));
    expect(props).toContain('"demo":false');
    expect(props).not.toContain('"sample"');
    expect(props).not.toContain('"is_sample":true');
    for (const text of scenarioTexts()) expect(props, text).not.toContain(JSON.stringify(text).slice(1, -1));
    expect(metadata.title).toBe(formatImportMessage('import.entry.barriers.meta_title'));
    expect(JSON.stringify(metadata)).not.toMatch(/sample|simulat/i);
  });
});

/** 数据来源选择里当前的那个链接的文字。 */
// 文字经 <T>（<span lang=…>）：去掉里面的标签再比。
const currentSource = (html: string) => html.match(/<a [^>]*aria-current="page"[^>]*>(.*?)<\/a>/)?.[1].replace(/<[^>]*>/g, '');
const legendOf = (html: string) => html.match(/<p id="data-source-label"[^>]*>(.*?)<\/p>/)?.[1].replace(/<[^>]*>/g, '');

describe('演示模式（默认）照旧', () => {
  it('/organizer：What-if 页（标题、示例说明、场景选择）照旧，页头多一个去导入页的链接；顶部是数据来源选择（缺省示例场景）', async () => {
    const { organizer } = await loadPages('1');
    const { html, metadata } = organizer;
    expect(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1].replace(/<[^>]*>/g, '')).toBe('Organizer');
    expect(html).toContain('>Simulation</span>');
    expect(html).toContain('Demo scenario (Sample)');
    expect(html).toContain(escapeHtml(SCENARIOS[0].title));
    expect(html).toContain(`href="/organizer/barriers?scenario=${SCENARIOS[0].id}"`);
    expect(html).toMatch(new RegExp(`href="/organizer/import"[^>]*>${formatImportMessage('import.entry.demo_link')}</a>`));
    expect(legendOf(html)).toBe(formatImportMessage('import.source.legend'));
    expect(currentSource(html)).toBe(formatImportMessage('import.source.sample'));
    expect(html).not.toContain(formatImportMessage('import.whatif.heading'));
    expect(metadata.title).toBe('Organizer What-if (Simulated) · Opportunity Compass');
  });

  it('/organizer/barriers：示例场景的障碍汇总照旧；顶部是数据来源选择（缺省示例场景）', async () => {
    const { barriers } = await loadPages('');
    const { html, metadata } = barriers;
    expect(html).toContain('>Barrier summary (Sample)</h1>');
    // 一次显示一个场景（缺省第一个），其余的在选场景的表单里。
    expect(html).toContain(`id="barriers-${SCENARIOS[0].id}"`);
    for (const e of SCENARIOS) expect(html).toContain(`<option value="${e.id}"`);
    expect(legendOf(html)).toBe(formatImportMessage('import.source.legend'));
    expect(currentSource(html)).toBe(formatImportMessage('import.source.sample'));
    expect(html).not.toContain(formatImportMessage('import.barriers.heading'));
    expect(metadata.title).toBe('Barrier summary (Sample) · Opportunity Compass');
  });
});

describe('演示模式的 ?source=imported：服务器端直接渲染导入的名单，不先渲染示例场景；标题不叫 Sample', () => {
  it('/organizer?source=imported：导入名单的 What-if；没有示例场景的内容，也不把示例场景交给浏览器', async () => {
    const { organizer } = await loadPages('1', { source: 'imported' });
    const { html, metadata, tree } = organizer;
    expect(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1].replace(/<[^>]*>/g, '')).toBe('Organizer');
    expect(html).toContain(formatImportMessage('import.whatif.heading'));
    expect(currentSource(html)).toBe(formatImportMessage('import.source.imported'));
    expect(html).not.toContain('Organizer What-if');
    expect(html).not.toContain('Demo scenario');
    for (const text of scenarioTexts()) expect(html, text).not.toContain(escapeHtml(text));
    const props = JSON.stringify(componentProps(tree));
    expect(props).toContain('"entries":[]');
    expect(props).not.toContain('"is_sample":true');
    for (const text of scenarioTexts()) expect(props, text).not.toContain(JSON.stringify(text).slice(1, -1));
    expect(metadata.title).toBe(formatImportMessage('import.entry.organizer.meta_title'));
    expect(JSON.stringify(metadata)).not.toMatch(/sample|simulat/i);
  });

  it('/organizer/barriers?source=imported：导入名单的障碍汇总；不计算、不渲染示例场景；标签页标题不带 (Sample)', async () => {
    const { barriers } = await loadPages('1', { source: 'imported' });
    const { html, metadata, tree } = barriers;
    expect(html).toContain(`>${formatImportMessage('import.barriers.heading')}</h1>`);
    expect(currentSource(html)).toBe(formatImportMessage('import.source.imported'));
    expect(html).not.toContain('Barrier summary (Sample)');
    expect(html).not.toContain('id="barriers-');
    for (const text of scenarioTexts()) expect(html, text).not.toContain(escapeHtml(text));
    const props = JSON.stringify(componentProps(tree));
    expect(props).toContain('"sample":null');
    for (const text of scenarioTexts()) expect(props, text).not.toContain(JSON.stringify(text).slice(1, -1));
    expect(metadata.title).toBe(formatImportMessage('import.entry.barriers.meta_title'));
    expect(String(metadata.title)).not.toMatch(/sample/i);
    expect(JSON.stringify(metadata)).not.toMatch(/sample/i);
  });

  it('其它值都当作示例场景', async () => {
    const { barriers } = await loadPages('1', { source: 'something-else' });
    expect(barriers.html).toContain('>Barrier summary (Sample)</h1>');
  });
});

/** 演示模式下目录里的示例机会（正式模式会把它们藏起来）。 */
async function sampleOpportunities() {
  const { catalogOpportunities } = await import('@/lib/data');
  return catalogOpportunities({ demo: true }).filter((o) => o.is_sample === true);
}

type StaticPageModule = { default: () => ReactElement; metadata: { title?: unknown; description?: unknown } };

describe('机会盲点报告 /organizer/blind-spots（C3）：两种模式内容一样，只有真实机会', () => {
  for (const demoMode of ['0', '1']) {
    it(`NEXT_PUBLIC_DEMO_MODE=${demoMode}：大标题、返回 /organizer 的链接、去 /organizer 等入口；HTML 与交给浏览器的 props 里没有示例机会、没有 sample / simulat`, async () => {
      const samples = await sampleOpportunities();
      expect(samples.length, 'data still has a sample opportunity to hide').toBeGreaterThan(0);
      vi.stubEnv('NEXT_PUBLIC_DEMO_MODE', demoMode);
      vi.resetModules();
      const page = (await import('./blind-spots/page')) as unknown as StaticPageModule;
      const tree = page.default();
      const html = renderToStaticMarkup(tree);
      expect(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1].replace(/<[^>]*>/g, '')).toBe(formatImportMessage('import.blindspots.heading'));
      expect(html.match(/<a [^>]*href="\/organizer"[^>]*>(.*?)<\/a>/)?.[1].replace(/<[^>]*>/g, '')).toBe(
        formatImportMessage('import.entry.back_to_organizer'),
      );
      expect(html).toContain(escapeHtml(formatImportMessage('import.saved.checking')));
      expect(html).not.toMatch(/sample|simulat/i);
      for (const o of samples) expect(html, o.id).not.toContain(escapeHtml(o.title));
      // 交给浏览器的 props：只有真实机会，而且只带报告要用的字段（没有标题等长文本）。
      const props = JSON.stringify(componentProps(tree));
      expect(props).not.toContain('"is_sample":true');
      for (const o of samples) {
        expect(props, o.id).not.toContain(`"id":"${o.id}"`);
        expect(props, o.id).not.toContain(JSON.stringify(o.title).slice(1, -1));
      }
      expect(props).not.toMatch(/"(title|summary|official_url|organizer|source_text)"/);
      expect(props).toContain('"catalog":[{');
      // 目录口径与 C2 相同：只有 importedFlowOpportunities（不含示例机会、不含占位机会）。
      const { importedFlowOpportunities } = await import('./imported-catalog');
      const catalogProp = (componentProps(tree) as { catalog?: { id: string }[] }[]).find((p) => Array.isArray(p.catalog))?.catalog;
      expect(catalogProp?.map((o) => o.id)).toEqual(importedFlowOpportunities().map((o) => o.id));
      expect(page.metadata.title).toBe(formatImportMessage('import.blindspots.meta_title'));
      expect(JSON.stringify(page.metadata)).not.toMatch(/sample|simulat/i);
    });
  }

  it('正式模式的 /organizer 与 /organizer/barriers 都有去盲区报告的链接（只有一个去导入页的链接，没有表格）', async () => {
    const { organizer, barriers } = await loadPages('0');
    const link = new RegExp(`href="/organizer/blind-spots"[^>]*>${formatImportMessage('import.blindspots.entry.link')}</a>`);
    for (const { html } of [organizer, barriers]) {
      expect(html).toMatch(link);
      expect(html.match(/href="\/organizer\/import"/g)).toHaveLength(1);
      expect(html).not.toContain('<table');
      expect(html).not.toMatch(/sample|simulat/i);
    }
  });

  it('演示模式的 /organizer（示例场景与导入的名单两种视图）也有去盲区报告的链接', async () => {
    const searches: Record<string, string>[] = [{}, { source: 'imported' }];
    for (const search of searches) {
      const { organizer } = await loadPages('1', search);
      expect(organizer.html, JSON.stringify(search)).toContain('href="/organizer/blind-spots"');
    }
  });
});
