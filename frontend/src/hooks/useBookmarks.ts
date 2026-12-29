import { useSyncExternalStore } from 'react';
import { model, type ChangeResult } from '../model/access';
import type { Bookmarks, BookmarkTarget } from '../types/bookmarks';

/** The user's favorites and recent items, shared by the menu, the stars and the home page. */
interface State { bookmarks?: Bookmarks; error?: string }

let state: State = {};
let latest = 0;
const listeners = new Set<() => void>();
const set = (next: State) => { state = next; listeners.forEach((l) => l()); };

/** An answer that comes after a later request has been made is out of date. */
async function follow(request: Promise<ChangeResult<Bookmarks>>, shows = true): Promise<void> {
  const mine = ++latest;
  const result = await request;
  if (!result.saved) {
    // Only what the user asked for is worth an error message.
    if (shows) set({ ...state, error: result.refusal.reason });
  } else if (mine === latest) set({ bookmarks: result.answer });
}

export const loadBookmarks = () => follow(model().read('bookmarks.all', []).then(
  (answer) => ({ saved: true, answer }),
  (error) => ({ saved: false, refusal: error.refusal }),
));
export const recordVisit = (target: BookmarkTarget) => follow(model().change('bookmarks.visit', [target]), false);
export const addFavorite = (target: BookmarkTarget) => follow(model().change('bookmarks.add', [target]));
export const removeFavorite = (key: string) => follow(model().change('bookmarks.remove', [key]));

export function useBookmarks(): State {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, () => state);
}
