/**
 * /connect/cloud/review 的后三节（纯视图，不加 use client；由 ./review-view 渲染）：
 * 5. 未处理的举报：种类、谁举报的（Reporter A、B……，不显示账号 id）、理由、补充说明、时间；
 *    「Look at the evidence」展开：举报时存下的内容（fetchReportSnapshot）与现在的样子（「Now」：容器按 id 读到的
 *    那一个发布者、任务或卡片）并排、维持会做什么（./present 的 upholdLines：按「Now」说，任务那句是「如果决定时
 *    还发布着」/ 锁定卡片 / 「可能」暂停发布者）、uphold / dismiss（两种都必须写说明；「Now」读完之前是灰的，
 *    旁边说要等它读完，审核 R2-6）。
 *    自己发的举报不能处理（只有一句说明）。读证据时 own_record 与 not_found 同一句（第 24 条）。
 * 6. 锁定的卡片（从审核记录推出来）：锁定的时间、锁定时写的说明（读到的记录里有时）、unlock（必须写说明；
 *    解锁后分享仍然关着）。卡片只按 A、B……编号，不显示 share_handle；DOM id 用容器给的号（RowKeys）。
 * 7. 审核记录：动作、对象种类（读到的发布者名称 / 任务标题）、时间、谁（你 / 另一位审核人 / 自动）、原因（connect_0004：
 *    取消核验、暂停、拒绝、移除的说明前面的 [代码]，用词说出来，./present 的 logNoteParts）和说明，不显示审核人 id。
 */
import type { ReactNode } from "react";
import type { ConnectClientError, LockedHandle, ReportSnapshotValue, ReviewLogRow, ReviewReportRow } from "@/lib/connect/cloud/client";
import type { ReadyIdentity } from "../access";
import { CloudLineT, CloudT } from "../cloud-t";
import { cloudErrorKey } from "../errors";
import type { CloudMessageKey } from "../messages";
import type { CloudLine } from "../text";
import { CardContentFields, PublisherProfileFields, QuestContentFields } from "./content";
import {
  evidenceButtonId,
  evidenceId,
  lockedAnchor,
  lockedCardLine,
  lockNote,
  LOG_ACTION_KEYS,
  LOG_TARGET_KEYS,
  logAnchor,
  logByKey,
  logIntroLine,
  logNoteParts,
  logTargetName,
  paged,
  PUBLISHER_STATUS_KEYS,
  QUEST_STATUS_KEYS,
  REPORT_KIND_KEYS,
  REPORT_REASON_KEYS,
  reportAnchor,
  reporterLines,
  reportNowLoading,
  timeLine,
  upholdLines,
  valueOf,
  type DecisionTarget,
  type Evidence,
  type ReviewActions,
  type ReviewData,
} from "./present";
import {
  CARD,
  DecisionButtons,
  DL,
  KeyField,
  ListNotes,
  LoadProblem,
  Loading,
  MaybeText,
  PanelFor,
  ProblemPrefix,
  SECONDARY,
  Section,
  ShowMore,
  UserText,
} from "./ui";

// ───────────────────────────── 举报 ─────────────────────────────

export function ReportsSection({ me, data, actions }: { me: ReadyIdentity; data: ReviewData; actions: ReviewActions }) {
  const r = data.reports;
  return (
    <Section
      section="reports"
      heading="connect.cloud.review.reports.heading"
      notice={data.notice}
      intro={
        <p className="text-sm">
          <CloudT id="connect.cloud.review.reports.intro" />
        </p>
      }
    >
      {r.kind === "loading" ? (
        <Loading />
      ) : r.kind === "error" ? (
        <LoadProblem code={r.code} onRetry={() => actions.reload("reports")} />
      ) : (
        <>
          <ListNotes note={r.note} />
          {r.value.length === 0 ? (
            <p>
              <CloudT id="connect.cloud.review.reports.empty" />
            </p>
          ) : (
            <ReportList reports={r.value} me={me} data={data} actions={actions} />
          )}
        </>
      )}
    </Section>
  );
}

function ReportList({ reports, me, data, actions }: { reports: readonly ReviewReportRow[]; me: ReadyIdentity; data: ReviewData; actions: ReviewActions }) {
  // 编号按整个列表（不只是显示的这一页），「Show more」之后不会变。
  const reporters = reporterLines(reports, me.accountId);
  const page = paged(reports, data.shown.reports);
  return (
    <>
      <ul className="space-y-4">
        {page.items.map((report, i) => (
          <li key={report.id}>
            <ReportCard report={report} reporter={reporters[i]} reports={reports} me={me} data={data} actions={actions} />
          </li>
        ))}
      </ul>
      <ShowMore
        shown={page.items.length}
        total={page.total}
        buttonKey="connect.cloud.review.reports.show_more"
        onShowMore={() => actions.showMore("reports")}
      />
    </>
  );
}

function ReportCard({
  report,
  reporter,
  reports,
  me,
  data,
  actions,
}: {
  report: ReviewReportRow;
  reporter: CloudLine;
  reports: readonly ReviewReportRow[];
  me: ReadyIdentity;
  data: ReviewData;
  actions: ReviewActions;
}) {
  const anchor = reportAnchor(report.id);
  const evidence = data.evidence !== null && data.evidence.reportId === report.id ? data.evidence : null;
  const own = report.reporter_id === me.accountId;
  const targets: DecisionTarget[] = own ? [] : (["uphold", "dismiss"] as const).map((decision) => ({ kind: "report", id: report.id, decision }));
  return (
    <article id={anchor} tabIndex={-1} aria-labelledby={`${anchor}-title`} className={CARD}>
      <h3 id={`${anchor}-title`} className="text-lg font-semibold">
        <CloudT id={REPORT_KIND_KEYS[report.target_kind]} />
      </h3>
      <dl className={DL}>
        <KeyField label="connect.cloud.review.report.field.reporter">
          <CloudLineT line={reporter} />
        </KeyField>
        <KeyField label="connect.cloud.review.report.field.reason">
          <CloudT id={REPORT_REASON_KEYS[report.reason]} />
        </KeyField>
        <KeyField label="connect.cloud.review.report.field.details">
          <MaybeText text={report.details} none="connect.cloud.review.report.details_none" />
        </KeyField>
        <KeyField label="connect.cloud.review.report.field.sent">
          <CloudLineT line={timeLine(report.created_at)} />
        </KeyField>
      </dl>
      {own && (
        <p className="text-sm font-semibold">
          <CloudT id="connect.cloud.review.report.own_report" />
        </p>
      )}
      {evidence === null ? (
        <button
          id={evidenceButtonId(anchor)}
          type="button"
          className={SECONDARY}
          disabled={data.busy}
          onClick={() => actions.openEvidence(report.id)}
        >
          <CloudT id="connect.cloud.review.report.open_evidence" />
        </button>
      ) : (
        <div id={evidenceId(anchor)} tabIndex={-1} className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="min-w-0 space-y-2 rounded border border-gray-300 p-2">
              <h4 className="font-semibold">
                <CloudT id="connect.cloud.review.report.then_heading" />
              </h4>
              <SnapshotView evidence={evidence} onRetry={() => actions.openEvidence(report.id)} />
            </div>
            <div className="min-w-0 space-y-2 rounded border border-gray-300 p-2">
              <h4 className="font-semibold">
                <CloudT id="connect.cloud.review.report.now_heading" />
              </h4>
              <NowView report={report} evidence={evidence} />
            </div>
          </div>
          <div className="space-y-1">
            <h4 className="font-semibold">
              <CloudT id="connect.cloud.review.uphold.heading" />
            </h4>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {upholdLines(report, { now: valueOf(evidence.now), reports }).map((line, i) => (
                <li key={i}>
                  <CloudLineT line={line} />
                </li>
              ))}
            </ul>
          </div>
          <DecisionButtons
            anchor={anchor}
            targets={targets}
            decision={data.decision}
            busy={data.busy}
            onAsk={actions.ask}
            wait={reportNowLoading(evidence, report.id) ? "connect.cloud.review.report.wait_for_now" : null}
          />
          <PanelFor targets={targets} decision={data.decision} name={null} busy={data.busy} actions={actions} />
          <button type="button" className={SECONDARY} disabled={data.busy} onClick={actions.closeEvidence}>
            <CloudT id="connect.cloud.review.report.close_evidence" />
          </button>
        </div>
      )}
    </article>
  );
}

/** 读证据失败：own_record 与 not_found 同一句（第 24 条），其余用共用的「读」的说法；可以再试。 */
function EvidenceProblem({ code, onRetry }: { code: ConnectClientError; onRetry: () => void }) {
  const key = code === "own_record" || code === "not_found" ? "connect.cloud.review.problem.not_available" : cloudErrorKey(code);
  return (
    <div className="space-y-2">
      <p role="alert">
        <ProblemPrefix /> <CloudT id={key} />
      </p>
      <button type="button" className={SECONDARY} onClick={onRetry}>
        <CloudT id="connect.cloud.common.retry" />
      </button>
    </div>
  );
}

/** 「When it was reported」：举报时存下的内容（按形状）。举报人当时看不到的部分是 null。 */
function SnapshotView({ evidence, onRetry }: { evidence: Evidence; onRetry: () => void }) {
  const s = evidence.snapshot;
  if (s.kind === "loading") return <Loading id="connect.cloud.review.report.evidence_loading" />;
  if (s.kind === "error") return <EvidenceProblem code={s.code} onRetry={onRetry} />;
  if (s.value === null) return <Sentence id="connect.cloud.review.report.then_none" />;
  return <StoredSnapshot value={s.value} />;
}

function StoredSnapshot({ value }: { value: ReportSnapshotValue }) {
  switch (value.shape) {
    case "publisher": {
      const p = value.snapshot;
      if (p.display_name === null && p.kind === null && p.organization_url === null && p.description === null) {
        return <Sentence id="connect.cloud.review.report.then_publisher_hidden" />;
      }
      return (
        <dl className={DL}>
          <PublisherProfileFields p={p} />
        </dl>
      );
    }
    case "quest": {
      const { publisher_display_name: publisherName, ...quest } = value.snapshot;
      const hidden = Object.values(quest).every((v) => v === null);
      return (
        <>
          {hidden && <Sentence id="connect.cloud.review.report.then_quest_hidden" />}
          <dl className={DL}>
            <KeyField label="connect.cloud.review.quest.field.publisher">
              {publisherName === null ? <CloudT id="connect.cloud.review.not_given" /> : <UserText text={publisherName} />}
            </KeyField>
            {!hidden && <QuestContentFields q={quest} />}
          </dl>
        </>
      );
    }
    case "talent_card":
      return <CardContentFields card={value.snapshot} />;
  }
}

/** 「Now」：现在的样子（容器按 id 读到的那一个发布者、任务；举报名片时那一张卡片）。 */
function NowView({ report, evidence }: { report: ReviewReportRow; evidence: Evidence }) {
  const now = evidence.now;
  if (now.kind === "loading") return <Loading />;
  if (now.kind === "error") return <Sentence id="connect.cloud.review.report.now_unreadable" />;
  switch (report.target_kind) {
    case "publisher": {
      const row = now.value.publisher;
      if (row === null) return <Sentence id="connect.cloud.review.report.now_publisher_missing" />;
      return (
        <dl className={DL}>
          <PublisherProfileFields p={row} />
          <KeyField label="connect.cloud.review.field.status">
            <CloudT id={PUBLISHER_STATUS_KEYS[row.status]} />
          </KeyField>
        </dl>
      );
    }
    case "quest":
    case "invitation": {
      const intro = report.target_kind === "invitation" ? <Sentence id="connect.cloud.review.report.now_invitation" /> : null;
      const quest = now.value.quest;
      if (quest === null) {
        return (
          <>
            {intro}
            <Sentence id="connect.cloud.review.report.now_quest_missing" />
          </>
        );
      }
      return (
        <>
          {intro}
          <dl className={DL}>
            <KeyField label="connect.cloud.review.quest.field.status">
              <CloudT id={QUEST_STATUS_KEYS[quest.status === "published" ? "published" : "in_review"]} />
            </KeyField>
            <KeyField label="connect.cloud.review.quest.field.publisher">
              {quest.publisher === null ? (
                <CloudT id="connect.cloud.review.quest.publisher_missing" />
              ) : (
                <>
                  <UserText text={quest.publisher.display_name} />
                  <span className="block">
                    <CloudT id={PUBLISHER_STATUS_KEYS[quest.publisher.status]} />
                  </span>
                </>
              )}
            </KeyField>
            <QuestContentFields q={quest} />
          </dl>
        </>
      );
    }
    case "talent_card": {
      const card = now.value.card;
      return card === null ? <Sentence id="connect.cloud.review.report.now_card_missing" /> : <CardContentFields card={card} />;
    }
  }
}

function Sentence({ id }: { id: CloudMessageKey }) {
  return (
    <p className="text-sm">
      <CloudT id={id} />
    </p>
  );
}

// ───────────────────────────── 锁定的卡片 ─────────────────────────────

export function LockedSection({ data, actions }: { data: ReviewData; actions: ReviewActions }) {
  const l = data.locked;
  return (
    <Section
      section="locked"
      heading="connect.cloud.review.locked.heading"
      notice={data.notice}
      intro={
        <p className="text-sm">
          <CloudT id="connect.cloud.review.locked.intro" />
        </p>
      }
    >
      {l.kind === "loading" ? (
        <Loading />
      ) : l.kind === "error" ? (
        <LoadProblem code={l.code} onRetry={() => actions.reload("locked")} />
      ) : (
        <>
          <ListNotes note={l.note} />
          {l.value.length === 0 ? (
            <p>
              <CloudT id="connect.cloud.review.locked.empty" />
            </p>
          ) : (
            <LockedList data={data} actions={actions} rows={l.value} />
          )}
        </>
      )}
    </Section>
  );
}

function LockedList({ rows, data, actions }: { rows: readonly LockedHandle[]; data: ReviewData; actions: ReviewActions }) {
  const page = paged(rows, data.shown.locked);
  const log = valueOf(data.log);
  return (
    <>
      <ul className="space-y-4">
        {page.items.map((row, i) => {
          const anchor = lockedAnchor(data.keys, row.shareHandle);
          const targets: DecisionTarget[] = [{ kind: "unlock", id: row.shareHandle }];
          const note = lockNote(row.shareHandle, log);
          return (
            <li key={row.shareHandle}>
              <article id={anchor} tabIndex={-1} aria-labelledby={`${anchor}-title`} className={CARD}>
                <h3 id={`${anchor}-title`} className="text-lg font-semibold">
                  <CloudLineT line={lockedCardLine(i)} />
                </h3>
                <dl className={DL}>
                  <KeyField label="connect.cloud.review.locked.field.since">
                    <CloudLineT line={timeLine(row.lockedAt)} />
                  </KeyField>
                  {note !== null && (
                    <KeyField label="connect.cloud.review.locked.field.note">
                      <UserText text={note} />
                    </KeyField>
                  )}
                </dl>
                <DecisionButtons anchor={anchor} targets={targets} decision={data.decision} busy={data.busy} onAsk={actions.ask} />
                <PanelFor targets={targets} decision={data.decision} name={null} busy={data.busy} actions={actions} />
              </article>
            </li>
          );
        })}
      </ul>
      <ShowMore shown={page.items.length} total={page.total} buttonKey="connect.cloud.review.locked.show_more" onShowMore={() => actions.showMore("locked")} />
    </>
  );
}

// ───────────────────────────── 审核记录 ─────────────────────────────

export function LogSection({ me, data, actions }: { me: ReadyIdentity; data: ReviewData; actions: ReviewActions }) {
  const l = data.log;
  return (
    <Section
      section="log"
      heading="connect.cloud.review.log.heading"
      notice={data.notice}
      intro={
        <p className="text-sm">
          <CloudLineT line={logIntroLine()} />
        </p>
      }
    >
      {l.kind === "loading" ? (
        <Loading />
      ) : l.kind === "error" ? (
        <LoadProblem code={l.code} onRetry={() => actions.reload("log")} />
      ) : (
        <>
          <ListNotes note={l.note} />
          {l.value.length === 0 ? (
            <p>
              <CloudT id="connect.cloud.review.log.empty" />
            </p>
          ) : (
            <LogList rows={l.value} me={me} data={data} actions={actions} />
          )}
        </>
      )}
    </Section>
  );
}

function LogList({ rows, me, data, actions }: { rows: readonly ReviewLogRow[]; me: ReadyIdentity; data: ReviewData; actions: ReviewActions }) {
  const page = paged(rows, data.shown.log);
  const publishers = valueOf(data.publishers);
  const quests = valueOf(data.quests);
  return (
    <>
      <ul className="space-y-2">
        {page.items.map((row) => {
          const name = logTargetName(row, publishers, quests);
          // connect_0004：数据库把原因写在说明前面（[代码]）：拆开，原因用词说出来，说明单独显示。
          const parts = logNoteParts(row);
          return (
            <li key={row.id} id={logAnchor(row)} tabIndex={-1} className="space-y-1 rounded border border-gray-300 p-2">
              <p className="font-semibold">
                <CloudT id={LOG_ACTION_KEYS[row.action]} />
              </p>
              <dl className={DL}>
                <KeyField label="connect.cloud.review.log.field.about">
                  <LogTarget kind={<CloudT id={LOG_TARGET_KEYS[row.target_kind]} />} name={name} />
                </KeyField>
                <KeyField label="connect.cloud.review.log.field.when">
                  <CloudLineT line={timeLine(row.created_at)} />
                </KeyField>
                <KeyField label="connect.cloud.review.log.field.by">
                  <CloudT id={logByKey(row, me.accountId)} />
                </KeyField>
                {parts.reason !== null && (
                  <KeyField label="connect.cloud.review.field.reason">
                    <CloudT id={parts.reason} />
                  </KeyField>
                )}
                <KeyField label="connect.cloud.review.log.field.note">
                  <MaybeText text={parts.note} none="connect.cloud.review.log.note_none" />
                </KeyField>
              </dl>
            </li>
          );
        })}
      </ul>
      <ShowMore shown={page.items.length} total={page.total} buttonKey="connect.cloud.review.log.show_more" onShowMore={() => actions.showMore("log")} />
    </>
  );
}

function LogTarget({ kind, name }: { kind: ReactNode; name: string | null }) {
  if (name === null) return <>{kind}</>;
  return (
    <>
      {kind} · <UserText text={name} />
    </>
  );
}
