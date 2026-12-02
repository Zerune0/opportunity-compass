import type { Metadata } from "next";
import { LegalDocument } from "../LegalLanguage";
import { DocumentTitle } from "@/components/rpg/site-language";

export const metadata: Metadata = { title: "Terms (draft) · Opportunity Compass" };

/** Terms of Use draft in English and Simplified Chinese (launch task L3). Keep both versions saying the same thing. */
const en = (
  <ul className="rpg-list">
    <li>Opportunity Compass helps you find opportunities and plan for them. It is planning support, not advice from an organizer.</li>
    <li>&ldquo;Within reach&rdquo; means your time, budget, transport and devices appear to fit. It is not a prediction of admission, and nothing here guarantees a place, a scholarship or a result.</li>
    <li>Opportunity details are checked by a person against the official page on the date shown, but organizers can change them. Always confirm on the official page before you apply.</li>
    <li>Anything the official page does not state is shown as unknown. We do not guess.</li>
    <li>You can always apply directly on the official page. Nothing in the app is required to apply.</li>
    <li>Accounts are for people aged 13 and older. Everything works without an account.</li>
    <li>Do not use the app to collect other people&apos;s information or to contact students outside the features provided.</li>
    <li>You can stop using the app and delete your account at any time.</li>
  </ul>
);

const zh = (
  <ul className="rpg-list">
    <li>Opportunity Compass 帮你发现机会、为机会做计划。它提供的是规划上的帮助，不是主办方的意见。</li>
    <li>「可达」的意思是你的时间、预算、交通和设备看起来够用。它不是对录取的预测，这里的任何内容都不保证名额、奖学金或任何结果。</li>
    <li>机会信息由人在标注的日期对照官方页面核实过，但主办方可能会修改。申请前请一定在官方页面上再确认一次。</li>
    <li>官方页面没有写明的内容一律显示为「未知」。我们不猜。</li>
    <li>你随时可以直接在官方页面申请。申请不需要用到这个应用里的任何东西。</li>
    <li>账号只对 13 岁及以上的人开放。不注册账号也能使用全部功能。</li>
    <li>不要用这个应用收集他人的信息，也不要在应用提供的功能之外联系学生。</li>
    <li>你可以随时停止使用这个应用并删除账号。</li>
  </ul>
);

export default function TermsPage() {
  return <><DocumentTitle id="site.title.terms" /><LegalDocument doc="terms" en={{ title: "Terms of Use", body: en }} zh={{ title: "使用条款", body: zh }} /></>;
}
