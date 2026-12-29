import { useState } from 'react';
import { useDraft, useSaving } from '../components/definition/useDraft';
import { sameValue } from '../utils/sameValue';

/**
 * The fields of a side panel, which stays open after a save. `stored` are their values as they are now: a field the person
 * didn't touch follows them, so that a save doesn't put back what someone else changed. Give the panel a `key` for each element.
 */
export function usePanelForm<T extends object>(stored: T, onSave: (fields: T) => Promise<void> | void) {
  const { draft, setDraft, ownSave } = useDraft(stored);
  const { saving, error, setError, run } = useSaving();
  const [wasSaved, setWasSaved] = useState(false);
  const isDirty = !sameValue(draft, stored);
  return {
    fields: draft,
    set: (change: Partial<T>) => { setDraft((before) => ({ ...before, ...change })); setError(null); setWasSaved(false); },
    isDirty,
    saving,
    /** Why it couldn't be saved. */
    problem: error,
    isSaved: wasSaved && !isDirty,
    save: async () => {
      if (!isDirty) return;
      await run(async () => {
        await ownSave(async () => { await onSave(draft); });
        setWasSaved(true);
      });
    },
  };
}
