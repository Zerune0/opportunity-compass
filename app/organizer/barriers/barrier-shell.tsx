/**
 * 演示模式的 /organizer/barriers：顶部是数据来源选择（../imported/source，两个链接），下面是
 * - 「Sample scenarios」：服务器端渲染好的示例场景障碍汇总（./page.tsx 作为 sample 传进来，原样放出，不变）；
 * - 「My imported list」：导入名单上的障碍汇总（../imported/barriers-imported）。
 * 来源由 ./page.tsx 在服务器端读 ?source= 决定；来源是导入的名单时 sample 为 null（不渲染示例场景）。
 * 本组件没有状态（不加 use client）。正式模式不用本组件。
 */
import type { ReactNode } from "react";
import type { Opportunity } from "@/lib/types";
import ImportedBarriers from "../imported/barriers-imported";
import type { DataSource } from "../imported/source";
import { SourceChoice } from "../imported/source-choice";

export default function BarrierShell({ source, sample, catalog }: { source: DataSource; sample: ReactNode; catalog: Opportunity[] }) {
  return (
    <div className="space-y-6">
      <SourceChoice source={source} path="/organizer/barriers" />
      {source === "sample" ? sample : <ImportedBarriers demo catalog={catalog} />}
    </div>
  );
}
