import { isLine, type DiagramItem } from '../../diagram';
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
export function withEdits(elements: DiagramItem[], edits: ReadonlyMap<string, NodeEdit>, styles: ElementStyle[]): DiagramItem[] {
  if (edits.size === 0) return elements;
  const gone = new Set<string>();
  const result = elements.map((element) => {
    const edit = isLine(element) ? undefined : edits.get(`${element.service}/${element.name || element.label}`);
    if (!edit) return element;
    if (edit.isGone) gone.add(element.id);
    const next = { ...element };
    if (edit.hidden !== undefined) next.hidden = edit.hidden;
    if (edit.styleName !== undefined) {
      if (edit.styleName === null) delete next.styleName;
      else next.styleName = edit.styleName;
      const { label, labelBody, keywords, stereotypes } = next;
      next.displayLabel = nodeLabel({ label, labelBody, keywords, stereotypes }, styles.find((s) => s.name === edit.styleName));
    }
    return next;
  });
  return result.filter((e) => !gone.has(e.id) && !gone.has(e.source) && !gone.has(e.target));
}
