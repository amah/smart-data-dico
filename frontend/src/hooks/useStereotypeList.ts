import { useAnswer } from '../model/hooks';
import type { StereotypeList } from '../types/uml';

/** Every stereotype that can be applied. Read again when `version` changes; the last one stays when that fails. */
export function useStereotypeList(version?: unknown): { list?: StereotypeList; failed: boolean } {
  const { answer, refusal } = useAnswer('stereotypes.applicable', [], version);
  return { list: answer, failed: !!refusal };
}
