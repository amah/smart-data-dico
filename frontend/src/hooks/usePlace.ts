import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { placeAt, type Place } from '../utils/areas';

/** The area, package and entity the current page shows, or null for other pages. */
export function usePlace(): Place | null {
  const { pathname, search } = useLocation();
  return useMemo(() => placeAt(pathname, search), [pathname, search]);
}
