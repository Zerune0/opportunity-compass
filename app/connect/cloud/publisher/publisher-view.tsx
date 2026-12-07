/**
 * /connect/cloud/publisher 的界面（纯视图：只吃身份状态、页面状态和动作，不碰 Supabase、浏览器存储和时钟）。
 * 由客户端容器 ./publisher-page 渲染（本文件不加 use client）；测试直接用 renderToStaticMarkup 渲染。
 *
 * - 还没有发布者资料（框架只让可以注册的成年账号进来）：说明发布者是什么、资料一开始没有核实、核实之前只能存草稿、
 *   审核人核对什么（官方网站、机构域名的邮箱、负责人）、「已核实」只代表核对过机构身份；然后是注册表单。
 * - 有发布者资料：状态的白话（不说是谁、为什么）、资料和编辑表单（已核实时先说明改动会退回未核实，保存前再问一次，
 *   决定 9）；暂停时只读。然后是自己的任务：按状态分组，每组 20 条、「Show more」（决定 11）；写任务的表单；
 *   送审、撤回（页面里确认；已发布的说清楚会发生什么）、删除（只有从没提交过的草稿）。
 * - 被退回、被移除：只说是审核人决定的，理由不在这里显示（决定 1）。
 * - 一个 h1 在框架里；这里从 h2 开始。每个控件有标签，按钮和链接有 min-h-11，结果在 role="status"、问题在 role="alert"。
 */
import { useId, type ReactNode } from "react";
import { T } from "@/components/rpg/translation";
import type { PublisherRow, QuestRow } from "@/lib/connect/cloud/client";
import type { CloudQuestContentField, PublisherStatus, QuestStatus } from "@/lib/connect/cloud/rules";
import { CATEGORY_KEYS, FORMAT_KEYS, PUBLISHER_KIND_KEYS } from "../../text";
import type { ReadyIdentity } from "../access";
import { CloudLineT, CloudT } from "../cloud-t";
import type { CloudMessageKey } from "../messages";
import { CloudShell } from "../shell";
import { cloudLine, type CloudLine } from "../text";
import type { IdentityState } from "../use-identity";
import {
  CATEGORY_LIST,
  dailyLine,
  deadlineLine,
  fieldsWithProblems,
  FOCUS_IDS,
  FORMAT_LIST,
  paymentWarnings,
  problemsFor,
  PROBLEMS_HEADING_KEYS,
  PROFILE_FIELD_NAMES,
  PROFILE_FIELDS,
  profileFieldId,
  profileProblemLine,
  PUBLISHER_KIND_LIST,
  PUBLISHER_STATUS_KEYS,
  QUEST_FIELD_LABELS,
  QUEST_FIELD_NAMES,
  QUEST_FIELDS,
  QUEST_FORM_GROUPS,
  QUEST_GROUP_KEYS,
  questAbilities,
  questActionId,
  questFieldId,
  questGroups,
  questItemId,
  questProblemLine,
  questStatusLine,
  questTitle,
  shownOf,
  withdrawQuestion,
  type ProfileField,
  type ProfileForm,
  type ProfileFormProblem,
  type PublisherActions,
  type PublisherPageState,
  type QuestEditor,
  type TextKey,
} from "./present";
import {
  BUTTON_ROW,
  CappedNote,
  CHOICE,
  ConfirmBox,
  Field,
  FieldNotes,
  INPUT,
  LoadState,
  PRIMARY,
  SECONDARY,
  SECTION,
  ShowMore,
  StatusLine,
  TextOf,
  describedBy,
  useFocusRequest,
  useTextString,
} from "./ui";

export interface PublisherViewProps {
  identity: IdentityState;
  onRetry: () => void;
  state: PublisherPageState;
  actions: PublisherActions;
}

export function PublisherView({ identity, onRetry, state, actions }: PublisherViewProps) {
  return (
    <CloudShell
      route="publisher"
      heading="connect.cloud.publisher.heading"
      identity={identity}
      onRetry={onRetry}
      intro={
        <p className="text-gray-700">
          <CloudT id="connect.cloud.publisher.intro" />
        </p>
      }
    >
      {(me) => <PublisherBody me={me} state={state} actions={actions} />}
    </CloudShell>
  );
}

function PublisherBody({ me, state, actions }: { me: ReadyIdentity; state: PublisherPageState; actions: PublisherActions }) {
  useFocusRequest(state.focus);
  if (me.publisher === null) return <SignUp state={state} actions={actions} />;
  return (
    <>
      <ProfileSection publisher={me.publisher} state={state} actions={actions} />
      <QuestsSection publisher={me.publisher} state={state} actions={actions} />
    </>
  );
}

// ───────────────────────────── 注册 ─────────────────────────────

function SignUp({ state, actions }: { state: PublisherPageState; actions: PublisherActions }) {
  const headingId = useId();
  const { form, problems, done } = state.signup;
  return (
    <section aria-labelledby={headingId} className={SECTION}>
      <h2 id={headingId} className="text-lg font-semibold">
        <CloudT id="connect.cloud.publisher.signup.heading" />
      </h2>
      {(
        [
          "connect.cloud.publisher.signup.what",
          "connect.cloud.publisher.signup.unverified",
          "connect.cloud.publisher.signup.checks",
          "connect.cloud.publisher.signup.verified_means",
        ] as const
      ).map((key) => (
        <p key={key}>
          <CloudT id={key} />
        </p>
      ))}
      {done ? (
        <div id={FOCUS_IDS.signupStatus} tabIndex={-1} role="status" className="space-y-1 font-medium">
          <p>
            <CloudT id="connect.cloud.publisher.signup.done" />
          </p>
          <p>
            <CloudT id="connect.cloud.publisher.signup.loading_profile" />
          </p>
        </div>
      ) : (
        <form
          noValidate
          aria-labelledby={headingId}
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            actions.signupSubmit();
          }}
        >
          <ProfileProblems id={FOCUS_IDS.signupProblems} problems={problems} />
          <ProfileFields form={form} problems={problems} busy={state.busy} onChange={actions.signupChange} />
          <StatusLine id={FOCUS_IDS.signupStatus} notice={state.profileNotice} />
          <button type="submit" className={PRIMARY} disabled={state.busy}>
            <CloudT id="connect.cloud.publisher.signup.submit" />
          </button>
        </form>
      )}
    </section>
  );
}

// ───────────────────────────── 资料 ─────────────────────────────

function ProfileSection({ publisher, state, actions }: { publisher: PublisherRow; state: PublisherPageState; actions: PublisherActions }) {
  const headingId = useId();
  const editHeadingId = useId();
  const profile = state.profile;
  const suspended = publisher.status === "suspended";
  return (
    <section aria-labelledby={headingId} className={SECTION}>
      <h2 id={headingId} className="text-lg font-semibold">
        <CloudT id="connect.cloud.publisher.profile.heading" />
      </h2>
      <dl className="space-y-2">
        <Row term="connect.cloud.publisher.profile.status">
          <CloudT id={PUBLISHER_STATUS_KEYS[publisher.status]} />
        </Row>
        <Row term={PROFILE_FIELD_NAMES.display_name}>
          <bdi>{publisher.display_name}</bdi>
        </Row>
        <Row term={PROFILE_FIELD_NAMES.kind}>
          <T id={PUBLISHER_KIND_KEYS[publisher.kind]} />
        </Row>
        <Row term={PROFILE_FIELD_NAMES.organization_url}>
          {publisher.organization_url === null ? (
            <CloudT id="connect.cloud.publisher.profile.not_given" />
          ) : (
            <bdi className="break-all">{publisher.organization_url}</bdi>
          )}
        </Row>
        <Row term={PROFILE_FIELD_NAMES.description}>
          {publisher.description === null ? (
            <CloudT id="connect.cloud.publisher.profile.not_given" />
          ) : (
            <bdi className="whitespace-pre-wrap">{publisher.description}</bdi>
          )}
        </Row>
      </dl>
      {suspended && (
        <p className="rounded border-2 border-gray-700 bg-gray-100 p-3 font-semibold text-gray-900">
          <CloudT id="connect.cloud.publisher.profile.suspended" />
        </p>
      )}
      <StatusLine id={FOCUS_IDS.profileStatus} notice={state.profileNotice} />
      {!suspended && !profile.editing && (
        <button id={FOCUS_IDS.profileEdit} type="button" className={SECONDARY} disabled={state.busy} onClick={actions.profileEdit}>
          <CloudT id="connect.cloud.publisher.profile.edit" />
        </button>
      )}
      {!suspended && profile.editing && (
        <form
          noValidate
          aria-labelledby={editHeadingId}
          className="space-y-3 rounded border-2 border-gray-700 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            actions.profileSave();
          }}
        >
          <h3 id={editHeadingId} className="font-semibold">
            <CloudT id="connect.cloud.publisher.profile.edit_heading" />
          </h3>
          {publisher.status === "verified" && (
            <p className="font-semibold">
              <CloudT id="connect.cloud.publisher.profile.verified_edit_note" />
            </p>
          )}
          <ProfileProblems id={FOCUS_IDS.profileProblems} problems={profile.problems} />
          <ProfileFields form={profile.form} problems={profile.problems} busy={state.busy} onChange={actions.profileChange} />
          {profile.confirmReset ? (
            <ConfirmBox
              id={FOCUS_IDS.profileConfirm}
              question={cloudLine("connect.cloud.publisher.profile.reset_question")}
              yes="connect.cloud.publisher.profile.reset_yes"
              cancel="connect.cloud.publisher.cancel"
              busy={state.busy}
              onYes={actions.profileConfirmReset}
              onCancel={actions.profileConfirmCancel}
            />
          ) : (
            <div className={BUTTON_ROW}>
              <button id={FOCUS_IDS.profileSave} type="submit" className={PRIMARY} disabled={state.busy}>
                <CloudT id="connect.cloud.publisher.profile.save" />
              </button>
              <button type="button" className={SECONDARY} disabled={state.busy} onClick={actions.profileCancel}>
                <CloudT id="connect.cloud.publisher.cancel" />
              </button>
            </div>
          )}
        </form>
      )}
    </section>
  );
}

function Row({ term, children }: { term: CloudMessageKey; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="font-semibold">
        <CloudT id={term} />
      </dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

/** 「没有保存。请检查这些字段：」和链到每个字段的清单。 */
function ProblemSummary({ id, heading, items }: { id: string; heading: CloudMessageKey; items: { href: string; name: TextKey }[] }) {
  if (items.length === 0) return null;
  return (
    <div id={id} tabIndex={-1} role="alert" className="space-y-1 rounded border-2 border-red-700 p-3">
      <p className="font-semibold">
        <CloudT id="connect.cloud.common.problem" /> <CloudT id={heading} />
      </p>
      <ul className="list-disc pl-6">
        {items.map((item) => (
          <li key={item.href}>
            <a href={item.href} className="inline-flex min-h-11 items-center underline">
              <TextOf text={item.name} />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProfileProblems({ id, problems }: { id: string; problems: readonly ProfileFormProblem[] }) {
  const fields = fieldsWithProblems(problems, PROFILE_FIELDS);
  return (
    <ProblemSummary
      id={id}
      heading="connect.cloud.publisher.form.not_saved"
      items={fields.map((f) => ({ href: `#${profileFieldId(f)}`, name: { cloud: PROFILE_FIELD_NAMES[f] } }))}
    />
  );
}

function ProfileFields({
  form,
  problems,
  busy,
  onChange,
}: {
  form: ProfileForm;
  problems: readonly ProfileFormProblem[];
  busy: boolean;
  onChange: (field: ProfileField, value: string) => void;
}) {
  const text = useTextString();
  const lines = (field: ProfileField) => problemsFor(problems, field).map(profileProblemLine);
  const choose = text({ cloud: "connect.cloud.publisher.choose_kind" });
  return (
    <>
      <Field
        id={profileFieldId("display_name")}
        label={{ cloud: "connect.cloud.publisher.field.display_name" }}
        hint={{ cloud: "connect.cloud.publisher.hint.display_name" }}
        problems={lines("display_name")}
      >
        {(aria) => (
          <input
            id={profileFieldId("display_name")}
            type="text"
            autoComplete="organization"
            className={INPUT}
            value={form.display_name}
            disabled={busy}
            onChange={(e) => onChange("display_name", e.target.value)}
            {...aria}
          />
        )}
      </Field>
      <Field id={profileFieldId("kind")} label={{ cloud: "connect.cloud.publisher.field.kind" }} problems={lines("kind")}>
        {(aria) => (
          <select
            id={profileFieldId("kind")}
            className={INPUT}
            value={form.kind}
            disabled={busy}
            onChange={(e) => onChange("kind", e.target.value)}
            {...aria}
          >
            <option value="" lang={choose.lang}>
              {choose.text}
            </option>
            {PUBLISHER_KIND_LIST.map((kind) => {
              const o = text({ dict: PUBLISHER_KIND_KEYS[kind] });
              return (
                <option key={kind} value={kind} lang={o.lang}>
                  {o.text}
                </option>
              );
            })}
          </select>
        )}
      </Field>
      <Field
        id={profileFieldId("organization_url")}
        label={{ cloud: "connect.cloud.publisher.field.organization_url" }}
        hint={{ cloud: "connect.cloud.publisher.hint.organization_url" }}
        problems={lines("organization_url")}
      >
        {(aria) => (
          <input
            id={profileFieldId("organization_url")}
            type="url"
            inputMode="url"
            autoComplete="url"
            className={INPUT}
            value={form.organization_url}
            disabled={busy}
            onChange={(e) => onChange("organization_url", e.target.value)}
            {...aria}
          />
        )}
      </Field>
      <Field
        id={profileFieldId("description")}
        label={{ cloud: "connect.cloud.publisher.field.description" }}
        hint={{ cloud: "connect.cloud.publisher.hint.description" }}
        problems={lines("description")}
      >
        {(aria) => (
          <textarea
            id={profileFieldId("description")}
            rows={4}
            className={INPUT}
            value={form.description}
            disabled={busy}
            onChange={(e) => onChange("description", e.target.value)}
            {...aria}
          />
        )}
      </Field>
    </>
  );
}

// ───────────────────────────── 任务 ─────────────────────────────

function QuestsSection({ publisher, state, actions }: { publisher: PublisherRow; state: PublisherPageState; actions: PublisherActions }) {
  const headingId = useId();
  const status = publisher.status;
  const daily = status === "verified" ? dailyLine(state.limits, state.counts) : null;
  return (
    <section aria-labelledby={headingId} className={SECTION}>
      <h2 id={headingId} className="text-lg font-semibold">
        <CloudT id="connect.cloud.publisher.quests.heading" />
      </h2>
      <p>
        <CloudT id="connect.cloud.publisher.quests.intro" />
      </p>
      {status === "unverified" && (
        <p className="font-semibold">
          <CloudT id="connect.cloud.publisher.quests.unverified" />
        </p>
      )}
      {daily !== null && (
        <p className="text-sm">
          <CloudLineT line={daily} />
        </p>
      )}
      <StatusLine id={FOCUS_IDS.questStatus} notice={state.questNotice} />
      {status !== "suspended" && state.editor === null && (
        <button id={FOCUS_IDS.questNew} type="button" className={PRIMARY} disabled={state.busy} onClick={actions.questNew}>
          <CloudT id="connect.cloud.publisher.quests.new" />
        </button>
      )}
      {status !== "suspended" && state.editor !== null && (
        <QuestEditorForm editor={state.editor} publisherStatus={status} busy={state.busy} actions={actions} />
      )}
      <LoadState data={state.quests} loading="connect.cloud.publisher.quests.loading" onRetry={actions.retryData}>
        {(quests) =>
          quests.length === 0 ? (
            <p>
              <CloudT id="connect.cloud.publisher.quests.empty" />
            </p>
          ) : (
            <>
              <CappedNote capped={state.questsCapped} text="connect.cloud.publisher.quests.capped" />
              {questGroups(quests).map((group) => (
                <QuestGroup
                  key={group.status}
                  status={group.status}
                  quests={group.quests}
                  publisherStatus={status}
                  state={state}
                  actions={actions}
                />
              ))}
            </>
          )
        }
      </LoadState>
    </section>
  );
}

function QuestGroup({
  status,
  quests,
  publisherStatus,
  state,
  actions,
}: {
  status: QuestStatus;
  quests: QuestRow[];
  publisherStatus: PublisherStatus;
  state: PublisherPageState;
  actions: PublisherActions;
}) {
  const headingId = useId();
  const shown = shownOf(state.shown, status);
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h3 id={headingId} className="font-semibold">
        <CloudT id={QUEST_GROUP_KEYS[status]} />
      </h3>
      <ul className="space-y-3">
        {quests.slice(0, shown).map((q) => (
          <QuestItem key={q.id} quest={q} publisherStatus={publisherStatus} state={state} actions={actions} />
        ))}
      </ul>
      <ShowMore label="connect.cloud.publisher.show_more" hidden={quests.length - shown} onClick={() => actions.showMore(status)} />
    </section>
  );
}

function QuestItem({
  quest,
  publisherStatus,
  state,
  actions,
}: {
  quest: QuestRow;
  publisherStatus: PublisherStatus;
  state: PublisherPageState;
  actions: PublisherActions;
}) {
  const title = questTitle(quest);
  const titleId = questItemId(quest.id);
  const can = questAbilities(quest, publisherStatus);
  const editing = state.editor !== null && state.editor.questId === quest.id;
  const confirm = state.confirm !== null && state.confirm.questId === quest.id ? state.confirm : null;
  const any = (can.edit && !editing) || can.submit || can.withdraw || can.remove;
  return (
    <li className="min-w-0 space-y-1 rounded border border-gray-300 p-3">
      <h4 id={titleId} tabIndex={-1} className="break-words font-semibold">
        {title !== null ? <bdi>{title}</bdi> : <CloudT id="connect.cloud.publisher.untitled" />}
      </h4>
      <p>
        <CloudLineT line={questStatusLine(quest, publisherStatus, state.today)} />
      </p>
      <p className="text-sm">
        <CloudLineT line={deadlineLine(quest)} />
      </p>
      {confirm !== null ? (
        <ConfirmBox
          id={FOCUS_IDS.questConfirm}
          question={confirm.kind === "withdraw" ? withdrawQuestion(quest) : cloudLine("connect.cloud.publisher.confirm.delete")}
          yes={confirm.kind === "withdraw" ? "connect.cloud.publisher.action.withdraw" : "connect.cloud.publisher.action.delete"}
          cancel="connect.cloud.publisher.cancel"
          busy={state.busy}
          onYes={actions.confirmYes}
          onCancel={actions.confirmCancel}
        />
      ) : (
        any && (
          <div role="group" aria-labelledby={titleId} className={BUTTON_ROW}>
            {can.edit && !editing && (
              <button type="button" className={SECONDARY} disabled={state.busy} onClick={() => actions.questEdit(quest.id)}>
                <CloudT id="connect.cloud.publisher.action.edit" />
              </button>
            )}
            {can.submit && (
              <button type="button" className={PRIMARY} disabled={state.busy} onClick={() => actions.questSubmit(quest.id)}>
                <CloudT id="connect.cloud.publisher.action.submit" />
              </button>
            )}
            {can.withdraw && (
              <button
                id={questActionId(quest.id, "withdraw")}
                type="button"
                className={SECONDARY}
                disabled={state.busy}
                onClick={() => actions.askWithdraw(quest.id)}
              >
                <CloudT id="connect.cloud.publisher.action.withdraw" />
              </button>
            )}
            {can.remove && (
              <button
                id={questActionId(quest.id, "delete")}
                type="button"
                className={SECONDARY}
                disabled={state.busy}
                onClick={() => actions.askDelete(quest.id)}
              >
                <CloudT id="connect.cloud.publisher.action.delete" />
              </button>
            )}
          </div>
        )
      )}
    </li>
  );
}

// ───────────────────────────── 写任务的表单 ─────────────────────────────

function QuestEditorForm({
  editor,
  publisherStatus,
  busy,
  actions,
}: {
  editor: QuestEditor;
  publisherStatus: PublisherStatus;
  busy: boolean;
  actions: PublisherActions;
}) {
  const headingId = useId();
  const warnings = paymentWarnings(editor.form);
  const fields = fieldsWithProblems(editor.problems, QUEST_FIELDS);
  const field = (f: CloudQuestContentField) => (
    <QuestField
      key={f}
      field={f}
      editor={editor}
      busy={busy}
      warnings={warnings.filter((w) => w.field === f).map((w) => w.line)}
      onChange={actions.questChange}
    />
  );
  return (
    <form
      id={FOCUS_IDS.questEditor}
      tabIndex={-1}
      noValidate
      aria-labelledby={headingId}
      className="space-y-4 rounded border-2 border-gray-700 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        actions.questSaveDraft();
      }}
    >
      <h3 id={headingId} className="font-semibold">
        <CloudT id={editor.questId === null ? "connect.cloud.publisher.editor.heading_new" : "connect.cloud.publisher.editor.heading_edit"} />
      </h3>
      <p className="text-sm">
        <CloudT id="connect.cloud.publisher.editor.intro" />
      </p>
      {editor.heading !== null && (
        <ProblemSummary
          id={FOCUS_IDS.questProblems}
          heading={PROBLEMS_HEADING_KEYS[editor.heading]}
          items={fields.map((f) => ({ href: `#${questFieldId(f)}`, name: QUEST_FIELD_NAMES[f] }))}
        />
      )}
      {QUEST_FORM_GROUPS.map((group, i) => {
        const confirmations: CloudQuestContentField[] = group.fields.filter((f) => f === "no_fee" || f === "no_upfront_payment");
        return (
          <fieldset key={i} className="min-w-0 space-y-3">
            <legend className="text-base font-semibold">
              <TextOf text={group.legend} />
            </legend>
            {group.fields.filter((f) => !confirmations.includes(f)).map(field)}
            {confirmations.length > 0 && (
              <fieldset className="min-w-0 space-y-1">
                <legend className="font-semibold">
                  <CloudT id="connect.cloud.publisher.confirm_legend" />
                </legend>
                {confirmations.map(field)}
              </fieldset>
            )}
          </fieldset>
        );
      })}
      <div className={BUTTON_ROW}>
        <button type="submit" className={PRIMARY} disabled={busy}>
          <CloudT id="connect.cloud.publisher.editor.save" />
        </button>
        {publisherStatus === "verified" && (
          <button type="button" className={PRIMARY} disabled={busy} onClick={actions.questSaveAndSubmit}>
            <CloudT id="connect.cloud.publisher.editor.save_submit" />
          </button>
        )}
        <button type="button" className={SECONDARY} disabled={busy} onClick={actions.questClose}>
          <CloudT id="connect.cloud.publisher.editor.close" />
        </button>
      </div>
    </form>
  );
}

const MULTI_LINE: ReadonlySet<CloudQuestContentField> = new Set(["goal", "eligibility", "schedule", "compensation"]);
const DATES: ReadonlySet<CloudQuestContentField> = new Set(["start_date", "end_date", "deadline"]);
const NUMBERS: ReadonlySet<CloudQuestContentField> = new Set(["hours_per_week", "pay_usd"]);

function QuestField({
  field,
  editor,
  busy,
  warnings,
  onChange,
}: {
  field: CloudQuestContentField;
  editor: QuestEditor;
  busy: boolean;
  warnings: readonly CloudLine[];
  onChange: (field: CloudQuestContentField, value: string | boolean) => void;
}) {
  const text = useTextString();
  const radioName = useId();
  const id = questFieldId(field);
  const { label, hint } = QUEST_FIELD_LABELS[field];
  const problems = problemsFor(editor.problems, field).map(questProblemLine);
  const form = editor.form;

  if (field === "no_fee" || field === "no_upfront_payment") {
    const notes = problems.length > 0;
    return (
      <div className="min-w-0">
        <label htmlFor={id} className={CHOICE}>
          <input
            id={id}
            type="checkbox"
            className="mt-1 h-5 w-5 shrink-0"
            checked={form[field]}
            disabled={busy}
            onChange={(e) => onChange(field, e.target.checked)}
            {...describedBy(id, false, notes, notes)}
          />
          <span>
            <TextOf text={label} />
          </span>
        </label>
        <FieldNotes id={`${id}-notes`} problems={problems} />
      </div>
    );
  }

  if (field === "format") {
    const notes = problems.length > 0 || warnings.length > 0;
    return (
      <fieldset className="min-w-0 space-y-1" {...describedBy(id, false, notes, false)}>
        <legend className="font-semibold">
          <TextOf text={label} />
        </legend>
        {FORMAT_LIST.map((f, i) => (
          <label key={f} className={CHOICE}>
            <input
              id={i === 0 ? id : undefined}
              type="radio"
              name={radioName}
              value={f}
              className="mt-1 h-5 w-5 shrink-0"
              checked={form.format === f}
              disabled={busy}
              onChange={() => onChange("format", f)}
              {...(problems.length > 0 ? { "aria-invalid": true as const } : {})}
            />
            <T id={FORMAT_KEYS[f]} />
          </label>
        ))}
        <FieldNotes id={`${id}-notes`} problems={problems} warnings={warnings} />
      </fieldset>
    );
  }

  const value = form[field];
  const textValue = typeof value === "string" ? value : "";
  return (
    <Field id={id} label={label} hint={hint} problems={problems} warnings={warnings}>
      {(aria) => {
        if (field === "category") {
          const choose = text({ dict: "connect.create.choose_category" });
          return (
            <select id={id} className={INPUT} value={textValue} disabled={busy} onChange={(e) => onChange(field, e.target.value)} {...aria}>
              <option value="" lang={choose.lang}>
                {choose.text}
              </option>
              {CATEGORY_LIST.map((c) => {
                const o = text({ dict: CATEGORY_KEYS[c] });
                return (
                  <option key={c} value={c} lang={o.lang}>
                    {o.text}
                  </option>
                );
              })}
            </select>
          );
        }
        if (MULTI_LINE.has(field)) {
          return (
            <textarea id={id} rows={3} className={INPUT} value={textValue} disabled={busy} onChange={(e) => onChange(field, e.target.value)} {...aria} />
          );
        }
        return (
          <input
            id={id}
            type={DATES.has(field) ? "date" : field === "source_url" ? "url" : "text"}
            inputMode={NUMBERS.has(field) ? "decimal" : field === "source_url" ? "url" : undefined}
            className={INPUT}
            value={textValue}
            disabled={busy}
            onChange={(e) => onChange(field, e.target.value)}
            {...aria}
          />
        );
      }}
    </Field>
  );
}
