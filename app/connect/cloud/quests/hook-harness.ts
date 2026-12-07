/**
 * 只给 ./container.test.ts 和 ../sharing/container.test.ts 用（不是 *.test.ts；页面不要 import 本文件）：
 * 一个很小的 hook 运行时，让真的容器（./quests-page、../sharing/sharing-page）在 node 测试环境里跑起来（没有 DOM、
 * 没有 renderer）。来自审核 A 的探针（review-c5p2-probes/A/app/harness.ts），计时器改成可以取消。
 *
 * - 测试把 react 换成 makeHooks 给的 useState / useRef / useCallback / useEffect（其余照旧）；
 * - 每次「渲染」：把 i 归零，调用容器函数，拿到它返回的 <XxxView .../> 的 props（不渲染界面），再跑这次收集到的 effect；
 * - window.setTimeout / clearTimeout 换成 stubWindow 给的：计时器排队，settle() 时才跑（和真的一样在挂载之后）。
 */
export interface Runtime {
  slots: unknown[];
  i: number;
  pending: { i: number; fn: () => void | (() => void); deps: readonly unknown[] | undefined }[];
  timers: Map<number, () => void>;
  nextTimer: number;
}

export function newRuntime(): Runtime {
  return { slots: [], i: 0, pending: [], timers: new Map(), nextTimer: 0 };
}

interface EffectSlot {
  deps?: readonly unknown[];
  cleanup?: () => void;
}

/** react 的四个 hook，状态放在 get() 给的运行时里（每个挂载一个运行时）。 */
export function makeHooks(get: () => Runtime) {
  const useState = (init: unknown) => {
    const rt = get();
    const i = rt.i++;
    if (!(i in rt.slots)) rt.slots[i] = typeof init === 'function' ? (init as () => unknown)() : init;
    const set = (v: unknown) => {
      rt.slots[i] = typeof v === 'function' ? (v as (p: unknown) => unknown)(rt.slots[i]) : v;
    };
    return [rt.slots[i], set];
  };
  const useRef = (init: unknown) => {
    const rt = get();
    const i = rt.i++;
    if (!(i in rt.slots)) rt.slots[i] = { current: init };
    return rt.slots[i];
  };
  const useCallback = (fn: unknown) => fn;
  const useEffect = (fn: () => void | (() => void), deps?: readonly unknown[]) => {
    const rt = get();
    const i = rt.i++;
    const prev = rt.slots[i] as EffectSlot | undefined;
    const changed =
      prev === undefined ||
      deps === undefined ||
      prev.deps === undefined ||
      deps.length !== prev.deps.length ||
      deps.some((d, k) => !Object.is(d, prev.deps![k]));
    if (changed) rt.pending.push({ i, fn, deps });
  };
  return { useState, useRef, useCallback, useEffect };
}

/** 跑上一次渲染收集到的 effect（先跑同一个 effect 上一次的清理）。 */
export function runEffects(rt: Runtime): void {
  for (const p of rt.pending.splice(0)) {
    (rt.slots[p.i] as EffectSlot | undefined)?.cleanup?.();
    const cleanup = p.fn();
    rt.slots[p.i] = { deps: p.deps, cleanup: typeof cleanup === 'function' ? cleanup : undefined };
  }
}

/** 给 vi.stubGlobal('window', …) 用：计时器放进 get() 给的运行时，clearTimeout 真的取消。 */
export function stubWindow(get: () => Runtime) {
  return {
    setTimeout: (fn: () => void) => {
      const rt = get();
      const id = ++rt.nextTimer;
      rt.timers.set(id, fn);
      return id;
    },
    clearTimeout: (id: number) => {
      get().timers.delete(id);
    },
  };
}

/** 跑排着的计时器，让 promise 走完；几轮（每轮等 setImmediate：Windows 上 setTimeout(0) 要等一个时钟周期，太慢）。 */
export async function settle(rt: Runtime, rounds = 10): Promise<void> {
  for (let k = 0; k < rounds; k++) {
    const due = [...rt.timers.entries()];
    rt.timers.clear();
    for (const [, fn] of due) fn();
    await new Promise((resolve) => setImmediate(resolve));
  }
}
