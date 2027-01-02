import { useMemo } from 'react';
import { Link, useLocation } from '../navigation';
import { Breadcrumb } from '../types';
import { placeAt, urlIn } from '../utils/areas';

interface BreadcrumbsProps {
  /** When provided, render these items instead of deriving from the URL. */
  items?: Breadcrumb[];
}

const Breadcrumbs = ({ items: itemsProp }: BreadcrumbsProps = {}) => {
  const location = useLocation();

  const breadcrumbs = useMemo(() => {
    if (itemsProp) return itemsProp;
    const pathSegments = location.pathname.split('/').filter(Boolean);
    const items: Breadcrumb[] = [{ label: 'Home', path: '/' }];

    if (pathSegments[0] === 'packages') {
      // Package-based navigation: /packages/root/sub/.../entities/EntityName
      items.push({ label: 'Tables', path: '/flat/packages' });

      const entitiesIndex = pathSegments.indexOf('entities');
      const packageSegments = entitiesIndex > 0
        ? pathSegments.slice(1, entitiesIndex)
        : pathSegments.slice(1);

      // Each package segment is clickable
      packageSegments.forEach((seg, i) => {
        const path = '/packages/' + packageSegments.slice(0, i + 1).join('/');
        items.push({ label: seg, path });
      });

      if (entitiesIndex > 0) {
        const entityBasePath = '/packages/' + packageSegments.join('/') + '/entities';
        items.push({ label: 'Entities', path: entityBasePath });

        if (pathSegments[entitiesIndex + 1]) {
          const entityName = pathSegments[entitiesIndex + 1];
          items.push({
            label: entityName,
            path: entityBasePath + '/' + entityName,
          });

          // Handle edit/create sub-paths
          if (pathSegments[entitiesIndex + 2] === 'edit') {
            items.push({ label: 'Edit', path: entityBasePath + '/' + entityName + '/edit' });
          }
        }
      }
    } else if (pathSegments[0] === 'services') {
      // Legacy service-based navigation
      items.push({ label: 'Services', path: '/services' });
      if (pathSegments[1]) {
        items.push({ label: pathSegments[1], path: `/services/${pathSegments[1]}` });
      }
      if (pathSegments[2] === 'entities') {
        items.push({ label: 'Entities', path: `/services/${pathSegments[1]}/entities` });
        if (pathSegments[3]) {
          items.push({ label: pathSegments[3], path: `/services/${pathSegments[1]}/entities/${pathSegments[3]}` });
        }
      }
    } else if (pathSegments[0] === 'version' || pathSegments[0] === 'diff') {
      items.push({ label: 'Changes', path: '/diff/logical' });
      const labels: Record<string, string> = { logical: 'Compare versions', physical: 'Compare with a database', history: 'History', save: 'Save and publish', merge: 'Merge' };
      const page = pathSegments[1];
      if (page) items.push({ label: labels[page] ?? page.charAt(0).toUpperCase() + page.slice(1), path: `/${pathSegments[0]}/${page}` });
    } else if (pathSegments[0] === 'diagram' || pathSegments[0] === 'flat') {
      const place = placeAt(location.pathname, location.search)!;
      const table = place.area === 'tables' ? pathSegments[1] : undefined;
      items.push(table ? { label: 'Tables', path: '/flat/packages' } : { label: 'Diagrams', path: '/diagram' });
      if (place.package) items.push({ label: place.package, path: urlIn(place.area, { package: place.package, view: place.view }) });
      if (place.entity) items.push({ label: place.entity.name, path: urlIn(place.area, place) });
      else if (table) items.push({ label: table.charAt(0).toUpperCase() + table.slice(1).replace(/-/g, ' '), path: location.pathname });
    } else {
      // Default: capitalize each segment
      let currentPath = '';
      pathSegments.forEach((seg) => {
        currentPath += `/${seg}`;
        items.push({ label: seg.charAt(0).toUpperCase() + seg.slice(1), path: currentPath });
      });
    }

    return items;
  }, [location.pathname, location.search, itemsProp]);

  if (breadcrumbs.length <= 1) return null;

  return (
    <div className="text-xs breadcrumbs py-0">
      <ul>
        {breadcrumbs.map((breadcrumb, index) => {
          const isLast = index === breadcrumbs.length - 1;
          return (
            // A phone only has room for the last two, and for the start of a long name. Elsewhere, the name keeps its room longest.
            <li key={index} className={isLast ? 'min-w-0' : `sm:before:shrink-0 sm:shrink-[100] ${index === 0 ? 'sm:min-w-5' : 'sm:min-w-10'} ${index < breadcrumbs.length - 2 ? 'max-sm:!hidden' : 'max-sm:before:!hidden max-sm:max-w-[40%] max-sm:shrink-0'}`}>
              {!isLast ? (
                <Link to={breadcrumb.path} title={breadcrumb.label} className="!block truncate">{breadcrumb.label}</Link>
              ) : (
                <span
                  title={breadcrumb.label}
                  className="truncate"
                  style={{
                    fontSize: 'var(--fs-md)',
                    fontWeight: 600,
                    color: 'var(--text)',
                  }}
                >
                  {breadcrumb.label}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default Breadcrumbs;
