import { useAnswer } from '../model/hooks';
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
  const { answer, refusal, refresh } = useAnswer('classes.definition', packagePath && name ? [packagePath, name] : undefined, version);
  return { detail: answer, failed: !!refusal, refresh };
}
