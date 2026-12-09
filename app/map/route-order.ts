import type { RouteStep } from "@/lib/types";

/** Keep a newly available successor next to its prerequisite when ordering parallel branches. */
export function orderRouteSteps(steps: RouteStep[]) {
  const remaining = [...steps];
  const pending = new Set(steps.map(step => step.id));
  const ordered: RouteStep[] = [];
  while (remaining.length) {
    const previous = ordered.at(-1);
    const ready = (step: RouteStep) => step.depends_on.every(id => !pending.has(id));
    const successor = previous
      ? remaining.findIndex(step => step.depends_on.includes(previous.id) && ready(step))
      : -1;
    const index = successor >= 0 ? successor : remaining.findIndex(ready);
    const [step] = remaining.splice(Math.max(0, index), 1);
    pending.delete(step.id);
    ordered.push(step);
  }
  return ordered;
}
