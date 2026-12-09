"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArcadeIcon } from "@/components/rpg/ArcadeIcon";
import { useTranslation } from "@/components/rpg/translation";
import type { RouteStep } from "@/lib/types";
import { stepKind, stepKindLabels } from "./step-details";

type Props = {
  title: string;
  opportunityTitle: string;
  profileName: string;
  steps: RouteStep[];
  stepTitle: (step: RouteStep) => string;
  selectedStepId?: string;
  onOpen: (stepId: string) => void;
  summary?: ReactNode;
  intro?: ReactNode;
};

type Edge = { from: string; to: string };
type Box = { left: number; right: number; top: number; bottom: number; centerX: number; centerY: number };
type Connection = Edge & { start: Box; end: Box };

function trackPosition(min: number, max: number, tracks: Connection[], connection: Connection) {
  return min + (max - min) * (tracks.indexOf(connection) + 1) / (tracks.length + 1);
}

/** Keep a newly available successor next to its prerequisite when ordering parallel branches. */
function branchOrder(steps: RouteStep[]) {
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

function connectorPaths(canvas: HTMLDivElement, edges: Edge[]) {
  const origin = canvas.getBoundingClientRect();
  const boxes = new Map<string, Box>();
  for (const node of canvas.querySelectorAll<HTMLElement>("[data-map-id]")) {
    const rect = node.getBoundingClientRect();
    const left = rect.left - origin.left;
    const top = rect.top - origin.top;
    boxes.set(node.dataset.mapId!, {
      left, top, right: left + rect.width, bottom: top + rect.height,
      centerX: left + rect.width / 2, centerY: top + rect.height / 2,
    });
  }
  const connections = edges.flatMap(edge => {
    const start = boxes.get(edge.from);
    const end = boxes.get(edge.to);
    const forward = start && end && (start.top < end.top || (start.top === end.top && start.left < end.left));
    return forward ? [{ ...edge, start, end }] : [];
  });
  const columns = Array.from(new Map(Array.from(boxes.values(), box => [box.left, box])).values()).sort((a, b) => a.left - b.left);
  const rows = Array.from(new Map(Array.from(boxes.values(), box => [box.top, box])).values()).sort((a, b) => a.top - b.top);
  const rowNumber = new Map(rows.map((row, index) => [row.top, index]));
  const descending = connections.filter(({ start, end }) => end.top > start.top);
  // Adjacent and longer links share the same set of tracks in each row gap.
  const rowTracks = rows.slice(0, -1).map((row, index) =>
    descending.filter(({ start, end }) => start.top === row.top || end.top === rows[index + 1].top),
  );
  const throughGutter = descending.filter(({ start, end }) => rowNumber.get(end.top)! - rowNumber.get(start.top)! > 1);
  const gapY = (index: number, connection: Connection) =>
    trackPosition(rows[index].bottom + 5, rows[index + 1].top - 5, rowTracks[index], connection);

  return connections.map(connection => {
    const { from, to, start, end } = connection;
    if (start.top === end.top) {
      return { from, to, path: `M ${start.right} ${start.centerY} H ${end.left - 2}` };
    }
    const outgoing = descending.filter(link => link.from === from);
    const incoming = descending.filter(link => link.to === to);
    if (columns.length === 1) {
      const side = trackPosition(5, start.left - 5, connections, connection);
      const leave = trackPosition(start.centerY, start.centerY + 18, outgoing, connection);
      const arrive = trackPosition(end.centerY - 18, end.centerY, incoming, connection);
      return { from, to, path: `M ${start.left} ${leave} H ${side} V ${arrive} H ${end.left - 2}` };
    }
    // Separate entry and exit points so arrows with a common node remain individually visible.
    const startX = trackPosition(start.centerX - 24, start.centerX + 24, outgoing, connection);
    const endX = trackPosition(end.centerX - 24, end.centerX + 24, incoming, connection);
    const startRow = rowNumber.get(start.top)!;
    const endRow = rowNumber.get(end.top)!;
    const below = gapY(startRow, connection);
    const path = endRow === startRow + 1
      ? `M ${startX} ${start.bottom} V ${below} H ${endX} V ${end.top - 2}`
      : `M ${startX} ${start.bottom} V ${below} H ${trackPosition(columns[0].right + 5, columns[1].left - 5, throughGutter, connection)} V ${gapY(endRow - 1, connection)} H ${endX} V ${end.top - 2}`;
    return { from, to, path };
  });
}

export function RouteDiagram({ title, opportunityTitle, profileName, steps, stepTitle, selectedStepId, onOpen, summary, intro }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const canvas = useRef<HTMLDivElement>(null);
  // The step button in the tab order (roving tabindex). Start and destination are labels, not controls.
  const [focused, setFocused] = useState<string>();
  const [zoom, setZoom] = useState(1);
  const { ordered, links, dependencies } = useMemo(() => {
    const stepIds = new Set(steps.map(step => step.id));
    const dependencies = new Map(steps.map(step => [step.id, step.depends_on.filter(id => stepIds.has(id))]));
    const usedAsDependency = new Set(steps.flatMap(step => step.depends_on));
    const links = steps.flatMap(step => {
      const required = dependencies.get(step.id) ?? [];
      const incoming = (required.length ? required : ["map-start"]).map(from => ({ from, to: step.id }));
      if (!usedAsDependency.has(step.id)) incoming.push({ from: step.id, to: "map-end" });
      return incoming;
    });
    if (!steps.length) links.push({ from: "map-start", to: "map-end" });
    return { ordered: branchOrder(steps), links, dependencies };
  }, [steps]);
  const titles = new Map(steps.map(step => [step.id, stepTitle(step)]));
  const nodes = [
    { id: "map-start", title: t("Start here"), label: profileName, kind: "start", english: false },
    ...ordered.map(step => {
      const required = dependencies.get(step.id) ?? [];
      const kind = stepKind(step);
      const label = t(stepKindLabels[kind]);
      return {
        id: step.id, title: titles.get(step.id)!, kind, label, english: step.prep_item_id != null || Boolean(step.related_opportunity_id),
        description: required.length
          ? (() => {
            // Catalog titles stay English inside a translated sentence: mark each one lang="en".
            const [before, after = ""] = t("Depends on: {dependencies}", { dependencies: "\u0000" }).split("\u0000");
            return <>{before}{required.map((dependency, index) => {
              const item = steps.find(other => other.id === dependency);
              const english = item ? item.prep_item_id != null || Boolean(item.related_opportunity_id) : false;
              return <span key={dependency}>{index > 0 && ", "}<span lang={english ? "en" : undefined}>{titles.get(dependency)}</span></span>;
            })}{after}</>;
          })()
          : t("No dependencies"),
      };
    }),
    { id: "map-end", title: opportunityTitle, label: t("Opportunity destination"), kind: "end", english: true },
  ];

  // After a re-plan the focused step may be gone: fall back to the first step, so one step is always tabbable.
  const tabbable = focused && ordered.some(step => step.id === focused) ? focused : ordered[0]?.id;
  const kindsShown = new Set(nodes.map(node => node.kind));

  // The HTML cards wrap naturally in every language. Measure their actual positions as the layout changes.
  const [paths, setPaths] = useState<ReturnType<typeof connectorPaths>>([]);
  useLayoutEffect(() => {
    const area = canvas.current;
    if (!area) return;
    const draw = () => setPaths(connectorPaths(area, links));
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(area);
    for (const node of area.querySelectorAll<HTMLElement>("[data-map-id]")) observer.observe(node);
    return () => observer.disconnect();
  }, [links, zoom]);

  /** Arrow keys move between the step buttons (wrapping); Home / End jump to the first / last step. */
  function move(event: KeyboardEvent, stepId: string) {
    const offset = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>;
    const direction = offset[event.key];
    if (!direction && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const count = ordered.length;
    const index = ordered.findIndex(step => step.id === stepId);
    const next = event.key === "Home" ? 0 : event.key === "End" ? count - 1 : (index + direction + count) % count;
    event.currentTarget.closest("ol")?.querySelector<HTMLElement>(`button[data-map-id="${CSS.escape(ordered[next].id)}"]`)?.focus();
  }

  return (
    <section className="rpg-map-diagram rpg-card" aria-label={`${t("The map of preparation routes")}: ${title}`}>
      {intro}
      <header className="route-map-head">
        <h2>{title}</h2>
        {summary}
      </header>
      <p id={`${id}-help`} className="sr-only">{t("Use arrow keys to move between map steps. Press Enter or Space to open step details.")}</p>
      <div className="route-map-scroll">
        <div className="route-map-canvas" ref={canvas} style={{ minWidth: zoom > 1 ? `${zoom * 100}%` : undefined, fontSize: `${Math.max(.8, zoom) * .9375}rem` }}>
          <svg className="route-map-connectors" aria-hidden="true">
            <defs><marker id={`${id}-arrow`} viewBox="0 0 6 6" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0 6 3 0 6z" /></marker></defs>
            {paths.map(({ from, to, path }) => <path key={`${from}-${to}`} d={path} markerEnd={`url(#${id}-arrow)`} />)}
          </svg>
          <ol className="route-map-grid" role="list" aria-describedby={`${id}-help`}>
            {nodes.map((node, index) => {
              const interactive = node.kind !== "start" && node.kind !== "end";
              const props = { id: `${id}-${index}`, "data-map-id": node.id, className: `rpg-map-node rpg-map-node--${node.kind}` };
              const content = <>
                <span className="route-node-number" aria-hidden="true">
                  {node.kind === "done" ? <ArcadeIcon name="check" /> : interactive ? index : <ArcadeIcon name={node.kind === "start" ? "laptop" : "flag"} />}
                </span>
                <span className="route-node-copy">
                  <strong className="rpg-map-node-title" lang={node.english ? "en" : undefined}>{node.title}</strong>
                  <span className="rpg-map-node-kind">{node.label}</span>
                </span>
              </>;
              return <li key={node.id}>{interactive
                ? <button {...props} type="button" tabIndex={node.id === tabbable ? 0 : -1} aria-current={node.id === selectedStepId ? "step" : undefined}
                    aria-describedby={`${props.id}-dependency`} onFocus={() => setFocused(node.id)}
                    onKeyDown={(event: KeyboardEvent) => move(event, node.id)} onClick={() => onOpen(node.id)}>{content}</button>
                : <div {...props}>{content}</div>}
              </li>;
            })}
          </ol>
          {/* Each step button's aria-describedby text (its dependencies); hidden, read only as a description. */}
          <div hidden>{nodes.map((node, index) => "description" in node
            ? <span key={node.id} id={`${id}-${index}-dependency`}>{node.description}</span> : null)}</div>
        </div>
      </div>
      <div className="route-map-footer">
        <div className="rpg-map-legend">
          {(["official", "application", "unclear", "suggestion", "done"] as const)
            .filter(kind => kind === "official" || kind === "suggestion" || kind === "done" || kindsShown.has(kind))
            .map(kind => <span key={kind} className={`rpg-map-node--${kind}`}>{t(stepKindLabels[kind])}</span>)}
        </div>
        <details className="rpg-small route-map-zoom">
          <summary>{t("Map zoom controls")}</summary>
          <div className="rpg-row" role="group" aria-label={t("Map zoom controls")}>
            <button type="button" className="v2-outline-button" disabled={zoom <= .75} onClick={() => setZoom(value => value - .25)}>{t("Zoom out")}</button>
            <output aria-live="polite">{t("Map zoom: {percent}%", { percent: zoom * 100 })}</output>
            <button type="button" className="v2-outline-button" disabled={zoom >= 2} onClick={() => setZoom(value => value + .25)}>{t("Zoom in")}</button>
          </div>
        </details>
      </div>
    </section>
  );
}
