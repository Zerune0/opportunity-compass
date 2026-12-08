/**
 * /connect/cloud/talent 的英文源文字（包 P1）。
 * 键用 connect.cloud.talent.*；写法与 ./common.en.ts 开头的规则相同（只有 `{name}` 占位符，用户打的字作为参数）。
 * CLOUD_TALENT_META 给每个键示例参数（每个占位符一个）和需要时给译者的说明；../messages.test.ts 检查两边一一对应。
 *
 * 用词：发布者一侧从不评论学生的年龄（决定 6）：卡片上没有「成年」之类的标签，接受的邀请只说「已接受，通过机会的
 * 官方链接继续」。发出的邀请的状态不猜原因：几种原因分不开时说「已拒绝或不再可用」（接口说明 4(d)）。
 * 自己的举报只说「未处理 / 已处理」（决定 5）。证据种类、证据状态、技能等级复用词典里已有的标签。
 */
import type { CloudMessageMeta } from './common.en';

export const CLOUD_TALENT_MESSAGES = {
  // ── 页面 ──
  'connect.cloud.talent.meta_title': 'Talent cards · Connect · Opportunity Compass',
  'connect.cloud.talent.meta_description': 'See what students chose to share, and invite them to one of your posted quests.',
  'connect.cloud.talent.heading': 'Talent cards',
  'connect.cloud.talent.intro':
    "Each card shows only what a student chose to share: no name, no school and no contact details. You can invite a card to one of your posted quests. Anyone who wants to take part applies through the quest's official link.",
  'connect.cloud.talent.cancel': 'Cancel',
  'connect.cloud.talent.show_more': 'Show more',
  'connect.cloud.talent.capped': 'This list is very long, so only part of it is shown here.',

  // ── 卡片 ──
  'connect.cloud.talent.cards.heading': 'Cards you can see',
  'connect.cloud.talent.cards.loading': 'Loading talent cards…',
  'connect.cloud.talent.cards.empty': 'There are no talent cards to show right now.',
  'connect.cloud.talent.cards.empty_filter': 'No card has the tag you chose.',
  'connect.cloud.talent.filter.label': 'Show only cards with this tag',
  'connect.cloud.talent.filter.all': 'All tags',
  'connect.cloud.talent.filter.count': 'Showing {shown} of {total} cards.',
  'connect.cloud.talent.card.heading': 'Anonymous card {code}',
  'connect.cloud.talent.card.updated': 'Updated {date}',
  'connect.cloud.talent.card.skills': 'Skills',
  'connect.cloud.talent.card.interests': 'Interests',
  'connect.cloud.talent.card.evidence': 'Evidence',
  'connect.cloud.talent.card.note': 'Note from the student',
  'connect.cloud.talent.card.pending':
    'You have an invitation to this card that is waiting for an answer. You can send another one after it is answered or withdrawn.',

  // ── 邀请 ──
  'connect.cloud.talent.invite.open': 'Invite to a quest',
  'connect.cloud.talent.invite.quest_label': 'Quest to invite this card to (required)',
  'connect.cloud.talent.invite.choose': 'Choose one of your posted quests…',
  'connect.cloud.talent.invite.already': '{title} (already invited)',
  'connect.cloud.talent.invite.no_quests':
    'You have no posted quest whose deadline has not passed. An invitation must be about one of them.',
  'connect.cloud.talent.invite.quests_link': 'Go to your quests',
  'connect.cloud.talent.invite.what_student_sees':
    'The student sees your publisher name and the quest, and can answer or block you. No contact details are exchanged.',
  'connect.cloud.talent.invite.send': 'Send invitation',
  'connect.cloud.talent.invite.left': 'Invitations left today: {left} of {limit}. The day is counted in UTC.',
  'connect.cloud.talent.invite.sent': 'Invitation sent. It is listed under Invitations you sent.',
  'connect.cloud.talent.invite.choose_first': 'Choose a quest first.',

  // ── 举报卡片 ──
  'connect.cloud.talent.report.open': 'Report this card',
  'connect.cloud.talent.report.about': 'Your report goes to the reviewers of this site.',
  'connect.cloud.talent.report.reason_label': 'Reason (required)',
  'connect.cloud.talent.report.choose': 'Choose a reason…',
  'connect.cloud.talent.reason.asks_for_payment': 'It asks for payment',
  'connect.cloud.talent.reason.asks_for_contact': 'It asks for or gives contact details',
  'connect.cloud.talent.reason.misleading': 'It is misleading',
  'connect.cloud.talent.reason.inappropriate': 'It is inappropriate',
  'connect.cloud.talent.reason.impersonation': 'It pretends to be someone else',
  'connect.cloud.talent.reason.spam': 'It is spam',
  'connect.cloud.talent.reason.other': 'Something else',
  'connect.cloud.talent.report.details_label': 'Details (optional)',
  'connect.cloud.talent.report.details_hint': 'Up to 1000 characters. Do not include contact details.',
  'connect.cloud.talent.report.send': 'Send report',
  'connect.cloud.talent.report.sent':
    'Report sent to the reviewers of this site. You can see whether it is open or closed under Your reports about talent cards.',
  'connect.cloud.talent.report.reason_required': 'Choose a reason.',
  'connect.cloud.talent.report.details_too_long': 'Keep the details to {max} characters or fewer.',
  'connect.cloud.talent.report.check_fields': 'Not sent. Check the reason and the details.',
  'connect.cloud.talent.report.left': 'Reports left today: {left} of {limit}. The day is counted in UTC.',

  // ── 发出的邀请 ──
  'connect.cloud.talent.sent.heading': 'Invitations you sent',
  'connect.cloud.talent.sent.loading': 'Loading the invitations you sent…',
  'connect.cloud.talent.sent.empty': 'You have not sent any invitations.',
  'connect.cloud.talent.sent.card': 'To anonymous card {code}',
  'connect.cloud.talent.sent.quest': 'Quest: {title}',
  'connect.cloud.talent.sent.quest_unknown': 'Quest title not available.',
  'connect.cloud.talent.sent.sent_on': 'Sent {date}',
  'connect.cloud.talent.sent.changed_on': 'Status changed {date}',
  'connect.cloud.talent.sent.status.pending': 'Waiting for an answer.',
  'connect.cloud.talent.sent.status.accepted': "Accepted. Continue through the opportunity's official link.",
  'connect.cloud.talent.sent.status.declined': 'Declined or no longer available.',
  'connect.cloud.talent.sent.status.blocked': 'Blocked. The student blocked you, so you cannot invite this card again.',
  'connect.cloud.talent.sent.status.withdrawn':
    'Withdrawn: by you, or because the quest or your profile stopped being listed before an answer.',
  'connect.cloud.talent.sent.withdraw': 'Withdraw invitation',
  'connect.cloud.talent.sent.withdraw_question':
    'Withdraw this invitation? The student no longer sees it, and you cannot invite this card to the same quest again.',
  'connect.cloud.talent.sent.withdrawn': 'The invitation was withdrawn.',

  // ── 自己的举报 ──
  'connect.cloud.talent.reports.heading': 'Your reports about talent cards',
  'connect.cloud.talent.reports.intro':
    'You can see only whether each report is open or closed. What the reviewer decided and why is not shown here.',
  'connect.cloud.talent.reports.loading': 'Loading your reports…',
  'connect.cloud.talent.reports.empty': 'You have not reported any talent cards.',
  'connect.cloud.talent.reports.open': 'Open',
  'connect.cloud.talent.reports.closed': 'Closed',
} as const;

type Key = keyof typeof CLOUD_TALENT_MESSAGES;

const NO_VALUES = { sample: {} } as const satisfies CloudMessageMeta;
const BUTTON = { sample: {}, note: 'Button.' } as const satisfies CloudMessageMeta;
const REASON = { sample: {}, note: 'One reason in the list of reasons for reporting a talent card.' } as const satisfies CloudMessageMeta;
const SENT_STATUS = {
  sample: {},
  note: 'State of an invitation the publisher sent. Never guess a cause and never say anything about the age of the student.',
} as const satisfies CloudMessageMeta;
const LEFT = {
  sample: { left: 7, limit: 10 },
  note: 'left and limit are numbers of actions still possible today.',
} as const satisfies CloudMessageMeta;

export const CLOUD_TALENT_META: Record<Key, CloudMessageMeta> = {
  'connect.cloud.talent.meta_title': { sample: {}, note: 'Browser tab title. Keep "Connect" and "Opportunity Compass" as they are.' },
  'connect.cloud.talent.meta_description': { sample: {}, note: 'Page description for search results.' },
  'connect.cloud.talent.heading': { sample: {}, note: 'Page heading. A talent card is what a student chose to share about their skills.' },
  'connect.cloud.talent.intro': NO_VALUES,
  'connect.cloud.talent.cancel': BUTTON,
  'connect.cloud.talent.show_more': { sample: {}, note: 'Button under a list that shows 20 more items.' },
  'connect.cloud.talent.capped': { sample: {}, note: 'Shown above a list that has more entries than the page reads at once.' },

  'connect.cloud.talent.cards.heading': NO_VALUES,
  'connect.cloud.talent.cards.loading': NO_VALUES,
  'connect.cloud.talent.cards.empty': NO_VALUES,
  'connect.cloud.talent.cards.empty_filter': NO_VALUES,
  'connect.cloud.talent.filter.label': { sample: {}, note: 'Label of a list of tags such as python or robotics.' },
  'connect.cloud.talent.filter.all': { sample: {}, note: 'First choice in the list of tags: no filter.' },
  'connect.cloud.talent.filter.count': { sample: { shown: 20, total: 45 }, note: 'shown and total are numbers of cards.' },
  'connect.cloud.talent.card.heading': {
    sample: { code: '3f2a9c1b' },
    note: 'code is a short random code that tells cards apart; it is not a name.',
  },
  'connect.cloud.talent.card.updated': { sample: { date: '2026-12-01' }, note: 'date is written YYYY-MM-DD.' },
  'connect.cloud.talent.card.skills': NO_VALUES,
  'connect.cloud.talent.card.interests': NO_VALUES,
  'connect.cloud.talent.card.evidence': { sample: {}, note: 'Things the student did that show a skill, such as a project or a course.' },
  'connect.cloud.talent.card.note': { sample: {}, note: 'A short note the student wrote, shown exactly as written.' },
  'connect.cloud.talent.card.pending': NO_VALUES,

  'connect.cloud.talent.invite.open': BUTTON,
  'connect.cloud.talent.invite.quest_label': { sample: {}, note: 'Label of a list of the publisher’s own posted quests.' },
  'connect.cloud.talent.invite.choose': { sample: {}, note: 'First, empty choice in a list.' },
  'connect.cloud.talent.invite.already': {
    sample: { title: 'Build an air-quality sensor' },
    note: 'title is the quest title the publisher typed; this choice cannot be picked.',
  },
  'connect.cloud.talent.invite.no_quests': NO_VALUES,
  'connect.cloud.talent.invite.quests_link': { sample: {}, note: 'Link to the publisher page.' },
  'connect.cloud.talent.invite.what_student_sees': NO_VALUES,
  'connect.cloud.talent.invite.send': BUTTON,
  'connect.cloud.talent.invite.left': LEFT,
  'connect.cloud.talent.invite.sent': { sample: {}, note: '"Invitations you sent" is the heading of a list further down the page.' },
  'connect.cloud.talent.invite.choose_first': NO_VALUES,

  'connect.cloud.talent.report.open': BUTTON,
  'connect.cloud.talent.report.about': NO_VALUES,
  'connect.cloud.talent.report.reason_label': { sample: {}, note: 'Form field label.' },
  'connect.cloud.talent.report.choose': { sample: {}, note: 'First, empty choice in a list.' },
  'connect.cloud.talent.reason.asks_for_payment': REASON,
  'connect.cloud.talent.reason.asks_for_contact': REASON,
  'connect.cloud.talent.reason.misleading': REASON,
  'connect.cloud.talent.reason.inappropriate': REASON,
  'connect.cloud.talent.reason.impersonation': REASON,
  'connect.cloud.talent.reason.spam': REASON,
  'connect.cloud.talent.reason.other': REASON,
  'connect.cloud.talent.report.details_label': { sample: {}, note: 'Form field label.' },
  'connect.cloud.talent.report.details_hint': NO_VALUES,
  'connect.cloud.talent.report.send': BUTTON,
  'connect.cloud.talent.report.sent': { sample: {}, note: '"Your reports about talent cards" is the heading of a list further down the page.' },
  'connect.cloud.talent.report.reason_required': { sample: {}, note: 'Shown under the reason field.' },
  'connect.cloud.talent.report.details_too_long': { sample: { max: 1000 }, note: 'max is a number of characters.' },
  'connect.cloud.talent.report.check_fields': NO_VALUES,
  'connect.cloud.talent.report.left': LEFT,

  'connect.cloud.talent.sent.heading': NO_VALUES,
  'connect.cloud.talent.sent.loading': NO_VALUES,
  'connect.cloud.talent.sent.empty': NO_VALUES,
  'connect.cloud.talent.sent.card': { sample: { code: '3f2a9c1b' }, note: 'code is a short random code that tells cards apart; it is not a name.' },
  'connect.cloud.talent.sent.quest': { sample: { title: 'Build an air-quality sensor' }, note: 'title is the quest title the publisher typed.' },
  'connect.cloud.talent.sent.quest_unknown': NO_VALUES,
  'connect.cloud.talent.sent.sent_on': { sample: { date: '2026-12-01' }, note: 'date is written YYYY-MM-DD.' },
  'connect.cloud.talent.sent.changed_on': { sample: { date: '2026-12-02' }, note: 'date is written YYYY-MM-DD.' },
  'connect.cloud.talent.sent.status.pending': SENT_STATUS,
  'connect.cloud.talent.sent.status.accepted': SENT_STATUS,
  'connect.cloud.talent.sent.status.declined': {
    sample: {},
    note: 'The student declined, stopped sharing or deleted what they shared, or a reviewer locked the card (a pending invitation is then declined); these cannot be told apart, so do not pick one, and never hint at a lock or a report.',
  },
  'connect.cloud.talent.sent.status.blocked': SENT_STATUS,
  'connect.cloud.talent.sent.status.withdrawn': SENT_STATUS,
  'connect.cloud.talent.sent.withdraw': BUTTON,
  'connect.cloud.talent.sent.withdraw_question': { sample: {}, note: 'Question; answered with two buttons.' },
  'connect.cloud.talent.sent.withdrawn': NO_VALUES,

  'connect.cloud.talent.reports.heading': NO_VALUES,
  'connect.cloud.talent.reports.intro': NO_VALUES,
  'connect.cloud.talent.reports.loading': NO_VALUES,
  'connect.cloud.talent.reports.empty': NO_VALUES,
  'connect.cloud.talent.reports.open': { sample: {}, note: 'State of a report: nobody has handled it yet.' },
  'connect.cloud.talent.reports.closed': { sample: {}, note: 'State of a report: a reviewer handled it. Do not say how.' },
};
