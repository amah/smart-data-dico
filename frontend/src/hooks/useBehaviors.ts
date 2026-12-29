import { useAnswer } from '../model/hooks';
import type { BehaviorList } from '../types/behaviors';

/** Every state machine, activity and event of the project. */
export function useBehaviors(): { list?: BehaviorList; error?: string; load: () => Promise<void> } {
  const { answer, refusal, isReading, refresh } = useAnswer('behaviors.all', []);
  return { list: answer, error: isReading ? undefined : refusal?.reason, load: refresh };
}
