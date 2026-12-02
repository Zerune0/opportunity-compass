/**
 * 盲区报告（C3）交给浏览器的目录机会：只留 lib/blind-spots 实际读的字段（lib 的 BlindSpotOpportunityInput），
 * 不把整份目录的长文本（标题、简介、官网链接、要求原文……）塞进页面。
 *
 * 类型直接用 lib 的 BlindSpotOpportunityInput（lib 多读一个字段时必须先把它加进那个类型，这里的类型检查就会跟着报错）；
 * 要求只留 region 一种（只有它的 hard / countries / states 会被读；其余类型 lib 只看 type，留着没有用）。
 * 精简前后报告完全相同由 ./present.test.ts 核对。
 *
 * 本文件不 import lib/data（服务器端的 ./page.tsx 取目录后调用 slimOpportunity，客户端组件只 import 类型）。
 */
import type { BlindSpotOpportunityInput } from "@/lib/blind-spots";
import type { Opportunity, Requirement } from "@/lib/types";

/** 交给浏览器的一条目录机会。 */
export type BlindSpotOpportunity = BlindSpotOpportunityInput;

function regionRules(requirements: readonly Requirement[] | undefined): BlindSpotOpportunityInput["requirements"] {
  if (!Array.isArray(requirements)) return [];
  return requirements.flatMap((r) =>
    r.type === "region" ? [{ type: "region" as const, hard: r.hard, countries: r.countries, ...(r.states === undefined ? {} : { states: r.states }) }] : [],
  );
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
