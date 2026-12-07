import type { Metadata } from "next";
import Link from "next/link";
import { LegalDocument } from "../LegalLanguage";
import { DocumentTitle } from "@/components/rpg/site-language";

export const metadata: Metadata = { title: "Privacy Policy (draft) · Opportunity Compass" };

/**
 * Privacy Policy draft in English and Simplified Chinese (launch task L3). Keep both versions saying the same thing,
 * and keep them matching what the code does: lib/sync (what is synced, sensitive details), lib/monitoring (error
 * reports), supabase/migrations (tables, deletion), app/account (age gate, minors), lib/backup.ts (export),
 * lib/outcomes (anonymous results summary).
 * Changing the meaning means a new PRIVACY_VERSION in lib/auth/legal.ts, so signed-in students agree again.
 */
const en = (
  <>
    <section className="rpg-stack">
      <h2>Without an account</h2>
      <p>Everything you enter (profile, evidence, Quest Journal, materials, saved route plans) stays in this browser. We do not receive it. It stays until you delete it on <Link href="/data">Your data</Link> or clear this browser&apos;s site data.</p>
      <p>You can export all of it as a file on <Link href="/data">Your data</Link> or <Link href="/account">Account</Link>, and delete all of it on Your data.</p>
    </section>
    <section className="rpg-stack">
      <h2>With an account</h2>
      <ul className="rpg-list">
        <li><strong>What we keep:</strong> your email address (to send sign-in links), your age group (13–17 or 18+; not your birth date), a record of the documents you agreed to (which document, which version, the date, and the date you withdrew if you did), and the data you choose to sync: profile, saved opportunities, Quest Journal, materials and view preference.</li>
        <li><strong>Sign-in records:</strong> for security, the sign-in service (Supabase Auth) keeps records of your sign-in sessions (IP address and browser type) and a security log of sign-in events (IP address and email address). How long these are kept is set by the provider and the people who run the service and will be stated here before accounts are switched on. [To be confirmed by the operator and reviewed by a lawyer.]</li>
        <li><strong>Unfinished sign-ups:</strong> if you ask for a sign-in link but never create an account, your email address stays in the sign-in service until the people who run the service delete it, within [period to be stated before launch]. [To be confirmed by the operator and reviewed by a lawyer.]</li>
        <li><strong>Sensitive details</strong> (date of birth, status labels such as first-generation or low-income, transport note) and saved route plans stay in your browser unless you turn on syncing for them, and you can turn it off again.</li>
        <li><strong>Why:</strong> only to let you use the same data on another device. We do not sell data, show ads or build rankings of students.</li>
        <li><strong>Who can see it:</strong> only you. The database refuses anyone else&apos;s requests for your rows. Organizers never see individual students; any count of fewer than 10 people is not shown. The people who run the service can reach the database to keep it working.</li>
        <li><strong>Service providers:</strong> some companies process data for us to run the site: Supabase (accounts, sign-in and the database), the email service that sends sign-in links, Vercel (hosts the site; its access logs record requests such as IP address and page address) and Sentry (error reports, below).</li>
        <li><strong>Where:</strong> a hosted database service (Supabase). Region and retention of backups are listed here once chosen.</li>
        <li><strong>How long:</strong> as long as your account exists. Data already synced stays in your account after you stop syncing it, until you delete your account.</li>
        <li><strong>Deleting:</strong> deleting your account on the Account page removes your account, your agreement records and everything synced to it at once; backups expire within 30 days. The data in your browser is kept until you delete it there. On a shared computer, use &quot;Sign out and remove my data from this browser&quot;.</li>
      </ul>
    </section>
    <section className="rpg-stack">
      <h2>Sharing your results anonymously (optional)</h2>
      <ul className="rpg-list">
        <li><strong>Off by default.</strong> Nothing is shared unless you are signed in and turn on &quot;Share my results anonymously&quot;. Without it, &quot;My results&quot; only shows on this device.</li>
        <li><strong>What is shared:</strong> a summary with four parts only: a format version, the month (year and month), how many opportunities reached each stage (found a new one, understood eligibility, prepared materials, applied, took part), counted separately for things you reported yourself and for examples or simulations, and the same counts by type of opportunity. You see this summary before it is sent, and what is sent is exactly what you saw.</li>
        <li><strong>What is not shared:</strong> your name, school, birth date, any location, notes, evidence, profile or opportunity ids, exact dates, or admission decisions.</li>
        <li><strong>One copy per month:</strong> sharing again in the same month replaces that month&apos;s copy. It is stored with your account, so only you and the people who run the service can reach it.</li>
        <li><strong>Turning it off:</strong> turn the same switch off at any time. That withdraws your agreement and deletes every copy you shared. Deleting your account deletes them too. Withdrawing deletes your submissions, so they are not counted in any month whose statistics have not been published yet; a month&apos;s statistics that were already published are not recomputed.</li>
        <li><strong>Organizers:</strong> they only see totals for a whole month that has ended, and only when at least 10 people shared that month. Every number is shown as a range of 10 (such as 10–19), never one student&apos;s summary. A month only counts accounts that were created, and had sharing turned on, before that month began.</li>
      </ul>
    </section>
    <section className="rpg-stack">
      <h2>Age</h2>
      <ul className="rpg-list">
        <li>Accounts are for people aged 13 and older. To check, we ask only for the year and month you were born and keep only your age group.</li>
        <li>If you are younger than 13, you can still use everything without an account. If someone under 13 tries to create one, the account is not created and the sign-in record with the email address is deleted right away; the sign-in service&apos;s security log described above may still hold the email address and IP address for its retention period. This browser remembers for 24 hours only that it happened.</li>
        <li>Ages 13–17 get stricter defaults: before turning on syncing for sensitive details, you confirm that you talked with a parent, guardian or teacher, and you cannot change your age group yourself. On the Talent Board, profiles under 18 or in grade 12 or below do not share a collaboration note, and invitations are held until reviewed with a trusted adult.</li>
      </ul>
    </section>
    <section className="rpg-stack">
      <h2>Error reports</h2>
      <p>When a page breaks, your browser may send an error report to an error-monitoring service (Sentry) so we can fix it. A report contains only the error message, the code location, the page address without anything after &quot;?&quot; or &quot;#&quot;, your browser and system type, and the time.</p>
      <p>The site never adds what you typed or your saved data to a report. Before a report is sent, quoted text, email addresses and long numbers are removed from the error message, and it is shortened. Reports do not include your email address, cookies or the page you came from; the service is set not to store your IP address, and we do not record your screen. Reports are kept for up to 30 days.</p>
    </section>
    <section className="rpg-stack">
      <h2>Contact</h2>
      <p>Contact details will be added before accounts are switched on.</p>
    </section>
  </>
);

const zh = (
  <>
    <section className="rpg-stack">
      <h2>不注册账号时</h2>
      <p>你填写的所有内容（档案、证据、Quest Journal、申请材料、保存的路线规划）都只存在这个浏览器里，我们收不到。这些内容会一直保留，直到你在<Link href="/data">Your data（你的数据）</Link>页删除，或清除这个浏览器的网站数据。</p>
      <p>你可以在 <Link href="/data">Your data</Link> 页或<Link href="/account">账号</Link>页把全部数据导出成一个文件，也可以在 Your data 页全部删除。</p>
    </section>
    <section className="rpg-stack">
      <h2>注册账号后</h2>
      <ul className="rpg-list">
        <li><strong>我们保存什么：</strong>你的邮箱地址（用来发送登录链接）；你的年龄段（13–17 岁或 18 岁以上，不保存出生日期）；你同意过哪些文件的记录（哪份文件、哪个版本、日期，以及撤回日期，如果你撤回过）；以及你选择同步的数据：档案、收藏的机会、Quest Journal、申请材料和视图偏好。</li>
        <li><strong>登录记录：</strong>出于安全考虑，登录服务（Supabase Auth）会保存你的登录会话记录（IP 地址和浏览器类型），以及登录事件的安全日志（IP 地址和邮箱地址）。这些记录保存多久由服务商和运营这个服务的人设定，会在开放账号之前写在这里。【待运营方确认，并请律师审阅。】</li>
        <li><strong>没有完成的注册：</strong>如果你申请了登录链接但没有建立账号，你的邮箱地址会留在登录服务里，直到运营这个服务的人在【上线前写明的期限】内删除。【待运营方确认，并请律师审阅。】</li>
        <li><strong>敏感信息</strong>（出生日期、身份标签如「家里第一代大学生」或「低收入」、交通备注）和保存的路线规划只留在你的浏览器里，除非你打开它们的同步；打开后也可以再关掉。</li>
        <li><strong>为什么：</strong>只是为了让你在另一台设备上用同一份数据。我们不出售数据、不投放广告、不给学生排名。</li>
        <li><strong>谁能看到：</strong>只有你自己。数据库会拒绝其他任何人读取你的数据。主办方永远看不到单个学生；少于 10 人的统计数字不会显示。运营这个服务的人为了维持服务运行，能够访问数据库。</li>
        <li><strong>服务商：</strong>一些公司替我们处理数据来运行网站：Supabase（账号、登录和数据库）、发送登录链接的邮件服务、Vercel（托管网站；它的访问日志会记录请求信息，例如 IP 地址和页面地址），以及 Sentry（错误报告，见下文）。</li>
        <li><strong>存在哪里：</strong>一个托管数据库服务（Supabase）。数据所在地区和备份保留期确定后会写在这里。</li>
        <li><strong>保存多久：</strong>账号存在期间一直保存。你停止同步之后，已经同步过的数据仍会留在账号里，直到你删除账号。</li>
        <li><strong>怎么删除：</strong>在账号页删除账号，会立即删除你的账号、同意记录和同步到账号里的全部数据；备份在 30 天内过期。你浏览器里的数据会保留，直到你在浏览器里删除。在公用电脑上，请用「退出并从这个浏览器删除我的数据」。</li>
      </ul>
    </section>
    <section className="rpg-stack">
      <h2>匿名分享你的结果（自愿）</h2>
      <ul className="rpg-list">
        <li><strong>默认关闭。</strong>只有你登录并打开「愿意匿名分享结果」后才会分享。不打开时，「我的结果」只在这台设备上显示。</li>
        <li><strong>分享什么：</strong>一份只有四部分的汇总：格式版本；月份（年和月）；每个阶段（发现新机会、看懂资格、准备好材料、已申请、已参加）达到的机会数，自己记录的和示例 / 模拟的分开计数；以及按机会类型的同样计数。发送前你会先看到这份汇总，发送的就是你看到的那一份。</li>
        <li><strong>不分享什么：</strong>你的姓名、学校、出生日期、任何地点、备注、证据、档案或机会的编号、精确日期，以及录取结果。</li>
        <li><strong>每月一份：</strong>同一个月再次分享会替换这个月的那一份。它和你的账号存在一起，只有你和运营这个服务的人能访问。</li>
        <li><strong>关闭：</strong>随时可以用同一个开关关闭。关闭即撤回同意，并删除你分享过的全部汇总。删除账号也会一并删除。撤回会删除你提交过的汇总，所以它们不会计入还没有发布统计的月份；已经发布的月份统计不会重新计算。</li>
        <li><strong>主办方：</strong>只能看到已经结束的整月的总数，而且只有那个月至少 10 人分享时才会显示。每个数字都只显示为 10 个一档的范围（例如 10–19），永远看不到单个学生的汇总。每个月只计入在这个月开始之前建立、并且已经开启分享的账号。</li>
      </ul>
    </section>
    <section className="rpg-stack">
      <h2>年龄</h2>
      <ul className="rpg-list">
        <li>账号只对 13 岁及以上的人开放。为了确认年龄，我们只问你出生的年份和月份，只保存年龄段。</li>
        <li>如果你不满 13 岁，不注册账号也能使用全部功能。如果不满 13 岁的人尝试注册，账号不会建立，带邮箱地址的登录记录会被立即删除；但上面说的登录服务安全日志在其保存期内可能仍有邮箱地址和 IP 地址。这个浏览器只在 24 小时内记得「发生过一次这样的尝试」。</li>
        <li>13–17 岁使用更严格的默认设置：打开敏感信息同步之前，要先确认已经和家长、监护人或老师谈过；年龄段不能自己修改。在 Talent Board 上，未满 18 岁或在 12 年级及以下的档案不分享合作说明，收到的邀请会先收起，要和可信任的大人一起查看。</li>
      </ul>
    </section>
    <section className="rpg-stack">
      <h2>错误报告</h2>
      <p>页面出错时，你的浏览器可能会把一份错误报告发给错误监控服务（Sentry），方便我们修复。报告只包含：错误信息、出错的代码位置、页面地址（不含「?」或「#」后面的部分）、浏览器和系统类型，以及时间。</p>
      <p>网站不会把你输入的内容或保存的数据放进报告。报告发出之前，错误信息里引号中的文字、邮箱地址和长串数字会被去掉，并被截短。报告不包含你的邮箱地址、cookie 或你来自哪个页面；服务设置为不保存你的 IP 地址，我们也不录制你的屏幕。报告最多保存 30 天。</p>
    </section>
    <section className="rpg-stack">
      <h2>联系方式</h2>
      <p>联系方式会在开放账号之前补上。</p>
    </section>
  </>
);

export default function PrivacyPage() {
  return <><DocumentTitle id="site.title.privacy" /><LegalDocument doc="privacy" en={{ title: "Privacy Policy", body: en }} zh={{ title: "隐私政策", body: zh }} /></>;
}
