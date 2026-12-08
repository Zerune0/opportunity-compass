/**
 * /connect/cloud/talent 的界面（纯视图：只吃身份状态、页面状态和动作，不碰 Supabase、浏览器存储和时钟）。
 * 由客户端容器 ./talent-page 渲染（本文件不加 use client）；测试直接用 renderToStaticMarkup 渲染。
 * 框架只让有效的发布者（已核实、成年账号：activePublisher）进来。
 *
 * - 卡片：每次 20 张，「Show more」再显示 20 张；按标签筛选（在页面里，决定 11）。卡片只显示学生分享了的项，
 *   没有名字、学校、联系方式，也不评论年龄（决定 6）。每张卡片可以邀请到自己的一个列出的任务，或举报这张卡片。
 * - 发出的邀请：每条的状态按接口说明 4(d) 的白话（不猜原因）；等回应的可以撤回（页面里确认）。
 * - 自己关于卡片的举报：只有「Open / Closed」（决定 5）。
 * - 一个 h1 在框架里；这里从 h2 开始。每个控件有标签，按钮和链接有 min-h-11，结果在 role="status"、问题在 role="alert"。
 */
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { T } from "@/components/rpg/translation";
import type { OwnReportRow, QuestRow, SentInvitationRow, TalentCardRow } from "@/lib/connect/cloud/client";
import { EVIDENCE_KIND_KEYS, EVIDENCE_STATUS_KEYS, SKILL_LEVEL_KEYS } from "../../text";
import { CLOUD_PATHS } from "../access";
import { CloudLineT, CloudT } from "../cloud-t";
import type { CloudMessageKey } from "../messages";
import { CloudShell } from "../shell";
import { CloudInfo, CloudStepBar, CloudStepPanel, useCloudSteps, type CloudStepDef } from "../step-flow";
import { cloudLine, isolate } from "../text";
import { useCloudLang, useCloudText } from "../use-cloud-text";
import type { IdentityState } from "../use-identity";
import {
  BUTTON_ROW,
  CappedNote,
  ConfirmBox,
  Field,
  INPUT,
  LINK,
  LoadState,
  PRIMARY,
  SECONDARY,
  SECTION,
  ShowMore,
  StatusLine,
  useFocusRequest,
  useTextString,
} from "../publisher/ui";
import {
  allTags,
  cardButtonId,
  cardCode,
  cardId,
  cardParts,
  cardReports,
  cardStatusId,
  dateOf,
  filterCards,
  hasPending,
  inviteLeftLine,
  inviteOptionLine,
  invitedQuestIds,
  listedQuests,
  panelFieldId,
  panelId,
  panelStatusId,
  REPORT_REASON_KEYS,
  REPORT_REASON_LIST,
  REPORT_STATUS_KEYS,
  reportItemId,
  reportLeftLine,
  sentConfirmId,
  sentItemId,
  sentLines,
  sentWithdrawId,
  TALENT_IDS,
  tagLabel,
  type TalentActions,
  type TalentPageState,
} from "./present";

export interface TalentViewProps {
  identity: IdentityState;
  onRetry: () => void;
  state: TalentPageState;
  actions: TalentActions;
}

export function TalentView({ identity, onRetry, state, actions }: TalentViewProps) {
  return (
    <CloudShell
      route="talent"
      heading="connect.cloud.talent.heading"
      identity={identity}
      onRetry={onRetry}
      intro={
        <p className="text-gray-700">
          <CloudT id="connect.cloud.talent.intro" />
        </p>
      }
    >
      {() => <TalentBody state={state} actions={actions} />}
    </CloudShell>
  );
}

type TalentPart = "cards" | "sent" | "reports";
const PART_PREFIX = "talent";
const PARTS: CloudStepDef<TalentPart>[] = [
  { key: "cards", label: "connect.cloud.talent.cards.heading" },
  { key: "sent", label: "connect.cloud.talent.sent.heading" },
  { key: "reports", label: "connect.cloud.talent.reports.heading" },
];

/**
 * 三块（../step-flow，不分先后）：卡片（筛选 → 卡片 → 邀请 / 举报的表单都在卡片上）→ 发出的邀请 → 自己的举报。
 * 一次只显示一块；焦点请求的目标在别的块里时（例如撤回邀请之后的结果）页面自己切过去。
 */
function TalentBody({ state, actions }: { state: TalentPageState; actions: TalentActions }) {
  useFocusRequest(state.focus);
  const quests = state.quests.status === "ready" ? state.quests.value : [];
  const sent = state.sent.status === "ready" ? state.sent.value : [];
  const flow = useCloudSteps<TalentPart>({
    prefix: PART_PREFIX,
    steps: PARTS,
    initial: "cards",
    fallback: "cards",
    focusTarget: state.focus?.target ?? null,
    focusRequest: state.focus,
    ordered: false,
  });
  return (
    <>
      <CloudStepBar prefix={PART_PREFIX} steps={PARTS} states={flow.states} onGo={flow.goTo} ordered={false} />
      <CloudStepPanel prefix={PART_PREFIX} step="cards" current={flow.current}>
        <CardsSection state={state} actions={actions} quests={quests} sent={sent} />
      </CloudStepPanel>
      <CloudStepPanel prefix={PART_PREFIX} step="sent" current={flow.current}>
        <SentSection state={state} actions={actions} quests={quests} />
      </CloudStepPanel>
      <CloudStepPanel prefix={PART_PREFIX} step="reports" current={flow.current}>
        <ReportsSection state={state} actions={actions} />
      </CloudStepPanel>
    </>
  );
}

// ───────────────────────────── 卡片 ─────────────────────────────

interface ListProps {
  state: TalentPageState;
  actions: TalentActions;
  quests: readonly QuestRow[];
  sent: readonly SentInvitationRow[];
}

function CardsSection(props: ListProps) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={SECTION}>
      <h2 id={headingId} className="text-lg font-semibold">
        <CloudT id="connect.cloud.talent.cards.heading" />
      </h2>
      <LoadState data={props.state.cards} loading="connect.cloud.talent.cards.loading" onRetry={props.actions.retryData}>
        {(cards) =>
          cards.length === 0 ? (
            <p>
              <CloudT id="connect.cloud.talent.cards.empty" />
            </p>
          ) : (
            <CardList cards={cards} {...props} />
          )
        }
      </LoadState>
    </section>
  );
}

function CardList({ cards, state, actions, quests, sent }: ListProps & { cards: readonly TalentCardRow[] }) {
  const text = useTextString();
  const tags = allTags(cards);
  const filtered = filterCards(cards, state.tag);
  const shown = Math.min(state.shownCards, filtered.length);
  const all = text({ cloud: "connect.cloud.talent.filter.all" });
  return (
    <>
      {tags.length > 0 && (
        <div className="min-w-0 space-y-1">
          <label htmlFor={TALENT_IDS.filter} className="block font-semibold">
            <CloudT id="connect.cloud.talent.filter.label" />
          </label>
          <select id={TALENT_IDS.filter} className={INPUT} value={state.tag} onChange={(e) => actions.setTag(e.target.value)}>
            <option value="" lang={all.lang}>
              {all.text}
            </option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>
                {tagLabel(tag)}
              </option>
            ))}
          </select>
        </div>
      )}
      <p role="status" className="text-sm">
        <CloudT id="connect.cloud.talent.filter.count" values={{ shown, total: filtered.length }} />
      </p>
      <CappedNote capped={state.capped.cards} text="connect.cloud.talent.capped" />
      {filtered.length === 0 ? (
        <p>
          <CloudT id="connect.cloud.talent.cards.empty_filter" />
        </p>
      ) : (
        <ul className="space-y-4">
          {filtered.slice(0, shown).map((card) => (
            <CardItem key={card.share_handle} card={card} state={state} actions={actions} quests={quests} sent={sent} />
          ))}
        </ul>
      )}
      <ShowMore label="connect.cloud.talent.show_more" hidden={filtered.length - shown} onClick={actions.showMoreCards} />
    </>
  );
}

function CardItem({ card, state, actions, quests, sent }: ListProps & { card: TalentCardRow }) {
  const handle = card.share_handle;
  const parts = cardParts(card);
  const headingId = cardId(handle);
  const panel = state.panel !== null && state.panel.handle === handle ? state.panel.kind : null;
  const notice = state.cardNotice !== null && state.cardNotice.handle === handle ? state.cardNotice.notice : null;
  return (
    <li className="min-w-0 space-y-2 rounded border border-gray-300 p-3">
      <h3 id={headingId} tabIndex={-1} className="font-semibold">
        <CloudT id="connect.cloud.talent.card.heading" values={{ code: cardCode(handle) }} />
      </h3>
      <p className="text-sm">
        <CloudT id="connect.cloud.talent.card.updated" values={{ date: card.updated_on }} />
      </p>
      <dl className="space-y-2">
        {parts.skills && (
          <Part term="connect.cloud.talent.card.skills">
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {(card.skills ?? []).map((s) => (
                <li key={s.name}>
                  <bdi>{tagLabel(s.name)}</bdi> (<T id={SKILL_LEVEL_KEYS[s.level]} />)
                </li>
              ))}
            </ul>
          </Part>
        )}
        {parts.interests && (
          <Part term="connect.cloud.talent.card.interests">
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {(card.interests ?? []).map((interest) => (
                <li key={interest}>
                  <bdi>{tagLabel(interest)}</bdi>
                </li>
              ))}
            </ul>
          </Part>
        )}
        {parts.evidence && (
          <Part term="connect.cloud.talent.card.evidence">
            <ul className="space-y-1">
              {(card.evidence ?? []).map((e, i) => (
                <li key={i}>
                  <T id={EVIDENCE_KIND_KEYS[e.kind]} /> · <T id={EVIDENCE_STATUS_KEYS[e.status]} />
                  {e.skills.length > 0 && (
                    <>
                      {" · "}
                      <T id="connect.preview.skills_detail" values={{ skills: isolate(e.skills.map(tagLabel).join(", ")) }} />
                    </>
                  )}
                </li>
              ))}
            </ul>
          </Part>
        )}
        {parts.note && (
          <Part term="connect.cloud.talent.card.note">
            <bdi className="whitespace-pre-wrap break-words">{card.collaboration_note}</bdi>
          </Part>
        )}
      </dl>
      {hasPending(sent, handle) && (
        <p className="text-sm font-semibold">
          <CloudT id="connect.cloud.talent.card.pending" />
        </p>
      )}
      <StatusLine id={cardStatusId(handle)} notice={notice} />
      {panel === null && (
        <div role="group" aria-labelledby={headingId} className={BUTTON_ROW}>
          <button id={cardButtonId(handle, "invite")} type="button" className={PRIMARY} disabled={state.busy} onClick={() => actions.openInvite(handle)}>
            <CloudT id="connect.cloud.talent.invite.open" />
          </button>
          <button id={cardButtonId(handle, "report")} type="button" className={SECONDARY} disabled={state.busy} onClick={() => actions.openReport(handle)}>
            <CloudT id="connect.cloud.talent.report.open" />
          </button>
        </div>
      )}
      {panel === "invite" && <InvitePanel handle={handle} state={state} actions={actions} quests={quests} sent={sent} />}
      {panel === "report" && <ReportPanel handle={handle} state={state} actions={actions} />}
    </li>
  );
}

function Part({ term, children }: { term: CloudMessageKey; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="font-semibold">
        <CloudT id={term} />
      </dt>
      <dd>{children}</dd>
    </div>
  );
}

function InvitePanel({ handle, state, actions, quests, sent }: ListProps & { handle: string }) {
  const text = useTextString();
  const cloudT = useCloudText();
  const cloudLang = useCloudLang();
  const id = panelId(handle);
  const fieldId = panelFieldId(handle, "quest");
  const listed = listedQuests(quests, state.today);
  const invited = invitedQuestIds(sent, handle);
  const left = inviteLeftLine(state.limits, state.counts);
  const choose = text({ cloud: "connect.cloud.talent.invite.choose" });
  return (
    <form
      id={id}
      noValidate
      aria-labelledby={`${id}-heading`}
      className="space-y-3 rounded border-2 border-gray-700 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        actions.sendInvite();
      }}
    >
      <h4 id={`${id}-heading`} tabIndex={-1} className="font-semibold">
        <CloudT id="connect.cloud.talent.invite.open" />
      </h4>
      <p className="text-sm">
        <CloudT id="connect.cloud.talent.invite.what_student_sees" />
      </p>
      <LoadState data={state.quests} loading="connect.cloud.publisher.quests.loading" onRetry={actions.retryData}>
        {() =>
          listed.length === 0 ? (
            <p>
              <CloudT id="connect.cloud.talent.invite.no_quests" />{" "}
              <Link href={CLOUD_PATHS.publisher} className={LINK}>
                <CloudT id="connect.cloud.talent.invite.quests_link" />
              </Link>
            </p>
          ) : (
            <div className="min-w-0 space-y-1">
              <label htmlFor={fieldId} className="block font-semibold">
                <CloudT id="connect.cloud.talent.invite.quest_label" />
              </label>
              <select
                id={fieldId}
                className={INPUT}
                value={state.inviteQuest}
                disabled={state.busy}
                aria-describedby={panelStatusId(handle)}
                onChange={(e) => actions.chooseQuest(e.target.value)}
              >
                <option value="" lang={choose.lang}>
                  {choose.text}
                </option>
                {listed.map((q) => {
                  const already = inviteOptionLine(q, invited.has(q.id));
                  return already === null ? (
                    <option key={q.id} value={q.id}>
                      {q.title ?? ""}
                    </option>
                  ) : (
                    <option key={q.id} value={q.id} disabled lang={cloudLang(already.key)}>
                      {cloudT(already.key, already.values)}
                    </option>
                  );
                })}
              </select>
            </div>
          )
        }
      </LoadState>
      <CappedNote capped={state.capped.quests} text="connect.cloud.talent.capped" />
      {left !== null && (
        <p className="text-sm">
          <CloudLineT line={left} />
        </p>
      )}
      <StatusLine id={panelStatusId(handle)} notice={state.panelNotice} />
      <div className={BUTTON_ROW}>
        {listed.length > 0 && (
          <button type="submit" className={PRIMARY} disabled={state.busy}>
            <CloudT id="connect.cloud.talent.invite.send" />
          </button>
        )}
        <button type="button" className={SECONDARY} disabled={state.busy} onClick={actions.closePanel}>
          <CloudT id="connect.cloud.talent.cancel" />
        </button>
      </div>
    </form>
  );
}

function ReportPanel({ handle, state, actions }: { handle: string; state: TalentPageState; actions: TalentActions }) {
  const text = useTextString();
  const id = panelId(handle);
  const left = reportLeftLine(state.limits, state.counts);
  const choose = text({ cloud: "connect.cloud.talent.report.choose" });
  const linesFor = (field: "reason" | "details") => state.reportProblems.filter((p) => p.field === field).map((p) => p.line);
  return (
    <form
      id={id}
      noValidate
      aria-labelledby={`${id}-heading`}
      className="space-y-3 rounded border-2 border-gray-700 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        actions.sendReport();
      }}
    >
      <h4 id={`${id}-heading`} tabIndex={-1} className="font-semibold">
        <CloudT id="connect.cloud.talent.report.open" />
      </h4>
      <p className="text-sm">
        <CloudT id="connect.cloud.talent.report.about" />
      </p>
      <Field id={panelFieldId(handle, "reason")} label={{ cloud: "connect.cloud.talent.report.reason_label" }} problems={linesFor("reason")}>
        {(aria) => (
          <select
            id={panelFieldId(handle, "reason")}
            className={INPUT}
            value={state.report.reason}
            disabled={state.busy}
            onChange={(e) => actions.reportReason(REPORT_REASON_LIST.find((r) => r === e.target.value) ?? "")}
            {...aria}
          >
            <option value="" lang={choose.lang}>
              {choose.text}
            </option>
            {REPORT_REASON_LIST.map((reason) => {
              const o = text({ cloud: REPORT_REASON_KEYS[reason] });
              return (
                <option key={reason} value={reason} lang={o.lang}>
                  {o.text}
                </option>
              );
            })}
          </select>
        )}
      </Field>
      <Field
        id={panelFieldId(handle, "details")}
        label={{ cloud: "connect.cloud.talent.report.details_label" }}
        hint={{ cloud: "connect.cloud.talent.report.details_hint" }}
        problems={linesFor("details")}
      >
        {(aria) => (
          <textarea
            id={panelFieldId(handle, "details")}
            rows={3}
            className={INPUT}
            value={state.report.details}
            disabled={state.busy}
            onChange={(e) => actions.reportDetails(e.target.value)}
            {...aria}
          />
        )}
      </Field>
      {left !== null && (
        <p className="text-sm">
          <CloudLineT line={left} />
        </p>
      )}
      <StatusLine id={panelStatusId(handle)} notice={state.panelNotice} />
      <div className={BUTTON_ROW}>
        <button type="submit" className={PRIMARY} disabled={state.busy}>
          <CloudT id="connect.cloud.talent.report.send" />
        </button>
        <button type="button" className={SECONDARY} disabled={state.busy} onClick={actions.closePanel}>
          <CloudT id="connect.cloud.talent.cancel" />
        </button>
      </div>
    </form>
  );
}

// ───────────────────────────── 发出的邀请 ─────────────────────────────

function SentSection({ state, actions, quests }: { state: TalentPageState; actions: TalentActions; quests: readonly QuestRow[] }) {
  return (
    <section aria-labelledby={TALENT_IDS.sentHeading} className={SECTION}>
      <h2 id={TALENT_IDS.sentHeading} className="text-lg font-semibold">
        <CloudT id="connect.cloud.talent.sent.heading" />
      </h2>
      <StatusLine id={TALENT_IDS.sentStatus} notice={state.sentNotice} />
      <LoadState data={state.sent} loading="connect.cloud.talent.sent.loading" onRetry={actions.retryData}>
        {(rows) =>
          rows.length === 0 ? (
            <p>
              <CloudT id="connect.cloud.talent.sent.empty" />
            </p>
          ) : (
            <>
              <CappedNote capped={state.capped.sent} text="connect.cloud.talent.capped" />
              <ul className="space-y-3">
                {rows.slice(0, state.shownSent).map((row) => (
                  <SentItem key={row.id} row={row} state={state} actions={actions} quests={quests} />
                ))}
              </ul>
              <ShowMore label="connect.cloud.talent.show_more" hidden={rows.length - state.shownSent} onClick={actions.showMoreSent} />
            </>
          )
        }
      </LoadState>
    </section>
  );
}

function SentItem({ row, state, actions, quests }: { row: SentInvitationRow; state: TalentPageState; actions: TalentActions; quests: readonly QuestRow[] }) {
  const lines = sentLines(row, quests);
  const titleId = sentItemId(row.id);
  return (
    <li className="min-w-0 space-y-1 rounded border border-gray-300 p-3">
      <h3 id={titleId} tabIndex={-1} className="font-semibold">
        <CloudT id="connect.cloud.talent.sent.card" values={{ code: cardCode(row.share_handle) }} />
      </h3>
      {lines.map((line, i) => (
        <p key={i} className={i === lines.length - 1 ? "font-semibold" : "text-sm"}>
          <CloudLineT line={line} />
        </p>
      ))}
      {row.status === "pending" &&
        (state.confirmWithdraw === row.id ? (
          <ConfirmBox
            id={sentConfirmId(row.id)}
            question={cloudLine("connect.cloud.talent.sent.withdraw_question")}
            yes="connect.cloud.talent.sent.withdraw"
            cancel="connect.cloud.talent.cancel"
            busy={state.busy}
            onYes={actions.confirmWithdraw}
            onCancel={actions.cancelWithdraw}
          />
        ) : (
          <button
            id={sentWithdrawId(row.id)}
            type="button"
            className={SECONDARY}
            disabled={state.busy}
            aria-describedby={titleId}
            onClick={() => actions.askWithdraw(row.id)}
          >
            <CloudT id="connect.cloud.talent.sent.withdraw" />
          </button>
        ))}
    </li>
  );
}

// ───────────────────────────── 自己的举报 ─────────────────────────────

function ReportsSection({ state, actions }: { state: TalentPageState; actions: TalentActions }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={SECTION}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={headingId} className="text-lg font-semibold">
          <CloudT id="connect.cloud.talent.reports.heading" />
        </h2>
        <CloudInfo topic="connect.cloud.talent.reports.heading">
          <CloudT id="connect.cloud.talent.reports.intro" />
        </CloudInfo>
      </div>
      <LoadState data={state.reports} loading="connect.cloud.talent.reports.loading" onRetry={actions.retryData}>
        {(rows) => <ReportList reports={cardReports(rows)} shown={state.shownReports} onMore={actions.showMoreReports} />}
      </LoadState>
    </section>
  );
}

function ReportList({ reports, shown, onMore }: { reports: readonly OwnReportRow[]; shown: number; onMore: () => void }) {
  if (reports.length === 0) {
    return (
      <p>
        <CloudT id="connect.cloud.talent.reports.empty" />
      </p>
    );
  }
  return (
    <>
      <ul className="space-y-2">
        {reports.slice(0, shown).map((r) => (
          <li key={r.id} id={reportItemId(r.id)} tabIndex={-1} className="break-words">
            <CloudT id={REPORT_REASON_KEYS[r.reason]} /> ·{" "}
            <span className="font-semibold">
              <CloudT id={REPORT_STATUS_KEYS[r.status]} />
            </span>{" "}
            · <CloudT id="connect.cloud.talent.sent.sent_on" values={{ date: dateOf(r.created_at) }} />
          </li>
        ))}
      </ul>
      <ShowMore label="connect.cloud.talent.show_more" hidden={reports.length - shown} onClick={onMore} />
    </>
  );
}
