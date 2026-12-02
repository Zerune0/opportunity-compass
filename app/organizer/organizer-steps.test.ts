import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { chooserCollapsed } from './import/import-page';
import type { ImportResult } from '@/lib/organizer-import';
import { StepBar } from './step-bar';
import { guardStep, stepDocumentTitle, stepStates, type OrganizerStep } from './steps';
import { ORGANIZER_STEPS, stepFromSearch } from './what-if';

describe('organizer what-if steps', () => {
  it('reads the step from ?step= and falls back to settings', () => {
    expect(stepFromSearch('')).toBe(1);
    expect(stepFromSearch('?step=2')).toBe(2);
    expect(stepFromSearch('?step=3&x=1')).toBe(3);
    expect(stepFromSearch('?step=9')).toBe(1);
    expect(stepFromSearch('?step=results')).toBe(1);
  });

  it('has settings, results, then compare and apply', () => {
    expect(ORGANIZER_STEPS.map((s) => s.label)).toEqual(['Settings', 'Results', 'Compare and apply']);
  });
});

describe('step states', () => {
  it('fresh page: step 1 current, later steps upcoming', () => {
    expect(stepStates(1, 1, true)).toEqual(['current', 'upcoming', 'upcoming']);
  });

  it('earlier steps are completed, steps not reached yet are upcoming', () => {
    expect(stepStates(2, 2, true)).toEqual(['completed', 'current', 'upcoming']);
    expect(stepStates(3, 3, true)).toEqual(['completed', 'completed', 'current']);
  });

  it('going back to settings keeps steps already reached clickable', () => {
    expect(stepStates(1, 3, true)).toEqual(['current', 'completed', 'completed']);
    expect(stepStates(2, 3, true)).toEqual(['completed', 'current', 'completed']);
  });

  it('invalid settings: results and comparison are upcoming even if reached (same rule as "See results")', () => {
    expect(stepStates(1, 3, false)).toEqual(['current', 'upcoming', 'upcoming']);
  });

  it('guardStep sends steps 2 and 3 back to step 1 when settings are not valid', () => {
    for (const s of [1, 2, 3] as OrganizerStep[]) {
      expect(guardStep(s, true)).toBe(s);
      expect(guardStep(s, false)).toBe(1);
    }
  });

  it('document title per step', () => {
    expect(stepDocumentTitle(1, 'Settings')).toBe('Step 1 of 3: Settings – Organizer – Opportunity Compass');
    expect(stepDocumentTitle(2, 'Results')).toBe('Step 2 of 3: Results – Organizer – Opportunity Compass');
    expect(stepDocumentTitle(3, 'Comparison and assumptions')).toBe(
      'Step 3 of 3: Comparison and assumptions – Organizer – Opportunity Compass',
    );
  });

  it('sample scenarios keep "(Simulated)" in the step title, like their metadata title', () => {
    expect(stepDocumentTitle(1, 'Settings', true)).toBe('Step 1 of 3: Settings – Organizer (Simulated) – Opportunity Compass');
    expect(stepDocumentTitle(1, 'Settings', false)).toBe('Step 1 of 3: Settings – Organizer – Opportunity Compass');
  });
});

describe('StepBar markup', () => {
  const steps = ORGANIZER_STEPS.map((s) => ({ ...s, titleLabel: s.label }));
  const render = (current: OrganizerStep, reached: OrganizerStep, canAdvance: boolean) =>
    renderToStaticMarkup(
      createElement(StepBar, {
        label: 'What-if steps',
        steps,
        current,
        reached,
        canAdvance,
        onGo: () => {},
        stateText: { completed: 'Completed', upcoming: 'Not started' },
      }),
    );
  const items = (html: string) => [...html.matchAll(/<li data-state="(\w+)"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => ({ state: m[1], body: m[2] }));

  it('is a nav with an ordered list; the current step is a button with aria-current="step"', () => {
    const html = render(2, 2, true);
    expect(html).toMatch(/^<nav aria-label="What-if steps" class="org-steps"><ol>/);
    expect(html.match(/aria-current="step"/g)).toHaveLength(1);
    const [done, current, upcoming] = items(html);
    expect(done.state).toBe('completed');
    expect(done.body).toMatch(/^<button type="button">/);
    expect(done.body).toMatch(/<span class="sr-only"> \((<!-- -->)?Completed(<!-- -->)?\)<\/span>/);
    expect(current.body).toMatch(/^<button type="button" aria-current="step">/);
    expect(current.body).not.toContain('sr-only');
    expect(upcoming.state).toBe('upcoming');
    expect(upcoming.body).not.toMatch(/<button|<a /);
    expect(upcoming.body).toMatch(/<span class="sr-only"> \((<!-- -->)?Not started(<!-- -->)?\)<\/span>/);
    expect(upcoming.body).toContain('border-dashed');
    expect(upcoming.body).not.toMatch(/opacity|disabled/);
  });

  it('upcoming steps are never clickable; with invalid settings only step 1 is a button', () => {
    expect(render(1, 1, true).match(/<button/g)).toHaveLength(1);
    expect(render(1, 3, true).match(/<button/g)).toHaveLength(3);
    expect(render(1, 3, false).match(/<button/g)).toHaveLength(1);
  });
});

describe('import page: file chooser collapses once a list is loaded', () => {
  const record = { imported_on: '2026-12-01', rows: [] };
  const ok = { status: 'ok' } as ImportResult;
  it('collapses with a saved (or page-only) list when nothing went wrong this time', () => {
    expect(chooserCollapsed({ kind: 'none' }, { status: 'saved', record }, false)).toBe(true);
    expect(chooserCollapsed({ kind: 'none' }, { status: 'page_only', record }, false)).toBe(true);
    expect(chooserCollapsed({ kind: 'result', result: ok }, { status: 'saved', record }, false)).toBe(true);
  });
  it('stays open with no list, after an error, after removing, or after "Replace file"', () => {
    expect(chooserCollapsed({ kind: 'none' }, { status: 'none' }, false)).toBe(false);
    expect(chooserCollapsed({ kind: 'none' }, { status: 'checking' }, false)).toBe(false);
    expect(chooserCollapsed({ kind: 'read_failed' }, { status: 'saved', record }, false)).toBe(false);
    expect(chooserCollapsed({ kind: 'removed' }, { status: 'none' }, false)).toBe(false);
    expect(chooserCollapsed({ kind: 'none' }, { status: 'saved', record }, true)).toBe(false);
  });
});
