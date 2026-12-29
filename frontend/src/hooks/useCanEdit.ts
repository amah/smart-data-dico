import { useAnswer, useOffers } from '../model/hooks';

/** False for a viewer. Whoever saves decides; this only keeps the page from offering what would be refused. */
export function useCanEdit(): boolean {
  const canSave = useOffers('classes.save');
  const isKnown = useOffers('session.canEdit');
  const { answer = true } = useAnswer('session.canEdit', isKnown ? [] : undefined);
  return canSave && answer;
}
