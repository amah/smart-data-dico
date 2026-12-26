/** Keeps the name of a package in the tab at the top left of its box, as UML draws it. */
import type { Core } from 'cytoscape';

export const TAB_FONT_SIZE = 14;
export const TAB_PADDING = 6;

function textWidth(text: string): number {
  // About right for the bold font used; the tab's own box is measured by Cytoscape.
  return text.length * TAB_FONT_SIZE * 0.56;
}

/** The name is centred on the box: this is how far left it has to go. Moves with the entities inside. */
export function keepPackageTabs(cy: Core): void {
  let frame = 0;
  const place = () => {
    frame = 0;
    if (cy.destroyed()) return;
    cy.batch(() => cy.nodes(':parent').forEach((node) => {
      const x = Math.round(-node.outerWidth() / 2 + textWidth(String(node.data('label') ?? '')) / 2 + TAB_PADDING);
      if (node.data('tabX') !== x) node.data('tabX', x);
    }));
  };
  const schedule = () => { frame ||= requestAnimationFrame(place); };
  cy.on('add remove layoutstop', schedule);
  cy.on('position', 'node', schedule);
  schedule();
}
