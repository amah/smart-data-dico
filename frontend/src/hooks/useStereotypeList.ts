import { useEffect, useState } from 'react';
import { umlApi } from '../services/api';
import type { StereotypeList } from '../types/uml';

/** Every stereotype that can be applied. Read again when `version` changes; the last one stays when that fails. */
export function useStereotypeList(version?: unknown): { list?: StereotypeList; failed: boolean } {
  const [state, setState] = useState<{ list?: StereotypeList; failed: boolean }>({ failed: false });
  useEffect(() => {
    let cancelled = false;
    umlApi.getStereotypes()
      .then((list) => { if (!cancelled) setState({ list, failed: false }); })
      .catch((err) => {
        console.error('Failed to read the stereotypes:', err);
        if (!cancelled) setState((before) => ({ ...before, failed: true }));
      });
    return () => { cancelled = true; };
  }, [version]);
  return state;
}
