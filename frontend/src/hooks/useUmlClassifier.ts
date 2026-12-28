import { useCallback, useEffect, useRef, useState } from 'react';
import { umlApi } from '../services/api';
import type { ClassifierDetail } from '../types/uml';

export interface UmlClassifierState {
  /** Undefined until it is there; the last one stays when reading it again fails. */
  detail?: ClassifierDetail;
  /** The last reading failed. */
  failed: boolean;
  /** Reads it again, and is done once `detail` is the new one. */
  refresh: () => Promise<void>;
}

/** An entity as the UML model has it, with what refers to it. Read again when `version` changes. */
export function useUmlClassifier(packagePath: string | undefined, name: string | undefined, version: unknown): UmlClassifierState {
  const [state, setState] = useState<{ detail?: ClassifierDetail; failed: boolean }>({ failed: false });
  /** Only the answer to the last question counts. */
  const last = useRef(0);
  const refresh = useCallback(async () => {
    if (!packagePath || !name) return;
    const asked = ++last.current;
    try {
      const detail = await umlApi.getClassifier(packagePath, name);
      if (asked === last.current) setState({ detail, failed: false });
    } catch (err) {
      console.error(`Failed to read the UML model of ${name}:`, err);
      if (asked === last.current) setState(({ detail }) => ({ detail: detail?.classifier.name === name ? detail : undefined, failed: true }));
    }
  }, [packagePath, name]);
  useEffect(() => {
    void refresh();
    return () => { last.current++; };
  }, [refresh, version]);
  return { ...state, refresh };
}
