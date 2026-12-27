import { useEffect, useState } from 'react';
import type { StylesheetStyle } from 'cytoscape';

const themeName = () => document.documentElement.getAttribute('data-theme');

/** Built again when the theme changes, because a canvas can't use CSS variables. */
export function useThemedStylesheet(build: () => StylesheetStyle[]): StylesheetStyle[] {
  const [styles, setStyles] = useState(build);
  const [builtFor] = useState(themeName);
  useEffect(() => {
    // The theme can be applied between the first render and here.
    if (themeName() !== builtFor) setStyles(build());
    const observer = new MutationObserver(() => setStyles(build()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, [build, builtFor]);
  return styles;
}
