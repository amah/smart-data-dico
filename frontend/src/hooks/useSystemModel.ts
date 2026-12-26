import { useCallback, useEffect, useRef, useState } from 'react';
import { umlApi } from '../services/api';
import type { SystemModel } from '../types/system';
import { errorText } from '../utils/errorText';

/** Actors, use cases, components, artifacts and nodes. While they are read again, the ones known stay. */
export function useSystemModel(): { model?: SystemModel; error?: string; load: () => Promise<void> } {
  const [answer, setAnswer] = useState<{ model?: SystemModel; error?: string }>({});
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const model = await umlApi.getSystem();
      if (mine === latest.current) setAnswer({ model });
    } catch (e) {
      if (mine === latest.current) setAnswer({ error: errorText(e, 'The model could not be read.') });
    }
  }, []);
  useEffect(() => {
    void load();
    return () => { latest.current++; };
  }, [load]);
  return { ...answer, load };
}
