/**
 * /connect/cloud/sharing 的界面（纯视图：只吃身份状态、读到的数据和操作回调；不碰 Supabase、浏览器存储和时钟）。
 * 由客户端容器 ./sharing-page 渲染（本文件不加 use client）；测试直接用 renderToStaticMarkup 渲染。
 *
 * 从上到下：
 * - 13–17 岁：一句「回应任何邀请之前先和家长、监护人或老师谈」。
 * - 「What publishers see now」：还没分享过 / 被审核人关掉（不说理由；保存只能让它关着）/ 关着 / 开着和发布者现在看到的卡片；
 *   「Stop sharing」（说清楚待回应的邀请会被拒绝，已接受的不变，选择留着）和「Delete what I shared」（说清楚和停止的
 *   区别；就地确认，不用 window.confirm）。
 * - 「Choose what to share」（决定 12）：从这台设备上的档案来，第一次每一项默认都不选；保存过的再打开时从存着的内容开始
 *   （还在档案里的技能、兴趣打勾；证据对不上，都不勾，另说一句保存时会换掉）；不在词表里的词列成「Cannot be shared
 *   yet」；13–17 岁没有合作说明（发 null / false），保存前要勾「和家长……谈过」（决定 7：只在页面状态里，每次保存后清掉）；
 *   成年人的说明先用联系方式过滤检查，不通过就说为什么；下面是「保存时会存什么」和「发布者会看到什么」（cardFromSettings），
 *   和保存后完全一样。没有档案时说没有，并链接到做档案的页面。
 * - 收到的邀请、屏蔽的发布者（./inbox），最后是「Your reports」（Open / Closed）。
 * 显示的只有技能（词表写法和水平）、兴趣、证据的种类 / 状态 / 技能、说明；证据标题只给学生自己认出是哪一条，
 * 不会上传。没有账号 id、显示名、学校、邮箱或任何联系方式。
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { T } from "@/components/rpg/translation";
import type { BlockRow, MyInvitationRow, OwnReportRow, TalentCardRow, TalentSettingsRow } from "@/lib/connect/cloud/client";
import { CONNECT_MAX, type CloudTalentCardContent, type InvitationResponse } from "@/lib/connect/cloud/rules";
import type { AgeBand, StudentProfile } from "@/lib/types";
import { EVIDENCE_KIND_KEYS, EVIDENCE_STATUS_KEYS, SKILL_LEVEL_KEYS } from "../../text";
import { isAdultAccount, type ReadyIdentity } from "../access";
import { CloudLineT, CloudT } from "../cloud-t";
import { CloudShell } from "../shell";
import { CloudStepBar, CloudStepPanel, useCloudSteps, type CloudStepDef } from "../step-flow";
import { isolate, type CloudLine } from "../text";
import type { IdentityState } from "../use-identity";
import { headingId, type FocusRequest, type Loadable, type Notice, type ReportActions, type ReportState } from "../quests/present";
import {
  BUTTON_ROW,
  FormProblem,
  LINK,
  LoadProblem,
  NOTE_BOX,
  NoticeAt,
  PRIMARY,
  ProblemPrefix,
  SECONDARY,
  SECTION,
  useFocusRequest,
  YourReports,
} from "../quests/ui";
import { Blocks, Inbox } from "./inbox";
import {
  canDelete,
  canStop,
  DELETE_ID,
  DELETE_QUESTION_ID,
  FORM_ID,
  hasStoredEvidence,
  invitationsStepLine,
  NOW_ID,
  noteProblem,
  notShareableLine,
  nowView,
  previewCard,
  SAVE_PROBLEM_ID,
  settingsToSave,
  shareOptions,
  STOP_ID,
  storedContent,
  type CardPreview,
  type ShareDraft,
  type UnblockQuestion,
  type Vocabulary,
} from "./present";

/** 分享的那一组数据：这台设备上的档案（null = 没有档案）、词表、自己的设置（null = 还没保存过）和现在的卡片。 */
export interface ShareSource {
  profile: StudentProfile | null;
  vocabulary: Vocabulary;
  settings: TalentSettingsRow | null;
  card: Loadable<TalentCardRow | null>;
}

export interface SharingData extends ReportState {
  /** 读设置失败时是 error（词表读不到不算失败：用打包的那份）。 */
  share: Loadable<ShareSource>;
  draft: ShareDraft;
  /** 保存前检查或数据库给的问题。 */
  saveProblem: CloudLine | null;
  /** 「Delete what I shared」的确认开着。 */
  askingDelete: boolean;
  invitations: Loadable<readonly MyInvitationRow[]>;
  /** 今天（UTC，YYYY-MM-DD）；还不知道时为 null。 */
  today: string | null;
  shownInvitations: number;
  blocks: Loadable<readonly BlockRow[]>;
  /** 开着的「Unblock this publisher?」（按发布者记，列表变了就算关了：./present 的 openUnblock）。 */
  unblocking: UnblockQuestion | null;
  reports: Loadable<readonly OwnReportRow[]>;
  shownReports: number;
  notice: Notice | null;
  focus: FocusRequest | null;
}

export interface DraftActions {
  sharingOn: (on: boolean) => void;
  /** 档案里的技能名（原样）。 */
  skill: (name: string, on: boolean) => void;
  shareInterests: (on: boolean) => void;
  /** 档案里的证据 id（只在这台设备上用）。 */
  evidence: (id: string, on: boolean) => void;
  note: (text: string) => void;
  confirmed: (on: boolean) => void;
  save: () => void;
}

export interface SharingActions {
  reloadShare: () => void;
  reloadInvitations: () => void;
  reloadBlocks: () => void;
  reloadReports: () => void;
  draft: DraftActions;
  stop: () => void;
  askDelete: () => void;
  cancelDelete: () => void;
  confirmDelete: () => void;
  respond: (invitationId: string, action: InvitationResponse) => void;
  /** 发布者的账号 id（只交给容器，不放进 DOM）。 */
  askUnblock: (publisherId: string) => void;
  cancelUnblock: () => void;
  confirmUnblock: () => void;
  showMoreInvitations: () => void;
  showMoreReports: () => void;
  report: ReportActions;
}

export function SharingView({
  identity,
  onRetry,
  data,
  actions,
}: {
  identity: IdentityState;
  onRetry: () => void;
  data: SharingData;
  actions: SharingActions;
}) {
  return (
    <CloudShell
      route="sharing"
      heading="connect.cloud.sharing.heading"
      identity={identity}
      onRetry={onRetry}
      intro={
        <p className="text-gray-700">
          <CloudT id="connect.cloud.sharing.intro" />
        </p>
      }
    >
      {(me) => <SharingBody me={me} data={data} actions={actions} />}
    </CloudShell>
  );
}

type SharingPart = "now" | "choose" | "invitations" | "reports";
const PART_PREFIX = "sharing";

/**
 * 四块（../step-flow，不分先后，随时可以切换）：现在发布者看到什么 → 选择分享什么 → 邀请和屏蔽 → 自己的举报。
 * 一次只显示一块；有等回应的邀请时，步骤条上「Invitations」后面写着几条。读设置失败时没有「Choose what to share」这一块。
 * 13–17 岁的提醒在步骤条上方，每一块都看得到。
 */
function SharingBody({ me, data, actions }: { me: ReadyIdentity; data: SharingData; actions: SharingActions }) {
  useFocusRequest(data.focus);
  const adult = isAdultAccount(me);
  const invitations = invitationsStepLine(data.invitations.kind === "ready" ? data.invitations.value : null);
  const steps: CloudStepDef<SharingPart>[] = [
    { key: "now", label: "connect.cloud.sharing.now.heading" },
    // 读设置失败时没有这一块（「What publishers see now」里有「Try again」）。
    ...(data.share.kind === "error" ? [] : [{ key: "choose" as const, label: "connect.cloud.sharing.form.heading" as const }]),
    { key: "invitations", label: invitations.key, values: invitations.values },
    { key: "reports", label: "connect.cloud.quests.reports.heading" },
  ];
  const flow = useCloudSteps<SharingPart>({
    prefix: PART_PREFIX,
    steps,
    initial: "now",
    fallback: "now",
    focusTarget: data.focus?.id ?? null,
    focusRequest: data.focus,
    ordered: false,
    // #invitation-… 的链接：邀请读到之后再找一次那个元素。
    recheck: data.invitations.kind,
  });
  return (
    <>
      {!adult && (
        <p className={NOTE_BOX}>
          <T id="connect.protect.guardian_advice" />
        </p>
      )}
      <CloudStepBar prefix={PART_PREFIX} steps={steps} states={flow.states} onGo={flow.goTo} ordered={false} />
      <CloudStepPanel prefix={PART_PREFIX} step="now" current={flow.current}>
        <NowSection me={me} data={data} actions={actions} />
        {data.share.kind === "ready" && (
          <button type="button" className={PRIMARY} onClick={() => flow.goTo("choose")}>
            <CloudT id="connect.cloud.sharing.form.heading" />
          </button>
        )}
      </CloudStepPanel>
      <CloudStepPanel prefix={PART_PREFIX} step="choose" current={flow.current}>
        {data.share.kind !== "error" && <ShareForm me={me} source={data.share.kind === "ready" ? data.share.value : null} data={data} actions={actions} />}
      </CloudStepPanel>
      <CloudStepPanel prefix={PART_PREFIX} step="invitations" current={flow.current}>
        <Inbox me={me} data={data} actions={actions} />
        <Blocks data={data} actions={actions} />
      </CloudStepPanel>
      <CloudStepPanel prefix={PART_PREFIX} step="reports" current={flow.current}>
        <YourReports reports={data.reports} shown={data.shownReports} onShowMore={actions.showMoreReports} onRetry={actions.reloadReports} />
      </CloudStepPanel>
    </>
  );
}

// ───────────────────────────── 现在发布者看到什么 ─────────────────────────────

function NowSection({ me, data, actions }: { me: ReadyIdentity; data: SharingData; actions: SharingActions }) {
  const share = data.share;
  return (
    <section id={NOW_ID} aria-labelledby={headingId(NOW_ID)} className={SECTION}>
      <h2 id={headingId(NOW_ID)} tabIndex={-1} className="text-lg font-semibold">
        <CloudT id="connect.cloud.sharing.now.heading" />
      </h2>
      {share.kind === "loading" ? (
        <p role="status">
          <CloudT id="connect.cloud.sharing.now.loading" />
        </p>
      ) : share.kind === "error" ? (
        <LoadProblem code={share.code} onRetry={actions.reloadShare} />
      ) : (
        <>
          <NowState me={me} source={share.value} onRetry={actions.reloadShare} />
          <StopAndDelete row={share.value.settings} data={data} actions={actions} />
        </>
      )}
      <NoticeAt notice={data.notice} anchor={NOW_ID} />
    </section>
  );
}

function NowState({ me, source, onRetry }: { me: ReadyIdentity; source: ShareSource; onRetry: () => void }) {
  if (source.card.kind === "error" && source.settings?.sharing_on === true && !source.settings.locked_by_review) {
    return <LoadProblem code={source.card.code} onRetry={onRetry} />;
  }
  const card = source.card.kind === "ready" ? source.card.value : null;
  const view = nowView(source.settings, card);
  const stored = (
    <p className="text-sm">
      <CloudT id="connect.cloud.sharing.now.stored" />
    </p>
  );
  switch (view.kind) {
    case "none":
      return (
        <p>
          <CloudT id="connect.cloud.sharing.now.none" />
        </p>
      );
    case "locked":
      return (
        <>
          <p className={NOTE_BOX}>
            <CloudT id="connect.cloud.sharing.now.locked" />
          </p>
          {view.stored && stored}
        </>
      );
    case "off":
      return (
        <>
          <p>
            <CloudT id="connect.cloud.sharing.now.off" />
          </p>
          {view.stored && stored}
        </>
      );
    case "on":
      return view.card === null ? (
        <p>
          <CloudT id="connect.cloud.sharing.now.on_empty" />
        </p>
      ) : (
        <>
          <p>
            <CloudT id="connect.cloud.sharing.now.on" />
          </p>
          <ContentList content={view.card} showNote={isAdultAccount(me)} empty={<T id="connect.preview.not_shared" />} />
        </>
      );
  }
}

function StopAndDelete({ row, data, actions }: { row: TalentSettingsRow | null; data: SharingData; actions: SharingActions }) {
  const stop = canStop(row);
  const del = canDelete(row);
  if (!stop && !del) return null;
  return (
    <div className="space-y-3">
      {stop && (
        <div className="space-y-1">
          <button id={STOP_ID} type="button" className={SECONDARY} disabled={data.busy} aria-describedby={`${STOP_ID}-explain`} onClick={actions.stop}>
            <CloudT id="connect.cloud.sharing.stop.button" />
          </button>
          <p id={`${STOP_ID}-explain`} className="text-sm">
            <CloudT id="connect.cloud.sharing.stop.explain" />
          </p>
        </div>
      )}
      {del &&
        (data.askingDelete ? (
          <div role="group" aria-labelledby={DELETE_QUESTION_ID} className="space-y-2 rounded border-2 border-gray-700 p-3">
            <p id={DELETE_QUESTION_ID} tabIndex={-1} className="font-semibold">
              <CloudT id="connect.cloud.sharing.delete.question" />
            </p>
            <p className="text-sm">
              <CloudT id="connect.cloud.sharing.delete.explain" />
            </p>
            <div className={BUTTON_ROW}>
              <button type="button" className={PRIMARY} disabled={data.busy} onClick={actions.confirmDelete}>
                <CloudT id="connect.cloud.sharing.delete.yes" />
              </button>
              <button type="button" className={SECONDARY} disabled={data.busy} onClick={actions.cancelDelete}>
                <CloudT id="connect.cloud.sharing.cancel" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <button
              id={DELETE_ID}
              type="button"
              className={SECONDARY}
              disabled={data.busy}
              aria-describedby={`${DELETE_ID}-explain`}
              onClick={actions.askDelete}
            >
              <CloudT id="connect.cloud.sharing.delete.button" />
            </button>
            <p id={`${DELETE_ID}-explain`} className="text-sm">
              <CloudT id="connect.cloud.sharing.delete.explain" />
            </p>
          </div>
        ))}
    </div>
  );
}

// ───────────────────────────── 卡片的内容 ─────────────────────────────

const filled = <V,>(values: readonly V[] | null): values is readonly V[] => values !== null && values.length > 0;

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="sm:contents">
      <dt className="font-medium">{label}</dt>
      <dd className="mb-1 min-w-0 break-words sm:mb-0">{children}</dd>
    </div>
  );
}

/**
 * 一张卡片的内容（技能和水平、兴趣、证据的种类 / 状态 / 技能、说明）。empty = 某一项没有时说什么。
 * showNote = false（13–17 岁）时没有说明这一行。标签是词表里的写法。
 */
export function ContentList({ content, showNote, empty }: { content: CloudTalentCardContent; showNote: boolean; empty: ReactNode }) {
  const note = content.collaboration_note;
  return (
    <dl className="grid gap-x-3 text-sm sm:grid-cols-[auto_1fr] sm:gap-y-1">
      <Row label={<T id="connect.talent.skills" />}>
        {filled(content.skills) ? (
          <ul>
            {content.skills.map((s, i) => (
              <li key={i}>
                <span dir="auto">{s.name}</span> · <T id={SKILL_LEVEL_KEYS[s.level]} />
              </li>
            ))}
          </ul>
        ) : (
          empty
        )}
      </Row>
      <Row label={<T id="connect.talent.interests" />}>
        {filled(content.interests) ? <span dir="auto">{content.interests.join(", ")}</span> : empty}
      </Row>
      <Row label={<T id="connect.talent.evidence" />}>
        {filled(content.evidence) ? (
          <ul>
            {content.evidence.map((e, i) => (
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
        ) : (
          empty
        )}
      </Row>
      {showNote && (
        <Row label={<T id="connect.talent.note" />}>
          {note !== null && note.trim() !== "" ? (
            <span dir="auto" className="whitespace-pre-line">
              {note}
            </span>
          ) : (
            empty
          )}
        </Row>
      )}
    </dl>
  );
}

// ───────────────────────────── 选择分享什么 ─────────────────────────────

/** 「Choose what to share」。source = null：还在读（读设置失败时这一节不出现，「What publishers see now」里有「Try again」）。 */
function ShareForm({
  me,
  source,
  data,
  actions,
}: {
  me: ReadyIdentity;
  source: ShareSource | null;
  data: SharingData;
  actions: SharingActions;
}) {
  return (
    <section id={FORM_ID} aria-labelledby={`${FORM_ID}-heading`} className={SECTION}>
      <h2 id={`${FORM_ID}-heading`} className="text-lg font-semibold">
        <CloudT id="connect.cloud.sharing.form.heading" />
      </h2>
      <p>
        <CloudT id={source !== null && source.settings !== null ? "connect.cloud.sharing.form.how_stored" : "connect.cloud.sharing.form.how"} />
      </p>
      {source === null ? (
        <p role="status">
          <CloudT id="connect.cloud.sharing.form.loading" />
        </p>
      ) : source.profile === null ? (
        <>
          <p>
            <CloudT id="connect.cloud.sharing.form.no_profile" />
          </p>
          <p>
            <Link href="/passport" className={LINK}>
              <T id="connect.talent.open_passport" />
            </Link>
          </p>
        </>
      ) : (
        <ShareChoices
          ageBand={me.account.ageBand}
          adult={isAdultAccount(me)}
          locked={source.settings?.locked_by_review === true}
          storedEvidence={hasStoredEvidence(source.settings)}
          profile={source.profile}
          vocabulary={source.vocabulary}
          data={data}
          actions={actions.draft}
        />
      )}
      <NoticeAt notice={data.notice} anchor={FORM_ID} />
    </section>
  );
}

/** 「Cannot be shared yet …」一句（没有这样的词时什么都不画）。 */
function NotShareable({ words, id }: { words: readonly string[]; id?: string }) {
  const line = notShareableLine(words);
  if (line === null) return null;
  return (
    <p id={id} className="text-sm">
      <CloudLineT line={line} />
    </p>
  );
}

const CHECK_ROW = "flex min-h-11 cursor-pointer items-center gap-2";

function ShareChoices({
  ageBand,
  adult,
  locked,
  storedEvidence,
  profile,
  vocabulary,
  data,
  actions,
}: {
  ageBand: AgeBand;
  adult: boolean;
  locked: boolean;
  /** 以前分享过证据（证据对不上这台设备上的哪一条，都不勾；说一句保存时会换掉）。 */
  storedEvidence: boolean;
  profile: StudentProfile;
  vocabulary: Vocabulary;
  data: SharingData;
  actions: DraftActions;
}) {
  const draft = data.draft;
  const options = shareOptions(profile, vocabulary.tags);
  const settings = settingsToSave(profile, draft, vocabulary, ageBand);
  const preview = previewCard(settings, ageBand, locked);
  const noteLine = adult ? noteProblem(draft.note) : null;
  const busy = data.busy;
  const hasInterests = options.interests.length > 0 || options.interestsNotShareable.length > 0;
  return (
    <form
      noValidate
      aria-labelledby={`${FORM_ID}-heading`}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        actions.save();
      }}
    >
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>
          <T id="connect.talent.off_by_default" />
        </li>
        <li>
          <T id="connect.talent.never_taken" />
        </li>
      </ul>
      {!vocabulary.fromDatabase && (
        <p className="text-sm">
          <CloudT id="connect.cloud.sharing.form.vocab_bundled" />
        </p>
      )}
      {locked && (
        <p className={NOTE_BOX}>
          <CloudT id="connect.cloud.sharing.form.locked" />
        </p>
      )}

      <div className="space-y-1">
        <label className={`${CHECK_ROW} font-semibold`}>
          <input
            id="share-on"
            type="checkbox"
            checked={draft.sharingOn && !locked}
            disabled={busy || locked}
            aria-describedby="share-on-hint"
            onChange={(event) => actions.sharingOn(event.target.checked)}
          />
          <CloudT id="connect.cloud.sharing.form.sharing_on" />
        </label>
        <p id="share-on-hint" className="text-sm">
          <CloudT id="connect.cloud.sharing.form.sharing_on_hint" />
        </p>
      </div>

      <fieldset className="min-w-0 space-y-1">
        <legend className="font-semibold">
          <T id="connect.talent.skills" />
        </legend>
        {options.skills.length === 0 && options.skillsNotShareable.length === 0 ? (
          <p>
            <T id="connect.talent.no_skills" />
          </p>
        ) : (
          options.skills.map((s, i) => (
            <label key={s.name} className={CHECK_ROW}>
              <input
                id={`share-skill-${i}`}
                type="checkbox"
                checked={draft.skills.includes(s.name)}
                disabled={busy}
                onChange={(event) => actions.skill(s.name, event.target.checked)}
              />
              <span>
                <span dir="auto">{s.name}</span> · <T id={SKILL_LEVEL_KEYS[s.level]} />
              </span>
            </label>
          ))
        )}
        <NotShareable words={options.skillsNotShareable} />
      </fieldset>

      <fieldset className="min-w-0 space-y-1">
        <legend className="font-semibold">
          <T id="connect.talent.interests" />
        </legend>
        {!hasInterests ? (
          <p>
            <T id="connect.talent.no_interests" />
          </p>
        ) : (
          <>
            {options.interests.length > 0 && (
              <>
                <label className={CHECK_ROW}>
                  <input
                    id="share-interests"
                    type="checkbox"
                    checked={draft.shareInterests}
                    disabled={busy}
                    aria-describedby="share-interests-list"
                    onChange={(event) => actions.shareInterests(event.target.checked)}
                  />
                  <T id="connect.talent.share_interests" />
                </label>
                <p id="share-interests-list" dir="auto" className="text-sm">
                  {options.interests.join(", ")}
                </p>
              </>
            )}
            <NotShareable words={options.interestsNotShareable} />
          </>
        )}
      </fieldset>

      <fieldset className="min-w-0 space-y-2">
        <legend className="font-semibold">
          <T id="connect.talent.evidence" />
        </legend>
        <p className="text-sm">
          <T id="connect.talent.evidence_title_notice" />
        </p>
        {storedEvidence && (
          <p className={NOTE_BOX}>
            <CloudT id="connect.cloud.sharing.form.evidence_stored" />
          </p>
        )}
        {options.evidence.length === 0 ? (
          <p>
            <T id="connect.talent.no_evidence" />
          </p>
        ) : (
          options.evidence.map((e, i) => (
            <div key={e.id} className="space-y-1">
              <label className={CHECK_ROW}>
                <input
                  id={`share-evidence-${i}`}
                  type="checkbox"
                  checked={draft.evidenceIds.includes(e.id)}
                  disabled={busy}
                  aria-describedby={`share-evidence-${i}-detail`}
                  onChange={(event) => actions.evidence(e.id, event.target.checked)}
                />
                <span dir="auto" className="font-medium">
                  {e.title}
                </span>
              </label>
              <p id={`share-evidence-${i}-detail`} className="pl-7 text-sm">
                <T id={EVIDENCE_KIND_KEYS[e.kind]} /> · <T id={EVIDENCE_STATUS_KEYS[e.status]} />
                {e.tags.length > 0 && (
                  <>
                    {" · "}
                    <T id="connect.preview.skills_detail" values={{ skills: isolate(e.tags.join(", ")) }} />
                  </>
                )}
              </p>
              <div className="pl-7">
                <NotShareable words={e.notShareable} />
              </div>
            </div>
          ))
        )}
      </fieldset>

      <fieldset className="min-w-0 space-y-1">
        <legend className="font-semibold">
          <T id="connect.talent.note" />
        </legend>
        {adult ? (
          <>
            <label htmlFor="share-note" className="block text-sm">
              <T id="connect.talent.note_label" />
            </label>
            <textarea
              id="share-note"
              rows={3}
              maxLength={CONNECT_MAX.collaboration_note}
              value={draft.note}
              disabled={busy}
              aria-describedby={noteLine === null ? undefined : "share-note-problem"}
              onChange={(event) => actions.note(event.target.value)}
              className="w-full max-w-full rounded border border-gray-400 px-2 py-1"
            />
            {noteLine !== null && (
              <p id="share-note-problem" className="rounded border-2 border-red-700 p-2 text-sm">
                <ProblemPrefix /> <CloudLineT line={noteLine} />
              </p>
            )}
          </>
        ) : (
          <p>
            <CloudT id="connect.cloud.sharing.form.note_minor" />
          </p>
        )}
      </fieldset>

      {!adult && !locked && (
        <div className="space-y-1">
          <label className={`${CHECK_ROW} font-semibold`}>
            <input
              id="share-confirm"
              type="checkbox"
              checked={draft.confirmed}
              disabled={busy}
              aria-describedby="share-confirm-hint"
              onChange={(event) => actions.confirmed(event.target.checked)}
            />
            <T id="connect.protect.confirm_label" />
          </label>
          <p id="share-confirm-hint" className="text-sm">
            <CloudT id="connect.cloud.sharing.form.tick_hint" />
          </p>
        </div>
      )}

      <div className="space-y-2 rounded border border-gray-400 p-3">
        <h3 className="font-semibold">
          <CloudT id="connect.cloud.sharing.form.stored_heading" />
        </h3>
        <p className="text-sm">
          <CloudT id={settings.sharing_on ? "connect.cloud.sharing.form.stored_on" : "connect.cloud.sharing.form.stored_off"} />
        </p>
        <ContentList content={storedContent(settings)} showNote={adult} empty={<CloudT id="connect.cloud.sharing.form.none_chosen" />} />
      </div>
      <PreviewBox preview={preview} adult={adult} />

      {data.saveProblem !== null && <FormProblem id={SAVE_PROBLEM_ID} line={data.saveProblem} />}
      <div className="space-y-1">
        <button type="submit" className={PRIMARY} disabled={busy} aria-describedby="share-save-hint">
          <CloudT id="connect.cloud.sharing.form.save" />
        </button>
        <p id="share-save-hint" className="text-sm">
          <CloudT id="connect.cloud.sharing.form.save_hint" />
        </p>
      </div>
    </form>
  );
}

/** 「What publishers would see」：保存之后发布者会看到的卡片（cardFromSettings），或者为什么什么都看不到。 */
function PreviewBox({ preview, adult }: { preview: CardPreview; adult: boolean }) {
  return (
    <div className="space-y-2 rounded border-2 border-gray-700 p-3">
      <h3 className="font-semibold">
        <CloudT id="connect.cloud.sharing.form.card_heading" />
      </h3>
      {preview.kind === "card" ? (
        <ContentList content={preview.card} showNote={adult} empty={<T id="connect.preview.not_shared" />} />
      ) : (
        <p>
          <CloudT id={preview.reason} />
        </p>
      )}
    </div>
  );
}
