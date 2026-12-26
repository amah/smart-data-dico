/** Favorites and recent items (`backend/src/services/bookmarkService.ts`). */
export interface Bookmark {
  key: string;
  kind: 'package' | 'class' | 'state-machine' | 'activity' | 'page';
  name: string;
  package?: string;
  /** Class a behaviour belongs to. */
  owner?: string;
  id?: string;
  /** Address of a table or diagram page. */
  address?: string;
  /** It isn't in the model now. */
  missing?: boolean;
}

export type BookmarkTarget =
  | { kind: 'package'; package: string }
  | { kind: 'class'; package: string; name: string }
  | { kind: 'state-machine' | 'activity'; id: string; name: string }
  | { kind: 'page'; address: string; name: string };

export interface Bookmarks {
  favorites: Bookmark[];
  recent: Bookmark[];
}
