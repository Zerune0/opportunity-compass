/**
 * /connect/cloud/review 的界面（纯视图：只吃身份状态、读到的数据和操作回调；不碰 Supabase、浏览器存储和时钟）。
 * 由客户端容器 ./review-page 渲染（本文件不加 use client）；测试直接用 renderToStaticMarkup 渲染。
 *
 * - 框架、没准备好的各种状态、「你在 Connect 里是谁」和导航都在 ../shell；只有审核人能用这个页面（shell 挡住别人）。
 * - 七节，每节一个 h2，一次 20 条（决定 11）：
 *   1. 等待核实的发布者：整行（名称、种类、机构网址文字 + 新标签页链接、简介、时间）；verify / suspend。
 *      verify 的面板里有要核对的几件事（官方网站、机构邮箱的域名、负责人），只是提醒，不保存。
 *   2. 查找已核实 / 已暂停的发布者（按状态和名称）：unverify / suspend / reinstate。
 *   3. 等待审核的任务：每一项内容、发布者的名称 / 种类 / 状态、paymentFlags 的词（文字）、发布者没核实的警告；
 *      approve / reject。截止日期已过时批准按钮是灰的，按钮上方说为什么（connect_0004，代替了以前的警告；
 *      开着拒绝的面板时这一句也在）。
 *   4. 已发布的任务：remove（必须选原因）。
 * - 要原因的决定（取消核验、暂停、拒绝、移除）在面板里选原因；发布者现在的原因显示在那一行上（connect_0004）。
 *   任务没有这一行：这里只有审核中和已发布的任务，它们的原因总是空的（送审、批准时清空）；原因在审核记录里。
 *   5–7. 举报、锁定的卡片、审核记录在 ./reports-view。
 * - 每个决定都是就地的确认面板（./ui 的 DecisionPanel，决定 10）：打开时容器先重读这一行，面板上方就是刚读到的这一行。
 * - 页面上没有任何账号 id、联系方式或年龄；DOM 的 id 只用任务 id、举报 id 或序号。
 */
import type { ReactNode } from "react";
import { T } from "@/components/rpg/translation";
import type { PublisherRow, ReviewQuestRow } from "@/lib/connect/cloud/client";
import type { QuestReviewDecision } from "@/lib/connect/cloud/rules";
import { PUBLISHER_KIND_KEYS } from "../../text";
import type { ReadyIdentity } from "../access";
import { CloudLineT, CloudT } from "../cloud-t";
import { CloudShell } from "../shell";
import type { IdentityState } from "../use-identity";
import { PublisherRowFields, QuestContentFields } from "./content";
import {
  approveBlockedLine,
  deadlinePassed,
  deadlinePostedLine,
  lookupMatches,
  matchesLine,
  paged,
  paymentLines,
  PUBLISHER_DECISIONS_BY_STATUS,
  PUBLISHER_STATUS_KEYS,
  publisherAnchor,
  questAnchor,
  SECTION_IDS,
  timeLine,
  type DecisionTarget,
  type LookupStatus,
  type PublisherLists,
  type QuestLists,
  type ReviewActions,
  type ReviewData,
} from "./present";
import { LockedSection, LogSection, ReportsSection } from "./reports-view";
import {
  BlockedLine,
  CARD,
  DecisionButtons,
  DL,
  KeyField,
  ListNotes,
  LoadProblem,
  Loading,
  NOTE_BOX,
  PanelFor,
  Section,
  ShowMore,
  useFocusRequest,
  Warning,
  WARNING_BOX,
} from "./ui";

export function ReviewView({
  identity,
  onRetry,
  data,
  actions,
}: {
  identity: IdentityState;
  onRetry: () => void;
  data: ReviewData;
  actions: ReviewActions;
}) {
  return (
    <CloudShell
      route="review"
      heading="connect.cloud.review.heading"
      identity={identity}
      onRetry={onRetry}
      intro={
        <p className="text-gray-700">
          <CloudT id="connect.cloud.review.intro" />
        </p>
      }
    >
      {(me) => <ReviewBody me={me} data={data} actions={actions} />}
    </CloudShell>
  );
}

function ReviewBody({ me, data, actions }: { me: ReadyIdentity; data: ReviewData; actions: ReviewActions }) {
  useFocusRequest(data.focus);
  return (
    <>
      <WaitingSection data={data} actions={actions} />
      <LookupSection data={data} actions={actions} />
      <QuestSection section="in_review" data={data} actions={actions} />
      <QuestSection section="published" data={data} actions={actions} />
      <ReportsSection me={me} data={data} actions={actions} />
      <LockedSection data={data} actions={actions} />
      <LogSection me={me} data={data} actions={actions} />
    </>
  );
}

// ───────────────────────────── 发布者 ─────────────────────────────

function WaitingSection({ data, actions }: { data: ReviewData; actions: ReviewActions }) {
  return (
    <Section
      section="waiting"
      heading="connect.cloud.review.waiting.heading"
      notice={data.notice}
      intro={
        <p className="text-sm">
          <CloudT id="connect.cloud.review.waiting.intro" />
        </p>
      }
    >
      <PublisherLoad data={data} actions={actions}>
        {(lists) => {
          const rows = lists.unverified;
          if (rows.length === 0) {
            return (
              <p>
                <CloudT id="connect.cloud.review.waiting.empty" />
              </p>
            );
          }
          const page = paged(rows, data.shown.waiting);
          return (
            <>
              <ul className="space-y-4">
                {page.items.map((row) => (
                  <li key={row.account_id}>
                    <PublisherCard row={row} anchor={publisherAnchor("waiting", data.keys, row.account_id)} section="waiting" data={data} actions={actions} />
                  </li>
                ))}
              </ul>
              <ShowMore
                shown={page.items.length}
                total={page.total}
                buttonKey="connect.cloud.review.waiting.show_more"
                onShowMore={() => actions.showMore("waiting")}
              />
            </>
          );
        }}
      </PublisherLoad>
    </Section>
  );
}

const LOOKUP_STATUSES = [
  { status: "verified", label: "connect.cloud.review.lookup.status.verified" },
  { status: "suspended", label: "connect.cloud.review.lookup.status.suspended" },
] as const satisfies readonly { status: LookupStatus; label: string }[];

function LookupSection({ data, actions }: { data: ReviewData; actions: ReviewActions }) {
  const id = SECTION_IDS.lookup;
  return (
    <Section
      section="lookup"
      heading="connect.cloud.review.lookup.heading"
      notice={data.notice}
      intro={
        <p className="text-sm">
          <CloudT id="connect.cloud.review.lookup.intro" />
        </p>
      }
    >
      <fieldset className="min-w-0 space-y-1">
        <legend className="mb-1 font-medium">
          <CloudT id="connect.cloud.review.lookup.status_legend" />
        </legend>
        {LOOKUP_STATUSES.map(({ status, label }) => (
          <label key={status} className="flex min-h-11 cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={`${id}-status`}
              value={status}
              checked={data.lookup.status === status}
              disabled={data.busy}
              onChange={() => actions.lookupStatus(status)}
            />
            <CloudT id={label} />
          </label>
        ))}
      </fieldset>
      <div className="space-y-1">
        <label htmlFor={`${id}-query`} className="block font-medium">
          <CloudT id="connect.cloud.review.lookup.name_label" />
        </label>
        <input
          id={`${id}-query`}
          type="search"
          value={data.lookup.query}
          disabled={data.busy}
          onChange={(event) => actions.lookupQuery(event.target.value)}
          className="min-h-11 w-full max-w-full rounded border border-gray-400 px-2"
        />
      </div>
      <PublisherLoad data={data} actions={actions}>
        {(lists) => {
          const rows = lookupMatches(lists, data.lookup);
          const page = paged(rows, data.shown.lookup);
          return (
            <>
              <p role="status" className="text-sm">
                {rows.length === 0 ? <CloudT id="connect.cloud.review.lookup.none" /> : <CloudLineT line={matchesLine(rows.length)} />}
              </p>
              {rows.length > 0 && (
                <ul className="space-y-4">
                  {page.items.map((row) => (
                    <li key={row.account_id}>
                      <PublisherCard row={row} anchor={publisherAnchor("lookup", data.keys, row.account_id)} section="lookup" data={data} actions={actions} />
                    </li>
                  ))}
                </ul>
              )}
              <ShowMore
                shown={page.items.length}
                total={page.total}
                buttonKey="connect.cloud.review.lookup.show_more"
                onShowMore={() => actions.showMore("lookup")}
              />
            </>
          );
        }}
      </PublisherLoad>
    </Section>
  );
}

/** 发布者列表的读取状态：读中、出错（Try again）、读到了 → 有几条读不了、是不是只显示了一部分，然后 children。 */
function PublisherLoad({ data, actions, children }: { data: ReviewData; actions: ReviewActions; children: (lists: PublisherLists) => ReactNode }) {
  const p = data.publishers;
  if (p.kind === "loading") return <Loading />;
  if (p.kind === "error") return <LoadProblem code={p.code} onRetry={() => actions.reload("publishers")} />;
  return (
    <>
      <ListNotes note={p.note} />
      {children(p.value)}
    </>
  );
}

function PublisherCard({
  row,
  anchor,
  section,
  data,
  actions,
}: {
  row: PublisherRow;
  anchor: string;
  section: "waiting" | "lookup";
  data: ReviewData;
  actions: ReviewActions;
}) {
  const targets: DecisionTarget[] = PUBLISHER_DECISIONS_BY_STATUS[row.status].map((decision) => ({ kind: "publisher", section, id: row.account_id, decision }));
  const verifying = data.decision !== null && data.decision.target.kind === "publisher" && data.decision.target.decision === "verify";
  return (
    <article id={anchor} tabIndex={-1} aria-labelledby={`${anchor}-title`} className={CARD}>
      <h3 id={`${anchor}-title`} dir="auto" className="text-lg font-semibold break-words">
        {row.display_name}
      </h3>
      <PublisherRowFields row={row} />
      <DecisionButtons anchor={anchor} targets={targets} decision={data.decision} busy={data.busy} onAsk={actions.ask} />
      <PanelFor targets={targets} decision={data.decision} name={row.display_name} busy={data.busy} actions={actions}>
        {verifying && <Checklist />}
      </PanelFor>
    </article>
  );
}

/** verify 之前要核对的几件事：只是提醒，不保存。 */
function Checklist() {
  return (
    <div className={NOTE_BOX}>
      <p className="font-semibold">
        <CloudT id="connect.cloud.review.checklist.heading" />
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>
          <CloudT id="connect.cloud.review.checklist.website" />
        </li>
        <li>
          <CloudT id="connect.cloud.review.checklist.email" />
        </li>
        <li>
          <CloudT id="connect.cloud.review.checklist.person" />
        </li>
      </ul>
      <p className="text-sm">
        <CloudT id="connect.cloud.review.checklist.note" />
      </p>
    </div>
  );
}

// ───────────────────────────── 任务 ─────────────────────────────

const QUEST_SECTION = {
  in_review: {
    heading: "connect.cloud.review.in_review.heading",
    intro: "connect.cloud.review.in_review.intro",
    empty: "connect.cloud.review.in_review.empty",
    more: "connect.cloud.review.in_review.show_more",
    decisions: ["approve", "reject"],
  },
  published: {
    heading: "connect.cloud.review.published.heading",
    intro: "connect.cloud.review.published.intro",
    empty: "connect.cloud.review.published.empty",
    more: "connect.cloud.review.published.show_more",
    decisions: ["remove"],
  },
} as const satisfies Record<"in_review" | "published", { decisions: readonly QuestReviewDecision[] } & Record<string, unknown>>;

function QuestSection({ section, data, actions }: { section: "in_review" | "published"; data: ReviewData; actions: ReviewActions }) {
  const text = QUEST_SECTION[section];
  const q = data.quests;
  return (
    <Section
      section={section}
      heading={text.heading}
      notice={data.notice}
      intro={
        <p className="text-sm">
          <CloudT id={text.intro} />
        </p>
      }
    >
      {q.kind === "loading" ? (
        <Loading />
      ) : q.kind === "error" ? (
        <LoadProblem code={q.code} onRetry={() => actions.reload("quests")} />
      ) : (
        <>
          <ListNotes note={q.note} />
          <QuestList rows={listOf(q.value, section)} section={section} data={data} actions={actions} />
        </>
      )}
    </Section>
  );
}

const listOf = (lists: QuestLists, section: "in_review" | "published") => (section === "in_review" ? lists.inReview : lists.published);

function QuestList({
  rows,
  section,
  data,
  actions,
}: {
  rows: readonly ReviewQuestRow[];
  section: "in_review" | "published";
  data: ReviewData;
  actions: ReviewActions;
}) {
  const text = QUEST_SECTION[section];
  if (rows.length === 0) {
    return (
      <p>
        <CloudT id={text.empty} />
      </p>
    );
  }
  const page = paged(rows, data.shown[section]);
  return (
    <>
      <ul className="space-y-4">
        {page.items.map((quest) => (
          <li key={quest.id}>
            <QuestCard quest={quest} section={section} data={data} actions={actions} />
          </li>
        ))}
      </ul>
      <ShowMore shown={page.items.length} total={page.total} buttonKey={text.more} onShowMore={() => actions.showMore(section)} />
    </>
  );
}

function QuestCard({ quest, section, data, actions }: { quest: ReviewQuestRow; section: "in_review" | "published"; data: ReviewData; actions: ReviewActions }) {
  const anchor = questAnchor(quest.id);
  const targets: DecisionTarget[] = QUEST_SECTION[section].decisions.map((decision) => ({ kind: "quest", section, id: quest.id, decision }));
  // 已发布的：学生已经看不到它了（警告）。审核中的：批准按钮是灰的，按钮上方说为什么（approveBlockedLine）。
  const posted = section === "published" && quest.deadline !== null && deadlinePassed(quest.deadline, data.today);
  const blockedLine = section === "in_review" ? approveBlockedLine(quest, data.today) : null;
  const flags = paymentLines(quest);
  const publisher = quest.publisher;
  return (
    <article id={anchor} tabIndex={-1} aria-labelledby={`${anchor}-title`} className={CARD}>
      <h3 id={`${anchor}-title`} dir="auto" className="text-lg font-semibold break-words">
        {quest.title ?? <CloudT id="connect.cloud.review.quest.untitled" />}
      </h3>
      {posted && quest.deadline !== null && (
        <p className={WARNING_BOX}>
          <Warning /> <CloudLineT line={deadlinePostedLine(quest.deadline)} />
        </p>
      )}
      {section === "in_review" && publisher !== null && publisher.status !== "verified" && (
        <p className={WARNING_BOX}>
          <Warning /> <CloudT id="connect.cloud.review.quest.publisher_not_verified" />
        </p>
      )}
      {flags.length > 0 && (
        <div className={NOTE_BOX}>
          <p className="font-semibold">
            <CloudT id="connect.cloud.review.payment.heading" />
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {flags.map((line, i) => (
              <li key={i}>
                <CloudLineT line={line} />
              </li>
            ))}
          </ul>
          <p className="text-sm">
            <CloudT id="connect.cloud.review.payment.note" />
          </p>
        </div>
      )}
      <dl className={DL}>
        <KeyField label="connect.cloud.review.quest.field.publisher">
          {publisher === null ? (
            <CloudT id="connect.cloud.review.quest.publisher_missing" />
          ) : (
            <>
              <span dir="auto" className="font-semibold">
                {publisher.display_name}
              </span>{" "}
              · <T id={PUBLISHER_KIND_KEYS[publisher.kind]} />
              <span className="block">
                <CloudT id={PUBLISHER_STATUS_KEYS[publisher.status]} />
              </span>
            </>
          )}
        </KeyField>
        <QuestContentFields q={quest} />
        <KeyField label="connect.cloud.review.quest.field.no_fee">
          <CloudT id={quest.no_fee ? "connect.cloud.review.stated" : "connect.cloud.review.not_stated"} />
        </KeyField>
        <KeyField label="connect.cloud.review.quest.field.no_upfront">
          <CloudT id={quest.no_upfront_payment ? "connect.cloud.review.stated" : "connect.cloud.review.not_stated"} />
        </KeyField>
        {quest.submitted_at !== null && (
          <KeyField label="connect.cloud.review.quest.field.submitted">
            <CloudLineT line={timeLine(quest.submitted_at)} />
          </KeyField>
        )}
        {quest.first_submitted_at !== null && quest.first_submitted_at !== quest.submitted_at && (
          <KeyField label="connect.cloud.review.quest.field.first_submitted">
            <CloudLineT line={timeLine(quest.first_submitted_at)} />
          </KeyField>
        )}
        {quest.published_at !== null && (
          <KeyField label="connect.cloud.review.quest.field.published">
            <CloudLineT line={timeLine(quest.published_at)} />
          </KeyField>
        )}
      </dl>
      <BlockedLine anchor={anchor} line={blockedLine} />
      <DecisionButtons
        anchor={anchor}
        targets={targets}
        decision={data.decision}
        busy={data.busy}
        onAsk={actions.ask}
        blocked={blockedLine === null ? null : "approve"}
      />
      <PanelFor targets={targets} decision={data.decision} name={quest.title} busy={data.busy} actions={actions} />
    </article>
  );
}
