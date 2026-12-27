/** What is around the classes, as `GET /api/uml/system` gives it (`backend/src/services/systemModelService.ts`). */
import type { TypeRef } from './uml';

export type SystemMetaclass = 'Actor' | 'UseCase' | 'Component' | 'Artifact' | 'Node' | 'Device' | 'ExecutionEnvironment';
export type SystemListKey = 'generalizations' | 'subjects' | 'includes' | 'provided' | 'required' | 'realizations' | 'manifestations' | 'deployments';

export interface SystemElement extends Partial<Record<SystemListKey, TypeRef[]>> {
  id: string;
  metaclass: SystemMetaclass;
  name: string;
  description?: string;
  package: string;
  stereotypes?: string[];
  isAbstract?: boolean;
  extensionPoints?: string[];
  extends?: Array<{ extendedCase: TypeRef; extensionPoint?: string; condition?: string }>;
}

/** Of an actor with a use case, or between two nodes. */
export interface SystemLink {
  id: string;
  metaclass: 'Association' | 'CommunicationPath';
  name?: string;
  package: string;
  memberEnds: Array<{ name?: string; type?: TypeRef; multiplicity?: string }>;
}

export interface NamedElement { id: string; name: string; package: string }

export interface SystemModel {
  elements: SystemElement[];
  links: SystemLink[];
  interfaces: NamedElement[];
  classes: NamedElement[];
  /** False for a project in the earlier format, which has no room for them. */
  canHold: boolean;
}

/** To save one. What it refers to is given by id. */
export interface SystemElementInput extends Partial<Record<SystemListKey, string[]>> {
  id?: string;
  metaclass: SystemMetaclass;
  package: string;
  name: string;
  description?: string;
  isAbstract?: boolean;
  extensionPoints?: string[];
  extends?: Array<{ extendedCase: string; extensionPoint?: string; condition?: string }>;
  /** What it is linked to. */
  linked?: string[];
}
