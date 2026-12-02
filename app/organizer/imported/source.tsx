/**
 * 演示模式下两份报告顶部的数据来源选择：「Sample scenarios」/「My imported list」。
 * - 来源记在 URL 的 ?source=imported，由服务器端的页面读 searchParams 决定（sourceFromParam）：直接打开
 *   ?source=imported 时服务器只渲染导入的名单，不先渲染、水合整份示例报告再切换；不带参数时示例场景照旧在服务器端渲染。
 * - 选择是两个链接（next/link，客户端导航），当前的那个 aria-current="page"；浏览器的「后退」回到上一个来源。
 *   换来源时回到第 1 步（链接不带 ?step=）。
 * - 正式模式不渲染这个选择（只有导入的名单）。
 * 本文件没有状态、不读浏览器，服务器组件与客户端组件都能用；文字经 ../import/import-t 的 <ImportT>（客户端叶子，跟随网站语言；没有翻译的键显示英文源）。
 */
import Link from "next/link";
import { ImportT } from "../import/import-t";

export type DataSource = "sample" | "imported";

/** 读 searchParams 的 source（imported 以外都是 sample；重复的参数取第一个）。 */
export function sourceFromParam(value: string | string[] | undefined): DataSource {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "imported" ? "imported" : "sample";
}

/** 导入名单上的两份报告的地址（演示模式带 ?source=imported；正式模式只有导入的名单，不用带）。 */
export function importedHref(path: "/organizer" | "/organizer/barriers", demo: boolean): string {
  return demo ? `${path}?source=imported` : path;
}

const LINK_CLASS =
  "inline-flex min-h-11 items-center rounded border px-3 py-1.5 no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus)]";

/** path = 这一页的地址（/organizer 或 /organizer/barriers）。当前的来源加粗、边框更粗（不只靠颜色）。 */
export function SourceChoice({ source, path }: { source: DataSource; path: "/organizer" | "/organizer/barriers" }) {
  const options: { value: DataSource; href: string; label: "import.source.sample" | "import.source.imported" }[] = [
    { value: "sample", href: path, label: "import.source.sample" },
    { value: "imported", href: `${path}?source=imported`, label: "import.source.imported" },
  ];
  return (
    <nav aria-labelledby="data-source-label" aria-describedby="data-source-hint" className="min-w-0 space-y-2 rounded border border-gray-300 p-3">
      <p id="data-source-label" className="font-medium">
        <ImportT id="import.source.legend" />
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
                <ImportT id={o.label} />
              </Link>
            </li>
          );
        })}
      </ul>
      <p id="data-source-hint" className="text-sm text-gray-700">
        <ImportT id="import.source.hint" />
      </p>
    </nav>
  );
}
