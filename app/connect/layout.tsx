import type { ReactNode } from "react";
import { T } from "@/components/rpg/translation";
import { ConnectNav } from "./ConnectNav";

/**
 * Connect 的共用布局（server component）：app/connect 下的每个页面都被它包住，
 * 所以每个页面顶部都有本地演示的提示（没有真实发布者，也不联系任何人），没有哪个页面能漏掉。
 * 提示句是词典键 connect.layout.demo_notice（三种语言），lib/connect/static-guard.test.ts 检查这里渲染这个键、
 * 并且 en.json 里的英文就是那句话；改字时要同时改测试。
 */
export default function ConnectLayout({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-6">
      <div role="note" className="rounded border-2 border-amber-600 bg-amber-50 p-3 text-amber-950">
        <p className="font-semibold">
          <T id="connect.layout.demo_notice" />
        </p>
      </div>
      <ConnectNav />
      {children}
    </div>
  );
}
