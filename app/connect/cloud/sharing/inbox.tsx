/**
 * /connect/cloud/sharing 的「收到的邀请」和「屏蔽的发布者」两节（纯视图，由 ./sharing-view 渲染；本文件不加 use client）。
 *
 * 邀请（一次 20 条，「Show more」）：
 * - 决定 4：任务已发布、发布者已核实、截止日期没过（还在列表里）才显示任务标题、发布者名称和种类、截止日期和官方链接；
 *   否则标题是「Invitation sent on 日期」，只说「This opportunity is no longer available.」，不说为什么。
 *   官方链接经 ../quests/ui 的 OfficialLink（地址看起来不安全时不画链接）。
 * - 决定 8：在列表里的任务也带「User-posted」和「没有经过官方核实」的文字标记。
 * - 决定 6：可以按的回应先经过 rules 的 respondInvitationRefusal（./present 的 inboxRows）；13–17 岁没有 Accept，
 *   换成一句「这里不能接受，走官方链接，和家长……一起看」；已接受的说「Accepted. Continue through the opportunity's
 *   official link.」。
 * - 「Block this publisher」旁边说清楚屏蔽做什么、不做什么；「Report this invitation」「Report this publisher」是就地
 *   展开的表单（../quests/ui 的 ReportArea）。结果显示在这条邀请上。
 * 屏蔽：名称只在读得到时显示，否则「A publisher you blocked」；「Unblock」就地确认（按发布者记，列表变了问题就关掉），
 * 说清楚解除屏蔽做什么、不做什么。
 * DOM 的 id 用邀请 id 或序号拼，发布者的账号 id 只作为举报 / 解除屏蔽的目标交给容器，不放进 DOM。
 */
import { T } from "@/components/rpg/translation";
import { INVITATION_STATUS_KEYS, PUBLISHER_KIND_KEYS } from "../../text";
import type { ReadyIdentity } from "../access";
import { CloudLineT, CloudT } from "../cloud-t";
import { CloudInfo } from "../step-flow";
import { headingId, paged, type ReportTarget } from "../quests/present";
import {
  BUTTON_ROW,
  Field,
  LoadProblem,
  NOTE_BOX,
  NoticeAt,
  OfficialLink,
  PRIMARY,
  ReportArea,
  SECONDARY,
  SECTION,
  ShowMore,
  UserPostedMarker,
} from "../quests/ui";
import {
  blockViews,
  BLOCKS_ID,
  INBOX_ID,
  inboxRows,
  openUnblock,
  respondButtonId,
  unblockButtonId,
  unblockQuestionId,
  unlistedHeadingLine,
  type InboxRow,
} from "./present";
import type { SharingActions, SharingData } from "./sharing-view";

export function Inbox({ me, data, actions }: { me: ReadyIdentity; data: SharingData; actions: SharingActions }) {
  const invitations = data.invitations;
  return (
    <section id={INBOX_ID} aria-labelledby={headingId(INBOX_ID)} className={SECTION}>
      <h2 id={headingId(INBOX_ID)} tabIndex={-1} className="text-lg font-semibold">
        <T id="connect.invite.heading" />
      </h2>
      <p className="text-sm">
        <CloudT id="connect.cloud.sharing.inbox.intro" />
      </p>
      {invitations.kind === "loading" ? (
        <p role="status">
          <CloudT id="connect.cloud.sharing.inbox.loading" />
        </p>
      ) : invitations.kind === "error" ? (
        <LoadProblem code={invitations.code} onRetry={actions.reloadInvitations} />
      ) : invitations.value.length === 0 ? (
        <p>
          <T id="connect.invite.none" />
        </p>
      ) : (
        <InvitationList me={me} data={data} actions={actions} rows={inboxRowsOf(me, data, invitations.value)} />
      )}
    </section>
  );
}

function inboxRowsOf(me: ReadyIdentity, data: SharingData, rows: Parameters<typeof inboxRows>[0]): InboxRow[] {
  const locked = data.share.kind === "ready" && data.share.value.settings?.locked_by_review === true;
  return inboxRows(rows, { ageBand: me.account.ageBand, locked, today: data.today });
}

function InvitationList({ me, data, actions, rows }: { me: ReadyIdentity; data: SharingData; actions: SharingActions; rows: InboxRow[] }) {
  const page = paged(rows, data.shownInvitations);
  return (
    <>
      <ul className="space-y-4">
        {page.items.map((row) => (
          <li key={row.id}>
            <InvitationCard row={row} me={me} data={data} actions={actions} />
          </li>
        ))}
      </ul>
      <ShowMore
        shown={page.items.length}
        total={page.total}
        countKey="connect.cloud.sharing.inbox.count"
        buttonKey="connect.cloud.sharing.inbox.show_more"
        onShowMore={actions.showMoreInvitations}
      />
    </>
  );
}

const ACTION_LABELS = {
  accept: <T id="connect.invite.action.accept" />,
  decline: <T id="connect.invite.action.decline" />,
  block: <CloudT id="connect.cloud.sharing.inbox.block" />,
} as const;

export function InvitationCard({ row, me, data, actions }: { row: InboxRow; me: ReadyIdentity; data: SharingData; actions: SharingActions }) {
  const anchor = row.anchor;
  const targets: ReportTarget[] = [
    { kind: "invitation", id: row.id, anchor, own: false },
    { kind: "publisher", id: row.publisherId, anchor, own: row.publisherId === me.accountId },
  ];
  const canBlock = row.actions.includes("block");
  return (
    <article id={anchor} tabIndex={-1} aria-labelledby={`${anchor}-title`} className="min-w-0 space-y-3 rounded border border-gray-400 p-3">
      <h3 id={`${anchor}-title`} dir="auto" className="text-lg font-semibold break-words">
        {row.quest !== null ? row.quest.title : <CloudLineT line={unlistedHeadingLine(row)} />}
      </h3>
      {row.quest !== null && row.publisher !== null ? (
        <>
          <UserPostedMarker />
          <dl className="grid gap-x-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-y-1">
            <Field label="connect.cloud.sharing.inbox.field.from">
              <span dir="auto" className="font-semibold">
                {row.publisher.name}
              </span>{" "}
              · <T id={PUBLISHER_KIND_KEYS[row.publisher.kind]} />
              <span className="block">
                <CloudT id="connect.cloud.quests.publisher_verified" />
              </span>
            </Field>
            <Field label="connect.cloud.sharing.inbox.field.sent">{row.sentOn}</Field>
            {row.quest.deadline !== null && <Field label="connect.cloud.quests.field.deadline">{row.quest.deadline}</Field>}
            <Field label="connect.cloud.quests.reports.field.status">
              <T id={INVITATION_STATUS_KEYS[row.status]} />
            </Field>
          </dl>
          <OfficialLink url={row.quest.sourceUrl} />
        </>
      ) : (
        <>
          <p className="font-semibold">
            <CloudT id="connect.cloud.sharing.inbox.gone" />
          </p>
          <dl className="grid gap-x-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-y-1">
            <Field label="connect.cloud.sharing.inbox.field.sent">{row.sentOn}</Field>
            <Field label="connect.cloud.quests.reports.field.status">
              <T id={INVITATION_STATUS_KEYS[row.status]} />
            </Field>
          </dl>
        </>
      )}
      {row.acceptedNote && (
        <p className="font-semibold">
          <CloudT id="connect.cloud.sharing.inbox.accepted" />
        </p>
      )}
      {row.minorNote && (
        <p className={NOTE_BOX}>
          <CloudT id="connect.cloud.sharing.inbox.minor_accept" />
        </p>
      )}
      {row.actions.length > 0 && (
        <div className="space-y-1">
          <div className={BUTTON_ROW}>
            {row.actions.map((action) => (
              <button
                key={action}
                id={respondButtonId(anchor, action)}
                type="button"
                className={action === "accept" ? PRIMARY : SECONDARY}
                disabled={data.busy}
                aria-describedby={action === "block" ? `${anchor}-block-hint` : undefined}
                onClick={() => actions.respond(row.id, action)}
              >
                {ACTION_LABELS[action]}
              </button>
            ))}
          </div>
          {canBlock && (
            <p id={`${anchor}-block-hint`} className="text-sm">
              <CloudT id="connect.cloud.sharing.inbox.block_hint" />
            </p>
          )}
        </div>
      )}
      <ReportArea targets={targets} state={data} actions={actions.report} />
      <NoticeAt notice={data.notice} anchor={anchor} />
    </article>
  );
}

// ───────────────────────────── 屏蔽的发布者 ─────────────────────────────

export function Blocks({ data, actions }: { data: SharingData; actions: SharingActions }) {
  const blocks = data.blocks;
  const asking = blocks.kind === "ready" ? openUnblock(data.unblocking, blocks.value) : null;
  return (
    <section id={BLOCKS_ID} aria-labelledby={headingId(BLOCKS_ID)} className={SECTION}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={headingId(BLOCKS_ID)} tabIndex={-1} className="text-lg font-semibold">
          <CloudT id="connect.cloud.sharing.blocks.heading" />
        </h2>
        <CloudInfo topic="connect.cloud.sharing.blocks.heading">
          <CloudT id="connect.cloud.sharing.blocks.intro" />
        </CloudInfo>
      </div>
      {blocks.kind === "loading" ? (
        <p role="status">
          <CloudT id="connect.cloud.sharing.blocks.loading" />
        </p>
      ) : blocks.kind === "error" ? (
        <LoadProblem code={blocks.code} onRetry={actions.reloadBlocks} />
      ) : blocks.value.length === 0 ? (
        <p>
          <CloudT id="connect.cloud.sharing.blocks.empty" />
        </p>
      ) : (
        <ul className="space-y-2">
          {blockViews(blocks.value).map((b) => (
            <li key={b.anchor} id={b.anchor} className="space-y-2 rounded border border-gray-300 p-2">
              <p id={`${b.anchor}-name`} className="font-semibold">
                {b.name !== null ? <span dir="auto">{b.name}</span> : <CloudT id="connect.cloud.sharing.blocks.unnamed" />}
              </p>
              <p className="text-sm">
                <CloudLineT line={b.blockedOn} />
              </p>
              {asking !== null && asking.anchor === b.anchor ? (
                <div
                  role="group"
                  aria-labelledby={unblockQuestionId(b.anchor)}
                  aria-describedby={`${b.anchor}-name`}
                  className="space-y-2 rounded border-2 border-gray-700 p-3"
                >
                  <p id={unblockQuestionId(b.anchor)} tabIndex={-1} className="font-semibold">
                    <CloudT id="connect.cloud.sharing.blocks.question" />
                  </p>
                  <div className={BUTTON_ROW}>
                    <button type="button" className={PRIMARY} disabled={data.busy} onClick={actions.confirmUnblock}>
                      <CloudT id="connect.cloud.sharing.blocks.yes" />
                    </button>
                    <button type="button" className={SECONDARY} disabled={data.busy} onClick={actions.cancelUnblock}>
                      <CloudT id="connect.cloud.sharing.cancel" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  id={unblockButtonId(b.anchor)}
                  type="button"
                  className={SECONDARY}
                  disabled={data.busy}
                  aria-describedby={`${b.anchor}-name`}
                  onClick={() => actions.askUnblock(b.publisherId)}
                >
                  <T id="connect.invite.action.unblock" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <NoticeAt notice={data.notice} anchor={BLOCKS_ID} />
    </section>
  );
}
