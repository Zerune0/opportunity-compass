/**
 * /connect/cloud 首页的界面（纯视图：只吃 identity 状态和 onRetry，不碰 Supabase、浏览器存储和时钟）。
 * 由客户端容器 ./hub-page 渲染（本文件不加 use client）；测试直接用 renderToStaticMarkup 渲染。
 *
 * - 框架、各种没准备好的状态、「你在 Connect 里是谁」和导航都在 ./shell。
 * - 准备好时：13–17 岁的账号先看到本地演示里已有的那句「回应邀请之前先和家长、监护人或老师谈谈」（词典键
 *   connect.protect.guardian_advice，三种语言都有）；然后是「你可以用的」：这个身份可以用的其他页面（./access hubEntries），
 *   不是发布者也不是审核人的成年账号有「注册成发布者」。
 * - 每种状态（开关关着除外）最后都有给所有人的几句：这里的机会都是用户发的、没有经过 Opportunity Compass 的官方核实；
 *   「已核实」的发布者只代表审核人核对过机构身份；这里不交换任何联系方式；怎么举报。
 */
import Link from "next/link";
import { useId } from "react";
import { T } from "@/components/rpg/translation";
import { CLOUD_PATHS, hubEntries, isAdultAccount, type ReadyIdentity } from "./access";
import { CloudT } from "./cloud-t";
import { CloudShell } from "./shell";
import type { IdentityState } from "./use-identity";

export function HubView({ identity, onRetry }: { identity: IdentityState; onRetry: () => void }) {
  return (
    <CloudShell
      route="hub"
      heading="connect.cloud.hub.heading"
      identity={identity}
      onRetry={onRetry}
      intro={
        <p className="text-gray-700">
          <CloudT id="connect.cloud.hub.intro" />
        </p>
      }
      footer={<SafetyNotes />}
    >
      {(me) => <HubBody me={me} />}
    </CloudShell>
  );
}

function HubBody({ me }: { me: ReadyIdentity }) {
  const headingId = useId();
  return (
    <>
      {!isAdultAccount(me) && (
        <div className="rounded border-2 border-gray-700 bg-gray-100 p-3 text-gray-900">
          <p className="font-semibold">
            <T id="connect.protect.guardian_advice" />
          </p>
        </div>
      )}
      <section aria-labelledby={headingId} className="space-y-3">
        <h2 id={headingId} className="text-lg font-semibold">
          <CloudT id="connect.cloud.hub.can_use_heading" />
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {hubEntries(me).map((entry) => (
            <li key={entry.route} className="space-y-2 rounded border border-gray-300 p-3">
              <h3 className="text-base font-semibold">
                <Link href={CLOUD_PATHS[entry.route]} className="inline-flex min-h-11 items-center underline">
                  <CloudT id={entry.link} />
                </Link>
              </h3>
              <p className="text-sm text-gray-700">
                <CloudT id={entry.about} />
              </p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function SafetyNotes() {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-2 rounded border-2 border-gray-700 p-3">
      <h2 id={headingId} className="text-lg font-semibold">
        <CloudT id="connect.cloud.hub.safety.heading" />
      </h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          <CloudT id="connect.cloud.hub.safety.user_posted" />
        </li>
        <li>
          <CloudT id="connect.cloud.hub.safety.verified_means" />
        </li>
        <li>
          <CloudT id="connect.cloud.hub.safety.no_contact" />
        </li>
        <li>
          <CloudT id="connect.cloud.hub.safety.report" />
        </li>
      </ul>
    </section>
  );
}
