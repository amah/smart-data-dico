import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** `?entity=`: the entity (`<package>/<name>`) whose details are open. */
export function useEntityParam(): [string | null, (key: string | null) => void] {
  const [params, setParams] = useSearchParams();
  const setEntity = useCallback((key: string | null) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (key) next.set('entity', key);
      else next.delete('entity');
      return next;
    }, { replace: true });
  }, [setParams]);
  return [params.get('entity'), setEntity];
}
