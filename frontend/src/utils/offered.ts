import { model } from '../model/access';
import type { Feature, OperationName } from '../model/operations';

const BEHAVIORS = ['behaviors.all'] as const;
const SYSTEM = ['system.all'] as const;

/** What the pages need, by the start of their address. One of the names is enough. The first line that fits counts. */
const NEEDS: ReadonlyArray<readonly [start: string, oneOf: ReadonlyArray<OperationName | Feature>]> = [
  ['/login', ['signIn']],
  ['/profile', ['signIn']],
  ['/create', ['projects']],
  ['/design-system', ['projects']],
  ['/diff/physical', ['database']],
  ['/diff', ['versions']],
  ['/version', ['versions']],
  ['/reverse-engineer', ['reverseEngineering']],
  ['/import-export', ['database', 'packages.importJsonSchema', 'packages.importSql', 'packages.asJsonSchema', 'packages.asMarkdown']],
  ['/quality', ['quality.report']],
  ['/integrity', ['integrity.report']],
  ['/rules', ['rules.all']],
  ['/documentation', ['documents.all']],
  ['/search', ['search.results']],
  ['/stereotypes', ['stereotypes.all']],
  ['/metamodel', ['profiles.all']],
  ['/types', ['settings.types']],
  ['/element-styles', ['settings.elementStyles']],
  ['/cases/create', ['cases.add']],
  ['/cases', ['cases.all']],
  ['/diagram?view=use-case', SYSTEM],
  ['/diagram?view=component', SYSTEM],
  ['/diagram?view=deployment', SYSTEM],
  ['/diagram?view=', BEHAVIORS],
  ['/diagram', ['diagrams.content']],
  ['/flat/use-cases', SYSTEM],
  ['/flat/components', SYSTEM],
  ['/flat/deployment', SYSTEM],
  ['/flat/state-machines', BEHAVIORS],
  ['/flat/activities', BEHAVIORS],
  ['/flat/events', BEHAVIORS],
];

/** Whether the page at this address can show something here. Hide what leads to one that can't. */
export function isOffered(address: string): boolean {
  const [path, query] = address.split('?');
  const view = new URLSearchParams(query).get('view');
  const need = NEEDS.find(([start]) => {
    const [startPath, startQuery] = start.split('?view=');
    if (path !== startPath && !path.startsWith(`${startPath}/`)) return false;
    return startQuery === undefined || (view !== null && view !== 'classes' && view.startsWith(startQuery));
  });
  return !need || need[1].some((name) => model().offers(name));
}
