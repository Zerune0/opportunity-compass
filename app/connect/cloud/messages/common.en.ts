/**
 * Connect 云端页面（/connect/cloud/*）共用的英文源文字（F2）：
 * - connect.cloud.common.*：六个页面共用的框架（../shell.tsx）：导航、「你在 Connect 里是谁」、没登录 / 账号没建好 / 出错等状态；
 * - connect.cloud.hub.*：首页 /connect/cloud；
 * - connect.cloud.error.*：每个 ConnectClientError 代码一句（../errors.ts），读失败和写失败各有一句的是 error 与 bad_response。
 *
 * 规则（与 app/organizer/import/messages.en.ts 相同）：键是稳定的点分代码；模板里只有 `{name}` 占位符（只替换一次），
 * 没有复数或条件语法；用户打的字（发布者名称）作为参数传入，经 ../text 的 isolate 包上 U+2068 … U+2069。
 * 一个键只有在 messages/en.json 里有它、而且英文一字不差时才用字典的翻译（../text）；否则三种语言都显示这里的英文并标 lang="en"。
 * 每个包只改自己的文件（publisher.en.ts、talent.en.ts、student.en.ts、review.en.ts），本文件只给 F2 用。
 *
 * CLOUD_COMMON_META：每个键的示例参数（sample，每个占位符一个）和需要时给译者的说明（note）。
 */

/** 给译者的说明：示例参数（每个占位符一个，类型与页面实际传入的一致）和需要上下文时的一句说明。 */
export interface CloudMessageMeta {
  sample: Record<string, string | number>;
  note?: string;
}

export const CLOUD_COMMON_MESSAGES = {
  // ── 共用框架（shell）──
  'connect.cloud.common.nav_label': 'Connect sections',
  'connect.cloud.common.nav.hub': 'Connect home',
  'connect.cloud.common.nav.quests': 'Posted quests',
  'connect.cloud.common.nav.sharing': 'What you share',
  'connect.cloud.common.nav.publisher': 'Publisher',
  'connect.cloud.common.nav.talent': 'Talent cards',
  'connect.cloud.common.nav.review': 'Review',
  'connect.cloud.common.who.student_13_17': 'You are using Connect as a student aged 13 to 17.',
  'connect.cloud.common.who.student_18_plus': 'You are using Connect as a student aged 18 or over.',
  'connect.cloud.common.who.publisher': 'You are using Connect as the publisher {name}.',
  'connect.cloud.common.who.reviewer': 'You are using Connect as a reviewer.',
  'connect.cloud.common.publisher_status.unverified':
    "Not verified: your organization's identity is not marked as checked by a reviewer. You can write drafts, but you cannot submit quests or invite students until it is verified.",
  'connect.cloud.common.publisher_status.verified': "Verified: a reviewer checked your organization's identity, nothing more.",
  'connect.cloud.common.publisher_status.suspended':
    'Suspended. You cannot change your profile, submit quests or invite students. Your publisher page shows the reason.',
  'connect.cloud.common.loading': 'Checking whether you are signed in…',
  // ── 分步 / 分块的页面（../step-flow.tsx）──
  'connect.cloud.common.steps_label': 'Parts of this page',
  'connect.cloud.common.step_state.completed': 'Completed',
  'connect.cloud.common.step_state.upcoming': 'Not available yet',
  'connect.cloud.common.step_title': 'Step {step} of {count}: {label}',
  'connect.cloud.common.change': 'Change',
  'connect.cloud.common.more_about': 'More about: {topic}',
  'connect.cloud.common.signed_out': 'Connect is only for signed-in accounts. Sign in or create an account first.',
  'connect.cloud.common.sign_in_link': 'Sign in or create an account',
  'connect.cloud.common.no_account': 'You are signed in, but your account is not set up yet. Finish setting it up before you use Connect.',
  'connect.cloud.common.finish_account_link': 'Finish setting up your account',
  'connect.cloud.common.problem': 'Problem:',
  'connect.cloud.common.retry': 'Try again',
  'connect.cloud.common.not_for_you': 'Your account cannot use this page.',
  'connect.cloud.common.hub_link': 'See what you can use in Connect',

  // ── 首页 /connect/cloud ──
  'connect.cloud.hub.meta_title': 'Connect · Opportunity Compass',
  'connect.cloud.hub.meta_description':
    'Opportunities posted by users of this site, and talent cards that students choose to share. Opportunities here are not officially verified by Opportunity Compass.',
  'connect.cloud.hub.heading': 'Connect',
  'connect.cloud.hub.intro':
    'Here, publishers post opportunities for students, and students choose what to share about their skills so that publishers can invite them.',
  'connect.cloud.hub.can_use_heading': 'What you can use',
  'connect.cloud.hub.about.quests': 'Opportunities that publishers posted here, each with its official link.',
  'connect.cloud.hub.about.sharing':
    'Choose what publishers can see about your skills and interests, answer invitations, and see your blocks and reports.',
  'connect.cloud.hub.link.publisher': 'Your publisher profile and quests',
  'connect.cloud.hub.about.publisher': 'Edit your profile, write quests and send them for review.',
  'connect.cloud.hub.link.publisher_signup': 'Sign up as a publisher',
  'connect.cloud.hub.about.publisher_signup':
    "For adults who want to post opportunities for students. A reviewer checks your organization's identity before you can submit quests.",
  'connect.cloud.hub.about.talent': 'See what students chose to share, and invite them to one of your posted quests.',
  'connect.cloud.hub.about.review': 'Check publishers, quests waiting for review, reports, and talent cards paused after a report.',
  'connect.cloud.hub.safety.heading': 'Before you use Connect',
  'connect.cloud.hub.safety.user_posted':
    'Every opportunity here is posted by a user of this site and is not officially verified by Opportunity Compass.',
  'connect.cloud.hub.safety.verified_means':
    "When a publisher is marked as verified, it only means a reviewer checked the organization's identity.",
  'connect.cloud.hub.safety.no_contact': "No contact details are exchanged on this site. To apply, use the opportunity's official link.",
  'connect.cloud.hub.safety.report':
    'If something here looks wrong or unsafe, report it: each posted quest and its publisher has a Report button. Reports go to the reviewers of this site.',

  // ── 错误：每个代码一句（../errors.ts）──
  'connect.cloud.error.not_signed_in': 'You are not signed in any more. Sign in again, then try again.',
  'connect.cloud.error.no_account': 'Your account is not set up yet. Finish setting it up on your account page first.',
  'connect.cloud.error.adults_only': 'Only accounts for people aged 18 or over can do this.',
  'connect.cloud.error.reviewers_cannot_publish': 'Reviewer accounts cannot sign up as publishers.',
  'connect.cloud.error.already_registered': 'This account is already signed up as a publisher.',
  'connect.cloud.error.invalid_input': 'Something you entered is not accepted. Check each field, then try again.',
  'connect.cloud.error.not_publisher': 'This account is not signed up as a publisher.',
  'connect.cloud.error.suspended': 'Your publisher profile is suspended, so this cannot be done. Your publisher page shows the reason.',
  'connect.cloud.error.not_verified': 'A reviewer has not verified your publisher profile yet, so this cannot be done yet.',
  'connect.cloud.error.not_reviewer': 'Only reviewers can do this.',
  'connect.cloud.error.own_record': 'You cannot do this to your own profile, quest or card.',
  'connect.cloud.error.not_found': 'This could not be found. It may have been changed or removed, or your account cannot see it.',
  'connect.cloud.error.bad_transition': 'This cannot be done in its current state. It may have changed since the page loaded.',
  'connect.cloud.error.stale': 'This was changed after you opened it. Look at the current version, then decide again.',
  'connect.cloud.error.note_required': 'A note is required for this decision.',
  'connect.cloud.error.incomplete': 'Some required parts are missing. Fill them in, then try again.',
  'connect.cloud.error.deadline_passed': 'The application deadline has already passed.',
  'connect.cloud.error.daily_limit': "You have reached today's limit for this. You can try again tomorrow.",
  'connect.cloud.error.tag_not_allowed':
    'A skill or interest is not on the list of words that can be shared. Choose words from the suggestions.',
  'connect.cloud.error.contact_details':
    'This looks like it contains contact details, such as an email address, a phone number or a link. Remove them, then try again.',
  'connect.cloud.error.adult_confirmation_required':
    'Before you share, tick the box to confirm that you have talked with a parent, guardian or teacher.',
  'connect.cloud.error.sharing_locked':
    'A reviewer has paused sharing for your account, so it cannot be turned on here. The reason is not shown here.',
  'connect.cloud.error.quest_required': 'Choose one of your quests that is posted now and whose deadline has not passed.',
  'connect.cloud.error.own_card': 'This is your own talent card.',
  'connect.cloud.error.nothing_shared': 'This talent card is not available any more.',
  'connect.cloud.error.already_invited':
    'You have already invited this student to this quest. A student can be invited to the same quest only once, even after a withdrawal or a decline.',
  'connect.cloud.error.pending_exists':
    'You already have an invitation to this student that has not been answered. Wait for an answer, or withdraw it first.',
  'connect.cloud.error.bad_action': 'This action is not available.',
  'connect.cloud.error.adults_only_accept':
    "Accounts for people aged 13 to 17 cannot accept invitations here. Apply through the opportunity's official link, and look at it together with a parent, guardian or teacher.",
  'connect.cloud.error.no_longer_available': 'This opportunity is no longer available.',
  'connect.cloud.error.bad_target': 'This cannot be reported.',
  'connect.cloud.error.already_reported': 'You have already reported this, and that report is still open.',
  'connect.cloud.error.reason_required': 'Choose a reason for this decision.',
  'connect.cloud.error.draft_limit':
    "You already have the most drafts never sent for review that one publisher can keep. Delete a draft that was never sent for review, then try again. If your profile is verified (a reviewer checked your organization's identity), you can also send one for review.",
  'connect.cloud.error.error': 'Something went wrong while talking to the server. Check your connection and try again.',
  'connect.cloud.error.bad_response': 'The server sent an answer this page cannot read, so nothing from it is shown.',
  'connect.cloud.error.error_write':
    'Something went wrong while talking to the server, so it is not clear whether this was done. Check the current state on this page before you try again.',
  'connect.cloud.error.bad_response_write':
    'The server sent an answer this page cannot read, so it is not clear whether this was done. Check the current state on this page before you try again.',
} as const;

const NO_VALUES = { sample: {} } as const satisfies CloudMessageMeta;
const NAV = 'Name of a page in the Connect navigation; keep it short.';
const ERROR = 'Shown after "Problem:" when the server refuses or fails an action. Plain words; never guess a reason.';

export const CLOUD_COMMON_META: Record<keyof typeof CLOUD_COMMON_MESSAGES, CloudMessageMeta> = {
  'connect.cloud.common.nav_label': { sample: {}, note: 'Screen-reader name of the navigation between the Connect pages.' },
  'connect.cloud.common.nav.hub': { sample: {}, note: `${NAV} Also the link back to the Connect start page.` },
  'connect.cloud.common.nav.quests': { sample: {}, note: `${NAV} The list of opportunities that users posted.` },
  'connect.cloud.common.nav.sharing': { sample: {}, note: `${NAV} The student's own sharing settings and invitations.` },
  'connect.cloud.common.nav.publisher': { sample: {}, note: `${NAV} A publisher's own profile and quests (or sign-up).` },
  'connect.cloud.common.nav.talent': { sample: {}, note: `${NAV} Cards that students chose to share, seen by verified publishers.` },
  'connect.cloud.common.nav.review': { sample: {}, note: `${NAV} The reviewers' page.` },
  'connect.cloud.common.who.student_13_17': NO_VALUES,
  'connect.cloud.common.who.student_18_plus': NO_VALUES,
  'connect.cloud.common.who.publisher': {
    sample: { name: 'Riverside Robotics Club' },
    note: 'name is the name the publisher typed for itself, shown exactly as typed.',
  },
  'connect.cloud.common.who.reviewer': NO_VALUES,
  'connect.cloud.common.publisher_status.unverified': {
    sample: {},
    note: 'Shown to the publisher itself under "You are using Connect as the publisher …", and as its profile status. Must be true both before the first check and after a reviewer withdrew the verification.',
  },
  'connect.cloud.common.publisher_status.verified': {
    sample: {},
    note: 'Verified only means the organization identity was checked. Do not translate it as approved, certified or endorsed.',
  },
  'connect.cloud.common.publisher_status.suspended': {
    sample: {},
    note: 'Shown to the publisher itself on every Connect page. The publisher page (navigation item "Publisher") shows the reason. Never say who suspended it.',
  },
  'connect.cloud.common.loading': NO_VALUES,
  'connect.cloud.common.steps_label': { sample: {}, note: 'Screen-reader name of the bar that switches between the parts (steps) of one Connect page.' },
  'connect.cloud.common.step_state.completed': { sample: {}, note: 'Screen-reader text after a step the user has already done.' },
  'connect.cloud.common.step_state.upcoming': { sample: {}, note: 'Screen-reader text after a step that cannot be opened yet.' },
  'connect.cloud.common.step_title': { sample: { step: 2, count: 3, label: 'Your quests' }, note: 'Start of the browser tab title on a page with steps. {label} is the name of the step.' },
  'connect.cloud.common.change': { sample: {}, note: 'Button next to the summary of a finished step; it opens that step again. Followed by the step name for screen readers.' },
  'connect.cloud.common.more_about': { sample: { topic: 'Invitations' }, note: 'Screen-reader name of a small (i) button that shows a longer explanation. {topic} is the heading or label it explains.' },
  'connect.cloud.common.signed_out': NO_VALUES,
  'connect.cloud.common.sign_in_link': { sample: {}, note: 'Link to the account page.' },
  'connect.cloud.common.no_account': { sample: {}, note: 'The person signed in but has not finished the account (consent, age band).' },
  'connect.cloud.common.finish_account_link': { sample: {}, note: 'Link to the account page.' },
  'connect.cloud.common.problem': { sample: {}, note: 'Bold word in front of an error sentence.' },
  'connect.cloud.common.retry': { sample: {}, note: 'Button.' },
  'connect.cloud.common.not_for_you': NO_VALUES,
  'connect.cloud.common.hub_link': { sample: {}, note: 'Link to the Connect start page.' },

  'connect.cloud.hub.meta_title': { sample: {}, note: 'Browser tab title. Keep "Opportunity Compass" as is.' },
  'connect.cloud.hub.meta_description': { sample: {}, note: 'Page description for search results.' },
  'connect.cloud.hub.heading': { sample: {}, note: 'Page heading. Connect is the name of this part of the site.' },
  'connect.cloud.hub.intro': NO_VALUES,
  'connect.cloud.hub.can_use_heading': NO_VALUES,
  'connect.cloud.hub.about.quests': { sample: {}, note: 'Under the link "Posted quests".' },
  'connect.cloud.hub.about.sharing': { sample: {}, note: 'Under the link "What you share".' },
  'connect.cloud.hub.link.publisher': { sample: {}, note: 'Link, for an account that is already a publisher.' },
  'connect.cloud.hub.about.publisher': NO_VALUES,
  'connect.cloud.hub.link.publisher_signup': { sample: {}, note: 'Link, for an adult account that is not a publisher yet.' },
  'connect.cloud.hub.about.publisher_signup': NO_VALUES,
  'connect.cloud.hub.about.talent': { sample: {}, note: 'Under the link "Talent cards".' },
  'connect.cloud.hub.about.review': { sample: {}, note: 'Under the link "Review".' },
  'connect.cloud.hub.safety.heading': NO_VALUES,
  'connect.cloud.hub.safety.user_posted': { sample: {}, note: 'Must say clearly that Opportunity Compass did not verify the opportunities.' },
  'connect.cloud.hub.safety.verified_means': NO_VALUES,
  'connect.cloud.hub.safety.no_contact': NO_VALUES,
  'connect.cloud.hub.safety.report': { sample: {}, note: '"Report" is the label of a button on the posted quests page.' },

  'connect.cloud.error.not_signed_in': { sample: {}, note: ERROR },
  'connect.cloud.error.no_account': { sample: {}, note: ERROR },
  'connect.cloud.error.adults_only': { sample: {}, note: ERROR },
  'connect.cloud.error.reviewers_cannot_publish': { sample: {}, note: ERROR },
  'connect.cloud.error.already_registered': { sample: {}, note: ERROR },
  'connect.cloud.error.invalid_input': { sample: {}, note: ERROR },
  'connect.cloud.error.not_publisher': { sample: {}, note: ERROR },
  'connect.cloud.error.suspended': { sample: {}, note: `${ERROR} Shown to a suspended publisher; the publisher page (navigation item "Publisher") shows the reason.` },
  'connect.cloud.error.not_verified': { sample: {}, note: ERROR },
  'connect.cloud.error.not_reviewer': { sample: {}, note: ERROR },
  'connect.cloud.error.own_record': { sample: {}, note: ERROR },
  'connect.cloud.error.not_found': { sample: {}, note: ERROR },
  'connect.cloud.error.bad_transition': { sample: {}, note: ERROR },
  'connect.cloud.error.stale': { sample: {}, note: `${ERROR} Someone else changed the record in the meantime.` },
  'connect.cloud.error.note_required': { sample: {}, note: `${ERROR} Reviewer pages only.` },
  'connect.cloud.error.incomplete': { sample: {}, note: ERROR },
  'connect.cloud.error.deadline_passed': { sample: {}, note: ERROR },
  'connect.cloud.error.daily_limit': { sample: {}, note: ERROR },
  'connect.cloud.error.tag_not_allowed': { sample: {}, note: ERROR },
  'connect.cloud.error.contact_details': { sample: {}, note: ERROR },
  'connect.cloud.error.adult_confirmation_required': { sample: {}, note: `${ERROR} Shown to students aged 13 to 17.` },
  'connect.cloud.error.sharing_locked': { sample: {}, note: ERROR },
  'connect.cloud.error.quest_required': { sample: {}, note: `${ERROR} Publisher pages only.` },
  'connect.cloud.error.own_card': { sample: {}, note: ERROR },
  'connect.cloud.error.nothing_shared': { sample: {}, note: `${ERROR} Must not say why the card is gone.` },
  'connect.cloud.error.already_invited': { sample: {}, note: ERROR },
  'connect.cloud.error.pending_exists': { sample: {}, note: ERROR },
  'connect.cloud.error.bad_action': { sample: {}, note: ERROR },
  'connect.cloud.error.adults_only_accept': { sample: {}, note: `${ERROR} Shown to students aged 13 to 17.` },
  'connect.cloud.error.no_longer_available': { sample: {}, note: ERROR },
  'connect.cloud.error.bad_target': { sample: {}, note: ERROR },
  'connect.cloud.error.already_reported': { sample: {}, note: ERROR },
  'connect.cloud.error.reason_required': { sample: {}, note: `${ERROR} Reviewer pages only: a reason from the list is required.` },
  'connect.cloud.error.draft_limit': {
    sample: {},
    note: `${ERROR} Publisher pages only: there is a limit on how many drafts one publisher can keep. Drafts that were sent for review before cannot be deleted, and only verified publishers can send for review.`,
  },
  'connect.cloud.error.error': { sample: {}, note: `${ERROR} Network or other failure while reading.` },
  'connect.cloud.error.bad_response': { sample: {}, note: `${ERROR} The answer had an unexpected shape while reading.` },
  'connect.cloud.error.error_write': { sample: {}, note: `${ERROR} Network or other failure after asking to change something.` },
  'connect.cloud.error.bad_response_write': { sample: {}, note: `${ERROR} Unexpected answer after asking to change something.` },
};
