import { useRef, useState } from 'react';
import { apiErrorDetail } from '../../utils/apiErrorDetail';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** What was edited in `draft` stays, down to a single value, and the rest is as it is `now`. */
export function withLater<T>(draft: T, before: T, now: T): T {
  if (same(draft, before)) return now;
  if (!isRecord(draft) || !isRecord(before) || !isRecord(now)) return draft;
  const keys = [...new Set([...Object.keys(now), ...Object.keys(draft)])];
  return Object.fromEntries(keys.map((key) => [key, withLater(draft[key], before[key], now[key])]).filter(([, v]) => v !== undefined)) as T;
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

/** Runs a save, and says why it failed. */
export function useSaving() {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (save: () => Promise<void>) => {
    setSaving(true);
    setError(null);
    try {
      await save();
    } catch (err) {
      setError(apiErrorDetail(err) ?? 'The server could not be reached. Check that it is running, then try again.');
    } finally {
      setSaving(false);
    }
  };
  return { saving, error, setError, run };
}
