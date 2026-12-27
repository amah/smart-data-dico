/**
 * Every state machine, activity and event of the model, with the class each
 * belongs to and which ones use each other, without their contents: enough to
 * list them, and to go from one to another.
 */
import type { LinkedAction, LinkedClassifier, LinkedOperation, TypeRef } from '../uml/reader.js';
import { packageScope } from '../uml/names.js';
import type { UmlVertex } from '../uml/types.js';
import { isClassifierHidden } from './diagramModelService.js';
import { listHideRules } from './dicoConfigService.js';
import { readUmlModel } from './umlModelService.js';
import { compileHideRules } from './visibilityService.js';

interface Listed {
  id: string;
  name: string;
  description?: string;
  package: string;
  /** Class it belongs to. An event can be directly in a package. */
  owner?: string;
}

export interface StateMachineSummary extends Listed {
  owner: string;
  states: number;
  transitions: number;
  /** Ids of the operations its transitions call. */
  calls: string[];
}

/** An operation with steps. */
export interface ActivitySummary extends Listed {
  owner: string;
  isQuery: boolean;
  steps: number;
  calls: string[];
  /** Ids of the events it sends, and of those it waits for. */
  sends: string[];
  receives: string[];
}

export interface EventSummary extends Listed {
  attributes: string[];
}

export interface BehaviorList {
  stateMachines: StateMachineSummary[];
  activities: ActivitySummary[];
  events: EventSummary[];
}

/** Without the classes that are hidden. */
export async function listBehaviors(): Promise<BehaviorList> {
  const reader = await readUmlModel();
  const rules = compileHideRules(await listHideRules());
  const list: BehaviorList = { stateMachines: [], activities: [], events: [] };

  const addEvent = ({ id, name, description, package: path, ownedAttributes }: LinkedClassifier, owner?: string) =>
    list.events.push({ id: id ?? `${path}/${name}`, name, description, package: path, owner, attributes: (ownedAttributes ?? []).map((a) => a.name ?? '') });

  for (const located of reader.classifiers) {
    if (isClassifierHidden(located, rules)) continue;
    const c = reader.classifier(located);
    const at = { package: c.package, owner: c.name };
    // The same ids as the diagrams use for elements without one.
    const idOf = (e: { id?: string; name?: string }) => e.id ?? `${c.name}.${e.name}`;
    for (const m of c.ownedBehaviors ?? []) {
      list.stateMachines.push({
        id: idOf(m), name: m.name ?? '', description: m.description, ...at,
        states: statesIn(m.subvertices), transitions: m.transitions?.length ?? 0,
        calls: ids((m.transitions ?? []).flatMap((t) => t.effect ?? [])),
      });
    }
    for (const o of c.ownedOperations ?? []) if (o.method?.length) list.activities.push({ id: idOf(o), name: o.name ?? '', description: o.description, ...at, ...summaryOf(o) });
    for (const n of c.nestedClassifiers ?? []) if (n.metaclass === 'Signal') addEvent(n, c.name);
  }
  for (const p of reader.model.packages) {
    for (const e of p.packagedElements) {
      if (e.metaclass === 'Signal') addEvent(reader.classifier({ element: e, package: p.path, scope: packageScope(p.path) }));
    }
  }
  return list;
}

function summaryOf(o: LinkedOperation): Pick<ActivitySummary, 'isQuery' | 'steps' | 'calls' | 'sends' | 'receives'> {
  const actions = actionsIn(o.method);
  const signals = (metaclass: 'SendSignalAction' | 'AcceptEventAction') =>
    ids(actions.flatMap((a) => (a.metaclass === metaclass && 'signal' in a && a.signal ? [a.signal] : [])));
  return {
    isQuery: !!o.isQuery,
    steps: actions.length,
    calls: ids(actions.flatMap((a) => (a.metaclass === 'CallOperationAction' ? [a.operation] : []))),
    sends: signals('SendSignalAction'),
    receives: signals('AcceptEventAction'),
  };
}

const ids = (refs: TypeRef[]): string[] => [...new Set(refs.flatMap((r) => r.id ?? []))];

const statesIn = (vertices: UmlVertex[] = []): number =>
  vertices.reduce((n, v) => n + (v.metaclass === 'Pseudostate' ? 0 : 1) + statesIn(v.subvertices), 0);

/** Also those in the branches of a condition. */
export const actionsIn = (actions: LinkedAction[] = []): LinkedAction[] =>
  actions.flatMap((a) => (a.metaclass === 'ConditionalNode' ? [a, ...actionsIn(a.then), ...actionsIn(a.else)] : [a]));
