/**
 * /connect/cloud/quests 与 /connect/cloud/sharing 的英文源文字（包 P2）。
 * 键用 connect.cloud.quests.* 与 connect.cloud.sharing.*；写法与 ./common.en.ts 开头的规则相同
 * （只有 `{name}` 占位符，用户打的字作为参数，经 ../text 的 isolate 包上 U+2068 … U+2069）。
 * - connect.cloud.quests.*：发布的任务列表；举报表单（connect.cloud.quests.report.*）与「你的举报」
 *   （connect.cloud.quests.reports.*）两个页面共用（sharing 页面的邀请也用同一个举报表单）。
 * - connect.cloud.sharing.*：学生自己分享什么、现在发布者看到什么、停止 / 删除、收到的邀请、屏蔽。
 * 已经在站点字典里、意思相同的句子（connect.label.*、connect.talent.*、connect.protect.*、connect.invite.* 的一部分）
 * 直接用 <T> 复用，不在这里重写。
 *
 * 用词：「verified」只用来说「审核人核对过机构的身份，仅此而已」，或者「没有经过 Opportunity Compass 官方核实」；
 * 不说任何结果会发生（不保证录取、不保证回复）；审核人的理由在这里读不到（决定 1），举报只说 Open / Closed（决定 5）。
 * CLOUD_STUDENT_META 给每个键示例参数（每个占位符一个）和需要时给译者的说明；../messages.test.ts 检查两边一一对应。
 */
import type { CloudMessageMeta } from './common.en';

export const CLOUD_STUDENT_MESSAGES = {
  // ── /connect/cloud/quests ──
  'connect.cloud.quests.meta_title': 'Posted quests · Opportunity Compass',
  'connect.cloud.quests.meta_description':
    'Opportunities that users of this site posted for students, each with its official link. They are not officially verified by Opportunity Compass.',
  'connect.cloud.quests.heading': 'Posted quests',
  'connect.cloud.quests.intro': 'Opportunities that publishers posted on this site for students, each with its official link.',
  'connect.cloud.quests.before.heading': 'Before you apply',
  'connect.cloud.quests.before.user_posted':
    'Every quest here was posted by a user of this site. It is not officially verified by Opportunity Compass.',
  'connect.cloud.quests.before.check_link': 'Check the details on the official link before you apply.',
  'connect.cloud.quests.before.never_pay':
    'Never pay to apply. If anyone asks you for money or for your contact details, do not send them, and report the quest.',
  'connect.cloud.quests.before.talk_13_17': 'Talk with a parent, guardian or teacher before you apply to anything here.',
  'connect.cloud.quests.before.talk_18_plus': 'If anything here seems wrong, talk it over with someone you trust before you apply.',
  'connect.cloud.quests.list_heading': 'All posted quests',
  'connect.cloud.quests.loading': 'Loading posted quests…',
  'connect.cloud.quests.empty': 'No quests are posted right now.',
  'connect.cloud.quests.count': 'Showing {shown} of {total} quests.',
  'connect.cloud.quests.show_more': 'Show more quests',
  'connect.cloud.quests.not_verified': 'Not officially verified by Opportunity Compass.',
  'connect.cloud.quests.publisher_verified':
    "This publisher is marked verified: a reviewer checked its organization's identity, nothing more.",
  'connect.cloud.quests.field.posted_by': 'Posted by',
  'connect.cloud.quests.field.goal': 'What you would do',
  'connect.cloud.quests.field.eligibility': 'Who can apply',
  'connect.cloud.quests.field.category': 'Category',
  'connect.cloud.quests.field.place': 'Format and place',
  'connect.cloud.quests.field.schedule': 'Schedule',
  'connect.cloud.quests.field.dates': 'Dates',
  'connect.cloud.quests.field.hours': 'Time',
  'connect.cloud.quests.field.compensation': 'What you get',
  'connect.cloud.quests.field.pay': 'Pay',
  'connect.cloud.quests.field.cost': 'Cost',
  'connect.cloud.quests.field.deadline': 'Apply by',
  'connect.cloud.quests.field.posted_on': 'Posted on',
  'connect.cloud.quests.dates.range': '{start} to {end}',
  'connect.cloud.quests.dates.from': 'From {start}',
  'connect.cloud.quests.dates.until': 'Until {end}',
  'connect.cloud.quests.dates.none': 'Not given',
  'connect.cloud.quests.hours': 'About {hours} hours a week',
  'connect.cloud.quests.pay': '{amount} US dollars',
  'connect.cloud.quests.cost':
    'The publisher stated that there is no fee and no payment in advance. If anyone asks you to pay, do not pay, and report it.',
  'connect.cloud.quests.official_link': 'Official link (opens in a new tab)',
  'connect.cloud.quests.link_address': 'Link address: {url}',
  'connect.cloud.quests.link_unsafe': 'The link is not shown because its address looks unsafe.',
  'connect.cloud.quests.report_quest': 'Report this quest',
  'connect.cloud.quests.report_publisher': 'Report this publisher',
  'connect.cloud.quests.own_quest': 'You posted this quest, so you cannot report it.',

  // ── 举报表单（两个页面共用）──
  'connect.cloud.quests.report.about': 'Reports go to the reviewers of this site. The publisher cannot see your report.',
  'connect.cloud.quests.report.reason_legend': 'What is wrong? (required)',
  'connect.cloud.quests.report.reason.asks_for_payment': 'Asks for money, a fee or a payment in advance',
  'connect.cloud.quests.report.reason.asks_for_contact': 'Asks for contact details or to talk somewhere else',
  'connect.cloud.quests.report.reason.misleading': 'Misleading or false',
  'connect.cloud.quests.report.reason.inappropriate': 'Inappropriate or unsafe',
  'connect.cloud.quests.report.reason.impersonation': 'Pretends to be someone else',
  'connect.cloud.quests.report.reason.spam': 'Spam',
  'connect.cloud.quests.report.reason.other': 'Something else',
  'connect.cloud.quests.report.details_label': 'More details (optional)',
  'connect.cloud.quests.report.details_hint':
    'Up to {max} characters. The reviewers of this site read this. Do not write your name or your contact details.',
  'connect.cloud.quests.report.limit': 'You can send up to {max} reports a day. You have sent {count} today.',
  'connect.cloud.quests.report.limit_unknown': 'You can send up to {max} reports a day.',
  'connect.cloud.quests.report.send': 'Send report',
  'connect.cloud.quests.report.cancel': 'Cancel',
  'connect.cloud.quests.report.choose_reason': 'Choose what is wrong first.',
  'connect.cloud.quests.report.details_too_long': 'The details are too long. Keep them to {max} characters.',
  'connect.cloud.quests.report.sent':
    'Report sent to the reviewers of this site. It is listed under Your reports as Open until a reviewer has looked at it.',

  // ── 你的举报（两个页面共用）──
  'connect.cloud.quests.reports.heading': 'Your reports',
  'connect.cloud.quests.reports.intro':
    'Open means a reviewer has not finished looking at the report. Closed means a reviewer has looked at it. The decision and the reason are not shown here.',
  'connect.cloud.quests.reports.loading': 'Loading your reports…',
  'connect.cloud.quests.reports.empty': 'You have not sent any reports.',
  'connect.cloud.quests.reports.kind.publisher': 'About a publisher',
  'connect.cloud.quests.reports.kind.quest': 'About a quest',
  'connect.cloud.quests.reports.kind.invitation': 'About an invitation',
  'connect.cloud.quests.reports.kind.talent_card': 'About a talent card',
  'connect.cloud.quests.reports.field.reason': 'Reason',
  'connect.cloud.quests.reports.field.sent': 'Sent on',
  'connect.cloud.quests.reports.field.status': 'Status',
  'connect.cloud.quests.reports.status.open': 'Open',
  'connect.cloud.quests.reports.status.closed': 'Closed',
  'connect.cloud.quests.reports.count': 'Showing {shown} of {total} reports.',
  'connect.cloud.quests.reports.show_more': 'Show more reports',

  // ── /connect/cloud/sharing ──
  'connect.cloud.sharing.meta_title': 'What you share · Opportunity Compass',
  'connect.cloud.sharing.meta_description':
    'Choose what publishers can see about your skills and interests, answer invitations, and see your blocks and reports.',
  'connect.cloud.sharing.heading': 'What you share',
  'connect.cloud.sharing.intro':
    'Choose what publishers can see about your skills and interests. Publishers whose organization identity a reviewer checked can see a shared card, unless you blocked them. The reviewers of this site can also see shared cards. A card never shows your name, school or contact details.',
  'connect.cloud.sharing.cancel': 'Cancel',

  'connect.cloud.sharing.now.heading': 'What publishers see now',
  'connect.cloud.sharing.now.loading': 'Loading what you share now…',
  'connect.cloud.sharing.now.none': 'You have not shared anything yet, so publishers see nothing.',
  'connect.cloud.sharing.now.off': 'Sharing is off, so publishers see no card.',
  'connect.cloud.sharing.now.locked':
    'A reviewer turned sharing off for your account, so publishers see no card. The reason is not shown here. Saving can only keep sharing off.',
  'connect.cloud.sharing.now.on': 'Sharing is on. Publishers can see this card:',
  'connect.cloud.sharing.now.on_empty': 'Sharing is on, but nothing is chosen, so publishers see no card.',
  'connect.cloud.sharing.now.stored': 'Your earlier choices are still stored, but they are not shared. Delete what I shared clears them.',
  'connect.cloud.sharing.stop.button': 'Stop sharing',
  'connect.cloud.sharing.stop.explain':
    'Your card disappears for publishers at once. Invitations you have not answered are declined. Invitations you accepted stay as they are. Your choices stay stored, so you can turn sharing on again later.',
  'connect.cloud.sharing.stop.done':
    'Sharing is off. Your card is gone for publishers, and invitations you had not answered were declined.',
  'connect.cloud.sharing.delete.button': 'Delete what I shared',
  'connect.cloud.sharing.delete.explain':
    'Clears everything stored for your card and turns sharing off. Unlike Stop sharing, your choices are not kept, and invitations you accepted are declined too. Your blocks and reports stay.',
  'connect.cloud.sharing.delete.question': 'Delete everything stored for your card? This cannot be undone.',
  'connect.cloud.sharing.delete.yes': 'Yes, delete it',
  'connect.cloud.sharing.delete.done':
    'Deleted. Nothing you shared is stored any more, and sharing is off. Invitations you had not answered or had accepted were declined.',

  'connect.cloud.sharing.form.heading': 'Choose what to share',
  'connect.cloud.sharing.form.how':
    'Your choices start from the profile on this device, and every item starts switched off. Nothing leaves this device until you press Save.',
  'connect.cloud.sharing.form.how_stored':
    'Your choices start from what you shared before: items that are still in the profile on this device start ticked. Nothing changes until you press Save.',
  'connect.cloud.sharing.form.loading': 'Loading your profile and the words Connect accepts…',
  'connect.cloud.sharing.form.no_profile': 'There is no profile on this device, so there is nothing to choose from yet.',
  'connect.cloud.sharing.form.locked':
    'A reviewer turned sharing off for your account. The reason is not shown here. You can still save your choices, but sharing stays off.',
  'connect.cloud.sharing.form.sharing_on': 'Share my card with publishers',
  'connect.cloud.sharing.form.sharing_on_hint': 'When this is off, publishers see nothing, even if items below are ticked.',
  'connect.cloud.sharing.form.not_shareable':
    'Cannot be shared yet, because these words are not on the list of words Connect accepts: {tags}',
  'connect.cloud.sharing.form.vocab_bundled':
    'The list of words Connect accepts could not be loaded, so the list built into this page is used.',
  'connect.cloud.sharing.form.note_contact':
    'This note looks like it contains contact details, such as an email address, a web address or a phone number, so it will not be saved or shared. Remove them to include the note.',
  'connect.cloud.sharing.form.note_too_long': 'This note is longer than {max} characters, so it will not be saved or shared.',
  'connect.cloud.sharing.form.evidence_stored':
    'You shared evidence before. It cannot be matched to the evidence on this device, so none is ticked here. When you save, the evidence you share is replaced by what is ticked here.',
  'connect.cloud.sharing.form.note_minor': 'Accounts for ages 13 to 17 cannot share a collaboration note.',
  'connect.cloud.sharing.form.tick_hint':
    'Needed for each save that keeps sharing on. It is not stored, and it is cleared after every save.',
  'connect.cloud.sharing.form.stored_heading': 'What will be stored when you save',
  'connect.cloud.sharing.form.stored_on': 'Sharing: on.',
  'connect.cloud.sharing.form.stored_off': 'Sharing: off.',
  'connect.cloud.sharing.form.card_heading': 'What publishers would see',
  'connect.cloud.sharing.form.card_off': 'Nothing, because sharing is off.',
  'connect.cloud.sharing.form.card_locked': 'Nothing, because a reviewer turned sharing off.',
  'connect.cloud.sharing.form.card_empty': 'Nothing, because no item is chosen.',
  'connect.cloud.sharing.form.none_chosen': 'None chosen.',
  'connect.cloud.sharing.form.save': 'Save',
  'connect.cloud.sharing.form.save_hint': 'Saving replaces everything stored for your card with what is shown above.',
  'connect.cloud.sharing.form.nothing_chosen': 'Choose at least one thing to share, or stop sharing.',
  'connect.cloud.sharing.form.saved_on': 'Saved. Your card is shared exactly as in the preview.',
  'connect.cloud.sharing.form.saved_off': 'Saved. Sharing is off, so publishers see no card.',
  'connect.cloud.sharing.form.saved_stopped':
    'Saved. Sharing is off, so publishers see no card. Invitations you had not answered were declined.',
  'connect.cloud.sharing.form.stopped_not_saved':
    'Sharing was stopped, and invitations you had not answered were declined, but your other changes were not saved.',
  'connect.cloud.sharing.form.stopped_save_unclear':
    'Sharing was stopped, and invitations you had not answered were declined, but it is not clear whether your other changes were saved. Check what is stored now before you save again.',
  'connect.cloud.sharing.form.profile_changed':
    'The profile on this device changed, so nothing was saved. Check the preview, then save again.',
  'connect.cloud.sharing.form.changed_elsewhere':
    'Your sharing was changed somewhere else, for example in another tab, so nothing was saved. The form now shows what is stored. Check it, then save again.',

  'connect.cloud.sharing.inbox.intro':
    "Publishers can invite you to one of their posted quests. Invitations carry no contact details. To apply, use the quest's official link.",
  'connect.cloud.sharing.inbox.loading': 'Loading your invitations…',
  'connect.cloud.sharing.inbox.unlisted_heading': 'Invitation sent on {date}',
  'connect.cloud.sharing.inbox.field.from': 'From',
  'connect.cloud.sharing.inbox.field.sent': 'Sent on',
  'connect.cloud.sharing.inbox.gone': 'This opportunity is no longer available.',
  'connect.cloud.sharing.inbox.minor_accept':
    'Accounts for ages 13 to 17 cannot accept invitations here. If you are interested, apply through the official link, and look at this invitation together with a parent, guardian or teacher.',
  'connect.cloud.sharing.inbox.accepted': "Accepted. Continue through the opportunity's official link.",
  'connect.cloud.sharing.inbox.block': 'Block this publisher',
  'connect.cloud.sharing.inbox.block_hint':
    'Blocking stops this publisher from seeing your card or inviting you, and marks its invitations to you as blocked. The publisher can see that its invitations to you were blocked. Blocking does not report the publisher: use Report for that.',
  'connect.cloud.sharing.inbox.declined': 'Declined.',
  'connect.cloud.sharing.inbox.blocked':
    'Blocked. This publisher can no longer see your card or invite you. If something worried you, report it and talk with someone you trust.',
  'connect.cloud.sharing.inbox.report_invitation': 'Report this invitation',
  'connect.cloud.sharing.inbox.count': 'Showing {shown} of {total} invitations.',
  'connect.cloud.sharing.inbox.show_more': 'Show more invitations',

  'connect.cloud.sharing.blocks.heading': 'Publishers you blocked',
  'connect.cloud.sharing.steps.invitations': 'Invitations',
  'connect.cloud.sharing.steps.invitations_waiting': 'Invitations ({count} waiting)',
  'connect.cloud.sharing.blocks.intro':
    'Unblocking lets the publisher see your card again while you share it, and invite you again. Invitations you blocked are not reopened: they are listed as declined. Unblocking does not withdraw a report you sent.',
  'connect.cloud.sharing.blocks.loading': 'Loading the publishers you blocked…',
  'connect.cloud.sharing.blocks.empty': 'You have not blocked any publisher.',
  'connect.cloud.sharing.blocks.unnamed': 'A publisher you blocked',
  'connect.cloud.sharing.blocks.blocked_on': 'Blocked on {date}',
  'connect.cloud.sharing.blocks.question': 'Unblock this publisher? It can see your card again while you share it, and invite you again.',
  'connect.cloud.sharing.blocks.yes': 'Yes, unblock',
  'connect.cloud.sharing.blocks.done': 'Unblocked. Earlier invitations from this publisher stay closed.',
} as const;

const NO_VALUES = { sample: {} } as const satisfies CloudMessageMeta;
const FIELD = 'Short label in front of one detail of a posted quest (a list of label and value).';
const REASON = 'One reason in the report form (a radio button), also shown in the list of the reporter\'s own reports.';
const DATE = 'date is a date written as YYYY-MM-DD.';

export const CLOUD_STUDENT_META: Record<keyof typeof CLOUD_STUDENT_MESSAGES, CloudMessageMeta> = {
  'connect.cloud.quests.meta_title': { sample: {}, note: 'Browser tab title. Keep "Opportunity Compass" as is.' },
  'connect.cloud.quests.meta_description': { sample: {}, note: 'Page description for search results.' },
  'connect.cloud.quests.heading': { sample: {}, note: 'Page heading. A quest is an opportunity that a publisher posted.' },
  'connect.cloud.quests.intro': NO_VALUES,
  'connect.cloud.quests.before.heading': NO_VALUES,
  'connect.cloud.quests.before.user_posted': { sample: {}, note: 'Must say clearly that Opportunity Compass did not verify the quests.' },
  'connect.cloud.quests.before.check_link': NO_VALUES,
  'connect.cloud.quests.before.never_pay': NO_VALUES,
  'connect.cloud.quests.before.talk_13_17': { sample: {}, note: 'Shown to students aged 13 to 17.' },
  'connect.cloud.quests.before.talk_18_plus': { sample: {}, note: 'Shown to accounts aged 18 or over.' },
  'connect.cloud.quests.list_heading': NO_VALUES,
  'connect.cloud.quests.loading': NO_VALUES,
  'connect.cloud.quests.empty': NO_VALUES,
  'connect.cloud.quests.count': { sample: { shown: 20, total: 45 }, note: 'Under the list, before the "Show more quests" button.' },
  'connect.cloud.quests.show_more': { sample: {}, note: 'Button that shows 20 more quests.' },
  'connect.cloud.quests.not_verified': { sample: {}, note: 'Shown on every quest, next to the label "User-posted".' },
  'connect.cloud.quests.publisher_verified': {
    sample: {},
    note: 'Verified only means the organization identity was checked. Do not translate it as approved, certified or endorsed.',
  },
  'connect.cloud.quests.field.posted_by': { sample: {}, note: `${FIELD} The value is the publisher's name and kind.` },
  'connect.cloud.quests.field.goal': { sample: {}, note: FIELD },
  'connect.cloud.quests.field.eligibility': { sample: {}, note: FIELD },
  'connect.cloud.quests.field.category': { sample: {}, note: FIELD },
  'connect.cloud.quests.field.place': { sample: {}, note: `${FIELD} The value is online, in person or hybrid, and the place.` },
  'connect.cloud.quests.field.schedule': { sample: {}, note: FIELD },
  'connect.cloud.quests.field.dates': { sample: {}, note: FIELD },
  'connect.cloud.quests.field.hours': { sample: {}, note: `${FIELD} The value is the hours per week.` },
  'connect.cloud.quests.field.compensation': { sample: {}, note: FIELD },
  'connect.cloud.quests.field.pay': { sample: {}, note: FIELD },
  'connect.cloud.quests.field.cost': { sample: {}, note: FIELD },
  'connect.cloud.quests.field.deadline': { sample: {}, note: `${FIELD} The value is the application deadline.` },
  'connect.cloud.quests.field.posted_on': { sample: {}, note: FIELD },
  'connect.cloud.quests.dates.range': { sample: { start: '2027-01-10', end: '2027-03-01' }, note: 'start and end are dates written as YYYY-MM-DD.' },
  'connect.cloud.quests.dates.from': { sample: { start: '2027-01-10' }, note: 'start is a date written as YYYY-MM-DD.' },
  'connect.cloud.quests.dates.until': { sample: { end: '2027-03-01' }, note: 'end is a date written as YYYY-MM-DD.' },
  'connect.cloud.quests.dates.none': { sample: {}, note: 'The quest has no start or end date.' },
  'connect.cloud.quests.hours': { sample: { hours: 4 }, note: 'hours is a number, possibly with a decimal point.' },
  'connect.cloud.quests.pay': { sample: { amount: 500 }, note: 'amount is a number of US dollars.' },
  'connect.cloud.quests.cost': NO_VALUES,
  'connect.cloud.quests.official_link': { sample: {}, note: 'Link to the official page of the opportunity; it opens in a new tab.' },
  'connect.cloud.quests.link_address': { sample: { url: 'https://example.org/apply' }, note: 'url is the web address of the official link, shown as is.' },
  'connect.cloud.quests.link_unsafe': {
    sample: {},
    note: 'Shown instead of the official link when its address contains spaces, unusual characters or is not https.',
  },
  'connect.cloud.quests.report_quest': { sample: {}, note: 'Button that opens the report form for one quest; also the heading of that form.' },
  'connect.cloud.quests.report_publisher': { sample: {}, note: 'Button that opens the report form for the publisher; also the heading of that form.' },
  'connect.cloud.quests.own_quest': { sample: {}, note: 'Shown instead of the report buttons on a quest the reader posted.' },

  'connect.cloud.quests.report.about': NO_VALUES,
  'connect.cloud.quests.report.reason_legend': NO_VALUES,
  'connect.cloud.quests.report.reason.asks_for_payment': { sample: {}, note: REASON },
  'connect.cloud.quests.report.reason.asks_for_contact': { sample: {}, note: REASON },
  'connect.cloud.quests.report.reason.misleading': { sample: {}, note: REASON },
  'connect.cloud.quests.report.reason.inappropriate': { sample: {}, note: REASON },
  'connect.cloud.quests.report.reason.impersonation': { sample: {}, note: REASON },
  'connect.cloud.quests.report.reason.spam': { sample: {}, note: REASON },
  'connect.cloud.quests.report.reason.other': { sample: {}, note: REASON },
  'connect.cloud.quests.report.details_label': NO_VALUES,
  'connect.cloud.quests.report.details_hint': { sample: { max: 1000 }, note: 'max is a number of characters.' },
  'connect.cloud.quests.report.limit': { sample: { max: 10, count: 2 }, note: 'max and count are numbers of reports.' },
  'connect.cloud.quests.report.limit_unknown': { sample: { max: 10 }, note: 'max is a number of reports.' },
  'connect.cloud.quests.report.send': { sample: {}, note: 'Button.' },
  'connect.cloud.quests.report.cancel': { sample: {}, note: 'Button that closes the report form without sending.' },
  'connect.cloud.quests.report.choose_reason': { sample: {}, note: 'Shown after "Problem:".' },
  'connect.cloud.quests.report.details_too_long': { sample: { max: 1000 }, note: 'Shown after "Problem:". max is a number of characters.' },
  'connect.cloud.quests.report.sent': { sample: {}, note: 'Never promise what the reviewers will decide.' },

  'connect.cloud.quests.reports.heading': NO_VALUES,
  'connect.cloud.quests.reports.intro': NO_VALUES,
  'connect.cloud.quests.reports.loading': NO_VALUES,
  'connect.cloud.quests.reports.empty': NO_VALUES,
  'connect.cloud.quests.reports.kind.publisher': { sample: {}, note: 'What one of your reports is about.' },
  'connect.cloud.quests.reports.kind.quest': { sample: {}, note: 'What one of your reports is about.' },
  'connect.cloud.quests.reports.kind.invitation': { sample: {}, note: 'What one of your reports is about.' },
  'connect.cloud.quests.reports.kind.talent_card': { sample: {}, note: 'What one of your reports is about (a card a student shared).' },
  'connect.cloud.quests.reports.field.reason': { sample: {}, note: 'Label in the list of your own reports.' },
  'connect.cloud.quests.reports.field.sent': { sample: {}, note: 'Label in the list of your own reports.' },
  'connect.cloud.quests.reports.field.status': { sample: {}, note: 'Label in the list of your own reports.' },
  'connect.cloud.quests.reports.status.open': { sample: {}, note: 'Status of a report: a reviewer has not finished with it.' },
  'connect.cloud.quests.reports.status.closed': {
    sample: {},
    note: 'Status of a report: a reviewer has looked at it. It does not say whether the report was upheld.',
  },
  'connect.cloud.quests.reports.count': { sample: { shown: 20, total: 31 }, note: 'Under the list of your reports.' },
  'connect.cloud.quests.reports.show_more': { sample: {}, note: 'Button that shows 20 more reports.' },

  'connect.cloud.sharing.meta_title': { sample: {}, note: 'Browser tab title. Keep "Opportunity Compass" as is.' },
  'connect.cloud.sharing.meta_description': { sample: {}, note: 'Page description for search results.' },
  'connect.cloud.sharing.heading': { sample: {}, note: 'Page heading: what a student shares with publishers.' },
  'connect.cloud.sharing.intro': NO_VALUES,
  'connect.cloud.sharing.cancel': { sample: {}, note: 'Button that closes a confirmation question without doing anything.' },
  'connect.cloud.sharing.now.heading': NO_VALUES,
  'connect.cloud.sharing.now.loading': NO_VALUES,
  'connect.cloud.sharing.now.none': NO_VALUES,
  'connect.cloud.sharing.now.off': NO_VALUES,
  'connect.cloud.sharing.now.locked': { sample: {}, note: 'Never guess why the reviewer turned sharing off.' },
  'connect.cloud.sharing.now.on': { sample: {}, note: 'Followed by the card that publishers see.' },
  'connect.cloud.sharing.now.on_empty': NO_VALUES,
  'connect.cloud.sharing.now.stored': { sample: {}, note: '"Delete what I shared" is the label of a button.' },
  'connect.cloud.sharing.stop.button': { sample: {}, note: 'Button.' },
  'connect.cloud.sharing.stop.explain': { sample: {}, note: 'Next to the "Stop sharing" button.' },
  'connect.cloud.sharing.stop.done': NO_VALUES,
  'connect.cloud.sharing.delete.button': { sample: {}, note: 'Button.' },
  'connect.cloud.sharing.delete.explain': { sample: {}, note: 'Next to the "Delete what I shared" button. "Stop sharing" is the other button.' },
  'connect.cloud.sharing.delete.question': { sample: {}, note: 'Confirmation question on the page.' },
  'connect.cloud.sharing.delete.yes': { sample: {}, note: 'Button that confirms the deletion.' },
  'connect.cloud.sharing.delete.done': NO_VALUES,
  'connect.cloud.sharing.form.heading': NO_VALUES,
  'connect.cloud.sharing.form.how': { sample: {}, note: 'Shown the first time. "Save" is the label of a button.' },
  'connect.cloud.sharing.form.how_stored': {
    sample: {},
    note: 'Shown when the student saved choices before. "Save" is the label of a button.',
  },
  'connect.cloud.sharing.form.loading': NO_VALUES,
  'connect.cloud.sharing.form.no_profile': { sample: {}, note: 'Followed by a link to the page where the profile is made.' },
  'connect.cloud.sharing.form.locked': { sample: {}, note: 'Never guess why the reviewer turned sharing off.' },
  'connect.cloud.sharing.form.sharing_on': { sample: {}, note: 'Checkbox label: the main switch for sharing.' },
  'connect.cloud.sharing.form.sharing_on_hint': NO_VALUES,
  'connect.cloud.sharing.form.not_shareable': {
    sample: { tags: 'origami, kite surfing' },
    note: 'tags is a list of words the student wrote, separated by commas, shown as written.',
  },
  'connect.cloud.sharing.form.vocab_bundled': NO_VALUES,
  'connect.cloud.sharing.form.note_contact': NO_VALUES,
  'connect.cloud.sharing.form.note_too_long': { sample: { max: 1000 }, note: 'max is a number of characters.' },
  'connect.cloud.sharing.form.evidence_stored': {
    sample: {},
    note: 'Under the heading Evidence, when evidence was shared before. Saving replaces it with the ticked items.',
  },
  'connect.cloud.sharing.form.note_minor': NO_VALUES,
  'connect.cloud.sharing.form.tick_hint': { sample: {}, note: 'Under the checkbox "I have talked with a parent, guardian or teacher…".' },
  'connect.cloud.sharing.form.stored_heading': NO_VALUES,
  'connect.cloud.sharing.form.stored_on': { sample: {}, note: 'Part of the preview of what will be stored.' },
  'connect.cloud.sharing.form.stored_off': { sample: {}, note: 'Part of the preview of what will be stored.' },
  'connect.cloud.sharing.form.card_heading': NO_VALUES,
  'connect.cloud.sharing.form.card_off': { sample: {}, note: 'Answer under the heading "What publishers would see".' },
  'connect.cloud.sharing.form.card_locked': { sample: {}, note: 'Answer under the heading "What publishers would see".' },
  'connect.cloud.sharing.form.card_empty': { sample: {}, note: 'Answer under the heading "What publishers would see".' },
  'connect.cloud.sharing.form.none_chosen': { sample: {}, note: 'Shown under Skills, Interests, Evidence or Note when nothing is chosen.' },
  'connect.cloud.sharing.form.save': { sample: {}, note: 'Button.' },
  'connect.cloud.sharing.form.save_hint': NO_VALUES,
  'connect.cloud.sharing.form.nothing_chosen': {
    sample: {},
    note: 'Shown after "Problem:" when Save is pressed with sharing on and nothing ticked. "Stop sharing" is the label of a button.',
  },
  'connect.cloud.sharing.form.saved_on': NO_VALUES,
  'connect.cloud.sharing.form.saved_off': NO_VALUES,
  'connect.cloud.sharing.form.saved_stopped': NO_VALUES,
  'connect.cloud.sharing.form.stopped_not_saved': {
    sample: {},
    note: 'Shown after "Problem:": sharing was stopped first, then saving the rest was refused.',
  },
  'connect.cloud.sharing.form.stopped_save_unclear': {
    sample: {},
    note: 'Shown after "Problem:": sharing was stopped first, then the connection failed while saving the rest.',
  },
  'connect.cloud.sharing.form.profile_changed': NO_VALUES,
  'connect.cloud.sharing.form.changed_elsewhere': {
    sample: {},
    note: 'Shown after "Problem:" when Save is pressed but sharing was turned on or off, or locked or unlocked, on another device or tab since the form was shown.',
  },
  'connect.cloud.sharing.inbox.intro': NO_VALUES,
  'connect.cloud.sharing.inbox.loading': NO_VALUES,
  'connect.cloud.sharing.inbox.unlisted_heading': { sample: { date: '2026-12-07' }, note: `Heading of an invitation whose opportunity is gone. ${DATE}` },
  'connect.cloud.sharing.inbox.field.from': { sample: {}, note: 'Label: the publisher who sent the invitation.' },
  'connect.cloud.sharing.inbox.field.sent': { sample: {}, note: 'Label: the date the invitation was sent.' },
  'connect.cloud.sharing.inbox.gone': { sample: {}, note: 'Must not say why (removed, withdrawn, suspended or past its deadline).' },
  'connect.cloud.sharing.inbox.minor_accept': { sample: {}, note: 'Shown to students aged 13 to 17 instead of an Accept button.' },
  'connect.cloud.sharing.inbox.accepted': { sample: {}, note: 'No contact details are exchanged; both sides continue through the official link.' },
  'connect.cloud.sharing.inbox.block': { sample: {}, note: 'Button on an invitation.' },
  'connect.cloud.sharing.inbox.block_hint': {
    sample: {},
    note: '"Report" is the label of a button. The publisher sees the status "blocked" on its invitations.',
  },
  'connect.cloud.sharing.inbox.declined': { sample: {}, note: 'Result after pressing Decline.' },
  'connect.cloud.sharing.inbox.blocked': { sample: {}, note: 'Result after pressing "Block this publisher".' },
  'connect.cloud.sharing.inbox.report_invitation': { sample: {}, note: 'Button that opens the report form for one invitation; also the heading of that form.' },
  'connect.cloud.sharing.inbox.count': { sample: { shown: 20, total: 24 }, note: 'Under the list of invitations.' },
  'connect.cloud.sharing.inbox.show_more': { sample: {}, note: 'Button that shows 20 more invitations.' },
  'connect.cloud.sharing.blocks.heading': NO_VALUES,
  'connect.cloud.sharing.steps.invitations': { sample: {}, note: 'Name of the part of the page with the invitations and blocked publishers (step bar).' },
  'connect.cloud.sharing.steps.invitations_waiting': {
    sample: { count: 2 },
    note: 'Same, when some invitations wait for an answer; {count} is how many (1 or more).',
  },
  'connect.cloud.sharing.blocks.intro': NO_VALUES,
  'connect.cloud.sharing.blocks.loading': NO_VALUES,
  'connect.cloud.sharing.blocks.empty': NO_VALUES,
  'connect.cloud.sharing.blocks.unnamed': { sample: {}, note: "Shown instead of a publisher's name when the name cannot be shown." },
  'connect.cloud.sharing.blocks.blocked_on': { sample: { date: '2026-12-07' }, note: DATE },
  'connect.cloud.sharing.blocks.question': { sample: {}, note: 'Confirmation question on the page.' },
  'connect.cloud.sharing.blocks.yes': { sample: {}, note: 'Button that confirms unblocking.' },
  'connect.cloud.sharing.blocks.done': NO_VALUES,
};
