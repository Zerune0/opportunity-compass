/**
 * /connect/cloud/publisher 的英文源文字（包 P1）。
 * 键用 connect.cloud.publisher.*；写法与 ./common.en.ts 开头的规则相同（只有 `{name}` 占位符，用户打的字作为参数）。
 * CLOUD_PUBLISHER_META 给每个键示例参数（每个占位符一个）和需要时给译者的说明；../messages.test.ts 检查两边一一对应。
 *
 * 用词：发布者的「verified」只说「审核人核对过机构身份」。审核人写的说明在这里永远读不到（决定 1）；connect_0004 起
 * 被退回、被移除、被暂停、未核验时显示记下的固定原因（列表里的一句，reason.* / quest_reason.*），不说是谁：
 * upheld_reports 不说次数，account_not_eligible 不说是哪一条。删除被拒绝时只说「提交过审核的任务不能删除」，不暗示有没有人举报。
 * 复用词典里已有的标签（类别、形式、发布者种类、标题 / 日期 / 每周小时 / 报酬等字段名）不在这里重复。
 */
import type { CloudMessageMeta } from './common.en';

export const CLOUD_PUBLISHER_MESSAGES = {
  // ── 页面 ──
  'connect.cloud.publisher.meta_title': 'Publisher · Connect · Opportunity Compass',
  'connect.cloud.publisher.meta_description':
    'Sign up as a publisher, keep your publisher profile up to date, and write quests that a reviewer checks before students can see them.',
  'connect.cloud.publisher.heading': 'Publisher',
  'connect.cloud.publisher.intro':
    'Post opportunities for students on this site. A reviewer checks every quest before students can see it.',
  'connect.cloud.publisher.cancel': 'Cancel',
  'connect.cloud.publisher.show_more': 'Show more',

  // ── 注册 ──
  'connect.cloud.publisher.signup.heading': 'Sign up as a publisher',
  'connect.cloud.publisher.signup.what':
    'A publisher is an organization, a group or a person who posts opportunities for students on this site.',
  'connect.cloud.publisher.signup.unverified':
    "Your publisher profile starts as not verified. Until a reviewer has checked your organization's identity, you can only write and save drafts: you cannot send quests for review or invite students.",
  'connect.cloud.publisher.signup.checks':
    "To check your organization's identity, a reviewer looks at its official website, whether it uses an email address at the organization's own domain, and who the person responsible for it is.",
  'connect.cloud.publisher.signup.verified_means':
    "Being verified only means that a reviewer checked your organization's identity, nothing more. Students are still told that your quests are not officially verified by Opportunity Compass.",
  'connect.cloud.publisher.signup.submit': 'Sign up as a publisher',
  'connect.cloud.publisher.signup.done':
    "You are signed up as a publisher. Your profile is not verified yet: until a reviewer checks your organization's identity, you can write and save drafts.",
  'connect.cloud.publisher.signup.loading_profile': 'Loading your publisher profile…',

  // ── 发布者资料的表单 ──
  'connect.cloud.publisher.field.display_name': 'Publisher name (required)',
  'connect.cloud.publisher.hint.display_name':
    'The name students will see, such as the name of your club, lab or organization. 2 to 80 characters.',
  'connect.cloud.publisher.field.kind': 'Kind of publisher (required)',
  'connect.cloud.publisher.choose_kind': 'Choose a kind…',
  'connect.cloud.publisher.field.organization_url': 'Official website (optional)',
  'connect.cloud.publisher.hint.organization_url':
    "A full link that starts with https://. A reviewer uses it to check your organization's identity.",
  'connect.cloud.publisher.field.description': 'Short description (optional)',
  'connect.cloud.publisher.hint.description': 'What your organization does, in up to 1000 characters.',
  'connect.cloud.publisher.name.display_name': 'Publisher name',
  'connect.cloud.publisher.name.kind': 'Kind of publisher',
  'connect.cloud.publisher.name.organization_url': 'Official website',
  'connect.cloud.publisher.name.description': 'Short description',

  // ── 表单的问题（每项一句）──
  'connect.cloud.publisher.problem.name_required': 'Enter a name.',
  'connect.cloud.publisher.problem.name_too_short': 'Use at least {min} characters.',
  'connect.cloud.publisher.problem.too_long': 'Keep this to {max} characters or fewer.',
  'connect.cloud.publisher.problem.choose': 'Choose one.',
  'connect.cloud.publisher.problem.choose_from_list': 'Choose one from the list.',
  'connect.cloud.publisher.problem.not_https': 'Use a full link that starts with https:// and has no spaces.',
  'connect.cloud.publisher.problem.link_not_exact':
    'Students and reviewers would not see this link, because a browser would change how it is written. Open the page in your browser, copy the address from the address bar and paste it here exactly as it is copied.',
  'connect.cloud.publisher.problem.not_accepted': 'This is not accepted. Check what you entered.',
  'connect.cloud.publisher.problem.required': 'Fill this in.',
  'connect.cloud.publisher.problem.location_required': 'Say where it takes place, or choose online as the format.',
  'connect.cloud.publisher.problem.bad_date': 'Enter a real date.',
  'connect.cloud.publisher.problem.deadline_passed': 'The deadline cannot be in the past.',
  'connect.cloud.publisher.problem.hours_range': 'Enter a number above 0 and at most {max}.',
  'connect.cloud.publisher.problem.pay_range': 'Enter a number from 0 to {max}.',
  'connect.cloud.publisher.problem.confirm_no_fee': 'Tick this to confirm. A quest that charges a fee cannot be posted.',
  'connect.cloud.publisher.problem.confirm_no_upfront':
    'Tick this to confirm. A quest that asks students to pay up front cannot be posted.',
  'connect.cloud.publisher.problem.end_before_start': 'The end date cannot be before the start date.',
  'connect.cloud.publisher.form.not_saved': 'Nothing was saved. Check these fields:',
  'connect.cloud.publisher.form.saved_not_sent': 'The draft was saved, but it was not sent for review. Check these fields:',
  'connect.cloud.publisher.form.not_sent': 'Not sent for review. Check these fields:',

  // ── 自己的资料 ──
  'connect.cloud.publisher.profile.heading': 'Your publisher profile',
  'connect.cloud.publisher.profile.status': 'Status',
  'connect.cloud.publisher.profile.status_suspended': 'Suspended. You cannot change your profile, submit quests or invite students.',
  'connect.cloud.publisher.profile.not_given': 'Not given',
  'connect.cloud.publisher.profile.edit': 'Edit profile',
  'connect.cloud.publisher.profile.edit_heading': 'Edit your profile',
  'connect.cloud.publisher.profile.verified_edit_note':
    "Your profile is verified, which means a reviewer checked your organization's identity. Changing any of these fields sends it back to not verified until a reviewer checks it again.",
  'connect.cloud.publisher.profile.save': 'Save profile',
  'connect.cloud.publisher.profile.saved': 'Your profile was saved.',
  'connect.cloud.publisher.profile.saved_reset':
    "Your profile was saved and is not verified any more. Until a reviewer checks your organization's identity again, your posted quests are hidden from students and you cannot send quests for review or invite students.",
  'connect.cloud.publisher.profile.reset_question':
    "Your profile is verified. If you save these changes, it goes back to not verified until a reviewer checks your organization's identity again. Until then, your posted quests are hidden from students, every invitation still waiting for an answer is withdrawn, and you cannot send quests for review or invite students. Save the changes?",
  'connect.cloud.publisher.profile.reset_yes': 'Save changes anyway',
  'connect.cloud.publisher.profile.suspended':
    'Your profile is suspended, so it cannot be changed, and you cannot write or send quests. You can still look at your quests, withdraw them, and delete drafts that were never sent for review.',

  // ── 原因（connect_0004：记下的固定原因，给发布者本人看）──
  'connect.cloud.publisher.reason_label': 'Reason',
  'connect.cloud.publisher.reason_before_label': 'Why it was not accepted',
  'connect.cloud.publisher.reason.identity_not_confirmed': "A reviewer could not confirm your organization's identity.",
  'connect.cloud.publisher.reason.website_mismatch': "Your organization's website does not match the details in your profile.",
  'connect.cloud.publisher.reason.email_domain_mismatch': 'The domain of your email address does not match your organization.',
  'connect.cloud.publisher.reason.contact_person_unclear': 'It is not clear who at your organization is responsible for what you post.',
  'connect.cloud.publisher.reason.rules_broken': 'You broke the posting rules.',
  'connect.cloud.publisher.reason.profile_changed': "Your profile changed, so a reviewer has to check your organization's identity again.",
  'connect.cloud.publisher.reason.upheld_reports': 'A review upheld what was reported about you and your quests, so your profile is suspended.',
  'connect.cloud.publisher.reason.account_not_eligible': 'Your account no longer meets the conditions for publishers.',
  'connect.cloud.publisher.reason.reinstated': "Your profile was reinstated. A reviewer has to check your organization's identity again.",
  'connect.cloud.publisher.reason.unknown': 'A reason this page does not know.',
  'connect.cloud.publisher.reason.none': 'No reason was recorded for this decision.',

  // ── 自己的任务 ──
  'connect.cloud.publisher.quests.heading': 'Your quests',
  'connect.cloud.publisher.steps.to_quests': 'Continue to your quests',
  'connect.cloud.publisher.quests.intro':
    'Students see a quest only after a reviewer accepts it. It stays hidden while your profile is not verified and after its deadline. Each quest is shown with your publisher name and a note that it is not officially verified by Opportunity Compass.',
  'connect.cloud.publisher.quests.unverified':
    "Until a reviewer has checked your organization's identity, you can write and save drafts, but you cannot send them for review.",
  'connect.cloud.publisher.quests.loading': 'Loading your quests…',
  'connect.cloud.publisher.quests.empty': 'You have no quests yet.',
  'connect.cloud.publisher.quests.capped': 'This list is very long, so only part of it is shown here.',
  'connect.cloud.publisher.quests.new': 'Write a new quest',
  'connect.cloud.publisher.quests.suspended': 'Your profile is suspended, so you cannot write new quests or change drafts.',
  'connect.cloud.publisher.quests.draft_limit':
    "You have reached the limit of {limit} drafts that were never sent for review, so you cannot start a new quest. Delete a draft that was never sent for review. If your profile is verified (a reviewer checked your organization's identity), you can also send one for review.",
  'connect.cloud.publisher.quests.daily': 'Sends for review left today: {left} of {limit}. The day is counted in UTC.',
  'connect.cloud.publisher.group.draft': 'Drafts',
  'connect.cloud.publisher.group.in_review': 'Waiting for review',
  'connect.cloud.publisher.group.published': 'Posted',
  'connect.cloud.publisher.group.rejected': 'Not accepted',
  'connect.cloud.publisher.group.removed': 'Removed',
  'connect.cloud.publisher.status.draft': 'Draft. Only you can see it.',
  'connect.cloud.publisher.status.draft_sent_before':
    'Draft. Only you can see it. It was sent for review before, so it cannot be deleted.',
  'connect.cloud.publisher.status.in_review': 'Waiting for review. Students cannot see it yet.',
  'connect.cloud.publisher.status.published': 'Posted. Students with an account can see it until its deadline.',
  'connect.cloud.publisher.status.published_hidden':
    "Posted, but hidden from students until a reviewer checks your organization's identity again.",
  'connect.cloud.publisher.status.published_past': 'Posted, but students no longer see it because its deadline has passed.',
  'connect.cloud.publisher.status.rejected':
    'A reviewer decided not to post this quest. You can withdraw it to a draft, change it and send it again.',
  'connect.cloud.publisher.status.removed': 'A reviewer removed this quest. This is final: it cannot be edited, withdrawn or deleted.',
  'connect.cloud.publisher.quest_reason.missing_information': 'Required information is missing or unclear.',
  'connect.cloud.publisher.quest_reason.fee_or_upfront_payment': 'It charges a fee or asks students to pay first.',
  'connect.cloud.publisher.quest_reason.source_not_official': 'The source link is not an official page, or it does not open.',
  'connect.cloud.publisher.quest_reason.eligibility_unclear': 'It is not clear who can take part.',
  'connect.cloud.publisher.quest_reason.not_an_opportunity': 'It is not an opportunity for students.',
  'connect.cloud.publisher.quest_reason.unsafe_or_inappropriate': 'It has unsafe or inappropriate content.',
  'connect.cloud.publisher.quest_reason.duplicate': 'It duplicates another quest.',
  'connect.cloud.publisher.quest_reason.deadline_passed': 'The application deadline has passed.',
  'connect.cloud.publisher.quest_reason.upheld_report': 'It was removed after a report about it was upheld.',
  'connect.cloud.publisher.untitled': 'Untitled draft',
  'connect.cloud.publisher.deadline': 'Deadline: {date}',
  'connect.cloud.publisher.deadline_none': 'Deadline: not set',
  'connect.cloud.publisher.action.edit': 'Edit',
  'connect.cloud.publisher.action.submit': 'Send for review',
  'connect.cloud.publisher.action.withdraw': 'Withdraw to draft',
  'connect.cloud.publisher.action.delete': 'Delete draft',
  'connect.cloud.publisher.confirm.withdraw_published':
    "Withdraw this posted quest to a draft? Students stop seeing it, every invitation about it that is still waiting for an answer is withdrawn, and to post it again you have to send it for review again, which counts toward today's limit.",
  'connect.cloud.publisher.confirm.withdraw':
    "Withdraw this quest to a draft? To post it, you have to send it for review again, which counts toward today's limit.",
  'connect.cloud.publisher.confirm.delete': 'Delete this draft? This cannot be undone.',
  'connect.cloud.publisher.done.saved_new': 'The draft was saved.',
  'connect.cloud.publisher.done.saved': 'Your changes were saved.',
  'connect.cloud.publisher.done.submitted': 'The quest was sent for review. Students cannot see it until a reviewer accepts it.',
  'connect.cloud.publisher.done.saved_not_submitted': 'The draft was saved, but it was not sent for review.',
  'connect.cloud.publisher.done.withdrawn': 'The quest is a draft again. Students cannot see it.',
  'connect.cloud.publisher.done.deleted': 'The draft was deleted.',
  'connect.cloud.publisher.no_longer_draft':
    'This quest is no longer a draft, so your changes were not saved. Withdraw it to a draft first, then edit it.',
  'connect.cloud.publisher.delete_refused':
    'This quest cannot be deleted. Only drafts that were never sent for review can be deleted.',
  'connect.cloud.publisher.suspended_refused': 'Your publisher profile is suspended, so this cannot be done. See your profile on this page.',

  // ── 写任务的表单 ──
  'connect.cloud.publisher.editor.heading_new': 'New quest',
  'connect.cloud.publisher.editor.heading_edit': 'Edit draft',
  'connect.cloud.publisher.editor.intro':
    'You can save a draft at any time. Before a quest can be sent for review, every field marked required must be filled in and both confirmations ticked.',
  'connect.cloud.publisher.editor.save': 'Save draft',
  'connect.cloud.publisher.editor.save_submit': 'Save and send for review',
  'connect.cloud.publisher.editor.close': 'Close without saving',
  'connect.cloud.publisher.group.who': '2. Who can take part',
  'connect.cloud.publisher.group.deadline_link': '5. Deadline and official link',
  'connect.cloud.publisher.label.goal': 'What students will do (required)',
  'connect.cloud.publisher.hint.goal': 'The goal and the work, in up to 1000 characters.',
  'connect.cloud.publisher.label.eligibility': 'Who can take part (required)',
  'connect.cloud.publisher.hint.eligibility': 'For example: grade levels, where students must live, or skills they need.',
  'connect.cloud.publisher.label.location': 'Where it takes place (required unless online)',
  'connect.cloud.publisher.label.schedule': 'When and how often (required)',
  'connect.cloud.publisher.hint.schedule': 'For example: Saturdays from 10:00 to 12:00, March to May.',
  'connect.cloud.publisher.label.compensation': 'What students get (required)',
  'connect.cloud.publisher.hint.compensation':
    'For example: a certificate, a reference letter or a stipend. If there is no pay, say so.',
  'connect.cloud.publisher.confirm_legend': 'Confirmations (required)',
  'connect.cloud.publisher.label.no_fee': 'Taking part costs nothing: there is no fee of any kind.',
  'connect.cloud.publisher.label.no_upfront':
    'Students never have to pay anything up front, such as for materials, travel or a deposit.',
  'connect.cloud.publisher.label.deadline': 'Application deadline (required)',
  'connect.cloud.publisher.label.source_url': 'Official link (required)',
  'connect.cloud.publisher.hint.source_url':
    'The page where students read the official details or apply. It must start with https://.',
  'connect.cloud.publisher.name.goal': 'What students will do',
  'connect.cloud.publisher.name.eligibility': 'Who can take part',
  'connect.cloud.publisher.name.location': 'Where it takes place',
  'connect.cloud.publisher.name.schedule': 'When and how often',
  'connect.cloud.publisher.name.compensation': 'What students get',
  'connect.cloud.publisher.name.no_fee': 'No fee',
  'connect.cloud.publisher.name.no_upfront_payment': 'No payment up front',
  'connect.cloud.publisher.name.source_url': 'Official link',
  'connect.cloud.publisher.warning.payment':
    'Check: this mentions “{term}”. A quest must never ask students to pay. If the word means something else here, you can keep it.',
} as const;

type Key = keyof typeof CLOUD_PUBLISHER_MESSAGES;

const NO_VALUES = { sample: {} } as const satisfies CloudMessageMeta;
const BUTTON = { sample: {}, note: 'Button.' } as const satisfies CloudMessageMeta;
const FIELD_NAME = { sample: {}, note: 'Short name of a form field, used in the list of fields that need attention.' } as const satisfies CloudMessageMeta;
const PROBLEM = { sample: {}, note: 'Shown under a form field that needs attention.' } as const satisfies CloudMessageMeta;
const STATUS = { sample: {}, note: "Shown under one of the publisher's own quests. The reason, if any, is shown on its own line under it." } as const satisfies CloudMessageMeta;
const GROUP = { sample: {}, note: "Heading above the publisher's own quests in one state." } as const satisfies CloudMessageMeta;
const VERIFIED =
  'Verified only means a reviewer checked the organization identity. Do not translate it as approved, certified or endorsed.';
const PUBLISHER_REASON = {
  sample: {},
  note: 'Shown to the publisher after "Reason": why its profile is not verified or is suspended. Never name a person.',
} as const satisfies CloudMessageMeta;
const QUEST_REASON = {
  sample: {},
  note: 'Shown to the publisher after "Reason": why one of its quests was not accepted or was removed. Never name a person.',
} as const satisfies CloudMessageMeta;

export const CLOUD_PUBLISHER_META: Record<Key, CloudMessageMeta> = {
  'connect.cloud.publisher.meta_title': { sample: {}, note: 'Browser tab title. Keep "Connect" and "Opportunity Compass" as they are.' },
  'connect.cloud.publisher.meta_description': { sample: {}, note: 'Page description for search results.' },
  'connect.cloud.publisher.heading': { sample: {}, note: 'Page heading.' },
  'connect.cloud.publisher.intro': NO_VALUES,
  'connect.cloud.publisher.cancel': BUTTON,
  'connect.cloud.publisher.show_more': { sample: {}, note: 'Button under a list that shows 20 more items.' },

  'connect.cloud.publisher.signup.heading': NO_VALUES,
  'connect.cloud.publisher.signup.what': NO_VALUES,
  'connect.cloud.publisher.signup.unverified': { sample: {}, note: VERIFIED },
  'connect.cloud.publisher.signup.checks': NO_VALUES,
  'connect.cloud.publisher.signup.verified_means': { sample: {}, note: VERIFIED },
  'connect.cloud.publisher.signup.submit': BUTTON,
  'connect.cloud.publisher.signup.done': { sample: {}, note: 'Shown after signing up.' },
  'connect.cloud.publisher.signup.loading_profile': NO_VALUES,

  'connect.cloud.publisher.field.display_name': { sample: {}, note: 'Form field label.' },
  'connect.cloud.publisher.hint.display_name': NO_VALUES,
  'connect.cloud.publisher.field.kind': { sample: {}, note: 'Form field label: research group, student club, nonprofit and so on.' },
  'connect.cloud.publisher.choose_kind': { sample: {}, note: 'First, empty choice in a list.' },
  'connect.cloud.publisher.field.organization_url': { sample: {}, note: 'Form field label.' },
  'connect.cloud.publisher.hint.organization_url': { sample: {}, note: 'Keep https:// as it is.' },
  'connect.cloud.publisher.field.description': { sample: {}, note: 'Form field label.' },
  'connect.cloud.publisher.hint.description': NO_VALUES,
  'connect.cloud.publisher.name.display_name': FIELD_NAME,
  'connect.cloud.publisher.name.kind': FIELD_NAME,
  'connect.cloud.publisher.name.organization_url': FIELD_NAME,
  'connect.cloud.publisher.name.description': FIELD_NAME,

  'connect.cloud.publisher.problem.name_required': PROBLEM,
  'connect.cloud.publisher.problem.name_too_short': { sample: { min: 2 }, note: 'min is a number of characters.' },
  'connect.cloud.publisher.problem.too_long': { sample: { max: 120 }, note: 'max is a number of characters.' },
  'connect.cloud.publisher.problem.choose': PROBLEM,
  'connect.cloud.publisher.problem.choose_from_list': PROBLEM,
  'connect.cloud.publisher.problem.not_https': { sample: {}, note: 'Keep https:// as it is.' },
  'connect.cloud.publisher.problem.link_not_exact': {
    sample: {},
    note: 'Shown under the official link or the organization website when the address has capital letters in the site name, letters outside English, or other characters a browser rewrites. The address bar copies the rewritten (encoded) form.',
  },
  'connect.cloud.publisher.problem.not_accepted': PROBLEM,
  'connect.cloud.publisher.problem.required': PROBLEM,
  'connect.cloud.publisher.problem.location_required': PROBLEM,
  'connect.cloud.publisher.problem.bad_date': PROBLEM,
  'connect.cloud.publisher.problem.deadline_passed': PROBLEM,
  'connect.cloud.publisher.problem.hours_range': { sample: { max: 168 }, note: 'max is the number of hours in a week.' },
  'connect.cloud.publisher.problem.pay_range': { sample: { max: 1000000 }, note: 'max is an amount in US dollars.' },
  'connect.cloud.publisher.problem.confirm_no_fee': PROBLEM,
  'connect.cloud.publisher.problem.confirm_no_upfront': PROBLEM,
  'connect.cloud.publisher.problem.end_before_start': PROBLEM,
  'connect.cloud.publisher.form.not_saved': { sample: {}, note: 'Followed by a list of form fields that need attention.' },
  'connect.cloud.publisher.form.saved_not_sent': { sample: {}, note: 'Followed by a list of form fields that need attention.' },
  'connect.cloud.publisher.form.not_sent': { sample: {}, note: 'Followed by a list of form fields that need attention.' },

  'connect.cloud.publisher.profile.heading': NO_VALUES,
  'connect.cloud.publisher.profile.status': { sample: {}, note: 'Label in front of the profile status sentence.' },
  'connect.cloud.publisher.profile.status_suspended': {
    sample: {},
    note: 'Profile status of a suspended publisher; the reason follows on its own line. Never say who suspended it.',
  },
  'connect.cloud.publisher.profile.not_given': { sample: {}, note: 'Shown for an optional profile field that is empty.' },
  'connect.cloud.publisher.profile.edit': BUTTON,
  'connect.cloud.publisher.profile.edit_heading': NO_VALUES,
  'connect.cloud.publisher.profile.verified_edit_note': { sample: {}, note: VERIFIED },
  'connect.cloud.publisher.profile.save': BUTTON,
  'connect.cloud.publisher.profile.saved': NO_VALUES,
  'connect.cloud.publisher.profile.saved_reset': { sample: {}, note: VERIFIED },
  'connect.cloud.publisher.profile.reset_question': { sample: {}, note: `Question before saving; answered with two buttons. ${VERIFIED}` },
  'connect.cloud.publisher.profile.reset_yes': BUTTON,
  'connect.cloud.publisher.profile.suspended': { sample: {}, note: 'Never say who suspended the profile. The reason is shown on its own line.' },

  'connect.cloud.publisher.reason_label': { sample: {}, note: 'Label in front of the reason for a profile status or for a quest that was not accepted or was removed.' },
  'connect.cloud.publisher.reason_before_label': {
    sample: {},
    note: 'Label in front of the reason on a draft that was not accepted earlier and was taken back to a draft.',
  },
  'connect.cloud.publisher.reason.identity_not_confirmed': PUBLISHER_REASON,
  'connect.cloud.publisher.reason.website_mismatch': PUBLISHER_REASON,
  'connect.cloud.publisher.reason.email_domain_mismatch': PUBLISHER_REASON,
  'connect.cloud.publisher.reason.contact_person_unclear': PUBLISHER_REASON,
  'connect.cloud.publisher.reason.rules_broken': PUBLISHER_REASON,
  'connect.cloud.publisher.reason.profile_changed': { sample: {}, note: `${PUBLISHER_REASON.note} Written automatically when a verified profile is changed.` },
  'connect.cloud.publisher.reason.upheld_reports': {
    sample: {},
    note: `${PUBLISHER_REASON.note} Written automatically. Never say or hint how many reports there were: no plural "reports", no number, no "several" or "again".`,
  },
  'connect.cloud.publisher.reason.account_not_eligible': {
    sample: {},
    note: `${PUBLISHER_REASON.note} Written automatically. Keep it general: never say which condition.`,
  },
  'connect.cloud.publisher.reason.reinstated': { sample: {}, note: `${PUBLISHER_REASON.note} Written automatically when the profile is reinstated.` },
  'connect.cloud.publisher.reason.unknown': { sample: {}, note: 'Shown after "Reason" for a stored reason that this version of the page does not know yet.' },
  'connect.cloud.publisher.reason.none': {
    sample: {},
    note: 'Shown after "Reason" when no reason was stored (decisions made before reasons were recorded). Do not suggest that there was no reason for the decision.',
  },

  'connect.cloud.publisher.quests.heading': NO_VALUES,
  'connect.cloud.publisher.steps.to_quests': { sample: {}, note: 'Button at the end of the profile step; it opens the next step, the list of your quests.' },
  'connect.cloud.publisher.quests.intro': { sample: {}, note: 'Must say that Opportunity Compass did not officially verify the quests.' },
  'connect.cloud.publisher.quests.unverified': NO_VALUES,
  'connect.cloud.publisher.quests.loading': NO_VALUES,
  'connect.cloud.publisher.quests.empty': NO_VALUES,
  'connect.cloud.publisher.quests.capped': { sample: {}, note: 'Shown above a list that has more entries than the page reads at once.' },
  'connect.cloud.publisher.quests.new': BUTTON,
  'connect.cloud.publisher.quests.suspended': { sample: {}, note: 'Shown above the button "Write a new quest", which cannot be used; the reason follows.' },
  'connect.cloud.publisher.quests.draft_limit': {
    sample: { limit: 20 },
    note: 'limit is the most drafts one publisher can keep. Shown above the button "Write a new quest", which cannot be used, and after "Problem:" when a new draft cannot be saved. Drafts that were sent for review before cannot be deleted, and only verified publishers can send for review.',
  },
  'connect.cloud.publisher.quests.daily': {
    sample: { left: 3, limit: 5 },
    note: 'left and limit are numbers of quests that can still be sent for review today.',
  },
  'connect.cloud.publisher.group.draft': GROUP,
  'connect.cloud.publisher.group.in_review': GROUP,
  'connect.cloud.publisher.group.published': GROUP,
  'connect.cloud.publisher.group.rejected': GROUP,
  'connect.cloud.publisher.group.removed': GROUP,
  'connect.cloud.publisher.status.draft': STATUS,
  'connect.cloud.publisher.status.draft_sent_before': STATUS,
  'connect.cloud.publisher.status.in_review': STATUS,
  'connect.cloud.publisher.status.published': STATUS,
  'connect.cloud.publisher.status.published_hidden': STATUS,
  'connect.cloud.publisher.status.published_past': STATUS,
  'connect.cloud.publisher.status.rejected': STATUS,
  'connect.cloud.publisher.status.removed': STATUS,
  'connect.cloud.publisher.quest_reason.missing_information': QUEST_REASON,
  'connect.cloud.publisher.quest_reason.fee_or_upfront_payment': QUEST_REASON,
  'connect.cloud.publisher.quest_reason.source_not_official': QUEST_REASON,
  'connect.cloud.publisher.quest_reason.eligibility_unclear': QUEST_REASON,
  'connect.cloud.publisher.quest_reason.not_an_opportunity': QUEST_REASON,
  'connect.cloud.publisher.quest_reason.unsafe_or_inappropriate': QUEST_REASON,
  'connect.cloud.publisher.quest_reason.duplicate': QUEST_REASON,
  'connect.cloud.publisher.quest_reason.deadline_passed': QUEST_REASON,
  'connect.cloud.publisher.quest_reason.upheld_report': { sample: {}, note: `${QUEST_REASON.note} Written automatically.` },
  'connect.cloud.publisher.untitled': { sample: {}, note: 'Shown instead of the title of a draft that has none.' },
  'connect.cloud.publisher.deadline': { sample: { date: '2027-03-01' }, note: 'date is written YYYY-MM-DD.' },
  'connect.cloud.publisher.deadline_none': NO_VALUES,
  'connect.cloud.publisher.action.edit': BUTTON,
  'connect.cloud.publisher.action.submit': BUTTON,
  'connect.cloud.publisher.action.withdraw': BUTTON,
  'connect.cloud.publisher.action.delete': BUTTON,
  'connect.cloud.publisher.confirm.withdraw_published': { sample: {}, note: 'Question; answered with two buttons.' },
  'connect.cloud.publisher.confirm.withdraw': { sample: {}, note: 'Question; answered with two buttons.' },
  'connect.cloud.publisher.confirm.delete': { sample: {}, note: 'Question; answered with two buttons.' },
  'connect.cloud.publisher.done.saved_new': NO_VALUES,
  'connect.cloud.publisher.done.saved': NO_VALUES,
  'connect.cloud.publisher.done.submitted': NO_VALUES,
  'connect.cloud.publisher.done.saved_not_submitted': { sample: {}, note: 'Followed by a sentence saying why.' },
  'connect.cloud.publisher.done.withdrawn': NO_VALUES,
  'connect.cloud.publisher.done.deleted': NO_VALUES,
  'connect.cloud.publisher.no_longer_draft': NO_VALUES,
  'connect.cloud.publisher.delete_refused': {
    sample: {},
    note: 'Must not suggest any other reason (for example reports) why the quest cannot be deleted.',
  },
  'connect.cloud.publisher.suspended_refused': {
    sample: {},
    note: 'Shown after "Problem:" when the server refuses because the profile is suspended; the profile above shows the reason.',
  },

  'connect.cloud.publisher.editor.heading_new': NO_VALUES,
  'connect.cloud.publisher.editor.heading_edit': NO_VALUES,
  'connect.cloud.publisher.editor.intro': NO_VALUES,
  'connect.cloud.publisher.editor.save': BUTTON,
  'connect.cloud.publisher.editor.save_submit': BUTTON,
  'connect.cloud.publisher.editor.close': BUTTON,
  'connect.cloud.publisher.group.who': { sample: {}, note: 'Numbered part of the quest form (the other parts are 1, 3 and 4).' },
  'connect.cloud.publisher.group.deadline_link': { sample: {}, note: 'Numbered part of the quest form.' },
  'connect.cloud.publisher.label.goal': { sample: {}, note: 'Form field label.' },
  'connect.cloud.publisher.hint.goal': NO_VALUES,
  'connect.cloud.publisher.label.eligibility': { sample: {}, note: 'Form field label.' },
  'connect.cloud.publisher.hint.eligibility': NO_VALUES,
  'connect.cloud.publisher.label.location': { sample: {}, note: 'Form field label.' },
  'connect.cloud.publisher.label.schedule': { sample: {}, note: 'Form field label.' },
  'connect.cloud.publisher.hint.schedule': NO_VALUES,
  'connect.cloud.publisher.label.compensation': { sample: {}, note: 'Form field label.' },
  'connect.cloud.publisher.hint.compensation': NO_VALUES,
  'connect.cloud.publisher.confirm_legend': { sample: {}, note: 'Label of a group of two tick boxes.' },
  'connect.cloud.publisher.label.no_fee': { sample: {}, note: 'Tick box the publisher must tick.' },
  'connect.cloud.publisher.label.no_upfront': { sample: {}, note: 'Tick box the publisher must tick.' },
  'connect.cloud.publisher.label.deadline': { sample: {}, note: 'Form field label.' },
  'connect.cloud.publisher.label.source_url': { sample: {}, note: 'Form field label.' },
  'connect.cloud.publisher.hint.source_url': { sample: {}, note: 'Keep https:// as it is.' },
  'connect.cloud.publisher.name.goal': FIELD_NAME,
  'connect.cloud.publisher.name.eligibility': FIELD_NAME,
  'connect.cloud.publisher.name.location': FIELD_NAME,
  'connect.cloud.publisher.name.schedule': FIELD_NAME,
  'connect.cloud.publisher.name.compensation': FIELD_NAME,
  'connect.cloud.publisher.name.no_fee': FIELD_NAME,
  'connect.cloud.publisher.name.no_upfront_payment': FIELD_NAME,
  'connect.cloud.publisher.name.source_url': FIELD_NAME,
  'connect.cloud.publisher.warning.payment': {
    sample: { term: 'fee' },
    note: 'term is an English word found in the quest text (for example fee, deposit, tuition); keep it in English.',
  },
};
