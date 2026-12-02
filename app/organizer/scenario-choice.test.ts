/**
 * 第 1 步自动选中包含载入的示例档案的场景（./scenario-choice，页面 ./what-if.tsx）。全部示例 / 模拟数据。
 *
 * - 纯函数：给定载入的档案（id、is_sample）与各场景的桥 roster，选哪个场景、显示不显示说明；
 *   用户自己选过之后不再自动改。
 * - 真实数据（与 page.tsx 相同的做法整理出来的场景）：载入 Maya → 「laptop loans and transport support」场景，
 *   这个场景的默认设置下第 3 步的回写判定是 ready（按钮可用）；别的示例档案不在任何场景里，选择不变。
 * - 经 ./bridge-store 读本机档案（内存版 localStorage，同 ./bridge-store.test.ts 的做法）。
 * - 渲染（node 环境，renderToStaticMarkup，没有 DOM，effect 不运行）：服务器渲染时是第一个场景、状态段落为空；
 *   自动选中后下拉框选中那个场景、状态段落里有说明、下拉框的 aria-describedby 指向它；用户自己选过、
 *   或档案不在任何场景时没有说明。
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { decideBridge, rosterStudentId } from '@/lib/joint/bridge';
import type { BridgeProfileRef } from '@/lib/joint/bridge';
import { findCatalogOpportunity, sampleProfiles } from '@/lib/data';
import { SCENARIOS } from '@/lib/joint/scenarios';
import { defaultWhatIfInput, runWhatIfWithPlan } from '@/lib/joint/whatif';
import { clearProfile, saveProfile } from '@/lib/store';
import type { StudentProfile } from '@/lib/types';
import { dictionaries } from '@/messages/catalog';
import { readLoadedProfileRef } from './bridge-store';
import { toClientScenarioEntry } from './client-entry';
import {
  AUTO_SELECTED_NOTE_KEY,
  autoSelectedNote,
  chooseScenario,
  initialScenarioChoice,
  scenarioForLoadedProfile,
  selectedEntry,
  withLoadedProfile,
  type ScenarioChoice,
  type ScenarioRosterRef,
} from './scenario-choice';
import WhatIf, { ScenarioPicker, type ClientScenarioEntry } from './what-if';

const sample = (id: string): BridgeProfileRef => ({ id, is_sample: true });
/** 说明的英文（渲染时按站点语言取目录；服务器渲染是英文）。 */
const NOTE_EN = dictionaries.en[AUTO_SELECTED_NOTE_KEY];

describe('自动选中的说明在目录里', () => {
  it('英文原句不变；中文、西班牙文是真实翻译；都不含姓名', () => {
    expect(NOTE_EN).toBe('Selected for you: the scenario that includes the sample profile loaded in this browser.');
    for (const locale of ['zh', 'es'] as const) {
      expect(dictionaries[locale][AUTO_SELECTED_NOTE_KEY]).toBeTruthy();
      expect(dictionaries[locale][AUTO_SELECTED_NOTE_KEY]).not.toBe(NOTE_EN);
      expect(dictionaries[locale][AUTO_SELECTED_NOTE_KEY]).not.toMatch(/Maya/);
    }
  });
});

/** 三个场景：第一个没有可载入的档案，后两个都包含 p-2（取第一个），p-1 只在最后一个。 */
const FIXTURE: ScenarioRosterRef[] = [
  { id: 'first', bridge: { roster: {} } },
  { id: 'second', bridge: { roster: { 'p-2': 's3' } } },
  { id: 'third', bridge: { roster: { 'p-1': 's01', 'p-2': 's02' } } },
];

describe('scenarioForLoadedProfile', () => {
  it('包含载入档案的第一个场景', () => {
    expect(scenarioForLoadedProfile(FIXTURE, sample('p-1'))).toBe('third');
    expect(scenarioForLoadedProfile(FIXTURE, sample('p-2'))).toBe('second');
  });

  it('没有档案、不是示例档案、不在任何场景里 → null', () => {
    expect(scenarioForLoadedProfile(FIXTURE, null)).toBeNull();
    expect(scenarioForLoadedProfile(FIXTURE, { id: 'p-1', is_sample: false })).toBeNull();
    expect(scenarioForLoadedProfile(FIXTURE, sample('p-9'))).toBeNull();
    expect(scenarioForLoadedProfile([], sample('p-1'))).toBeNull();
  });

  it('只认 roster 的自有属性：原型上的名字不会误中', () => {
    for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(scenarioForLoadedProfile(FIXTURE, sample(id)), id).toBeNull();
    }
  });

  it('不修改输入', () => {
    const before = JSON.stringify(FIXTURE);
    scenarioForLoadedProfile(FIXTURE, sample('p-1'));
    expect(JSON.stringify(FIXTURE)).toBe(before);
  });
});

describe('场景选择的状态', () => {
  it('首次渲染：第一个场景、缺省；没有场景时 id 为空串', () => {
    expect(initialScenarioChoice(FIXTURE)).toEqual({ id: 'first', by: 'default' });
    expect(initialScenarioChoice([])).toEqual({ id: '', by: 'default' });
  });

  it('读到在某个场景里的示例档案 → 选中它（auto），并显示说明', () => {
    const next = withLoadedProfile(initialScenarioChoice(FIXTURE), FIXTURE, sample('p-1'));
    expect(next).toEqual({ id: 'third', by: 'auto' });
    expect(autoSelectedNote(FIXTURE, next)).toBe(AUTO_SELECTED_NOTE_KEY);
  });

  it('没有档案、不是示例档案、不在任何场景里 → 原样返回（同一个对象），没有说明', () => {
    const start = initialScenarioChoice(FIXTURE);
    for (const profile of [null, { id: 'p-1', is_sample: false }, sample('p-9')]) {
      const next = withLoadedProfile(start, FIXTURE, profile);
      expect(next).toBe(start);
      expect(autoSelectedNote(FIXTURE, next)).toBeNull();
    }
  });

  it('用户自己选过之后再读到档案：不覆盖；之后再选也只是用户的选择，没有说明', () => {
    const user = chooseScenario('second');
    expect(user).toEqual({ id: 'second', by: 'user' });
    expect(withLoadedProfile(user, FIXTURE, sample('p-1'))).toBe(user);
    expect(autoSelectedNote(FIXTURE, user)).toBeNull();
    // 自动选中之后用户换了场景（哪怕又换回同一个）：说明消失。
    const auto = withLoadedProfile(initialScenarioChoice(FIXTURE), FIXTURE, sample('p-1'));
    expect(autoSelectedNote(FIXTURE, chooseScenario('first'))).toBeNull();
    expect(autoSelectedNote(FIXTURE, chooseScenario(auto.id))).toBeNull();
  });

  it('已经自动选过：再读一次也不改（同一个对象）', () => {
    const auto = withLoadedProfile(initialScenarioChoice(FIXTURE), FIXTURE, sample('p-1'));
    expect(withLoadedProfile(auto, FIXTURE, sample('p-2'))).toBe(auto);
    expect(withLoadedProfile(auto, FIXTURE, null)).toBe(auto);
  });

  it('selectedEntry：id 对不上时回到第一个；对不上的 auto 选择不显示说明', () => {
    expect(selectedEntry(FIXTURE, { id: 'third', by: 'auto' })?.id).toBe('third');
    expect(selectedEntry(FIXTURE, { id: 'gone', by: 'user' })?.id).toBe('first');
    expect(selectedEntry([], { id: '', by: 'default' })).toBeUndefined();
    expect(autoSelectedNote(FIXTURE, { id: 'gone', by: 'auto' })).toBeNull();
  });
});

// ───────────────────────────── 真实数据：与 page.tsx 相同的做法 ─────────────────────────────

/** page.tsx 整理交给客户端组件的场景的做法。 */
function pageEntries(): ClientScenarioEntry[] {
  const loadableProfileIds = sampleProfiles().map((p) => p.id);
  return SCENARIOS.map((e) =>
    toClientScenarioEntry(e, {
      loadableProfileIds,
      catalogOpportunityIds: e.scenario.opportunities.filter((o) => findCatalogOpportunity(o.id) !== null).map((o) => o.id),
    }),
  );
}

/** 第 1 步默认设置下（ScenarioWhatIf 的初始状态）第 3 步回写按钮的判定（同 student-bridge.tsx 的 decide）。 */
function defaultBridgeDecision(entry: ClientScenarioEntry, profile: BridgeProfileRef) {
  const defaults = defaultWhatIfInput(entry.scenario);
  const { plan, view } = runWhatIfWithPlan(
    entry.scenario,
    {
      enabledIds: defaults.enabledIds,
      requiredIds: defaults.requiredIds,
      budget: defaults.budget,
      minGain: null,
      mode: 'protect',
      lossCap: null,
      fairnessFloorIds: [],
      minRatioOverrides: {},
    },
    entry.floors,
  );
  const decision = decideBridge({
    scenarioId: entry.scenario.id,
    plan,
    profile,
    scenarioStudentId: rosterStudentId(entry.bridge.roster, profile.id),
    provider: entry.bridge.provider,
  });
  return { view, decision };
}

const MAYA = 'sample-maya';
const LAPTOP_TRANSPORT = /laptop loans and transport support/;

describe('真实数据：载入 Maya → 默认选中「laptop loans and transport support」场景，第 3 步回写可用', () => {
  it('Maya 只在共享支持场景的 roster 里；自动选中它', () => {
    const entries = pageEntries();
    expect(entries.map((e) => Object.keys(e.bridge.roster).includes(MAYA))).toEqual(entries.map((e) => e.id === 'shared-support'));
    const choice = withLoadedProfile(initialScenarioChoice(entries), entries, sample(MAYA));
    expect(choice).toEqual({ id: 'shared-support', by: 'auto' });
    const entry = selectedEntry(entries, choice)!;
    expect(entry.title).toMatch(LAPTOP_TRANSPORT);
    // 缺省（没有档案时）仍是第一个场景，不是这个。
    expect(initialScenarioChoice(entries).id).toBe(SCENARIOS[0].id);
    expect(SCENARIOS[0].id).not.toBe('shared-support');
  });

  it('自动选中的场景，默认设置下的方案 OPTIMAL 且通过复核，回写判定是 ready（按钮可用）', () => {
    const entries = pageEntries();
    const entry = selectedEntry(entries, withLoadedProfile(initialScenarioChoice(entries), entries, sample(MAYA)))!;
    const { view, decision } = defaultBridgeDecision(entry, sample(MAYA));
    expect([view.status, view.verification.passed]).toEqual(['OPTIMAL', true]);
    expect(decision.state).toBe('ready');
    expect(decision.can_apply).toBe(true);
    expect(decision.grants.length).toBeGreaterThan(0);
  });

  it('对照：同一个档案在缺省的第一个场景里，回写不可用（不在本场景）', () => {
    const entries = pageEntries();
    const { decision } = defaultBridgeDecision(entries[0], sample(MAYA));
    expect(decision.state).toBe('not_in_scenario');
    expect(decision.can_apply).toBe(false);
  });

  it('别的示例档案不在任何场景里：选择不变、没有说明（与以前一样）', () => {
    const entries = pageEntries();
    const start = initialScenarioChoice(entries);
    for (const p of sampleProfiles().filter((x) => x.id !== MAYA)) {
      expect(withLoadedProfile(start, entries, sample(p.id)), p.id).toBe(start);
    }
    // Maya 的档案若不是示例档案（is_sample: false），也不自动选中。
    expect(withLoadedProfile(start, entries, { id: MAYA, is_sample: false })).toBe(start);
  });
});

// ───────────────────────────── 经 bridge-store 读本机档案 ─────────────────────────────

function installFakeWindow(data: Map<string, string> = new Map()): Map<string, string> {
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() {
      return data.size;
    },
  };
  (globalThis as { window?: unknown }).window = { localStorage: storage };
  return data;
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('页面在 setTimeout 里做的事：readLoadedProfileRef → withLoadedProfile', () => {
  const afterMount = (entries: ClientScenarioEntry[], prev: ScenarioChoice = initialScenarioChoice(entries)) =>
    withLoadedProfile(prev, entries, readLoadedProfileRef());

  it('载入 Maya（Skill Passport 的做法：示例档案的副本）→ 共享支持场景；清掉档案 → 第一个场景', () => {
    installFakeWindow();
    const entries = pageEntries();
    expect(afterMount(entries)).toEqual({ id: SCENARIOS[0].id, by: 'default' });
    const maya = structuredClone(sampleProfiles().find((p) => p.id === MAYA)!);
    expect(saveProfile(maya)).toBe(true);
    expect(afterMount(entries)).toEqual({ id: 'shared-support', by: 'auto' });
    // 用户已经自己选了第一个场景：读到 Maya 也不覆盖。
    expect(afterMount(entries, chooseScenario(SCENARIOS[0].id))).toEqual({ id: SCENARIOS[0].id, by: 'user' });
    clearProfile();
    expect(afterMount(entries)).toEqual({ id: SCENARIOS[0].id, by: 'default' });
  });

  it('载入的是自己的档案（不是示例档案）：选择不变', () => {
    installFakeWindow();
    const entries = pageEntries();
    const own: StudentProfile = { id: 'my-own-profile', display_name: 'My profile', is_sample: false, evidence: [] };
    expect(saveProfile(own)).toBe(true);
    expect(afterMount(entries)).toEqual({ id: SCENARIOS[0].id, by: 'default' });
  });

  it('没有 window（服务器渲染）：读不到档案，选择不变', () => {
    expect(typeof window).toBe('undefined');
    const entries = pageEntries();
    expect(afterMount(entries)).toEqual({ id: SCENARIOS[0].id, by: 'default' });
  });
});

// ───────────────────────────── 渲染 ─────────────────────────────

const decode = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** 下拉框里选中的那一项的值。 */
const selectedValue = (html: string) => html.match(/<option value="([^"]*)" selected="">/)?.[1] ?? null;
/** role="status" 的段落：id 与文字。 */
function statusOf(html: string): { id: string; text: string } | null {
  const m = html.match(/<p id="([^"]*)" role="status"[^>]*>([\s\S]*?)<\/p>/);
  return m ? { id: m[1], text: decode(m[2].replace(/<[^>]*>/g, '')).trim() } : null;
}
const describedBy = (html: string) => html.match(/<select [^>]*aria-describedby="([^"]*)"/)?.[1].split(' ') ?? [];

function renderPicker(entries: ClientScenarioEntry[], choice: ScenarioChoice): string {
  return renderToStaticMarkup(
    createElement(ScenarioPicker, {
      entries,
      entry: selectedEntry(entries, choice)!,
      note: autoSelectedNote(entries, choice),
      onChoose: () => {},
    }),
  );
}

describe('渲染', () => {
  it('服务器渲染（还没读本机数据）：第一个场景；状态段落在、但是空的；下拉框只指向场景说明', () => {
    const entries = pageEntries();
    const html = renderToStaticMarkup(createElement(WhatIf, { entries }));
    expect(selectedValue(html)).toBe(SCENARIOS[0].id);
    const status = statusOf(html);
    expect(status).toEqual({ id: expect.any(String), text: '' });
    expect(html).not.toContain(NOTE_EN);
    expect(describedBy(html)).toHaveLength(1);
    expect(describedBy(html)).not.toContain(status!.id);
  });

  it('载入 Maya 后：选中共享支持场景，状态段落里是说明（文字，不只靠颜色），下拉框也指向它；说明里没有姓名', () => {
    const entries = pageEntries();
    const choice = withLoadedProfile(initialScenarioChoice(entries), entries, sample(MAYA));
    const html = renderPicker(entries, choice);
    expect(selectedValue(html)).toBe('shared-support');
    const status = statusOf(html)!;
    expect(status.text).toBe(NOTE_EN);
    expect(describedBy(html)).toHaveLength(2);
    expect(describedBy(html)[1]).toBe(status.id);
    const maya = sampleProfiles().find((p) => p.id === MAYA)!;
    expect(html).not.toContain(maya.display_name);
    expect(html).not.toContain(MAYA);
    expect(html).not.toMatch(/Maya/);
  });

  it('没有档案、或档案不在任何场景里：与服务器渲染一样（第一个场景，没有说明）', () => {
    const entries = pageEntries();
    const start = initialScenarioChoice(entries);
    const base = renderPicker(entries, start);
    for (const profile of [null, sample('sample-leo'), { id: MAYA, is_sample: false }]) {
      expect(renderPicker(entries, withLoadedProfile(start, entries, profile))).toBe(base);
    }
    expect(selectedValue(base)).toBe(SCENARIOS[0].id);
    expect(statusOf(base)?.text).toBe('');
  });

  it('用户自己选过场景：读到 Maya 也不改；没有说明', () => {
    const entries = pageEntries();
    const user = chooseScenario('venue-tradeoff');
    const html = renderPicker(entries, withLoadedProfile(user, entries, sample(MAYA)));
    expect(selectedValue(html)).toBe('venue-tradeoff');
    expect(statusOf(html)?.text).toBe('');
    expect(describedBy(html)).toHaveLength(1);
    // 自动选中后用户自己选了同一个场景：仍选中它，说明消失。
    const again = renderPicker(entries, chooseScenario('shared-support'));
    expect(selectedValue(again)).toBe('shared-support');
    expect(statusOf(again)?.text).toBe('');
  });
});
