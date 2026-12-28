import { useState } from 'react';
import { apiErrorDetail } from '../../utils/apiErrorDetail';
import { sameValue as same } from '../../utils/sameValue';

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** What was edited in `draft` stays, down to a single value, and the rest is as it is `now`. */
export function withLater<T>(draft: T, before: T, now: T): T {
  if (same(draft, before)) return now;
  if (!isRecord(draft) || !isRecord(before) || !isRecord(now)) return draft;
  const keys = [...new Set([...Object.keys(now), ...Object.keys(draft)])];
  return Object.fromEntries(keys.map((key) => [key, withLater(draft[key], before[key], now[key])]).filter(([, v]) => v !== undefined)) as T;
}

/**
 * A copy of `saved` to edit. When `saved` changes, what was edited here stays
 * and the rest follows. After `ownSave`, that is what was edited since.
 */
export function useDraft<T extends object>(saved: T) {
  const [draft, setDraft] = useState(saved);
  const [basis, setBasis] = useState(saved);
  /** What the last save sent, until `saved` has it. State, not a ref: it is read while rendering. */
  const [sent, setSent] = useState<T>();
  if (basis !== saved && !same(basis, saved)) {
    setBasis(saved);
    setDraft(withLater(draft, sent ?? basis, saved));
    setSent(undefined);
  }
  const ownSave = async (save: () => Promise<void>) => {
    setSent(draft);
    try {
      await save();
    } catch (e) {
      setSent(undefined);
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
