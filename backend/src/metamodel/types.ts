/**
 * The metamodel layer: UML gives the meaning, the dictionary's own YAML stays
 * the storage. Three levels, all plain data (YAML or JSON):
 *
 *   1. the UML core      — built in, read-only (`umlCore.ts`)
 *   2. built-in profiles — e.g. DDD, applied through `dico.config.json.profiles[]`
 *   3. project profiles  — `.dico/profiles/<name>.yaml|yml|json`
 *
 * A profile extends UML the way UML intends it: with stereotypes on
 * metaclasses. It can't introduce concepts unrelated to UML.
 */
import type { MetadataDefinition, StereotypeTarget } from '../models/EntitySchema.js';
import type { DiagramShape, ElementStyle } from '../services/dicoConfigService.js';

export interface MetaProperty {
  name: string;
  /** A primitive (`String`, `Boolean`, `Integer`) or the name of a metaclass. */
  type: string;
  /** UML multiplicity; `1` when omitted. */
  multiplicity?: string;
}

export interface Metaclass {
  name: string;
  /** Direct superclass in the UML metamodel. */
  specializes?: string;
  isAbstract?: boolean;
  description: string;
  properties?: MetaProperty[];
  /** The dictionary section that stores instances; absent when there is none yet. */
  storedAs?: string;
  /** Set when elements stored that way can carry a stereotype. */
  stereotypeTarget?: StereotypeTarget;
}

/** How a stereotyped element is drawn: the element-style fields, without a name. */
export type Notation = Omit<ElementStyle, 'name' | 'label' | 'default'>;

export interface ProfileStereotype {
  /** Stable id stored on elements, e.g. `aggregate-root`. */
  name: string;
  label?: string;
  description?: string;
  /** UML metaclass it extends, e.g. `Class`. Inherited when `specializes` is set. */
  appliesTo?: string;
  /** Parent stereotype, from this profile or one it extends. */
  specializes?: string;
  /** Only a base for others: it can't be applied to an element. */
  isAbstract?: boolean;
  /** False for one that only adds data, such as a security level: diagrams leave it out. Inherited; true by default. */
  showInDiagrams?: boolean;
  /** UML tagged values. */
  properties?: MetadataDefinition[];
  notation?: Notation;
}

export interface Profile {
  name: string;
  label?: string;
  version?: string;
  description?: string;
  /** `uml` (the default) or other profiles. */
  extends?: string | string[];
  stereotypes?: ProfileStereotype[];
  /** Outlines its notations can use as `shape` or `icon`. */
  shapes?: DiagramShape[];
}

/** A stereotype with everything inherited from its parents filled in. */
export interface ResolvedStereotype extends ProfileStereotype {
  profile: string;
  appliesTo: string;
  properties: MetadataDefinition[];
}

export interface ProfileProblem {
  profile: string;
  severity: 'error' | 'warning';
  message: string;
}
