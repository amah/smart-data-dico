/**
 * What happens when an operation is called, as a UML sequence: who takes part,
 * and the messages between them. Worked out from the activities of the
 * operations, so there is nothing more to model.
 */
import type { UmlAction, UmlClassifier, UmlOperation } from '../../types/uml';
import { operationText } from '../../utils/umlElement';
import { argumentsText, valueText } from './activityGraph';
import { guardText } from './behaviorGraph';

export interface Lifeline {
  id: string;
  name: string;
  /** Something the model only names, such as a payment gateway. */
  external?: boolean;
}

export type SequenceItem =
  /** A synchronous call; `body` is what the called one does before it returns. */
  | { type: 'call'; from?: string; to: string; text: string; body: SequenceItem[]; result?: string }
  /** A signal. Without `to` nobody in the model waits for it; without `from` it comes from outside. */
  | { type: 'signal'; from?: string; to?: string; text: string }
  | { type: 'action'; on: string; text: string }
  | { type: 'fragment'; operator: 'opt' | 'alt'; operands: Array<{ guard: string; items: SequenceItem[] }> };

export interface Sequence {
  lifelines: Lifeline[];
  root: Extract<SequenceItem, { type: 'call' }>;
}

/** Calls inside calls are followed this deep, so that one diagram stays readable. */
export const MAX_DEPTH = 4;

const lifelineOf = (c: UmlClassifier): Lifeline => ({ id: c.id ?? `${c.package}/${c.name}`, name: c.name });

function accepts(actions: UmlAction[] = [], signal: string): boolean {
  return actions.some((a) =>
    (a.metaclass === 'AcceptEventAction' && a.signal?.id === signal)
    || (a.metaclass === 'ConditionalNode' && (accepts(a.then, signal) || accepts(a.else, signal))));
}

/** `model` is where called operations and receivers of signals are looked for. */
export function sequenceOf(owner: UmlClassifier, operation: UmlOperation, model: UmlClassifier[]): Sequence {
  const lifelines = new Map<string, Lifeline>();
  const takePart = (l: Lifeline): string => {
    if (!lifelines.has(l.id)) lifelines.set(l.id, l);
    return l.id;
  };
  const operations = new Map(model.flatMap((c) => (c.ownedOperations ?? []).flatMap((o) => (o.id ? [[o.id, { owner: c, operation: o }] as const] : []))));

  const step = (action: UmlAction, self: string, stack: string[]): SequenceItem[] => {
    switch (action.metaclass) {
      case 'AddStructuralFeatureValueAction': return [{ type: 'action', on: self, text: `${action.feature} := ${valueText(action.value)}` }];
      case 'SendSignalAction': {
        const id = action.signal?.id;
        const text = action.signalName ?? action.signal?.name ?? 'signal';
        const receivers = id ? model.filter((c) => c.ownedOperations?.some((o) => accepts(o.method, id))) : [];
        return receivers.length > 0
          ? receivers.map((c) => ({ type: 'signal', from: self, to: takePart(lifelineOf(c)), text }))
          : [{ type: 'signal', from: self, text }];
      }
      case 'AcceptEventAction': return [{ type: 'signal', to: self, text: action.event ?? action.signal?.name ?? 'event' }];
      case 'CallOperationAction': {
        const { id, name, owner: ownerName } = action.operation;
        const called = id ? operations.get(id) : undefined;
        if (!called) return [{ type: 'call', from: self, to: ownerName ? takePart({ id: ownerName, name: ownerName }) : self, text: `${name}()`, body: [] }];
        return [call(called.owner, called.operation, self, stack)];
      }
      case 'CallBehaviorAction': {
        // `payments.refund`: who does it, and what.
        const dot = action.behavior.lastIndexOf('.');
        const name = dot > 0 ? action.behavior.slice(0, dot) : 'external';
        return [{
          type: 'call', from: self, to: takePart({ id: `external:${name}`, name, external: true }),
          text: `${action.behavior.slice(dot + 1)}(${argumentsText(action.arguments)})`, body: [],
        }];
      }
      case 'ConditionalNode': {
        const operands = [{ guard: guardText(action.test), items: steps(action.then, self, stack) }];
        if (action.else?.length) operands.push({ guard: '[else]', items: steps(action.else, self, stack) });
        return [{ type: 'fragment', operator: operands.length > 1 ? 'alt' : 'opt', operands }];
      }
      default: return [{ type: 'action', on: self, text: valueText(action.body) }];
    }
  };
  const steps = (actions: UmlAction[] = [], self: string, stack: string[]) => actions.flatMap((a) => step(a, self, stack));

  const call = (c: UmlClassifier, o: UmlOperation, from: string | undefined, stack: string[]): Sequence['root'] => {
    const to = takePart(lifelineOf(c));
    const key = o.id ?? operationText(o);
    const follow = stack.length < MAX_DEPTH && !stack.includes(key);
    const [text, result] = operationText(o).split(/\): /);
    return { type: 'call', from, to, text: result ? `${text})` : text, result, body: follow ? steps(o.method, to, [...stack, key]) : [] };
  };

  const root = call(owner, operation, undefined, []);
  return { lifelines: [...lifelines.values()], root };
}
