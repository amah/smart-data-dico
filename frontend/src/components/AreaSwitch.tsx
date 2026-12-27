/**
 * Switches between Diagrams and Tables, keeping the package and entity shown.
 * Beside it, the star for what the page is about. Shown in the header of every page that belongs to one of them.
 */
import { Link, useLocation } from 'react-router-dom';
import { usePlace } from '../hooks/usePlace';
import { urlIn, type Area } from '../utils/areas';
import { targetAt } from '../utils/bookmarks';
import FavoriteButton from './FavoriteButton';
import Icon, { type IconName } from './ui/Icon';

const AREAS: Array<{ area: Area; label: string; icon: IconName }> = [
  { area: 'diagrams', label: 'Diagram', icon: 'diagram' },
  { area: 'tables', label: 'Table', icon: 'table' },
];

export default function AreaSwitch() {
  const place = usePlace();
  const { pathname, search } = useLocation();
  if (!place) return null;
  const target = targetAt(pathname, search);
  const about = place.entity?.name ?? place.package ?? (place.case && 'this case') ?? 'the whole model';
  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
    {target && <FavoriteButton target={target} />}
    <nav
      aria-label="Show as"
      data-area-switch
      className="inline-flex shrink-0"
      style={{ border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-md)', padding: 2, gap: 2, background: 'var(--bg-raised)' }}
    >
      {AREAS.map(({ area, label, icon }) => {
        const style = { borderRadius: 'var(--radius-sm)', fontSize: 'var(--fs-sm)', textDecoration: 'none' };
        const className = 'inline-flex items-center gap-1.5 px-2.5 h-6 max-sm:h-10 max-sm:w-10 max-sm:justify-center';
        return area === place.area ? (
          <span key={area} aria-current="true" className={className} style={{ ...style, background: 'var(--bg-active)', color: 'var(--text)', fontWeight: 600 }}>
            <Icon name={icon} size={13} /><span className="max-sm:sr-only">{label}</span>
          </span>
        ) : (
          <Link key={area} to={urlIn(area, place)} title={`Show ${about} as a ${label.toLowerCase()}`} className={`${className} hover:bg-[var(--bg-hover)]`} style={{ ...style, color: 'var(--text-muted)' }}>
            <Icon name={icon} size={13} /><span className="max-sm:sr-only">{label}</span>
          </Link>
        );
      })}
    </nav>
    </div>
  );
}
