import { useAnswer } from '../model/hooks';
import type { SystemModel } from '../types/system';

/** Actors, use cases, components, artifacts and nodes. While they are read again, the ones known stay. */
export function useSystemModel(): { model?: SystemModel; error?: string; load: () => Promise<void> } {
  const { answer, refusal, isReading, refresh } = useAnswer('system.all', []);
  return { model: answer, error: isReading ? undefined : refusal?.reason, load: refresh };
}
