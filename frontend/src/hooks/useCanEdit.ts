import type { ReactNode } from 'react';
import { useAnswer, useOffers } from '../model/hooks';
import type { ChangeName } from '../model/operations';

/**
 * Whether this can be changed here, by this person. Whoever saves decides; this only keeps the page from offering
 * what would be refused.
 */
export function useMay(change: ChangeName): boolean {
  const isOffered = useOffers(change);
  const isKnown = useOffers('session.canEdit');
  const { answer = true } = useAnswer('session.canEdit', isKnown ? [] : undefined);
  return isOffered && answer;
}

/** False for a viewer, and where nothing can be saved. */
export const useCanEdit = (): boolean => useMay('classes.save');

/** Shows what is in it, such as a button, only when the change can be made: `<Only may="rules.add">…</Only>`. */
export function Only({ may, children }: { may: ChangeName; children: ReactNode }): ReactNode {
  return useMay(may) ? children : null;
}
