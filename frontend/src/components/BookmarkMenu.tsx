/** In the menu: the user's favorites, then what they looked at last. */
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { usePlace } from '../hooks/usePlace';
import { loadBookmarks, recordVisit, removeFavorite, useBookmarks } from '../hooks/useBookmarks';
import { useStoredState } from '../hooks/useStoredState';
import type { Bookmark } from '../types/bookmarks';
import { addressOf, visitedAt } from '../utils/bookmarks';
import { Icon, type IconName } from './ui';

const ICONS: Record<Bookmark['kind'], IconName> = { package: 'folder', class: 'table', 'state-machine': 'branch', activity: 'compare', page: 'layers' };
/** Few, to leave room for the packages. The home page shows all of them. */
const SHOWN_RECENT = 3;

/** Remembers the elements the user looks at, and follows changes of their names. */
export function useVisits() {
  const { pathname, search } = useLocation();
  const visited = visitedAt(pathname, search);
  const key = visited ? JSON.stringify(visited) : pathname;
  useEffect(() => {
    if (visited) void recordVisit(visited);
    else void loadBookmarks();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` is what `visited` says
  }, [key]);
}

export function BookmarkRow({ bookmark: b, removable }: { bookmark: Bookmark; removable?: boolean }) {
  const place = usePlace();
  const where = b.owner ?? (b.kind === 'package' || b.kind === 'page' ? undefined : b.package);
  const text = (
    <>
      <Icon name={ICONS[b.kind]} size={13} style={{ color: 'var(--text-muted)' }} />
      <span className="truncate" style={b.missing ? { textDecoration: 'line-through' } : undefined}>{b.name}</span>
      {(b.missing || where) && <span className="truncate shrink-0 max-w-[45%] ml-auto" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>{b.missing ? 'not in the model' : where}</span>}
    </>
  );
  const className = 'flex items-center gap-2 flex-1 min-w-0 pl-3 h-7 max-md:h-11 -outline-offset-2 ' + (removable ? 'pr-1' : 'pr-3');
  return (
    <li className="group flex items-center hover:bg-[var(--bg-hover)]">
      {b.missing
        ? <span className={className} style={{ color: 'var(--text-muted)' }}>{text}</span>
        : <Link to={addressOf(b, place)} title={b.name} className={className} style={{ color: 'var(--text)', textDecoration: 'none' }}>{text}</Link>}
      {removable && (
        <button
          type="button"
          aria-label={`Remove ${b.name} from favorites`}
          title="Remove from favorites"
          onClick={() => void removeFavorite(b.key)}
          className={`grid place-items-center shrink-0 w-7 h-7 max-md:w-11 max-md:h-11 -outline-offset-2 ${b.missing ? '' : 'md:opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`}
          style={{ color: 'var(--text-muted)' }}
        >
          <Icon name="close" size={12} />
        </button>
      )}
    </li>
  );
}

function Section({ title, storageKey, children }: { title: string; storageKey: string; children: React.ReactNode }) {
  const [stored, setStored] = useStoredState(storageKey, 'open', (raw): raw is 'open' | 'closed' => raw === 'open' || raw === 'closed');
  const isOpen = stored === 'open';
  return (
    <section aria-label={title} className="py-1">
      <h2 className="m-0">
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setStored(isOpen ? 'closed' : 'open')}
          className="flex items-center justify-between w-full px-3 h-7 max-md:h-11 -outline-offset-2 hover:bg-[var(--bg-hover)]"
          style={{ fontSize: 'var(--fs-sm)', fontWeight: 600 }}
        >
          {title}
          <Icon name="chevron" size={11} style={{ color: 'var(--text-muted)', transform: isOpen ? undefined : 'rotate(-90deg)' }} />
        </button>
      </h2>
      {isOpen && children}
    </section>
  );
}

export default function BookmarkMenu() {
  const { bookmarks, error } = useBookmarks();
  const favorites = bookmarks?.favorites ?? [];
  const recent = (bookmarks?.recent ?? []).filter((r) => !favorites.some((f) => f.key === r.key)).slice(0, SHOWN_RECENT);
  if (favorites.length === 0 && recent.length === 0 && !error) return null;
  return (
    <div className="shrink-0" style={{ borderTop: '1px solid var(--border)' }}>
      {error && <p role="alert" className="px-3 pt-2 m-0">{error} <button type="button" className="link" onClick={() => void loadBookmarks()}>Try again</button></p>}
      {favorites.length > 0 && (
        <Section title="Favorites" storageKey="sdd-menu-favorites">
          <ul className="list-none m-0 p-0 max-h-56 overflow-y-auto">{favorites.map((b) => <BookmarkRow key={b.key} bookmark={b} removable />)}</ul>
        </Section>
      )}
      {recent.length > 0 && (
        <Section title="Recent" storageKey="sdd-menu-recent">
          <ul className="list-none m-0 p-0">{recent.map((b) => <BookmarkRow key={b.key} bookmark={b} />)}</ul>
        </Section>
      )}
    </div>
  );
}
