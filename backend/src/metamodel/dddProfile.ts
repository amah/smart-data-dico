import type { Profile } from './types.js';

/** Domain-Driven Design as a UML profile. Ids match the ones projects already use. */
export const DDD_PROFILE: Profile = {
  name: 'ddd',
  label: 'DDD',
  version: '1.0.0',
  description: 'Domain-Driven Design building blocks.',
  extends: 'uml',
  stereotypes: [
    {
      name: 'bounded-context', label: 'Bounded Context', appliesTo: 'Package',
      description: 'A boundary inside which the domain terms have one meaning.',
      properties: [
        { name: 'subdomain', type: 'enum', enum: ['core', 'supporting', 'generic'], description: 'Importance to the business' },
        { name: 'owner-team', type: 'string', description: 'Team responsible for this context' },
      ],
    },
    {
      name: 'domain-entity', label: 'Entity', appliesTo: 'Class',
      description: 'An object defined by its identity, which stays the same while its data changes.',
      notation: { badge: 'E', border: 'info', borderWidth: 2 },
    },
    {
      name: 'aggregate-root', label: 'Aggregate Root', specializes: 'domain-entity',
      description: 'The entity through which everything in its aggregate is reached and kept consistent.',
      properties: [
        { name: 'bounded-context', type: 'string', required: true, description: 'Bounded context this aggregate belongs to' },
        { name: 'invariants', type: 'rule', description: 'Business invariants enforced by this aggregate' },
      ],
      notation: { badge: 'AR', border: 'primary', borderWidth: 4, emphasis: 2 },
    },
    {
      name: 'value-object', label: 'Value Object', appliesTo: 'Classifier',
      description: 'An immutable object defined by its values, not by an identity.',
      properties: [{ name: 'immutable', type: 'flag', description: 'Never changes once created' }],
      notation: { badge: 'VO', border: 'success', borderStyle: 'dashed' },
    },
    {
      name: 'domain-service', label: 'Domain Service', appliesTo: 'Class',
      description: 'Domain logic that belongs to no single entity or value object.',
      notation: { badge: 'S', border: 'accent' },
    },
    {
      name: 'repository', label: 'Repository', appliesTo: 'Class',
      description: 'Finds and stores whole aggregates.',
      properties: [{ name: 'aggregate', type: 'string', required: true, description: 'Aggregate root it manages' }],
      notation: { badge: 'R', border: 'neutral' },
    },
    {
      name: 'identity', label: 'Identity', appliesTo: 'Property',
      description: 'The attribute that identifies a domain entity.',
    },
  ],
};
