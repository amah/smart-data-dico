/** Where an element of a package is shown among the tables, and what its kind is called. */
import type { SystemMetaclass } from '../types/system';
import { urlIn } from './areas';
import { KIND_LABEL, VIEW_OF } from './system';

const isSystem = (metaclass: string): metaclass is SystemMetaclass => metaclass in VIEW_OF;

export function elementPage(e: { uuid: string; name: string; metaclass: string }, packagePath = ''): string {
  if (isSystem(e.metaclass)) return urlIn('tables', { package: packagePath, view: VIEW_OF[e.metaclass], of: e.uuid });
  // Links and signals have no page of their own.
  if (['Association', 'CommunicationPath', 'Signal', 'Package', 'View'].includes(e.metaclass)) return `/packages/${packagePath}`;
  return `/packages/${packagePath}/entities/${encodeURIComponent(e.name)}`;
}

const LABELS: Record<string, string> = { ...KIND_LABEL, DataType: 'Data type', CommunicationPath: 'Connection', View: 'Case' };
export const kindLabel = (metaclass: string): string => LABELS[metaclass] ?? metaclass;
