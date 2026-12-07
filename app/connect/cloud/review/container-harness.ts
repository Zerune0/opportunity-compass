/**
 * 容器测试用（不是 *.test.ts；页面不要 import 本文件）：一个很小的 hook 运行时，让 node 测试环境（没有 DOM、没有渲染器）
 * 能调用真的容器（./review-page、../publisher/publisher-page、../talent/talent-page），执行它们的 effect 和事件处理
 * （审核 B 的 B4：决定的逻辑要有行为测试）。
 * - 测试用 vi.mock('react') 把 useState / useRef / useCallback / useEffect 换成 makeHooks 给的；
 * - renderPage(rt, Page)：调用页面（Page → <XxxArea key …/> → 它的函数体），再执行这一次收集到的 effect；返回视图元素的
 *   props（identity、data / state、actions），不渲染视图；
 * - window.setTimeout 由测试换成 rt.timers.push：settle(rt) 执行排着的计时器，并等 promise 走完。
 * 状态改了不会自动重新渲染：测试在操作之后自己再 renderPage 一次（和 React 一样，处理函数里用的是那一次渲染的值）。
 * 改自审核 A 的探针（review-c5p2-probes/A/app/harness.ts）：useCallback 和 React 一样按依赖记住函数，set 函数不变，
 * effect 只在依赖变了时再执行（之前先执行上一次的清理）。
 * answerFrom(db)：给 lib/connect/cloud/client-fixtures 的 fakeSupabase 用的回答：表按 eq / in 过滤、按 order 排序、
 * 按 range 切一页（同 PostgREST），rpc 由测试自己回答。真的 client 函数照常解析这些行。
 */
import { rangeOf, type Answer, type QueryCall } from '@/lib/connect/cloud/client-fixtures';

/** 测试里的「数据库」：表名 → 行（测试可以随时改）；rpc 由测试回答。 */
export interface TableDb {
  tables: Record<string, object[]>;
  rpc: (name: string, args: Record<string, unknown>) => Answer;
}

const compare = (a: unknown, b: unknown): number => {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return (a as string | number) < (b as string | number) ? -1 : 1;
};

export function answerFrom(db: TableDb): (call: QueryCall) => Answer {
  return (call) => {
    if (call.kind === 'rpc') return db.rpc(call.target, call.args ?? {});
    if (call.kind !== 'select') return { data: null, error: { message: `${call.kind} is not used in this test` } };
    let rows = ((db.tables[call.target] ?? []) as Record<string, unknown>[]).filter((row) =>
      call.filters.every((f) => (f.op === 'eq' ? row[f.column] === f.value : (f.value as unknown[]).includes(row[f.column]))),
    );
    for (const o of [...call.order].reverse()) rows = [...rows].sort((a, b) => compare(a[o.column], b[o.column]) * (o.ascending ? 1 : -1));
    const copy = (row: Record<string, unknown>) => structuredClone(row);
    if (call.single !== undefined) return { data: rows[0] === undefined ? null : copy(rows[0]), error: null };
    return { data: rangeOf(rows, call).map(copy), error: null };
  };
}

export interface Runtime {
  slots: unknown[];
  setters: ((value: unknown) => void)[];
  i: number;
  pending: { i: number; fn: () => void | (() => void); deps: readonly unknown[] | undefined }[];
  timers: (() => void)[];
}

export const newRuntime = (): Runtime => ({ slots: [], setters: [], i: 0, pending: [], timers: [] });

const sameDeps = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined): boolean =>
  a !== undefined && b !== undefined && a.length === b.length && a.every((d, k) => Object.is(d, b[k]));

type EffectSlot = { deps: readonly unknown[] | undefined; cleanup?: () => void };

/** 换掉 react 的那几个 hook（get 给出当前的运行时）。 */
export function makeHooks(get: () => Runtime) {
  const useState = (init: unknown) => {
    const rt = get();
    const i = rt.i++;
    if (!(i in rt.slots)) rt.slots[i] = typeof init === 'function' ? (init as () => unknown)() : init;
    rt.setters[i] ??= (value: unknown) => {
      rt.slots[i] = typeof value === 'function' ? (value as (previous: unknown) => unknown)(rt.slots[i]) : value;
    };
    return [rt.slots[i], rt.setters[i]];
  };
  const useRef = (init: unknown) => {
    const rt = get();
    const i = rt.i++;
    if (!(i in rt.slots)) rt.slots[i] = { current: init };
    return rt.slots[i];
  };
  const useCallback = (fn: unknown, deps?: readonly unknown[]) => {
    const rt = get();
    const i = rt.i++;
    const previous = rt.slots[i] as { fn: unknown; deps: readonly unknown[] | undefined } | undefined;
    if (previous !== undefined && sameDeps(previous.deps, deps)) return previous.fn;
    rt.slots[i] = { fn, deps };
    return fn;
  };
  const useEffect = (fn: () => void | (() => void), deps?: readonly unknown[]) => {
    const rt = get();
    const i = rt.i++;
    const previous = rt.slots[i] as EffectSlot | undefined;
    if (previous === undefined || !sameDeps(previous.deps, deps)) rt.pending.push({ i, fn, deps });
  };
  return { useState, useRef, useCallback, useEffect };
}

/** 执行上一次渲染收集到的 effect（先执行同一个 effect 上一次的清理）。 */
export function runEffects(rt: Runtime): void {
  for (const p of rt.pending.splice(0)) {
    (rt.slots[p.i] as EffectSlot | undefined)?.cleanup?.();
    const cleanup = p.fn();
    rt.slots[p.i] = { deps: p.deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined } satisfies EffectSlot;
  }
}

type Element = { type: (props: unknown) => Element; props: Record<string, unknown> };

/** 渲染一次页面：页面 → 容器的函数体 → 视图元素；执行 effect；返回视图元素的 props。 */
export function renderPage<P>(rt: Runtime, page: () => unknown): P {
  rt.i = 0;
  const outer = page() as Element;
  const view = outer.type(outer.props);
  runEffects(rt);
  return view.props as P;
}

/**
 * 执行排着的计时器，等 promise 走完；几轮（读之后的再读也走完）。每轮等 setImmediate（同 ../quests/hook-harness）：
 * Windows 上 setTimeout(0) 要等一个时钟周期，每轮十几毫秒，整个文件慢十倍以上（审核 R2-8）。
 */
export async function settle(rt: Runtime, rounds = 8): Promise<void> {
  for (let k = 0; k < rounds; k++) {
    for (const timer of rt.timers.splice(0)) timer();
    await new Promise((resolve) => setImmediate(resolve));
  }
}
