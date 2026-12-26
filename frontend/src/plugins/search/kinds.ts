/** What a search can find. Mirrors `SearchKind` in `backend/src/services/search/searchDocuments.ts`. */
export const SEARCH_KINDS = {
  entity: 'Entity',
  attribute: 'Attribute',
  package: 'Package',
  relationship: 'Relationship',
  type: 'Type',
  literal: 'Literal',
  operation: 'Operation',
  signal: 'Signal',
  actor: 'Actor',
  'use-case': 'Use case',
  component: 'Component',
  artifact: 'Artifact',
  node: 'Node',
  'state-machine': 'State machine',
  state: 'State',
  rule: 'Rule',
  constraint: 'Constraint',
  metadata: 'Tagged value',
  case: 'Case',
  stereotype: 'Stereotype',
  document: 'Document',
  'documentation-chunk': 'Document section',
} as const;

export type SearchKind = keyof typeof SEARCH_KINDS;
