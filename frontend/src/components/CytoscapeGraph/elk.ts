/**
 * ELK, the layout of behaviour and system diagrams. It has another licence (EPL-2.0) than the rest, so an application
 * that shows our pages can leave it out: whoever starts the pages offers it, and without it Dagre does the work.
 */
import type { Ext } from 'cytoscape';

let load: (() => Promise<{ default: unknown }>) | undefined;
let extension: Ext | undefined;

/** Loaded with the first page that has a diagram. */
export function offerElk(from: typeof load): void {
  load = from;
  if (!from) extension = undefined;
}

/** Done when a diagram can be drawn, also when ELK could not be loaded. */
export async function elkReady(): Promise<void> {
  if (extension || !load) return;
  try {
    extension = (await load()).default as Ext;
  } catch (error) {
    console.error('ELK could not be loaded, so diagrams have another layout.', error);
  }
}

export const elk = (): Ext | undefined => extension;
