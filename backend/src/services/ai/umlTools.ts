/**
 * UML structure for the AI tools. They speak in entity names, while the files
 * store uuids; this module translates both ways and checks the parts of UML
 * that involve more than one entity.
 */
import { z } from 'zod';
import { isKindOf } from '../../metamodel/umlCore.js';
import { normalizeRelationshipEnds, type Entity, type Relationship, type Stereotype } from '../../models/EntitySchema.js';
import {
  AGGREGATION_KINDS, ENTITY_KINDS, METACLASS_OF_KIND, aggregationOf, generalizationsOf, multiplicityOf,
  type EntityKind,
} from '../../models/umlStructure.js';

const REF_HINT = 'by name, or "package/Name" when several packages have that name';

// --- tool inputs: each concept as zod and as JSON Schema, kept in lock-step ---

export const entityUmlShape = {
  kind: z.enum(ENTITY_KINDS).optional().describe('UML kind (default class)'),
  isAbstract: z.boolean().optional().describe('Has no direct instances'),
  extends: z.array(z.string()).optional().describe(`Entities of the same kind that this one specializes, ${REF_HINT}. [] clears`),
  implements: z.array(z.string()).optional().describe(`Interfaces it implements, ${REF_HINT}. [] clears`),
  literals: z.array(z.object({ name: z.string(), description: z.string().optional() })).optional()
    .describe('Values of an enumeration. [] clears'),
  metadata: z.array(z.object({ name: z.string(), value: z.union([z.string(), z.number(), z.boolean()]) })).optional()
    .describe("Tagged values of the stereotype (listStereotypes gives their names). Merged with the entity's metadata by name"),
};

export const entityUmlJsonProperties = {
  kind: { type: 'string', enum: [...ENTITY_KINDS], description: 'UML kind (default class)' },
  isAbstract: { type: 'boolean', description: 'Has no direct instances' },
  extends: { type: 'array', items: { type: 'string' }, description: `Entities of the same kind that this one specializes, ${REF_HINT}. [] clears` },
  implements: { type: 'array', items: { type: 'string' }, description: `Interfaces it implements, ${REF_HINT}. [] clears` },
  literals: {
    type: 'array',
    items: { type: 'object', required: ['name'], properties: { name: { type: 'string' }, description: { type: 'string' } } },
    description: 'Values of an enumeration. [] clears',
  },
  metadata: {
    type: 'array',
    items: { type: 'object', required: ['name', 'value'], properties: { name: { type: 'string' }, value: { anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }] } } },
    description: "Tagged values of the stereotype (listStereotypes gives their names). Merged with the entity's metadata by name",
  },
};

const MULTIPLICITY = "how many of this end's entity go with one of the other, e.g. 1, 0..1, *, 1..*, 2..5. Replaces the cardinality";

export const relationshipUmlShape = {
  sourceMultiplicity: z.string().optional().describe(`Source end: ${MULTIPLICITY}`),
  targetMultiplicity: z.string().optional().describe(`Target end: ${MULTIPLICITY}`),
  sourceRole: z.string().optional().describe('Field ON THE SOURCE entity that reaches the target, e.g. items for Order → OrderItem'),
  targetRole: z.string().optional().describe('Field ON THE TARGET entity that reaches the source, e.g. order for Order → OrderItem'),
  aggregation: z.enum(AGGREGATION_KINDS).optional()
    .describe('composite = the whole owns its parts, shared = it only groups them, none = plain association'),
  whole: z.enum(['source', 'target']).optional().describe('Which end is the whole of the aggregation (default source)'),
};

export const relationshipUmlJsonProperties = {
  sourceMultiplicity: { type: 'string', description: `Source end: ${MULTIPLICITY}` },
  targetMultiplicity: { type: 'string', description: `Target end: ${MULTIPLICITY}` },
  sourceRole: { type: 'string', description: 'Field ON THE SOURCE entity that reaches the target, e.g. items for Order → OrderItem' },
  targetRole: { type: 'string', description: 'Field ON THE TARGET entity that reaches the source, e.g. order for Order → OrderItem' },
  aggregation: { type: 'string', enum: [...AGGREGATION_KINDS], description: 'composite = the whole owns its parts, shared = it only groups them, none = plain association' },
  whole: { type: 'string', enum: ['source', 'target'], description: 'Which end is the whole of the aggregation (default source)' },
};

// --- the model, by name and uuid ---------------------------------------------

interface ModelReader {
  getServiceEntities(packageName: string): Promise<Entity[]>;
  getPackageRelationships(packageName: string): Promise<Relationship[]>;
}
interface Located { entity: Entity; packageName: string }

const kindOf = (e: Pick<Entity, 'kind'>): EntityKind => e.kind ?? 'class';

export class EntityIndex {
  private readonly byUuid: Map<string, Located>;

  constructor(readonly all: Located[]) {
    this.byUuid = new Map(all.map((n) => [n.entity.uuid, n]));
  }

  static async load(reader: Pick<ModelReader, 'getServiceEntities'>): Promise<EntityIndex> {
    const { listMicroservices } = await import('../../utils/fileOperations.js');
    const packages = await listMicroservices();
    const perPackage = await Promise.all(packages.map(async (packageName) =>
      (await reader.getServiceEntities(packageName)).map((entity) => ({ entity, packageName }))));
    return new EntityIndex(perPackage.flat());
  }

  /** Entities a reference could mean. One in the referring entity's own package wins. */
  private matches(ref: string, home: string): Located[] {
    const exact = this.byUuid.get(ref);
    if (exact) return [exact];
    const slash = ref.lastIndexOf('/');
    if (slash > 0) return this.all.filter((n) => n.packageName === ref.slice(0, slash) && n.entity.name === ref.slice(slash + 1));
    const named = this.all.filter((n) => n.entity.name === ref);
    const own = named.filter((n) => n.packageName === home);
    return own.length > 0 ? own : named;
  }

  find(ref: string, home: string): Located | undefined {
    return this.matches(ref, home)[0];
  }

  /** Like `find`, but refuses to guess. Throws with what to do about it. */
  require(ref: string, home: string): Located {
    const found = this.matches(ref, home);
    if (found.length === 1) return found[0];
    if (found.length === 0) throw new Error(`Entity "${ref}" not found. Create it first, or find its name with searchModel.`);
    throw new Error(`"${ref}" is ambiguous. Use one of: ${found.map((n) => `${n.packageName}/${n.entity.name}`).join(', ')}.`);
  }

  /** The shortest text that `require` reads back as the same entity. */
  nameOf(ref: string, home: string): string {
    const target = this.find(ref, home);
    if (!target) return ref;
    const { packageName, entity } = target;
    const same = this.matches(entity.name, home);
    return same.length === 1 && same[0] === target ? entity.name : `${packageName}/${entity.name}`;
  }
}

// --- writing -----------------------------------------------------------------

export type EntityUmlInput = {
  kind?: EntityKind; isAbstract?: boolean; extends?: string[]; implements?: string[];
  literals?: Array<{ name: string; description?: string }>;
  metadata?: Array<{ name: string; value: string | number | boolean }>;
};

/**
 * Write the UML part of a tool input onto `entity`. What the input leaves out is
 * kept. Throws when the result would not be valid UML.
 */
export async function applyEntityUml(entity: Entity, input: EntityUmlInput, packageName: string, reader: ModelReader): Promise<void> {
  const set = <K extends keyof Entity>(key: K, value: Entity[K] | undefined) => {
    if (value === undefined) delete entity[key];
    else entity[key] = value;
  };
  const kindBefore = kindOf(entity);
  if (input.kind !== undefined) set('kind', input.kind === 'class' ? undefined : input.kind);
  if (input.isAbstract !== undefined) set('isAbstract', input.isAbstract || undefined);
  if (input.literals !== undefined) set('literals', input.literals.length > 0 ? input.literals : undefined);
  if (input.metadata?.length) {
    const next = new Map((entity.metadata ?? []).map((m) => [m.name, m]));
    for (const { name, value } of input.metadata) next.set(name, { ...next.get(name), name, value });
    entity.metadata = [...next.values()];
  }

  const kind = kindOf(entity);
  if (input.extends === undefined && input.implements === undefined && kind === kindBefore) return;

  const index = await EntityIndex.load(reader);
  const isSelf = (n: Located) => n.entity.uuid === entity.uuid;
  const uuidsOf = (refs: string[]) => [...new Set(refs.map((ref) => (
    // A new entity isn't in the index yet, so name the mistake here.
    ref === entity.name || ref === `${packageName}/${entity.name}` ? entity.uuid : index.require(ref, packageName).entity.uuid
  )))];

  if (input.extends !== undefined) {
    const parents = uuidsOf(input.extends);
    set('extends', parents.length > 0 ? parents : undefined);
    // The older orm.extends must not say something else.
    if (entity.metadata) {
      entity.metadata = entity.metadata.flatMap((m) => (m.name !== 'orm.extends' ? [m] : parents[0] ? [{ ...m, value: parents[0] }] : []));
    }
  }
  if (input.implements !== undefined) {
    const interfaces = uuidsOf(input.implements);
    set('implements', interfaces.length > 0 ? interfaces : undefined);
  }

  for (const ref of generalizationsOf(entity)) {
    if (ref === entity.uuid) throw new Error(`${entity.name} can't extend itself.`);
    const parent = index.find(ref, packageName);
    if (parent && kindOf(parent.entity) !== kind) {
      throw new Error(`${entity.name} is of kind ${kind} and can't extend ${parent.entity.name}, which is of kind ${kindOf(parent.entity)}.`);
    }
  }
  for (const ref of entity.implements ?? []) {
    const target = index.find(ref, packageName);
    if (ref === entity.uuid || (target && kindOf(target.entity) !== 'interface')) {
      throw new Error(`${target?.entity.name ?? entity.name} is not an interface. Use extends, or set its kind to interface first.`);
    }
  }

  const seen = new Set<string>();
  const above = (e: Entity, home: string): boolean => generalizationsOf(e).some((ref) => {
    const parent = index.find(ref, home);
    if (!parent || seen.has(parent.entity.uuid)) return false;
    seen.add(parent.entity.uuid);
    return isSelf(parent) || above(parent.entity, parent.packageName);
  });
  if (above(entity, packageName)) throw new Error(`${entity.name} would inherit from itself: one of its supertypes already extends it.`);

  if (kind !== kindBefore) {
    const refersToIt = (refs: string[] | undefined, home: string) => (refs ?? []).some((ref) => {
      const target = index.find(ref, home);
      return !!target && isSelf(target);
    });
    const broken = index.all.filter((n) => !isSelf(n) && (
      (refersToIt(generalizationsOf(n.entity), n.packageName) && kindOf(n.entity) !== kind)
      || (kind !== 'interface' && refersToIt(n.entity.implements, n.packageName))
    ));
    if (broken.length > 0) {
      throw new Error(`Can't change ${entity.name} to ${kind}: ${broken.map((n) => n.entity.name).join(', ')} extend or implement it as ${kindBefore}.`);
    }
  }
}

/** Why a stereotype can't be used on this entity, or undefined when it can. */
export function stereotypeMisfit(stereotype: Partial<Stereotype>, entity: Entity): string | undefined {
  const metaclass = METACLASS_OF_KIND[kindOf(entity)];
  if (!stereotype.metaclass || isKindOf(metaclass, stereotype.metaclass)) return undefined;
  return `Stereotype "${stereotype.id}" applies to ${stereotype.metaclass}, but ${entity.name} is of kind ${kindOf(entity)}.`;
}

/** Required tagged values the entity doesn't have. */
export function missingTaggedValues(stereotype: Partial<Stereotype>, entity: Entity): string[] {
  const present = new Set((entity.metadata ?? []).filter((m) => m.value != null && m.value !== '').map((m) => m.name));
  return (stereotype.metadataDefinitions ?? []).filter((d) => d.required && !present.has(d.name)).map((d) => d.name);
}

// --- reading -----------------------------------------------------------------

/** Metadata that is a tagged value, not a setting shown elsewhere. */
const isTaggedValue = (name: string) => !/^(physical|system|orm)\./.test(name);

/** The entity's UML facts with names in place of uuids, and its relationships as seen from it. */
export async function describeEntityUml(entity: Entity, packageName: string, reader: ModelReader): Promise<Record<string, unknown>> {
  const index = await EntityIndex.load(reader);
  const names = (refs: string[]) => refs.map((ref) => index.nameOf(ref, packageName));
  const packages = [...new Set(index.all.map((n) => n.packageName))];
  const relationships = (await Promise.all(packages.map((p) => reader.getPackageRelationships(p)))).flat();

  const associations = relationships.flatMap((rel) => {
    if (!rel.ends && !(rel.source && rel.target)) return [];
    const [source, target] = normalizeRelationshipEnds(rel);
    return [source, target].flatMap((own, i) => {
      if (own.entity !== entity.uuid) return [];
      const other = i === 0 ? target : source;
      const [ownPart, otherPart] = [aggregationOf(own), aggregationOf(other)];
      return [{
        id: rel.uuid,
        to: index.nameOf(other.entity, packageName),
        ...(own.role && { role: own.role }),
        multiplicity: multiplicityOf(other),
        otherMultiplicity: multiplicityOf(own),
        ...(ownPart !== 'none' && { aggregation: ownPart, is: 'whole' }),
        ...(otherPart !== 'none' && { aggregation: otherPart, is: 'part' }),
        // Tools that change a relationship need its ends the way they are stored.
        stored: i === 0 ? 'source' : 'target',
        ...(rel.description && { description: rel.description }),
      }];
    });
  });

  const parents = names(generalizationsOf(entity));
  const interfaces = names(entity.implements ?? []);
  const taggedValues = (entity.metadata ?? []).filter((m) => isTaggedValue(m.name)).map(({ name, value }) => ({ name, value }));
  return {
    kind: kindOf(entity),
    ...(entity.isAbstract && { isAbstract: true }),
    ...(parents.length > 0 && { extends: parents }),
    ...(interfaces.length > 0 && { implements: interfaces }),
    ...(entity.literals?.length && { literals: entity.literals }),
    ...(taggedValues.length > 0 && { taggedValues }),
    ...(associations.length > 0 && { relationships: associations }),
  };
}

/** What the AI needs to choose a stereotype and fill it in. */
export function describeStereotype(s: Stereotype): Record<string, unknown> {
  return {
    id: s.id,
    name: s.name,
    appliesTo: s.appliesTo,
    ...(s.metaclass && { metaclass: s.metaclass }),
    ...(s.profile && { profile: s.profile }),
    ...(s.specializes && { specializes: s.specializes }),
    ...(s.description && { description: s.description }),
    ...(s.domain && { domain: s.domain }),
    ...(s.showInDiagrams === false && { showInDiagrams: false }),
    fields: s.metadataDefinitions?.map((d) => d.name) ?? [],
    ...(s.metadataDefinitions?.some((d) => d.required) && { requiredFields: s.metadataDefinitions.filter((d) => d.required).map((d) => d.name) }),
  };
}
