/**
 * Connect 云端的六个页面、谁可以用哪个、「你在 Connect 里是谁」（纯函数，不读浏览器、不读时钟、不碰 Supabase）。
 * 身份来自 lib/connect/cloud/client 的 fetchIdentity（经 ./use-identity）；这里只看它给的字段，数据库仍然会再检查每一次操作。
 *
 * 谁可以用哪个页面（页面链接只是方便，真正的权限在数据库）：
 * - hub（/connect/cloud）、quests（发布的任务）、sharing（自己分享什么、收到的邀请、屏蔽、自己的举报）：每个有账号的人。
 *   数据库里任何账号都是「学生」（没有检查 student 角色）；发布者和审核人以前分享过的卡片也要能在 sharing 停掉或删掉。
 * - publisher：已经有发布者资料的账号（任何状态，暂停的也能看自己的草稿、撤回任务），或者可以注册的账号
 *   （canSignUpAsPublisher：18 岁以上、没有 reviewer 角色、不是审核人、还没有发布者资料）。
 * - talent：activePublisher（已核实且 18 岁以上）为 true。
 * - review：reviewer（connect_is_reviewer）为 true。
 * 「允许」的事实只认明确的 true；年龄段只有明确是 18_plus 才算成年（同 lib/auth/minors 的 isMinorBand）。
 */
import type { ConnectAccount, ConnectIdentity } from '@/lib/connect/cloud/client';
import { canRegisterPublisher, type PublisherStatus } from '@/lib/connect/cloud/rules';
import type { AccountRole } from '@/lib/types';
import type { CloudMessageKey } from './messages';
import { cloudLine, isolate, type CloudLine } from './text';

/** 登录了、账号建好了的身份（use-identity 的 ready 状态带的就是它）。 */
export type ReadyIdentity = Extract<ConnectIdentity, { account: ConnectAccount }>;

/** 六个页面，按导航里的顺序。 */
export const CLOUD_ROUTES = ['hub', 'quests', 'sharing', 'publisher', 'talent', 'review'] as const;
export type CloudRoute = (typeof CLOUD_ROUTES)[number];

export const CLOUD_PATHS: Readonly<Record<CloudRoute, string>> = {
  hub: '/connect/cloud',
  quests: '/connect/cloud/quests',
  sharing: '/connect/cloud/sharing',
  publisher: '/connect/cloud/publisher',
  talent: '/connect/cloud/talent',
  review: '/connect/cloud/review',
};

/** 导航里每个页面的名字。 */
export const CLOUD_NAV_KEYS: Readonly<Record<CloudRoute, CloudMessageKey>> = {
  hub: 'connect.cloud.common.nav.hub',
  quests: 'connect.cloud.common.nav.quests',
  sharing: 'connect.cloud.common.nav.sharing',
  publisher: 'connect.cloud.common.nav.publisher',
  talent: 'connect.cloud.common.nav.talent',
  review: 'connect.cloud.common.nav.review',
};

export type CloudRole = 'student_13_17' | 'student_18_plus' | 'publisher' | 'reviewer';

/** 只有明确是 18_plus 才算成年。 */
export const isAdultAccount = (me: ReadyIdentity): boolean => me.account.ageBand === '18_plus';

/** 在 Connect 里是谁：审核人 > 发布者（有发布者资料，任何状态）> 学生（按年龄段）。 */
export function roleOf(me: ReadyIdentity): CloudRole {
  if (me.reviewer === true) return 'reviewer';
  if (me.publisher !== null) return 'publisher';
  return isAdultAccount(me) ? 'student_18_plus' : 'student_13_17';
}

/** 可以注册成发布者：18 岁以上、没有 reviewer 角色（rules 的 canRegisterPublisher）、不是审核人、还没有发布者资料。 */
export function canSignUpAsPublisher(me: ReadyIdentity): boolean {
  return (
    me.publisher === null &&
    me.reviewer !== true &&
    // 角色是数据库给的字符串；canRegisterPublisher 只看里面有没有 'reviewer'。
    canRegisterPublisher(me.account.ageBand, me.account.roles as readonly AccountRole[]) === null
  );
}

/** 这个身份可以用这个页面吗。 */
export function mayUse(me: ReadyIdentity, route: CloudRoute): boolean {
  switch (route) {
    case 'hub':
    case 'quests':
    case 'sharing':
      return true;
    case 'publisher':
      return me.publisher !== null || canSignUpAsPublisher(me);
    case 'talent':
      return me.activePublisher === true;
    case 'review':
      return me.reviewer === true;
  }
}

/** 可以用的页面，按导航顺序。 */
export const allowedRoutes = (me: ReadyIdentity): CloudRoute[] => CLOUD_ROUTES.filter((route) => mayUse(me, route));

/** 首页「你可以用的」一项：页面、链接文字、一句说明。 */
export interface HubEntry {
  route: Exclude<CloudRoute, 'hub'>;
  link: CloudMessageKey;
  about: CloudMessageKey;
}

const HUB_ABOUT: Readonly<Record<Exclude<CloudRoute, 'hub' | 'publisher'>, CloudMessageKey>> = {
  quests: 'connect.cloud.hub.about.quests',
  sharing: 'connect.cloud.hub.about.sharing',
  talent: 'connect.cloud.hub.about.talent',
  review: 'connect.cloud.hub.about.review',
};

/**
 * 首页列出的其他页面（这个身份可以用的，按导航顺序）。publisher 一项：已经是发布者时是「你的发布者资料和任务」；
 * 还不是（只有可以注册的成年账号才会有这一项）时是「注册成发布者」。
 */
export function hubEntries(me: ReadyIdentity): HubEntry[] {
  return allowedRoutes(me).flatMap((route): HubEntry[] => {
    if (route === 'hub') return [];
    if (route === 'publisher') {
      return me.publisher !== null
        ? [{ route, link: 'connect.cloud.hub.link.publisher', about: 'connect.cloud.hub.about.publisher' }]
        : [{ route, link: 'connect.cloud.hub.link.publisher_signup', about: 'connect.cloud.hub.about.publisher_signup' }];
    }
    return [{ route, link: CLOUD_NAV_KEYS[route], about: HUB_ABOUT[route] }];
  });
}

const PUBLISHER_STATUS_KEYS:Readonly<Record<PublisherStatus, CloudMessageKey>> = {
  unverified: 'connect.cloud.common.publisher_status.unverified',
  verified: 'connect.cloud.common.publisher_status.verified',
  suspended: 'connect.cloud.common.publisher_status.suspended',
};

/**
 * 「你在 Connect 里是谁」的一两句：学生（13–17 / 18 岁以上）、审核人、发布者（自己的名称 + 状态的白话）。
 * 发布者的名称是自己打的字，经 isolate 包起来；不显示任何别人的名字。
 */
export function whoLines(me: ReadyIdentity): CloudLine[] {
  // 与 roleOf 的先后相同。
  if (me.reviewer === true) return [cloudLine('connect.cloud.common.who.reviewer')];
  if (me.publisher !== null) {
    // 不认识的状态（client 已经检查过，不应出现）按「还没核实」说：不说被暂停，也不说已核实。
    const status = Object.prototype.hasOwnProperty.call(PUBLISHER_STATUS_KEYS, me.publisher.status)
      ? PUBLISHER_STATUS_KEYS[me.publisher.status]
      : PUBLISHER_STATUS_KEYS.unverified;
    return [cloudLine('connect.cloud.common.who.publisher', { name: isolate(me.publisher.display_name) }), cloudLine(status)];
  }
  return [cloudLine(isAdultAccount(me) ? 'connect.cloud.common.who.student_18_plus' : 'connect.cloud.common.who.student_13_17')];
}
