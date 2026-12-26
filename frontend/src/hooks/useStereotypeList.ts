import { useEffect, useState } from 'react';
import { umlApi } from '../services/api';
import type { StereotypeList } from '../types/uml';

/** Every stereotype that can be applied. Read again when `version` changes; undefined until it is there. */
export function useStereotypeList(version?: unknown): StereotypeList | undefined {
  const [list, setList] = useState<StereotypeList>();
  useEffect(() => {
    let cancelled = false;
    umlApi.getStereotypes()
      .then((l) => { if (!cancelled) setList(l); })
      .catch((err) => { console.error('Failed to read the stereotypes:', err); });
    return () => { cancelled = true; };
  }, [version]);
  return list;
}
