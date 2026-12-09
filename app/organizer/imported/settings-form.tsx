/**
 * 导入名单 What-if 第 1 步的表单：学生参加什么（自己的项目 / 目录里的真实机会）、支持措施、预算。
 * - 值都存在内存里的设置（./settings 的 updateSettings），不写浏览器存储。
 * - 问题一律来自 lib（./present 的 settingsProblems，代码 + 参数 → 文字），点过「See results」后显示在对应控件旁边，
 *   用 aria-describedby 连上、aria-invalid 标出；前面有加粗的「Problem:」，不只靠颜色。
 * - 每个控件的 id 由 fieldDomId(baseId, 字段键) 得到（容器据此把焦点移到第一个有问题的控件）。
 * - 不替主办方填任何数字。主办方写的项目名称、措施名称只作为纯文字显示。
 * 由客户端组件 ./what-if-imported 渲染（本文件不加 use client）。
 */
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { MAX_MEASURES, SUPPORT_TYPES } from "@/lib/organizer-import";
import { ORGANIZER_PROGRAM_FORMATS } from "@/lib/joint/organizer-program";
import type { DeviceType, Opportunity, SupportType } from "@/lib/types";
import { DEVICE_TYPES } from "@/lib/validation";
import { renderLine, type ImportLine } from "../import/present";
import { useImportText } from "../import/use-import-text";
import {
  FORMAT_KEY,
  MEASURE_TYPE_HINT_KEY,
  MEASURE_TYPE_KEY,
  measureField,
  measureHeadingLine,
  measureMaxLine,
  measureRemoveLine,
  programField,
} from "./present";
import {
  needsPlace,
  updateSettings,
  withMeasure,
  withNewMeasure,
  withoutMeasure,
  withPicked,
  withProgram,
  type ImportedSettings,
  type IntendedOpportunity,
  type MeasureDraft,
  type ProgramDraft,
} from "./settings";
import { ProblemText } from "./ui";

/** 字段键 → 控件的 DOM id（字段键里的点换成连字符）。 */
export function fieldDomId(baseId: string, field: string): string {
  return `${baseId}-${field.replace(/\./g, "-")}`;
}

const problemId = (controlId: string) => `${controlId}-problem`;
const hintIdOf = (controlId: string) => `${controlId}-hint`;

const INPUT_CLASS = "w-full max-w-full rounded border px-2 py-1";
const inputBorder = (bad: boolean) => (bad ? "border-red-700" : "border-gray-400");

const describedBy = (...ids: (string | null | false)[]): string | undefined => {
  const list = ids.filter((x): x is string => typeof x === "string" && x !== "");
  return list.length > 0 ? list.join(" ") : undefined;
};

/** 没有在目录里公布费用或每周小时的机会（对每名学生都会是「未知」，不猜）。 */
export function lacksFeeOrHours(o: Opportunity): boolean {
  return o.cost?.fee_usd == null || o.time_commitment?.hours_per_week == null;
}

// ───────────────────────────── 通用控件 ─────────────────────────────

function Field({
  id,
  label,
  value,
  onChange,
  problems,
  hint,
  numeric,
  wholeNumber,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  problems: readonly ImportLine[];
  hint?: string;
  numeric?: boolean;
  wholeNumber?: boolean;
  disabled?: boolean;
}) {
  const bad = problems.length > 0;
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {hint !== undefined && (
        <p id={hintIdOf(id)} className="text-sm text-gray-700">
          {hint}
        </p>
      )}
      <input
        id={id}
        type={numeric ? "number" : "text"}
        inputMode={numeric ? (wholeNumber ? "numeric" : "decimal") : undefined}
        min={numeric ? 0 : undefined}
        step={numeric ? (wholeNumber ? 1 : "any") : undefined}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={bad ? true : undefined}
        aria-describedby={describedBy(hint !== undefined && hintIdOf(id), bad && problemId(id))}
        className={`${INPUT_CLASS} ${inputBorder(bad)} disabled:bg-gray-100`}
      />
      <ProblemText id={problemId(id)} lines={problems} />
    </div>
  );
}

function Radios<V extends string>({
  id,
  legend,
  options,
  value,
  onChange,
  problems,
  hint,
}: {
  id: string;
  legend: string;
  options: readonly { value: V; label: string }[];
  value: V | "";
  onChange: (v: V) => void;
  problems: readonly ImportLine[];
  hint?: string;
}) {
  const name = useId();
  const bad = problems.length > 0;
  return (
    <fieldset aria-describedby={describedBy(hint !== undefined && hintIdOf(id), bad && problemId(id))} className="min-w-0 space-y-1">
      <legend className="font-medium">{legend}</legend>
      {hint !== undefined && (
        <p id={hintIdOf(id)} className="text-sm text-gray-700">
          {hint}
        </p>
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        {options.map((o, i) => (
          <label key={o.value} className="inline-flex min-h-11 cursor-pointer items-center gap-2">
            <input
              type="radio"
              id={i === 0 ? id : undefined}
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="h-6 w-6 shrink-0"
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
      <ProblemText id={problemId(id)} lines={problems} />
    </fieldset>
  );
}

function Select<V extends string>({
  id,
  label,
  options,
  value,
  onChange,
  problems,
  hint,
}: {
  id: string;
  label: string;
  options: readonly { value: V; label: string }[];
  value: V | "";
  onChange: (v: V | "") => void;
  problems: readonly ImportLine[];
  hint?: ReactNode;
}) {
  const t = useImportText();
  const bad = problems.length > 0;
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as V | "")}
        aria-invalid={bad ? true : undefined}
        aria-describedby={describedBy(hint !== undefined && hint !== null && hintIdOf(id), bad && problemId(id))}
        className={`${INPUT_CLASS} ${inputBorder(bad)} bg-white`}
      >
        <option value="">{t("import.form.choose")}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint !== undefined && hint !== null && (
        <p id={hintIdOf(id)} className="text-sm text-gray-700">
          {hint}
        </p>
      )}
      <ProblemText id={problemId(id)} lines={problems} />
    </div>
  );
}

function Check({ id, label, checked, onChange, describedById }: { id?: string; label: string; checked: boolean; onChange: (on: boolean) => void; describedById?: string }) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2">
      <input
        type="checkbox"
        id={id}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={describedById}
        className="h-6 w-6 shrink-0"
      />
      <span className="min-w-0 break-words">{label}</span>
    </label>
  );
}

// ───────────────────────────── 表单 ─────────────────────────────

export interface SettingsFormProps {
  settings: ImportedSettings;
  /** 第 1 步打算放进场景的项目与机会（措施的「只对这些有效」用）。 */
  intended: readonly IntendedOpportunity[];
  /** 字段键 → 问题（名单本身的问题总是有；其余点过「See results」之后才有）。 */
  problems: ReadonlyMap<string, readonly ImportLine[]>;
  /** 名单本身不能用（要重新导入）：在名单的问题下给去导入页的链接。 */
  reimport: boolean;
  catalog: readonly Opportunity[];
  baseId: string;
}

export function SettingsForm({ settings, intended, problems, reimport, catalog, baseId }: SettingsFormProps) {
  const t = useImportText();
  const at = (field: string) => problems.get(field) ?? [];
  const id = (field: string) => fieldDomId(baseId, field);
  const listId = id("list");
  return (
    <div className="space-y-8">
      {at("list").length > 0 && (
        <div id={listId} tabIndex={-1} className="space-y-2 rounded border-2 border-red-700 p-3">
          <ProblemText id={problemId(listId)} lines={at("list")} />
          {reimport && (
            <p>
              <Link href="/organizer/import" className="inline-flex min-h-11 items-center font-semibold underline">
                {t("import.saved.reimport_link")}
              </Link>
            </p>
          )}
        </div>
      )}
      <OpportunitiesSection settings={settings} catalog={catalog} at={at} id={id} />
      <div className="workbench-grid organizer-settings-grid">
      <section className="rpg-card organizer-plan-budget">
        <Field
          id={id("budget")}
          label={t("import.budget.label")}
          hint={t("import.budget.hint")}
          value={settings.budget}
          onChange={(v) => updateSettings((s) => ({ ...s, budget: v }))}
          problems={at("budget")}
          numeric
        />
        <p className="text-sm text-gray-700">{t("import.whatif.mode_note")}</p>
        <p className="text-sm text-gray-700">{t("import.whatif.floors_note")}</p>
      </section>
      <MeasuresSection settings={settings} intended={intended} at={at} id={id} />
      </div>
    </div>
  );
}

type At = (field: string) => readonly ImportLine[];
type IdOf = (field: string) => string;

function OpportunitiesSection({ settings, catalog, at, id }: { settings: ImportedSettings; catalog: readonly Opportunity[]; at: At; id: IdOf }) {
  const t = useImportText();
  const headingId = useId();
  const includeId = id("opportunities");
  const bad = at("opportunities").length > 0;
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <h3 id={headingId} className="text-lg font-semibold">
        {t("import.program.section_heading")}
      </h3>
      <p className="text-sm">{t("import.program.section_intro")}</p>
      <Check
        id={includeId}
        label={t("import.program.include")}
        checked={settings.useProgram}
        onChange={(on) => updateSettings((s) => ({ ...s, useProgram: on }))}
        describedById={bad ? problemId(includeId) : undefined}
      />
      <ProblemText id={problemId(includeId)} lines={at("opportunities")} />
      {settings.useProgram && <ProgramFields draft={settings.program} at={at} id={id} />}
      <CatalogPicker picked={settings.pickedIds} catalog={catalog} />
    </section>
  );
}

function ProgramFields({ draft, at, id }: { draft: ProgramDraft; at: At; id: IdOf }) {
  const t = useImportText();
  const set = (patch: Partial<ProgramDraft>) => updateSettings((s) => withProgram(s, patch));
  const p = (field: string) => at(programField(field));
  const pid = (field: string) => id(programField(field));
  const noteId = useId();
  const devicesBad = p("required_devices").length > 0;
  return (
    <fieldset aria-describedby={noteId} className="min-w-0 space-y-4 rounded border border-gray-300 p-3">
      <legend className="px-1 font-semibold">{t("import.program.legend")}</legend>
      <div id={noteId} role="note" className="space-y-1 rounded border border-amber-700 p-2 text-sm text-amber-950">
        <p>{t("import.program.unverified")}</p>
        <p>{t("import.program.assumed_none")}</p>
      </div>
      <Field id={pid("title")} label={t("import.program.title")} value={draft.title} onChange={(v) => set({ title: v })} problems={p("title")} />
      <Radios
        id={pid("format")}
        legend={t("import.program.format")}
        options={ORGANIZER_PROGRAM_FORMATS.map((f) => ({ value: f, label: t(FORMAT_KEY[f]) }))}
        value={draft.format}
        onChange={(v) => set({ format: v })}
        problems={p("format")}
      />
      <Field id={pid("fee_usd")} label={t("import.program.fee")} value={draft.fee} onChange={(v) => set({ fee: v })} problems={p("fee_usd")} numeric />
      <Field
        id={pid("hours_per_week")}
        label={t("import.program.hours")}
        value={draft.hours}
        onChange={(v) => set({ hours: v })}
        problems={p("hours_per_week")}
        numeric
      />
      {needsPlace(draft.format) && (
        <>
          <Radios
            id={pid("requires_paid_travel")}
            legend={t("import.program.travel")}
            options={[
              { value: "yes", label: t("import.program.travel.yes") },
              { value: "no", label: t("import.program.travel.no") },
            ]}
            value={draft.travel}
            onChange={(v) => set({ travel: v })}
            problems={p("requires_paid_travel")}
          />
          <p className="text-sm text-gray-700">{t("import.program.place_hint")}</p>
          <Field id={pid("city")} label={t("import.program.city")} value={draft.city} onChange={(v) => set({ city: v })} problems={p("city")} />
          <Field id={pid("state")} label={t("import.program.state")} value={draft.state} onChange={(v) => set({ state: v })} problems={p("state")} />
        </>
      )}
      <Radios
        id={pid("required_devices")}
        legend={t("import.program.devices")}
        options={[
          { value: "none", label: t("import.program.devices.none") },
          { value: "some", label: t("import.program.devices.some") },
        ]}
        value={draft.devicesMode}
        onChange={(v) => set({ devicesMode: v })}
        problems={p("required_devices")}
      />
      {draft.devicesMode === "some" && (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 pl-6" aria-describedby={devicesBad ? problemId(pid("required_devices")) : undefined}>
          {DEVICE_TYPES.map((d) => (
            <li key={d}>
              {/* 设备名是机器值（与名单的 devices 列相同），不翻译。 */}
              <Check
                label={d}
                checked={draft.devices.includes(d)}
                onChange={(on) => set({ devices: on ? [...draft.devices, d] : draft.devices.filter((x) => x !== d) })}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-gray-700">{t("import.program.grade_hint")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id={pid("grade_min")}
          label={t("import.program.grade_min")}
          value={draft.gradeMin}
          onChange={(v) => set({ gradeMin: v })}
          problems={p("grade_min")}
          numeric
          wholeNumber
        />
        <Field
          id={pid("grade_max")}
          label={t("import.program.grade_max")}
          value={draft.gradeMax}
          onChange={(v) => set({ gradeMax: v })}
          problems={p("grade_max")}
          numeric
          wholeNumber
        />
      </div>
    </fieldset>
  );
}

function CatalogPicker({ picked, catalog }: { picked: readonly string[]; catalog: readonly Opportunity[] }) {
  const t = useImportText();
  const baseId = useId();
  return (
    <fieldset className="min-w-0 space-y-2 rounded border border-gray-300 p-3">
      <legend className="px-1 font-semibold">{t("import.catalog.legend")}</legend>
      {catalog.length === 0 ? (
        <p className="text-sm">{t("import.catalog.empty")}</p>
      ) : (
        <ul className="space-y-1">
          {catalog.map((o, k) => {
            const on = picked.includes(o.id);
            const noteId = `${baseId}-n${k}`;
            const note = on && lacksFeeOrHours(o);
            return (
              <li key={o.id}>
                <Check
                  label={o.title}
                  checked={on}
                  onChange={(next) => updateSettings((s) => withPicked(s, o.id, next))}
                  describedById={note ? noteId : undefined}
                />
                {note && (
                  <p id={noteId} className="ml-6 text-sm text-amber-950">
                    {t("import.catalog.unpublished")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}

function MeasuresSection({ settings, intended, at, id }: { settings: ImportedSettings; intended: readonly IntendedOpportunity[]; at: At; id: IdOf }) {
  const t = useImportText();
  const headingId = useId();
  const addId = id("measures");
  const full = settings.measures.length >= MAX_MEASURES;
  const bad = at("measures").length > 0;
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <h3 id={headingId} className="text-lg font-semibold">
        {t("import.measure.heading")}
      </h3>
      <p className="text-sm">{t("import.measure.intro")}</p>
      {settings.measures.length === 0 && <p className="text-sm text-gray-700">{t("import.measure.none")}</p>}
      <ol className="organizer-measure-list">
        {settings.measures.map((m, index) => (
          <li key={m.key}>
            <MeasureFields draft={m} index={index} intended={intended} at={at} id={id} />
          </li>
        ))}
      </ol>
      <p>
        <button
          type="button"
          id={addId}
          className="rpg-button rpg-button--secondary"
          disabled={full}
          aria-describedby={describedBy(bad && problemId(addId))}
          onClick={() => updateSettings(withNewMeasure)}
        >
          {t("import.measure.add")}
        </button>
      </p>
      {full && <p className="text-sm">{renderLine(t, measureMaxLine(MAX_MEASURES))}</p>}
      <ProblemText id={problemId(addId)} lines={at("measures")} />
    </section>
  );
}

function MeasureFields({ draft, index, intended, at, id }: { draft: MeasureDraft; index: number; intended: readonly IntendedOpportunity[]; at: At; id: IdOf }) {
  const t = useImportText();
  const set = (patch: Partial<MeasureDraft>) => updateSettings((s) => withMeasure(s, draft.key, patch));
  const p = (field: string) => at(measureField(index, field));
  const mid = (field: string) => id(measureField(index, field));
  const quantityId = mid("quantity");
  const quantityBad = p("quantity").length > 0;
  const appliesBad = p("opportunity_ids").length > 0;
  const type = draft.type;
  return (
    <fieldset className="min-w-0 space-y-4 rounded border border-gray-300 p-3">
      <legend className="px-1 font-semibold">{renderLine(t, measureHeadingLine(index))}</legend>
      <Select<SupportType>
        id={mid("type")}
        label={t("import.measure.type")}
        options={SUPPORT_TYPES.map((s) => ({ value: s, label: t(MEASURE_TYPE_KEY[s]) }))}
        value={type}
        onChange={(v) => set({ type: v })}
        problems={p("type")}
        hint={type === "" ? undefined : t(MEASURE_TYPE_HINT_KEY[type])}
      />
      <div className="min-w-0 space-y-1">
        <label htmlFor={quantityId} className="block font-medium">
          {t("import.measure.quantity")}
        </label>
        <input
          id={quantityId}
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={draft.quantity}
          disabled={draft.unlimited}
          onChange={(e) => set({ quantity: e.target.value })}
          aria-invalid={quantityBad ? true : undefined}
          aria-describedby={describedBy(quantityBad && problemId(quantityId))}
          className={`${INPUT_CLASS} ${inputBorder(quantityBad)} disabled:bg-gray-100`}
        />
        <Check
          label={t("import.measure.unlimited")}
          checked={draft.unlimited}
          onChange={(on) => set({ unlimited: on })}
          describedById={quantityBad ? problemId(quantityId) : undefined}
        />
        <ProblemText id={problemId(quantityId)} lines={p("quantity")} />
      </div>
      <Field
        id={mid("unit_cost_usd")}
        label={t("import.measure.unit_cost")}
        value={draft.unitCost}
        onChange={(v) => set({ unitCost: v })}
        problems={p("unit_cost_usd")}
        numeric
      />
      <Field
        id={mid("fixed_cost_usd")}
        label={t("import.measure.fixed_cost")}
        value={draft.fixedCost}
        onChange={(v) => set({ fixedCost: v })}
        problems={p("fixed_cost_usd")}
        numeric
      />
      {type === "device" && (
        <Select<DeviceType>
          id={mid("device")}
          label={t("import.measure.device")}
          options={DEVICE_TYPES.map((d) => ({ value: d, label: d }))}
          value={draft.device}
          onChange={(v) => set({ device: v })}
          problems={p("device")}
        />
      )}
      {type === "fee_waiver" && (
        <>
          <Radios
            id={draft.feeMode === "amount" ? `${mid("amount_usd")}-mode` : mid("amount_usd")}
            legend={t("import.measure.fee_mode")}
            options={[
              { value: "fee_only", label: t("import.measure.fee_mode.fee_only") },
              { value: "amount", label: t("import.measure.fee_mode.amount") },
            ]}
            value={draft.feeMode}
            onChange={(v) => set({ feeMode: v })}
            problems={draft.feeMode === "amount" ? [] : p("amount_usd")}
          />
          {draft.feeMode === "amount" && (
            <Field
              id={mid("amount_usd")}
              label={t("import.measure.fee_amount")}
              value={draft.amount}
              onChange={(v) => set({ amount: v })}
              problems={p("amount_usd")}
              numeric
            />
          )}
        </>
      )}
      {type === "transport_subsidy" && (
        <Field
          id={mid("amount_usd")}
          label={t("import.measure.transport_amount")}
          value={draft.amount}
          onChange={(v) => set({ amount: v })}
          problems={p("amount_usd")}
          numeric
        />
      )}
      {type === "time_support" && (
        <Field
          id={mid("hours_per_week")}
          label={t("import.measure.hours")}
          value={draft.hours}
          onChange={(v) => set({ hours: v })}
          problems={p("hours_per_week")}
          numeric
        />
      )}
      {/* 这一项用不上、却仍报出来的字段问题（field_not_applicable）也要看得见。 */}
      <ProblemText id={`${mid("other")}-problem`} lines={notShownFieldProblems(type, p)} />
      <Radios
        id={mid("opportunity_ids")}
        legend={t("import.measure.applies")}
        options={[
          { value: "all", label: t("import.measure.applies.all") },
          { value: "some", label: t("import.measure.applies.some") },
        ]}
        value={draft.appliesToAll ? "all" : "some"}
        onChange={(v) => set({ appliesToAll: v === "all" })}
        problems={p("opportunity_ids")}
      />
      {!draft.appliesToAll && (
        <ul className="space-y-1 pl-6" aria-describedby={appliesBad ? problemId(mid("opportunity_ids")) : undefined}>
          {intended.map((o) => (
            <li key={o.id}>
              <Check
                label={o.kind === "program" ? t("import.program.legend") : o.title}
                checked={draft.appliesTo.includes(o.id)}
                onChange={(on) => set({ appliesTo: on ? [...draft.appliesTo, o.id] : draft.appliesTo.filter((x) => x !== o.id) })}
              />
            </li>
          ))}
        </ul>
      )}
      <Field id={mid("label")} label={t("import.measure.label")} value={draft.label} onChange={(v) => set({ label: v })} problems={p("label")} />
      <p>
        <button type="button" className="rpg-button rpg-button--secondary" onClick={() => updateSettings((s) => withoutMeasure(s, draft.key))}>
          {renderLine(t, measureRemoveLine(index))}
        </button>
      </p>
    </fieldset>
  );
}

/** 这一类型的表单上没有显示的字段，若 lib 仍对它们报了问题，集中列在这里（正常情况下为空）。 */
export function notShownFieldProblems(type: MeasureDraft["type"], p: (field: string) => readonly ImportLine[]): ImportLine[] {
  const shown = new Set<string>();
  if (type === "device") shown.add("device");
  if (type === "fee_waiver" || type === "transport_subsidy") shown.add("amount_usd");
  if (type === "time_support") shown.add("hours_per_week");
  return ["device", "amount_usd", "hours_per_week"].filter((f) => !shown.has(f)).flatMap((f) => [...p(f)]);
}
