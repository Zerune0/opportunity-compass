/**
 * /connect/cloud/quests 的界面（纯视图：只吃身份状态、读到的数据和操作回调；不碰 Supabase、浏览器存储和时钟）。
 * 由客户端容器 ./quests-page 渲染（本文件不加 use client）；测试直接用 renderToStaticMarkup 渲染。
 *
 * - 框架、没准备好的各种状态、「你在 Connect 里是谁」和导航都在 ../shell；每个有账号的人都能用这个页面。
 * - 最上面一块「Before you apply」：这里的任务都是用户发的、没有经过 Opportunity Compass 官方核实；先看官方链接；
 *   永远不要为申请付钱；13–17 岁说先和家长、监护人或老师谈，成年说和信任的人谈。
 * - 每个任务（一次 20 个，「Show more」）：标题、「User-posted」标记和「没有经过官方核实」一句（决定 8，一直看得见，
 *   是文字不是颜色）、谁发的（名称、种类）和「已核实只代表审核人核对过机构身份」、要做什么、谁可以申请、类别、
 *   形式和地点、时间安排、日期、每周几小时、得到什么、报酬、费用（发布者声明不收费、不预先收钱）、截止日期、
 *   官方链接（新标签页打开，rel="noopener noreferrer"，链接文字里说会在新标签页打开）和链接地址。
 *   学生页面上不显示发布者的机构网址（只跟官方链接走）。
 * - 「Report this quest」「Report this publisher」：就地展开的表单（./ui 的 ReportArea）；结果显示在这张卡片上。
 *   自己发的任务没有举报按钮，只有一句说明。
 * - 最后是「Your reports」（Open / Closed）。
 * 用户打的字（标题、名称、正文）单独成段，加 dir="auto"；嵌进句子的（链接地址）由 ./present 经 isolate 包好。
 */
import { T } from "@/components/rpg/translation";
import type { OwnReportRow, PublishedQuestRow } from "@/lib/connect/cloud/client";
import { CATEGORY_KEYS, FORMAT_KEYS, PUBLISHER_KIND_KEYS } from "../../text";
import { isAdultAccount, type ReadyIdentity } from "../access";
import { CloudLineT, CloudT } from "../cloud-t";
import { CloudShell } from "../shell";
import type { IdentityState } from "../use-identity";
import {
  datesLine,
  dateOf,
  headingId,
  hoursLine,
  paged,
  payLine,
  questAnchor,
  talkKey,
  type FocusRequest,
  type Loadable,
  type Notice,
  type ReportActions,
  type ReportState,
  type ReportTarget,
} from "./present";
import {
  Field,
  LoadProblem,
  NOTE_BOX,
  NoticeAt,
  OfficialLink,
  ReportArea,
  ShowMore,
  useFocusRequest,
  UserPostedMarker,
  UserText,
  YourReports,
} from "./ui";

export interface QuestsData extends ReportState {
  quests: Loadable<readonly PublishedQuestRow[]>;
  reports: Loadable<readonly OwnReportRow[]>;
  shownQuests: number;
  shownReports: number;
  notice: Notice | null;
  focus: FocusRequest | null;
}

export interface QuestsActions {
  reloadQuests: () => void;
  reloadReports: () => void;
  showMoreQuests: () => void;
  showMoreReports: () => void;
  report: ReportActions;
}

export const QUEST_LIST_ID = "posted-quests";

export function QuestsView({
  identity,
  onRetry,
  data,
  actions,
}: {
  identity: IdentityState;
  onRetry: () => void;
  data: QuestsData;
  actions: QuestsActions;
}) {
  return (
    <CloudShell
      route="quests"
      heading="connect.cloud.quests.heading"
      identity={identity}
      onRetry={onRetry}
      intro={
        <p className="text-gray-700">
          <CloudT id="connect.cloud.quests.intro" />
        </p>
      }
    >
      {(me) => <QuestsBody me={me} data={data} actions={actions} />}
    </CloudShell>
  );
}

function QuestsBody({ me, data, actions }: { me: ReadyIdentity; data: QuestsData; actions: QuestsActions }) {
  useFocusRequest(data.focus);
  return (
    <>
      <BeforeYouApply adult={isAdultAccount(me)} />
      <section id={QUEST_LIST_ID} aria-labelledby={headingId(QUEST_LIST_ID)} className="space-y-3">
        <h2 id={headingId(QUEST_LIST_ID)} tabIndex={-1} className="text-lg font-semibold">
          <CloudT id="connect.cloud.quests.list_heading" />
        </h2>
        <QuestList me={me} data={data} actions={actions} />
      </section>
      <YourReports reports={data.reports} shown={data.shownReports} onShowMore={actions.showMoreReports} onRetry={actions.reloadReports} />
    </>
  );
}

function BeforeYouApply({ adult }: { adult: boolean }) {
  return (
    <section aria-labelledby="before-you-apply-heading" className={NOTE_BOX}>
      <h2 id="before-you-apply-heading" className="text-lg font-semibold">
        <CloudT id="connect.cloud.quests.before.heading" />
      </h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          <CloudT id="connect.cloud.quests.before.user_posted" />
        </li>
        <li>
          <CloudT id="connect.cloud.quests.before.check_link" />
        </li>
        <li>
          <CloudT id="connect.cloud.quests.before.never_pay" />
        </li>
        <li className="font-semibold">
          <CloudT id={talkKey(adult)} />
        </li>
      </ul>
    </section>
  );
}

function QuestList({ me, data, actions }: { me: ReadyIdentity; data: QuestsData; actions: QuestsActions }) {
  const quests = data.quests;
  if (quests.kind === "loading") {
    return (
      <p role="status">
        <CloudT id="connect.cloud.quests.loading" />
      </p>
    );
  }
  if (quests.kind === "error") return <LoadProblem code={quests.code} onRetry={actions.reloadQuests} />;
  if (quests.value.length === 0) {
    return (
      <p>
        <CloudT id="connect.cloud.quests.empty" />
      </p>
    );
  }
  const page = paged(quests.value, data.shownQuests);
  return (
    <>
      <ul className="space-y-4">
        {page.items.map((quest) => (
          <li key={quest.id}>
            <QuestCard quest={quest} me={me} data={data} actions={actions} />
          </li>
        ))}
      </ul>
      <ShowMore
        shown={page.items.length}
        total={page.total}
        countKey="connect.cloud.quests.count"
        buttonKey="connect.cloud.quests.show_more"
        onShowMore={actions.showMoreQuests}
      />
    </>
  );
}

export function QuestCard({ quest, me, data, actions }: { quest: PublishedQuestRow; me: ReadyIdentity; data: QuestsData; actions: QuestsActions }) {
  const anchor = questAnchor(quest.id);
  const own = quest.publisher_id === me.accountId;
  const targets: ReportTarget[] = [
    { kind: "quest", id: quest.id, anchor, own },
    { kind: "publisher", id: quest.publisher_id, anchor, own },
  ];
  const hours = hoursLine(quest);
  const pay = payLine(quest);
  return (
    <article id={anchor} tabIndex={-1} aria-labelledby={`${anchor}-title`} className="min-w-0 space-y-3 rounded border border-gray-400 p-3">
      <h3 id={`${anchor}-title`} dir="auto" className="text-lg font-semibold break-words">
        {quest.title}
      </h3>
      <UserPostedMarker />
      <dl className="grid gap-x-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-y-1">
        <Field label="connect.cloud.quests.field.posted_by">
          <span dir="auto" className="font-semibold">
            {quest.publisher_name}
          </span>{" "}
          · <T id={PUBLISHER_KIND_KEYS[quest.publisher_kind]} />
          <span className="block">
            <CloudT id="connect.cloud.quests.publisher_verified" />
          </span>
        </Field>
        <Field label="connect.cloud.quests.field.goal">
          <UserText text={quest.goal} />
        </Field>
        <Field label="connect.cloud.quests.field.eligibility">
          <UserText text={quest.eligibility} />
        </Field>
        <Field label="connect.cloud.quests.field.category">
          <T id={CATEGORY_KEYS[quest.category]} />
        </Field>
        <Field label="connect.cloud.quests.field.place">
          <T id={FORMAT_KEYS[quest.format]} />
          {quest.location !== null && (
            <>
              {" · "}
              <UserText text={quest.location} />
            </>
          )}
        </Field>
        <Field label="connect.cloud.quests.field.schedule">
          <UserText text={quest.schedule} />
        </Field>
        <Field label="connect.cloud.quests.field.dates">
          <CloudLineT line={datesLine(quest)} />
        </Field>
        {hours !== null && (
          <Field label="connect.cloud.quests.field.hours">
            <CloudLineT line={hours} />
          </Field>
        )}
        <Field label="connect.cloud.quests.field.compensation">
          <UserText text={quest.compensation} />
        </Field>
        {pay !== null && (
          <Field label="connect.cloud.quests.field.pay">
            <CloudLineT line={pay} />
          </Field>
        )}
        <Field label="connect.cloud.quests.field.cost">
          <CloudT id="connect.cloud.quests.cost" />
        </Field>
        <Field label="connect.cloud.quests.field.deadline">{quest.deadline}</Field>
        <Field label="connect.cloud.quests.field.posted_on">{dateOf(quest.published_at)}</Field>
      </dl>
      <OfficialLink url={quest.source_url} />
      {own ? (
        <p className="text-sm">
          <CloudT id="connect.cloud.quests.own_quest" />
        </p>
      ) : (
        <ReportArea targets={targets} state={data} actions={actions.report} />
      )}
      <NoticeAt notice={data.notice} anchor={anchor} />
    </article>
  );
}

/** 「Show more」之后焦点去的那一条（第 index 条）的 DOM id；没有这一条时为 null。 */
export function questFocusId(quests: readonly PublishedQuestRow[], index: number): string | null {
  const quest = quests[index];
  return quest === undefined ? null : questAnchor(quest.id);
}
