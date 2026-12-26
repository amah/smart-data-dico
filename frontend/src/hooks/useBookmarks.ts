import { useSyncExternalStore } from 'react';
import { bookmarksApi } from '../services/api';
import type { Bookmarks, BookmarkTarget } from '../types/bookmarks';
import { errorText } from '../utils/errorText';

/** The user's favorites and recent items, shared by the menu, the stars and the home page. */
interface State { bookmarks?: Bookmarks; error?: string }

let state: State = {};
let latest = 0;
const listeners = new Set<() => void>();
const set = (next: State) => { state = next; listeners.forEach((l) => l()); };

/** An answer that comes after a later request has been made is out of date. */
async function follow(request: Promise<Bookmarks>, problem?: string): Promise<void> {
  const mine = ++latest;
  try {
    const bookmarks = await request;
    if (mine === latest) set({ bookmarks });
  } catch (e) {
    // Only what the user asked for is worth an error message.
    if (problem) set({ ...state, error: errorText(e, problem) });
  }
}

export const loadBookmarks = () => follow(bookmarksApi.get(), 'Your favorites could not be read.');
export const recordVisit = (target: BookmarkTarget) => follow(bookmarksApi.visit(target));
export const addFavorite = (target: BookmarkTarget) => follow(bookmarksApi.add(target), 'The favorite could not be added.');
export const removeFavorite = (key: string) => follow(bookmarksApi.remove(key), 'The favorite could not be removed.');

export function useBookmarks(): State {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, () => state);
}
