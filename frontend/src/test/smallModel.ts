/**
 * A model that lives in memory: two classes with an association, a state machine, an operation, a rule, a case, a
 * use case, a component and a node. `smallModel.json` has the answers our server gives about it, by question.
 */
import { keyOf } from '../model/access';
import { RefusedError, sourceFrom, type ModelSource, type OperationTable, type ReadName } from '../model/operations';
import answers from './smallModel.json';

const known = answers as Record<string, unknown>;

export function smallModel(others: OperationTable = {}): ModelSource {
  const names = new Set(Object.keys(known).map((key) => JSON.parse(key)[0] as ReadName));
  const reads = Object.fromEntries([...names].map((name) => [name, (...args: unknown[]) => {
    const key = keyOf(name, args);
    if (!(key in known)) throw new RefusedError({ kind: 'missing', reason: `Nothing is known about ${key}` });
    return structuredClone(known[key]);
  }]));
  return sourceFrom({ ...reads, ...others } as OperationTable);
}
