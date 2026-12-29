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

/** Only the width: other queries, such as for printing, are about the page. */
const WIDTH_QUERY = /^(not all and )?((?:\((?:min|max)-width:[^()]+\)(?:\s+and\s+)?)+)$/;

/**
 * @param {RegExp} files Those that are for a host.
 * @returns {import('postcss').Plugin}
 */
export const stylesWithinApp = (files) => ({
  postcssPlugin: 'within-app',
  OnceExit(root, { result }) {
    if (!files.test(result.opts.from ?? '')) return;
    // The room the host gave the app decides how it is laid out, not the window.
    root.walkAtRules('media', (rule) => {
      const [isWidth, not, widths] = WIDTH_QUERY.exec(rule.params) ?? [];
      if (!isWidth) return;
      rule.name = 'container';
      rule.params = `sdd-look ${not ? `not (${widths})` : widths}`;
    });
    root.walkRules((rule) => {
      const parent = rule.parent;
      if (parent?.type === 'atrule' && /keyframes$/i.test(parent.name)) return;
      rule.selectors = [...new Set(rule.selectors.flatMap(selectorsWithinApp))];
    });
  },
});

export const withinApp = stylesWithinApp(/[\\/]host\.css(?:\?|$)/);
