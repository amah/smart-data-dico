import { useCallback, useEffect, useState } from 'react';
import { umlApi } from '../services/api';
import type { BehaviorList } from '../types/behaviors';
import { errorText } from '../utils/errorText';

/** Every state machine, activity and event of the project. */
export function useBehaviors(): { list?: BehaviorList; error?: string; load: () => void } {
  const [answer, setAnswer] = useState<{ list?: BehaviorList; error?: string }>({});
  const load = useCallback(() => {
    let cancelled = false;
    setAnswer({});
    umlApi.getBehaviors()
      .then((list) => { if (!cancelled) setAnswer({ list }); })
      .catch((e) => { if (!cancelled) setAnswer({ error: errorText(e, 'The model could not be read.') }); });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => load(), [load]);
  return { ...answer, load };
}
