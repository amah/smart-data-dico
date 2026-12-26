/**
 * Ids for elements written without one. The rest of the app needs an id on
 * everything, but asking for one in hand-written YAML would be a burden, so a
 * missing id is worked out from the element's name: the same name always gives
 * the same id.
 */
import { createHash } from 'crypto';
import { joinName, packageScope } from './names.js';
import { isClassifier, isSystemElement, type UmlClassifier, type UmlConstraint, type UmlModel } from './types.js';

interface Identified { id?: string }

/** Worked out before: each save asks for the same ones several times. */
const made = new Map<string, string>();
const MOST = 200_000;

/** A valid UUID (version 5) made from `key`. */
export function idFrom(key: string): string {
  const known = made.get(key);
  if (known) return known;
  const hex = createHash('sha1').update(`dico ${key}`).digest('hex').split('');
  hex[12] = '5';
  hex[16] = ((parseInt(hex[16], 16) & 3) | 8).toString(16);
  const s = hex.join('');
  const id = `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
  if (made.size >= MOST) made.clear();
  made.set(key, id);
  return id;
}

/** Calls `visit` for each element the app refers to by id, always in the same order. */
export function visitIdentified(model: UmlModel, visit: (element: Identified, key: string) => void): void {
  const rules = (list: UmlConstraint[] | undefined, at: string) => list?.forEach((r) => visit(r, `${at} rule ${r.name ?? ''}`));
  const classifier = (c: UmlClassifier, scope: string, nested = false) => {
    const at = joinName(scope, c.name);
    if (!nested || c.metaclass === 'Signal') visit(c, at);
    c.ownedAttributes?.forEach((a) => visit(a, `${at} attribute ${a.name}`));
    c.ownedOperations?.forEach((o) => visit(o, `${at} operation ${o.name}`));
    c.ownedBehaviors?.forEach((m) => {
      visit(m, `${at} behavior ${m.name}`);
      const starts = new Set(m.subvertices?.filter((v) => v.metaclass === 'Pseudostate').map((v) => v.name));
      m.transitions?.filter((t) => !starts.has(t.source)).forEach((t) => visit(t, `${at} behavior ${m.name} ${t.source} ${t.target} ${t.trigger ?? ''}`));
    });
    rules(c.ownedRules?.filter((r) => r.appliedStereotypes?.['governance::BusinessRule']), at);
    c.ownedComments?.forEach((x) => visit(x, `${at} comment ${x.body}`));
    c.nestedClassifiers?.forEach((n) => classifier(n, at, true));
  };
  rules(model.ownedRules, '');
  for (const p of model.packages) {
    const scope = packageScope(p.path);
    rules(p.ownedRules, scope);
    for (const e of p.packagedElements) {
      if (isClassifier(e)) classifier(e, scope);
      else if ('memberEnds' in e) visit(e, `${scope} ${e.metaclass === 'Association' ? 'association' : 'path'} ${e.name ?? ''} ${e.memberEnds.map((x) => `${x.type} ${x.name ?? ''}`).join(' ')}`);
      else if (isSystemElement(e)) visit(e, `${scope} ${e.metaclass} ${e.name}`);
      else {
        visit(e, `${scope} view ${e.name}`);
        rules(e.ownedRules, `${scope} view ${e.name}`);
      }
    }
  }
}

/** Puts the id in front, where the converter writes it too. */
function setId(element: Identified & { metaclass?: string }, id: string): void {
  const { metaclass, ...rest } = element;
  Object.keys(element).forEach((k) => delete (element as Record<string, unknown>)[k]);
  Object.assign(element, metaclass === undefined ? {} : { metaclass }, { id }, rest);
}

/** Gives `use` the id each element without one gets. */
function missingIds(model: UmlModel, use: (element: Identified, id: string) => void): Set<string> {
  const added = new Set<string>();
  // One that was written down stays with its element, also when another now has the name it was made from.
  const written = new Set<string>();
  visitIdentified(model, ({ id }) => { if (id) written.add(id); });
  visitIdentified(model, (element, key) => {
    if (element.id) return;
    let id = idFrom(key);
    for (let i = 2; added.has(id) || written.has(id); i++) id = idFrom(`${key} ${i}`);
    added.add(id);
    use(element, id);
  });
  return added;
}

/** A copy of the model with an id everywhere, and the ids that were added. */
export function withIds(model: UmlModel): { model: UmlModel; added: Set<string> } {
  const copy = structuredClone(model);
  return { model: copy, added: missingIds(copy, setId) };
}

/**
 * Takes the ids in `added` out again, so files aren't filled with them. Kept
 * for elements in `changed`, and wherever the name no longer gives the same id.
 */
export function withoutIds(model: UmlModel, added: Set<string>, changed: Set<string>): UmlModel {
  const copy = structuredClone(model);
  const removed: Array<{ element: Identified; id: string }> = [];
  visitIdentified(copy, (element) => {
    if (!element.id || !added.has(element.id) || changed.has(element.id)) return;
    removed.push({ element, id: element.id });
    delete element.id;
  });
  const same = new Map<Identified, string>();
  missingIds(copy, (element, id) => same.set(element, id));
  for (const { element, id } of removed) {
    if (same.get(element) === id) continue;
    setId(element, id);
  }
  return copy;
}
