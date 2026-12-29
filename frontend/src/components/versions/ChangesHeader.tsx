import { Link, useLocation } from '../../navigation';
import { isOffered } from '../../utils/offered';

const PAGES = [
  ['/diff/logical', 'Compare versions'],
  ['/version/history', 'History'],
  ['/version/save', 'Save and publish'],
  ['/version/merge', 'Merge'],
] as const;

/** Title of a page of the Changes area, with the way to its other pages. */
export default function ChangesHeader({ title }: { title: string }) {
  const { pathname } = useLocation();
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
      <h1 style={{ fontSize: 'var(--fs-2xl)', fontWeight: 600, margin: 0 }}>{title}</h1>
      <nav aria-label="Changes" className="flex flex-wrap gap-x-4 items-center" style={{ fontSize: 'var(--fs-sm)', color: 'var(--accent)' }}>
        {PAGES.filter(([to]) => to !== pathname && isOffered(to)).map(([to, label]) => (
          <Link key={to} className="link inline-flex items-center min-h-6 max-sm:min-h-11" to={to}>{label}</Link>
        ))}
      </nav>
    </div>
  );
}
