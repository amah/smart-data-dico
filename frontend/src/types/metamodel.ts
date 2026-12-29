import type { Stereotype, StereotypeTarget } from './index';

export interface Metaclass {
  name: string;
  specializes?: string;
  isAbstract?: boolean;
  description: string;
  storedAs?: string;
  stereotypeTarget?: StereotypeTarget;
}

export interface MetamodelProfile {
  name: string;
  label: string;
  version?: string;
  description?: string;
  extends: string[];
  builtIn: boolean;
  file?: string;
  active: boolean;
  /** The definition as written, in YAML or JSON. */
  content: string;
  stereotypes: Array<{
    name: string;
    label?: string;
    description?: string;
    appliesTo: string;
    specializes?: string;
    isAbstract?: boolean;
    showInDiagrams?: boolean;
    properties: Stereotype['metadataDefinitions'];
    notation?: { badge?: string };
  }>;
}

export interface Metamodel {
  uml: { name: string; version: string; metaclasses: Metaclass[] };
  /** Built-in profiles the project asks for. */
  applied: string[];
  profiles: MetamodelProfile[];
  problems: Array<{ profile: string; severity: 'error' | 'warning'; message: string }>;
}
