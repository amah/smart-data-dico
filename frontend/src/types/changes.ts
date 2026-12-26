/** What changed between two versions of the model, as `/api/uml/changes` gives it. Only branches with a change are there. */
export type ChangeStatus = 'added' | 'removed' | 'changed' | 'moved' | 'unchanged';

export interface PropertyChange {
  name: string;
  /** Absent when there was, or is, no value. */
  before?: string;
  after?: string;
  /** For a value given by a stereotype. */
  stereotype?: string;
  /** Why it can break what uses the model. */
  breaking?: string;
}

export interface ChangeNode {
  key: string;
  id?: string;
  metaclass: string;
  name: string;
  oldName?: string;
  /** `unchanged` when only something inside it changed. */
  status: ChangeStatus;
  breaking?: string;
  properties: PropertyChange[];
  children: ChangeNode[];
  /** For an association: the classifiers it links. */
  ends?: Array<{ id?: string; name: string; package?: string }>;
}

export interface ModelChanges {
  changes: ChangeNode[];
  count: number;
}
