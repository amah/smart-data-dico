import { addFavorite, removeFavorite, useBookmarks } from '../hooks/useBookmarks';
import { useOffers } from '../model/hooks';
import type { BookmarkTarget } from '../types/bookmarks';
import { isAbout, nameOf } from '../utils/bookmarks';
import Icon from './ui/Icon';

/** A star that adds an element or page to the user's favorites, or takes it away. */
export default function FavoriteButton({ target }: { target: BookmarkTarget }) {
  const { bookmarks } = useBookmarks();
  if (!useOffers('bookmarks.add')) return null;
  const favorite = bookmarks?.favorites.find((b) => isAbout(b, target));
  const label = favorite ? `Remove ${nameOf(target)} from favorites` : `Add ${nameOf(target)} to favorites`;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={!bookmarks}
      onClick={() => void (favorite ? removeFavorite(favorite.key) : addFavorite(target))}
      className="inline-grid place-items-center shrink-0 w-7 h-7 max-sm:w-11 max-sm:h-11 hover:bg-[var(--bg-hover)]"
      style={{ borderRadius: 'var(--radius-sm)', color: favorite ? 'var(--accent)' : 'var(--text-muted)' }}
    >
      <Icon name="star" size={15} style={favorite ? { fill: 'currentColor' } : undefined} />
    </button>
  );
}
