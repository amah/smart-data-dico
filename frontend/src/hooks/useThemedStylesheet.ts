import { useEffect, useState } from 'react';
import type { StylesheetStyle } from 'cytoscape';
import { lookKey, onLookChange } from '../look';

/** Built again when the look changes, because a canvas can't use CSS variables. */
export function useThemedStylesheet(build: () => StylesheetStyle[]): StylesheetStyle[] {
  const [styles, setStyles] = useState(build);
  const [builtFor] = useState(lookKey);
  useEffect(() => {
    // The theme can be applied between the first render and here.
    if (lookKey() !== builtFor) setStyles(build());
    return onLookChange(() => setStyles(build()));
  }, [build, builtFor]);
  return styles;
}
