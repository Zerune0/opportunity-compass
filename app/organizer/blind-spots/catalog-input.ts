/**
 * 盲区报告（C3）交给浏览器的目录机会：只留 lib/blind-spots 的 summarizeCatalog 实际读的字段，不把整份目录的长文本
 * （标题、简介、官网链接、要求原文……）塞进页面。
 *
 * summarizeCatalog 读的字段（见 lib/blind-spots/catalog.ts）：
 * - is_sample、source_tier、deadline：算不算（示例 / 来源未核实 / 已过截止日）；
 * - category（categoryOf）、location.format（formatOf）；
 * - location.country、location.state（placeOf，线下 / 混合 / 形式未知的机会的地点）；
 * - requirements 里 type = 'region' 的 hard、countries、states（onlineRegionOf，线上机会的地区要求）；
 * - id（只在内部用，不进报告）。
 * 精简前后报告完全相同由 ./present.test.ts 核对（库以后多读一个字段时那里会失败）。
 *
 * 本文件不 import lib/data（服务器端的 ./page.tsx 取目录后调用 slimOpportunity，客户端组件只 import 类型和 asReportInput）。
 */
import type { ISODate, Opportunity, OpportunityCategory, OpportunityFormat, Requirement, SourceTier } from "@/lib/types";

/** 一条地区要求里 onlineRegionOf 读的字段。 */
export interface BlindSpotRegionRule {
  type: "region";
  hard: boolean;
  countries: unknown;
  states?: unknown;
}

/** 交给浏览器的一条目录机会。 */
export interface BlindSpotOpportunity {
  id: string;
  category: OpportunityCategory;
  deadline: ISODate | null;
  is_sample?: boolean;
  source_tier?: SourceTier;
  location: { format: OpportunityFormat; country: string | null; state: string | null };
  requirements: BlindSpotRegionRule[];
}

function regionRules(requirements: readonly Requirement[] | undefined): BlindSpotRegionRule[] {
  if (!Array.isArray(requirements)) return [];
  const out: BlindSpotRegionRule[] = [];
  for (const r of requirements) {
    if (r.type !== "region") continue;
    out.push({ type: "region", hard: r.hard, countries: r.countries, ...(r.states === undefined ? {} : { states: r.states }) });
  }
  return out;
}

/** 服务器端用：一条目录机会 → 只带报告要用的字段。 */
export function slimOpportunity(o: Opportunity): BlindSpotOpportunity {
  return {
    id: o.id,
    category: o.category,
    deadline: o.deadline ?? null,
    ...(o.is_sample === undefined ? {} : { is_sample: o.is_sample }),
    ...(o.source_tier === undefined ? {} : { source_tier: o.source_tier }),
    location: { format: o.location.format, country: o.location.country ?? null, state: o.location.state ?? null },
    requirements: regionRules(o.requirements),
  };
}

/**
 * 交给 buildBlindSpotReport：精简过的机会只缺库不读的字段，所以在这里按 Opportunity 传入（唯一一处类型转换，
 * 理由见文件头；./present.test.ts 核对精简前后报告相同）。
 */
export function asReportInput(items: readonly BlindSpotOpportunity[]): readonly Opportunity[] {
  return items as unknown as readonly Opportunity[];
}
