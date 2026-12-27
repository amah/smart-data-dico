/**
 * Diagram view modes (#181/#182).
 *
 * What the diagram page shows, selected by
 * a page-level tab and persisted in the URL (`?view=`):
 *
 *   - `packages`   — the packages and what they depend on. Only for the whole model,
 *     where it is the default.
 *   - `structural` — the entity/relationship graph (default). An "ORM mapping"
 *     legend toggle overlays the ORM class model derived from `orm.*` (#184/#185).
 *   - `physical`   — DB table model derived from `physical.*` + `constraints[]` (#186/#187).
 *   - `state-machine`, `activity`, `sequence` — UML diagrams of one behaviour of a class at a time.
 *   - `use-case`, `component`, `deployment` — UML diagrams of what is around the classes.
 *   - `process`    — how the actions and events of a package trigger each other.
 *
 * This module is the single source of truth for the mode list, labels and the
 * URL-param ⇄ mode mapping; it is intentionally framework-free so it can be
 * unit-tested in isolation and reused by both the page and the element builder.
 */

export type ViewMode = 'packages' | 'structural' | 'physical' | 'use-case' | 'component' | 'deployment' | 'state-machine' | 'activity' | 'sequence' | 'process';

export const VIEW_MODES: readonly ViewMode[] = [
  'packages', 'structural', 'physical', 'use-case', 'component', 'deployment', 'state-machine', 'activity', 'sequence', 'process',
] as const;

/** As they are offered. */
export const VIEW_GROUPS: Record<string, readonly ViewMode[]> = {
  Structure: ['packages', 'structural', 'physical'],
  System: ['use-case', 'component', 'deployment'],
  Behaviour: ['state-machine', 'activity', 'sequence', 'process'],
};

export const DEFAULT_VIEW_MODE: ViewMode = 'structural';

/**
 * Human labels. The former "Logical (ORM)" view is merged into
 * Structural behind an "ORM mapping" legend toggle, so it is no longer a tab.
 * `process` is the CQRS saga / orchestration map (#201 Phase 3).
 */
export const VIEW_MODE_LABELS: Record<ViewMode, string> = {
  packages: 'Packages',
  structural: 'Classes',
  physical: 'Physical',
  'use-case': 'Use cases',
  component: 'Components',
  deployment: 'Deployment',
  'state-machine': 'State machines',
  activity: 'Activities',
  sequence: 'Sequences',
  process: 'Process',
};

/**
 * Map a raw `?view=` URL param to a valid {@link ViewMode}.
 * Unknown / missing / malformed values fall back to {@link DEFAULT_VIEW_MODE}
 * so a bad deep-link never breaks the page — it just shows the default tab.
 */
export function parseViewMode(param: string | null | undefined): ViewMode {
  return VIEW_MODES.includes(param as ViewMode) ? (param as ViewMode) : DEFAULT_VIEW_MODE;
}

/** Type guard for raw strings (URL params, localStorage values). */
export function isViewMode(raw: string): raw is ViewMode {
  return (VIEW_MODES as readonly string[]).includes(raw);
}
