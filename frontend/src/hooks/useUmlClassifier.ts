import { useEffect, useState } from 'react';
import { umlApi } from '../services/api';
import type { ClassifierDetail } from '../types/uml';

/**
 * An entity as the UML model has it, with what refers to it. Read again when
 * `version` changes. Undefined until it is there; the page works without it.
 */
export function useUmlClassifier(packagePath: string | undefined, name: string | undefined, version: unknown): ClassifierDetail | undefined {
  const [detail, setDetail] = useState<ClassifierDetail>();
  useEffect(() => {
    if (!packagePath || !name) return;
    let cancelled = false;
    umlApi.getClassifier(packagePath, name)
      .then((d) => { if (!cancelled) setDetail(d); })
      .catch((err) => {
        console.error(`Failed to read the UML model of ${name}:`, err);
        if (!cancelled) setDetail(undefined);
      });
    return () => { cancelled = true; };
  }, [packagePath, name, version]);
  return detail;
}
