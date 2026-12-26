import { useRef, useState } from 'react';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function withLater<T extends object>(draft: T, before: T, now: T): T {
  const keys = Object.keys(now) as Array<keyof T>;
  return Object.fromEntries(keys.map((key) => [key, (same(draft[key], before[key]) ? now : draft)[key]])) as T;
}

/**
 * A copy of `saved` to edit. When `saved` changes elsewhere, what was edited
 * here stays and the rest follows; after `ownSave` it starts over.
 */
export function useDraft<T extends object>(saved: T) {
  const [draft, setDraft] = useState(saved);
  const [basis, setBasis] = useState(saved);
  const isOwnSave = useRef(false);
  if (basis !== saved && !same(basis, saved)) {
    setBasis(saved);
    setDraft(isOwnSave.current ? saved : withLater(draft, basis, saved));
    isOwnSave.current = false;
  }
  const ownSave = async (save: () => Promise<void>) => {
    isOwnSave.current = true;
    try {
      await save();
    } catch (e) {
      isOwnSave.current = false;
      throw e;
    }
  };
  return { draft, setDraft, ownSave };
}
