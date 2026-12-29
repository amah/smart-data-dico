/**
 * For `src/host.css`: the app's styles, for its own part of another
 * application's page. Every rule applies only within `.sdd-look` (see
 * `src/look.tsx`), which stands in for the page: `:root`, `html` and `body`.
 */
const APP = '.sdd-look';

/** At the start of a selector: the page itself, with its attributes. */
const PAGE = /^(?::root|html|body)(?![\w-])/;
const LOOK_ATTRIBUTES = /^(?:\[data-(?:theme|variant|density)[^\]]*\])+/;

/** @param {string} selector */
export function selectorsWithinApp(selector) {
  if (selector.startsWith(APP)) return [selector];
  if (PAGE.test(selector)) return [selector.replace(PAGE, APP)];
  // On the app's own element, or on one inside it with a look of its own.
  if (LOOK_ATTRIBUTES.test(selector)) return [`${APP}${selector}`, `${APP} ${selector}`];
  return [`${APP} ${selector}`];
}

/** @type {import('postcss').Plugin} */
export const withinApp = {
  postcssPlugin: 'within-app',
  OnceExit(root, { result }) {
    if (!/[\\/]host\.css(?:\?|$)/.test(result.opts.from ?? '')) return;
    root.walkRules((rule) => {
      const parent = rule.parent;
      if (parent?.type === 'atrule' && /keyframes$/i.test(parent.name)) return;
      rule.selectors = [...new Set(rule.selectors.flatMap(selectorsWithinApp))];
    });
  },
};
