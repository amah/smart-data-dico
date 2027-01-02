/**
 * PageHeader — the shared one-row header for detail/landing pages.
 *
 * Grammar: breadcrumb (flex 1) → expand-chevron (if description) → meta →
 * tabs → actions (right). Description, when provided, is collapsed by
 * default; clicking the chevron next to the breadcrumb toggles it. The
 * expanded/collapsed choice is persisted (sticky across navigation and
 * reload, shared by every page that renders a PageHeader).
 */

import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import AreaSwitch from '../AreaSwitch';
import { useStoredState } from '../../hooks/useStoredState';

// Module-level subscription so <Layout> can hide its global breadcrumb
// while a <PageHeader> is mounted (avoiding the duplicate-breadcrumb stack).
let mountCount = 0;
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
};
const getSnapshot = () => mountCount;
export const usePageHeaderMounted = () =>
  useSyncExternalStore(subscribe, getSnapshot, getSnapshot) > 0;

/**
 * Shared sticky expanded/collapsed preference for page descriptions.
 * One toggle governs every page: PageHeader's own chevron and pages that
 * render their own (VisualizationPage) read and write the same key.
 */
export function useDescriptionExpanded(): [boolean, () => void] {
  const [stored, setStored] = useStoredState(
    'sdd-desc-expanded',
    'collapsed',
    (raw): raw is 'expanded' | 'collapsed' => raw === 'expanded' || raw === 'collapsed',
  );
  const isExpanded = stored === 'expanded';
  const toggle = () => setStored(isExpanded ? 'collapsed' : 'expanded');
  return [isExpanded, toggle];
}

export interface PageHeaderProps {
  breadcrumb: ReactNode;
  meta?: ReactNode;
  tabs?: ReactNode;
  /** Controls for what the page shows: in the same row when there is room, else below it. */
  tools?: ReactNode;
  actions?: ReactNode;
  description?: string;
  className?: string;
}

const PageHeader = ({
  breadcrumb,
  meta,
  tabs,
  tools,
  actions,
  description,
  className = '',
}: PageHeaderProps) => {
  const [isExpanded, toggleExpanded] = useDescriptionExpanded();

  useEffect(() => {
    mountCount++;
    listeners.forEach(cb => cb());
    return () => {
      mountCount--;
      listeners.forEach(cb => cb());
    };
  }, []);

  return (
    <div className={className} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {/* Where it doesn't all fit in one line, the tools go below the title and the switch; without tools, what is behind the title does. */}
      <div className={`flex flex-wrap items-center gap-2 min-h-7 ${tools ? '!gap-y-1' : ''}`}>
        <div className={`${tools ? 'flex-auto max-xl:flex-1 max-xl:basis-1/2' : 'flex-auto max-sm:basis-full'} min-w-0 flex items-center gap-1.5 ${tools ? '' : 'max-sm:flex-wrap'}`}>
          <div className={`${tools ? '' : 'flex-1'} min-w-0`}>{breadcrumb}</div>
          {description && (
            <button
              type="button"
              onClick={toggleExpanded}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? 'Hide description' : 'Show description'}
              title={isExpanded ? 'Hide description' : 'Show description'}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 2,
                margin: 0,
                cursor: 'pointer',
                color: 'var(--text-subtle)',
                display: 'inline-flex',
                alignItems: 'center',
                borderRadius: 4,
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 20 20"
                fill="currentColor"
                style={{
                  transition: 'transform 150ms ease',
                  transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                }}
              >
                <path
                  fillRule="evenodd"
                  d="M5.23 7.21a.75.75 0 011.06.02L10 11.06l3.71-3.83a.75.75 0 111.08 1.04l-4.25 4.39a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          )}
          {meta && (
            // On a phone below the path, which needs the whole line. A number beside a table's name stays there.
            <div className={`flex items-center gap-1.5 shrink-0 max-sm:shrink max-sm:flex-wrap ${tools ? '' : 'max-sm:basis-full'}`}>
              {meta}
            </div>
          )}
        </div>
        {tools && <div className="flex items-center gap-1.5 min-w-0 max-xl:order-last max-xl:basis-full">{tools}</div>}
        <AreaSwitch />
        {tabs && (
          <div className="flex items-center gap-1.5 shrink-0 max-sm:shrink max-sm:flex-wrap">
            {tabs}
          </div>
        )}
        {actions && (
          <div className="flex items-center gap-1.5 shrink-0 max-sm:shrink max-sm:flex-wrap">
            {actions}
          </div>
        )}
      </div>
      {description && isExpanded && (
        <div
          style={{
            fontSize: 'var(--fs-sm)',
            color: 'var(--text-muted)',
            lineHeight: 1.4,
            paddingLeft: 2,
          }}
        >
          {description}
        </div>
      )}
    </div>
  );
};

export default PageHeader;
