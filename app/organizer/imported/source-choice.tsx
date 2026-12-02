"use client";

/**
 * 演示模式下两份报告顶部的数据来源选择（两个链接，见 ./source 的说明）。
 * 客户端组件：文字经 ../import/use-import-text 跟随站点语言（读语言的 context），所以不能在服务器组件里直接调用它的 hook；
 * 服务器组件（../organizer-shell、../barriers/barrier-shell）把它当组件渲染即可。没有状态、不读浏览器存储。
 */
import Link from "next/link";
import { useImportText } from "../import/use-import-text";
import type { DataSource } from "./source";

const LINK_CLASS =
  "inline-flex min-h-11 items-center whitespace-nowrap rounded border px-3 py-1.5 no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]";

/** path = 这一页的地址（/organizer 或 /organizer/barriers）。当前的来源加粗、边框更粗（不只靠颜色）。 */
export function SourceChoice({ source, path }: { source: DataSource; path: "/organizer" | "/organizer/barriers" }) {
  const t = useImportText();
  const options: { value: DataSource; href: string; label: string }[] = [
    { value: "sample", href: path, label: t("import.source.sample") },
    { value: "imported", href: `${path}?source=imported`, label: t("import.source.imported") },
  ];
  return (
    <nav aria-labelledby="data-source-label" aria-describedby="data-source-hint" className="min-w-0 space-y-2 rounded border border-gray-300 p-3">
      <p id="data-source-label" className="font-medium">
        {t("import.source.legend")}
      </p>
      <ul className="flex flex-wrap gap-2">
        {options.map((o) => {
          const current = o.value === source;
          return (
            <li key={o.value}>
              <Link
                href={o.href}
                aria-current={current ? "page" : undefined}
                className={`${LINK_CLASS} ${current ? "border-2 border-[color:var(--color-ink)] font-bold" : "border-gray-400 underline"}`}
              >
                {o.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <p id="data-source-hint" className="text-sm text-gray-700">
        {t("import.source.hint")}
      </p>
    </nav>
  );
}
