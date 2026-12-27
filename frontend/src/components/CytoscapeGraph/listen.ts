import type { Core } from 'cytoscape';

/** Listens on the canvas until the returned function is called, so an effect that runs again doesn't answer twice. */
export function listen(cy: Core, listeners: Array<[event: string, selector: string | null, answer: (e: never) => void]>): () => void {
  for (const [event, selector, answer] of listeners) {
    if (selector) cy.on(event, selector, answer as never);
    else cy.on(event, answer as never);
  }
  return () => {
    for (const [event, selector, answer] of listeners) {
      if (selector) cy.removeListener(event, selector, answer as never);
      else cy.removeListener(event, answer as never);
    }
  };
}
