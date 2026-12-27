import type { ElementDefinition } from 'cytoscape';
import type { ElementStyle } from '../../utils/elementStyle';
import { nodeLabel } from './umlLabel';

/** What was done to an entity on the diagram after its data was fetched. */
export interface NodeEdit {
  /** `null`: the style was cleared. */
  styleName?: string | null;
  hidden?: boolean;
  /** Moved to another package. */
  isGone?: boolean;
}

/** The elements with the edits made on the live diagram. `edits` go by `package/name`. */
export function withEdits(elements: ElementDefinition[], edits: ReadonlyMap<string, NodeEdit>, styles: ElementStyle[]): ElementDefinition[] {
  if (edits.size === 0) return elements;
  const gone = new Set<string>();
  const result = elements.map((element) => {
    const { data } = element;
    const edit = data.source ? undefined : edits.get(`${data.service}/${data.name || data.label}`);
    if (!edit) return element;
    if (edit.isGone) gone.add(data.id!);
    const next = { ...element, data: { ...data } };
    if (edit.hidden !== undefined) {
      next.data.hidden = edit.hidden;
      next.style = { ...(element.style as object), opacity: edit.hidden ? 0.35 : 1 };
    }
    if (edit.styleName !== undefined) {
      if (edit.styleName === null) delete next.data.styleName;
      else next.data.styleName = edit.styleName;
      const { label, labelBody, keywords, stereotypes } = next.data;
      next.data.displayLabel = nodeLabel({ label, labelBody, keywords, stereotypes }, styles.find((s) => s.name === edit.styleName));
    }
    return next;
  });
  return result.filter(({ data }) => !gone.has(data.id!) && !gone.has(data.source!) && !gone.has(data.target!));
}
