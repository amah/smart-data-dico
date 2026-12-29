/**
 * ELK, the layout of behaviour and system diagrams. It has another licence (EPL-2.0) than the rest, so an application
 * that shows our pages can leave it out: whoever starts the pages offers it, and without it Dagre does the work.
 */
type Load = () => Promise<{ default: unknown }>;

let load: Load | undefined;

/** It is loaded with the first diagram that is arranged with it. */
export function offerElk(from: Load | undefined): void { load = from; }

export const elkOffer = (): Load | undefined => load;
