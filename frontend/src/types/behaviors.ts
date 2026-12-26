/** The behaviours of a model as `GET /api/uml/behaviors` lists them (`backend/src/services/behaviorListService.ts`). */
interface Listed {
  id: string;
  name: string;
  description?: string;
  package: string;
}

export interface StateMachineSummary extends Listed {
  owner: string;
  states: number;
  transitions: number;
  /** Ids of the operations it calls. */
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
  /** Class it belongs to. None when it is directly in a package. */
  owner?: string;
  attributes: string[];
}

export interface BehaviorList {
  stateMachines: StateMachineSummary[];
  activities: ActivitySummary[];
  events: EventSummary[];
}
