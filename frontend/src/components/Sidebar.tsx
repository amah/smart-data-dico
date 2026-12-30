/**
 * Sidebar — the main areas, then the packages.
 *
 * Diagrams and Tables come first: they are the two ways to explore a model, and
 * stay one click away from everywhere. The area you are in shows its pages below
 * it, and below them are the user's favorites and recent items. The menu keeps
 * its size; the package list scrolls on its own.
 */
import type { CSSProperties, ReactNode } from 'react';
import { Link, useLocation } from '../navigation';
import { usePlace } from '../hooks/usePlace';
import { isBehaviorView, isSystemView, urlIn } from '../utils/areas';
import { isOffered } from '../utils/offered';
import { Icon, type IconName } from './ui';
import BookmarkMenu, { useVisits } from './BookmarkMenu';
import PackageExplorer from './PackageExplorer';

interface SidebarProps {
  collapsed?: boolean;
  /** With a link to the search page, where nothing else leads to it. */
  withSearch?: boolean;
}

interface Page {
  to: string;
  label: string;
  icon: IconName;
  /** For a page of the diagrams: what it shows. */
  view?: string;
}

interface Section extends Page {
  /** Pages of this section, by the start of their address. */
  under: string[];
  pages?: Page[];
}

const SECTIONS: Section[] = [
  {
    to: '/diagram', label: 'Diagrams', icon: 'diagram', under: ['/diagram'],
    pages: [
      { to: '/diagram', label: 'Packages and classes', icon: 'diagram', view: 'classes' },
      { to: '/diagram?view=use-case', label: 'Use cases', icon: 'eye', view: 'use-case' },
      { to: '/diagram?view=component', label: 'Components', icon: 'columns', view: 'component' },
      { to: '/diagram?view=deployment', label: 'Deployment', icon: 'layers', view: 'deployment' },
      { to: '/diagram?view=state-machine', label: 'State machines', icon: 'branch', view: 'state-machine' },
      { to: '/diagram?view=activity', label: 'Activities', icon: 'compare', view: 'activity' },
      { to: '/diagram?view=sequence', label: 'Sequences', icon: 'rows', view: 'sequence' },
    ],
  },
  {
    to: '/flat/packages', label: 'Tables', icon: 'table', under: ['/flat', '/entities/flat', '/packages', '/cases'],
    pages: [
      { to: '/flat/packages', label: 'Packages', icon: 'folder' },
      { to: '/flat/entities', label: 'Entities', icon: 'layers' },
      { to: '/flat/attributes', label: 'Attributes', icon: 'rows' },
      { to: '/flat/use-cases', label: 'Use cases', icon: 'eye' },
      { to: '/flat/components', label: 'Components', icon: 'columns' },
      { to: '/flat/deployment', label: 'Deployment', icon: 'layers' },
      { to: '/flat/state-machines', label: 'State machines', icon: 'branch' },
      { to: '/flat/activities', label: 'Activities', icon: 'compare' },
      { to: '/flat/events', label: 'Events', icon: 'sparkle' },
      { to: '/cases', label: 'Cases', icon: 'eye' },
    ],
  },
  { to: '/', label: 'Home', icon: 'home', under: [] },
  {
    to: '/diff/logical', label: 'Changes', icon: 'compare', under: ['/diff', '/version'],
    pages: [
      { to: '/diff/logical', label: 'Compare versions', icon: 'compare' },
      { to: '/version/history', label: 'History', icon: 'branch' },
      { to: '/version/save', label: 'Save and publish', icon: 'check' },
      { to: '/diff/physical', label: 'Compare with a database', icon: 'layers' },
    ],
  },
  {
    to: '/quality', label: 'Quality', icon: 'shield', under: ['/quality', '/integrity', '/rules'],
    pages: [
      { to: '/quality', label: 'Quality report', icon: 'shield' },
      { to: '/integrity', label: 'Integrity', icon: 'check' },
    ],
  },
  { to: '/documentation', label: 'Documentation', icon: 'info', under: ['/documentation'] },
  {
    to: '/settings', label: 'Settings', icon: 'gear',
    under: ['/settings', '/types', '/metamodel', '/stereotypes', '/element-styles', '/reverse-engineer', '/import-export', '/design-system'],
    pages: [
      { to: '/settings', label: 'Preferences', icon: 'gear' },
      { to: '/types', label: 'Data types', icon: 'rows' },
      { to: '/metamodel', label: 'Metamodel', icon: 'branch' },
      { to: '/stereotypes', label: 'Stereotypes', icon: 'layers' },
      { to: '/element-styles', label: 'Element styles', icon: 'sparkle' },
      { to: '/import-export', label: 'Import and export', icon: 'copy' },
      { to: '/reverse-engineer', label: 'Reverse-engineer', icon: 'link' },
      { to: '/design-system', label: 'Design system', icon: 'columns' },
    ],
  },
];

const SEARCH: Section = { to: '/search', label: 'Search', icon: 'search', under: ['/search'] };

const isUnder = (pathname: string, start: string) => pathname === start || pathname.startsWith(`${start}/`);

const Sidebar = ({ collapsed = false, withSearch = false }: SidebarProps) => {
  const { pathname } = useLocation();
  const place = usePlace();
  useVisits();

  const sections = (withSearch ? [...SECTIONS.slice(0, 2), SEARCH, ...SECTIONS.slice(2)] : SECTIONS).flatMap((section) => {
    const pages = section.pages?.filter((page) => isOffered(page.to));
    if (pages) return pages.length ? [{ ...section, pages, to: isOffered(section.to) ? section.to : pages[0].to }] : [];
    return isOffered(section.to) ? [section] : [];
  });
  const isIn = (section: Section) => section.to === pathname || section.under.some((start) => isUnder(pathname, start));
  // The pages of one package stay on that package.
  const pageUrl = ({ to, view }: Page) => {
    if (!place?.package) return to;
    if (view) return urlIn('diagrams', { package: place.package, view: isBehaviorView(view) || isSystemView(view) ? view : undefined });
    return to.startsWith('/flat/') && to !== '/flat/packages' ? `${to}?package=${encodeURIComponent(place.package)}` : to;
  };
  const isCurrent = ({ to, view }: Page) => (view ? view === (place?.view ?? 'classes') : isUnder(pathname, to));

  if (collapsed) {
    return (
      <nav aria-label="Main" className="h-full overflow-y-auto flex flex-col items-center gap-1 py-2">
        {sections.map((section) => (
          <div key={section.to} className="flex flex-col items-center gap-1">
            <RailLink {...section} current={isIn(section)} />
            {isIn(section) && section.pages?.filter((p) => p.to !== section.to).map((p) => (
              <RailLink key={p.to} {...p} to={pageUrl(p)} current={isCurrent(p)} small />
            ))}
          </div>
        ))}
      </nav>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-y-auto" style={{ color: 'var(--text)', fontSize: 'var(--fs-sm)' }}>
      <nav aria-label="Main" className="shrink-0 py-2">
        {sections.map((section) => {
          const open = isIn(section);
          // With pages below it, the page itself is what is current.
          const current = open && !section.pages;
          return (
            <div key={section.to}>
              <NavRow to={section.to} icon={section.icon} current={current} strong={open}>{section.label}</NavRow>
              {open && section.pages?.map((p) => (
                <NavRow key={p.to} to={pageUrl(p)} current={isCurrent(p)} indent>{p.label}</NavRow>
              ))}
            </div>
          );
        })}
      </nav>
      <BookmarkMenu />
      <PackageExplorer />
    </div>
  );
};

interface NavRowProps {
  to: string;
  icon?: IconName;
  current: boolean;
  strong?: boolean;
  indent?: boolean;
  children: ReactNode;
}

function NavRow({ to, icon, current, strong, indent, children }: NavRowProps) {
  const style: CSSProperties = {
    background: current ? 'var(--accent-soft)' : undefined,
    color: current ? 'var(--accent)' : strong || !indent ? 'var(--text)' : 'var(--text-muted)',
    fontWeight: current || strong ? 600 : 400,
    textDecoration: 'none',
  };
  return (
    <Link
      to={to}
      aria-current={current ? 'page' : undefined}
      className={`flex items-center gap-2 pr-3 h-8 max-md:h-11 -outline-offset-2 ${indent ? 'pl-9' : 'pl-3'} ${current ? '' : 'hover:bg-[var(--bg-hover)]'}`}
      style={style}
    >
      {icon && <Icon name={icon} size={15} />}
      <span className="truncate">{children}</span>
    </Link>
  );
}

function RailLink({ to, icon, label, current, small }: Page & { current: boolean; small?: boolean }) {
  return (
    <Link
      to={to}
      title={label}
      aria-label={label}
      aria-current={current ? 'page' : undefined}
      className={`grid place-items-center w-8 -outline-offset-2 ${small ? 'h-7' : 'h-8'} ${current ? '' : 'hover:bg-[var(--bg-hover)]'}`}
      style={{
        background: current ? 'var(--accent-soft)' : undefined,
        color: current ? 'var(--accent)' : 'var(--text-muted)',
        borderRadius: 'var(--radius-sm)',
      }}
    >
      <Icon name={icon} size={small ? 13 : 16} />
    </Link>
  );
}

export default Sidebar;
