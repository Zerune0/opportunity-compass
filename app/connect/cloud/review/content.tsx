/**
 * /connect/cloud/review 里显示一行内容的几块（纯视图，不加 use client）：发布者资料、任务的内容列、名片的内容。
 * 审核卡片（./review-view）和举报的「When it was reported / Now」两栏（./reports-view）用同一套，方便对照。
 * 每一项都显示；没有的（null）说「Not given」/「Not shared」，不省略，所以举报时与现在可以逐行比较。
 * 用户写的文字单独成段（dir="auto"）；链接新标签页打开，地址以文字显示。
 */
import { T } from "@/components/rpg/translation";
import type { PublisherRow } from "@/lib/connect/cloud/client";
import type { CloudReportQuestSnapshot, CloudTalentCardContent } from "@/lib/connect/cloud/rules";
import type { PublisherKind } from "@/lib/types";
import { isolate } from "../text";
import { CATEGORY_KEYS, EVIDENCE_KIND_KEYS, EVIDENCE_STATUS_KEYS, FORMAT_KEYS, PUBLISHER_KIND_KEYS, SKILL_LEVEL_KEYS } from "../../text";
import { CloudLineT, CloudT } from "../cloud-t";
import { hoursLine, payLine, PUBLISHER_REASON_KEYS, PUBLISHER_STATUS_KEYS, timeLine } from "./present";
import { DL, ExternalLink, Field, KeyField, MaybeText, UserText } from "./ui";

/** 没有填的一项。 */
export function NotGiven() {
  return <CloudT id="connect.cloud.review.not_given" />;
}

/** 发布者资料的四项（名称、种类、网址、简介）；举报时存下的那一份里每一项都可能是 null。 */
export interface PublisherProfileView {
  display_name: string | null;
  kind: PublisherKind | null;
  organization_url: string | null;
  description: string | null;
}

/** 发布者资料（放在 <dl> 里的几行）。 */
export function PublisherProfileFields({ p }: { p: PublisherProfileView }) {
  return (
    <>
      <KeyField label="connect.cloud.review.field.name">{p.display_name === null ? <NotGiven /> : <UserText text={p.display_name} />}</KeyField>
      <KeyField label="connect.cloud.review.field.kind">{p.kind === null ? <NotGiven /> : <T id={PUBLISHER_KIND_KEYS[p.kind]} />}</KeyField>
      <KeyField label="connect.cloud.review.field.website">
        {p.organization_url === null ? (
          <CloudT id="connect.cloud.review.website_none" />
        ) : (
          <ExternalLink url={p.organization_url} label="connect.cloud.review.website_link" />
        )}
      </KeyField>
      <KeyField label="connect.cloud.review.field.description">
        <MaybeText text={p.description} none="connect.cloud.review.description_none" />
      </KeyField>
    </>
  );
}

/** 一行发布者（审核卡片）：资料、状态、注册和改过的时间、核对 / 暂停的时间。 */
export function PublisherRowFields({ row }: { row: PublisherRow }) {
  return (
    <dl className={DL}>
      <KeyField label="connect.cloud.review.field.kind">
        <T id={PUBLISHER_KIND_KEYS[row.kind]} />
      </KeyField>
      <KeyField label="connect.cloud.review.field.status">
        <CloudT id={PUBLISHER_STATUS_KEYS[row.status]} />
      </KeyField>
      {row.status_reason !== null && (
        <KeyField label="connect.cloud.review.field.reason">
          <CloudT id={PUBLISHER_REASON_KEYS[row.status_reason]} />
        </KeyField>
      )}
      <KeyField label="connect.cloud.review.field.website">
        {row.organization_url === null ? (
          <CloudT id="connect.cloud.review.website_none" />
        ) : (
          <ExternalLink url={row.organization_url} label="connect.cloud.review.website_link" />
        )}
      </KeyField>
      <KeyField label="connect.cloud.review.field.description">
        <MaybeText text={row.description} none="connect.cloud.review.description_none" />
      </KeyField>
      <KeyField label="connect.cloud.review.field.signed_up">
        <CloudLineT line={timeLine(row.created_at)} />
      </KeyField>
      <KeyField label="connect.cloud.review.field.changed">
        <CloudLineT line={timeLine(row.updated_at)} />
      </KeyField>
      {row.verified_at !== null && (
        <KeyField label="connect.cloud.review.field.checked_on">
          <CloudLineT line={timeLine(row.verified_at)} />
        </KeyField>
      )}
      {row.suspended_at !== null && (
        <KeyField label="connect.cloud.review.field.suspended_on">
          <CloudLineT line={timeLine(row.suspended_at)} />
        </KeyField>
      )}
    </dl>
  );
}

/** 任务的 14 个内容列（举报时存下的那一份也是这 14 个）。 */
export type QuestContentView = Omit<CloudReportQuestSnapshot, "publisher_display_name">;

/** 任务的内容（放在 <dl> 里的几行），按发布者表单的顺序。 */
export function QuestContentFields({ q }: { q: QuestContentView }) {
  return (
    <>
      <KeyField label="connect.cloud.review.quest.field.title">{q.title === null ? <NotGiven /> : <UserText text={q.title} />}</KeyField>
      <KeyField label="connect.cloud.review.quest.field.goal">
        <MaybeText text={q.goal} none="connect.cloud.review.not_given" />
      </KeyField>
      <KeyField label="connect.cloud.review.quest.field.category">{q.category === null ? <NotGiven /> : <T id={CATEGORY_KEYS[q.category]} />}</KeyField>
      <KeyField label="connect.cloud.review.quest.field.eligibility">
        <MaybeText text={q.eligibility} none="connect.cloud.review.not_given" />
      </KeyField>
      <KeyField label="connect.cloud.review.quest.field.format">{q.format === null ? <NotGiven /> : <T id={FORMAT_KEYS[q.format]} />}</KeyField>
      <KeyField label="connect.cloud.review.quest.field.location">
        <MaybeText text={q.location} none="connect.cloud.review.not_given" />
      </KeyField>
      <KeyField label="connect.cloud.review.quest.field.schedule">
        <MaybeText text={q.schedule} none="connect.cloud.review.not_given" />
      </KeyField>
      <KeyField label="connect.cloud.review.quest.field.start">{q.start_date ?? <NotGiven />}</KeyField>
      <KeyField label="connect.cloud.review.quest.field.end">{q.end_date ?? <NotGiven />}</KeyField>
      <KeyField label="connect.cloud.review.quest.field.hours">
        {q.hours_per_week === null ? <NotGiven /> : <CloudLineT line={hoursLine(q.hours_per_week)} />}
      </KeyField>
      <KeyField label="connect.cloud.review.quest.field.compensation">
        <MaybeText text={q.compensation} none="connect.cloud.review.not_given" />
      </KeyField>
      <KeyField label="connect.cloud.review.quest.field.pay">{q.pay_usd === null ? <NotGiven /> : <CloudLineT line={payLine(q.pay_usd)} />}</KeyField>
      <KeyField label="connect.cloud.review.quest.field.deadline">{q.deadline ?? <NotGiven />}</KeyField>
      <KeyField label="connect.cloud.review.quest.field.link">
        {q.source_url === null ? <NotGiven /> : <ExternalLink url={q.source_url} label="connect.cloud.review.quest.link" />}
      </KeyField>
    </>
  );
}

/** 名片的四项；没有分享的一项（null）说「Not shared」。 */
export function CardContentFields({ card }: { card: CloudTalentCardContent }) {
  const notShared = <CloudT id="connect.cloud.review.card.not_shared" />;
  return (
    <dl className={DL}>
      <Field label={<T id="connect.talent.skills" />}>
        {card.skills === null ? (
          notShared
        ) : (
          <ul>
            {card.skills.map((s, i) => (
              <li key={i}>
                <span dir="auto">{s.name}</span> · <T id={SKILL_LEVEL_KEYS[s.level]} />
              </li>
            ))}
          </ul>
        )}
      </Field>
      <Field label={<T id="connect.talent.interests" />}>
        {card.interests === null ? notShared : <span dir="auto">{card.interests.join(", ")}</span>}
      </Field>
      <Field label={<T id="connect.talent.evidence" />}>
        {card.evidence === null ? (
          notShared
        ) : (
          <ul>
            {card.evidence.map((e, i) => (
              <li key={i}>
                <T id={EVIDENCE_KIND_KEYS[e.kind]} /> · <T id={EVIDENCE_STATUS_KEYS[e.status]} />
                {e.skills.length > 0 && (
                  <>
                    {" · "}
                    <T id="connect.preview.skills_detail" values={{ skills: isolate(e.skills.join(", ")) }} />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </Field>
      <Field label={<T id="connect.talent.note" />}>{card.collaboration_note === null ? notShared : <UserText text={card.collaboration_note} />}</Field>
    </dl>
  );
}
