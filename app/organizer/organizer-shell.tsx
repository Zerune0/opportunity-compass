/**
 * 演示模式的 /organizer：顶部是数据来源选择（./imported/source，两个链接），下面是
 * - 「Sample scenarios」：原来的示例场景 What-if（./what-if），标题、文字、步骤与 URL 都不变；
 * - 「My imported list」：导入名单上的 What-if（./imported/what-if-imported）。
 * 来源由 ./page.tsx 在服务器端读 ?source= 决定，作为 source 传进来；本组件没有状态（不加 use client）。
 * 正式模式不用本组件（./page.tsx 直接渲染导入名单的 What-if）。
 * 示例场景由服务器端匿名化后作为 prop 传入（来源是导入的名单时不传）；目录机会（真实的，不含示例机会）也由服务器端传入。
 */
import type { Opportunity } from "@/lib/types";
import ImportedWhatIf from "./imported/what-if-imported";
import type { DataSource } from "./imported/source";
import { SourceChoice } from "./imported/source-choice";
import WhatIf, { type ClientScenarioEntry } from "./what-if";

export default function OrganizerShell({
  source,
  entries,
  catalog,
}: {
  source: DataSource;
  entries: ClientScenarioEntry[];
  catalog: Opportunity[];
}) {
  return (
    <div className="arcade-screen arcade-ground rpg-stack organizer-workspace">
      {source === "sample"
        ? <WhatIf entries={entries} sourceControls={<SourceChoice source={source} path="/organizer" />} />
        : <ImportedWhatIf demo catalog={catalog} sourceControls={<SourceChoice source={source} path="/organizer" />} />}
    </div>
  );
}
