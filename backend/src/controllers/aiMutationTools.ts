/**
 * Shared core for the AI assistant's data-model mutation tools (#191).
 *
 * Both provider paths in aiController.ts — the Vercel AI SDK path
 * (`tool({...})`) and the direct-client path (JSON-Schema tool defs +
 * `executeTool` switch) — call the SAME functions here so the two paths
 * cannot drift. Each tool's core is a single function:
 *
 *   validate (shape via the caller's schema, then semantics here) →
 *   persist via serviceService →
 *   build the structured result the frontend consumes.
 *
 * Validation reuses the existing model validators
 * (`validateEntity` / `validateRelationship`), the derived-type resolver
 * (`resolveAttributeType`), and the stereotype service — nothing is
 * re-derived here. On a semantic failure the functions RETURN
 * `{ success: false, error }` (never throw) so the model can self-correct
 * and we avoid the tool-output-error path that produced the dangling
 * tool-card bug (#190).
 */

import { z } from 'zod';
import {
  AttributeType,
  Cardinality,
  normalizeRelationship,
  normalizeRelationshipEnds,
  type RelationshipEnd,
  type RelationshipEndNamed,
  EntityStatus,
  validateEntity,
  validateRelationship,
  type Stereotype,
  type Attribute,
  type Entity,
  type Relationship,
} from '../models/EntitySchema.js';
import { listDerivedTypes, resolveAttributeType } from '../services/dicoConfigService.js';
import { generateUUID } from '../utils/uuid.js';
import { aggregationOf, parseMultiplicity, stereotypesOf, withCardinality } from '../models/umlStructure.js';
import {
  applyEntityUml, entityUmlJsonProperties, entityUmlShape, missingTaggedValues,
  relationshipUmlJsonProperties, relationshipUmlShape, stereotypeMisfit,
} from '../services/ai/umlTools.js';

// --- Shared types -----------------------------------------------------------

/**
 * The service surface the tool cores need. Mirrors the subset of
 * `serviceService` (+ `stereotypeService`) that aiController already
 * passes around as `services`. Typed loosely (the controller builds it
 * via dynamic import) but documented here so call sites stay honest.
 */
export interface MutationServices {
  serviceService: {
    createEntity(service: string, entity: Entity): Promise<{ success: boolean; errors: string[] }>;
    updateEntity(service: string, entity: Entity): Promise<{ success: boolean; errors: string[] }>;
    deleteEntity(service: string, entityName: string): Promise<{ success: boolean; errors: string[] }>;
    getEntitySchema(service: string, entityName: string): Promise<Entity | null>;
    findEntityAcrossPackages(
      entityName: string,
      preferredPackage?: string,
    ): Promise<{ entity: Entity; packageName: string } | null>;
    getServiceEntities(packageName: string): Promise<Entity[]>;
    getPackageRelationships(packageName: string): Promise<Relationship[]>;
    createRelationship(
      packageName: string,
      relationship: Relationship,
    ): Promise<{ success: boolean; errors: string[]; relationship?: Relationship }>;
    updateRelationship(
      packageName: string,
      uuid: string,
      relationship: Relationship,
    ): Promise<{ success: boolean; errors: string[] }>;
    deleteRelationship(packageName: string, uuid: string): Promise<{ success: boolean; errors: string[] }>;
  };
  stereotypeService: {
    getAllStereotypes(appliesTo?: 'package' | 'entity' | 'attribute' | 'model' | 'relationship'): Promise<
      Array<Pick<Stereotype, 'id' | 'name'> & Partial<Stereotype>>
    >;
  };
}

/**
 * The structured success contract every mutation tool returns (#191 §3).
 * The frontend renders a summary card from these fields and uses
 * `navigate` + `highlight` to scroll-to and flash the changed element.
 */
export interface MutationSuccess {
  success: true;
  changeKind: 'created' | 'updated' | 'deleted';
  elementType: 'entity' | 'relationship' | 'stereotype' | 'derivedType' | 'rule' | 'case' | 'event' | 'action' | 'stateMachine';
  uuid?: string;
  /** Entity name, or "Source → Target" for a relationship. */
  name: string;
  packageName: string;
  /** Package of the target entity, for a relationship. */
  targetPackage?: string;
  /** Short human delta, e.g. "Created entity Product (+3 attributes, stereotype aggregate-root)". */
  summary: string;
  /** Clean path (no query string), validateNavigatePath-compatible. */
  navigate?: string;
  /** Element key to flash on arrival: entity name, or a changed attribute name. */
  highlight?: string;
  /** Retained because some existing UI reads `message`; `summary` is canonical. */
  message: string;
}

export interface MutationFailure {
  success: false;
  error: string;
}

export type MutationResult = MutationSuccess | MutationFailure;

type ValidationOk = { ok: true };
type ValidationErr = { ok: false; error: string };
type Validation = ValidationOk | ValidationErr;

// --- Structured input schemas (AI SDK path: zod) ----------------------------

// Field-level validation (#85: attribute.validation — intrinsic shape rules).
// Mirrors AttributeValidation in EntitySchema. Threaded through the tool so the
// model can persist maxLength/pattern/minimum/etc. instead of having them
// silently dropped (the create/update tools previously accepted only enumValues).
export const attributeValidationSchema = z.object({
  minLength: z.number().optional(),
  maxLength: z.number().optional(),
  pattern: z.string().optional().describe('Regex the value must match'),
  format: z.string().optional().describe('Named format, e.g. email, uri, date-time'),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  precision: z.number().optional().describe('Total significant digits (numeric)'),
  scale: z.number().optional().describe('Digits after the decimal point (numeric)'),
  enumValues: z.array(z.string()).optional(),
});

export const attributeInputSchema = z.object({
  name: z.string().describe('Attribute name (camelCase)'),
  type: z.string().describe('Standard AttributeType (string, integer, number, boolean, date, datetime, uuid, enum, …) or a derived type name'),
  description: z.string().optional().describe('Attribute description'),
  required: z.boolean().optional().describe('Whether the attribute is required'),
  primaryKey: z.boolean().optional().describe('Whether the attribute is (part of) the primary key'),
  enumValues: z.array(z.string()).optional().describe('Allowed values when type is enum (shorthand for validation.enumValues)'),
  validation: attributeValidationSchema.optional().describe('Field-level validation: minLength, maxLength, pattern, format, minimum, maximum, precision, scale, enumValues'),
});

const ADDITIONAL_STEREOTYPES = 'Its other stereotypes, by id, when it has several. Replaces the list; [] clears';

export const createEntityInputSchema = z.object({
  packageName: z.string().describe('Package/service the entity belongs to'),
  name: z.string().describe('Entity name (PascalCase)'),
  description: z.string().optional().describe('Entity description'),
  stereotype: z.string().optional().describe('Stereotype id (must applyTo entity), e.g. aggregate-root'),
  additionalStereotypes: z.array(z.string()).optional().describe(ADDITIONAL_STEREOTYPES),
  attributes: z.array(attributeInputSchema).describe('Entity attributes ([] for none)'),
  ...entityUmlShape,
});

export const updateEntityInputSchema = createEntityInputSchema.extend({
  attributes: z.array(attributeInputSchema).optional()
    .describe('The complete new list of attributes. Leave out to keep them as they are'),
});

export const deleteEntityInputSchema = z.object({
  packageName: z.string().describe('Package/service the entity belongs to'),
  name: z.string().describe('Entity name to delete'),
});

const cardinalityValues = ['one', 'many'] as const;

export const createRelationshipInputSchema = z.object({
  sourceEntityName: z.string().describe('Source entity name'),
  targetEntityName: z.string().describe('Target entity name'),
  sourcePackage: z.string().optional().describe('Package containing the source entity (omit to scan all)'),
  targetPackage: z.string().optional().describe('Package containing the target entity (omit to scan all)'),
  sourceCardinality: z.enum(cardinalityValues).optional().describe('Source-end cardinality, when no exact multiplicity is given'),
  targetCardinality: z.enum(cardinalityValues).optional().describe('Target-end cardinality, when no exact multiplicity is given'),
  description: z.string().optional().describe('Relationship description'),
  ...relationshipUmlShape,
});

const RELATIONSHIP_ID = 'Id of the relationship, from getEntityDetails. Needed when several link the two entities';

export const updateRelationshipInputSchema = createRelationshipInputSchema.extend({
  relationshipId: z.string().optional().describe(RELATIONSHIP_ID),
});

export const deleteRelationshipInputSchema = z.object({
  packageName: z.string().describe('Package the relationship is stored under (the source entity\'s package)'),
  sourceEntityName: z.string().describe('Source entity name'),
  targetEntityName: z.string().describe('Target entity name'),
  relationshipId: z.string().optional().describe(RELATIONSHIP_ID),
});

// Inferred input types — the tool cores accept these exactly.
export type CreateEntityInput = z.infer<typeof createEntityInputSchema>;
export type UpdateEntityInput = z.infer<typeof updateEntityInputSchema>;
export type DeleteEntityInput = z.infer<typeof deleteEntityInputSchema>;
export type CreateRelationshipInput = z.infer<typeof createRelationshipInputSchema>;
export type UpdateRelationshipInput = z.infer<typeof updateRelationshipInputSchema>;
export type DeleteRelationshipInput = z.infer<typeof deleteRelationshipInputSchema>;

// --- Structured input schemas (direct-client path: JSON Schema) --------------
//
// Hand-written to mirror the zod schemas above (the OpenAI-compatible API
// validates `parameters` JSON Schema before the model emits a tool call).
// Keep these in lock-step with the zod definitions.

export const attributeValidationJsonSchema = {
  type: 'object',
  properties: {
    minLength: { type: 'integer', minimum: 0 },
    maxLength: { type: 'integer', minimum: 0 },
    pattern: { type: 'string', description: 'Regex the value must match' },
    format: { type: 'string', description: 'Named format, e.g. email, uri, date-time' },
    minimum: { type: 'number' },
    maximum: { type: 'number' },
    precision: { type: 'integer', minimum: 0 },
    scale: { type: 'integer', minimum: 0 },
    enumValues: { type: 'array', items: { type: 'string' } },
  },
} as const;

export const attributeJsonSchema = {
  type: 'object',
  required: ['name', 'type'],
  properties: {
    name: { type: 'string', description: 'Attribute name (camelCase)' },
    type: { type: 'string', description: 'Standard AttributeType or a derived type name' },
    description: { type: 'string' },
    required: { type: 'boolean' },
    primaryKey: { type: 'boolean' },
    enumValues: { type: 'array', items: { type: 'string' } },
    validation: attributeValidationJsonSchema,
  },
} as const;

export const createEntityParameters = {
  type: 'object',
  required: ['packageName', 'name', 'attributes'],
  properties: {
    packageName: { type: 'string', description: 'Package/service the entity belongs to' },
    name: { type: 'string', description: 'Entity name (PascalCase)' },
    description: { type: 'string' },
    stereotype: { type: 'string', description: 'Stereotype id (entity), e.g. aggregate-root' },
    additionalStereotypes: { type: 'array', items: { type: 'string' }, description: ADDITIONAL_STEREOTYPES },
    attributes: { type: 'array', items: attributeJsonSchema, description: 'Entity attributes ([] for none)' },
    ...entityUmlJsonProperties,
  },
} as const;

export const updateEntityParameters = {
  type: 'object',
  required: ['packageName', 'name'],
  properties: {
    ...createEntityParameters.properties,
    attributes: {
      type: 'array', items: attributeJsonSchema,
      description: 'The complete new list of attributes. Leave out to keep them as they are',
    },
  },
} as const;

export const deleteEntityParameters = {
  type: 'object',
  required: ['packageName', 'name'],
  properties: {
    packageName: { type: 'string' },
    name: { type: 'string', description: 'Entity name to delete' },
  },
} as const;

export const createRelationshipParameters = {
  type: 'object',
  required: ['sourceEntityName', 'targetEntityName'],
  properties: {
    sourceEntityName: { type: 'string' },
    targetEntityName: { type: 'string' },
    sourcePackage: { type: 'string', description: 'Package of source entity (omit to scan all)' },
    targetPackage: { type: 'string', description: 'Package of target entity (omit to scan all)' },
    sourceCardinality: { type: 'string', enum: ['one', 'many'], description: 'When no exact multiplicity is given' },
    targetCardinality: { type: 'string', enum: ['one', 'many'], description: 'When no exact multiplicity is given' },
    description: { type: 'string' },
    ...relationshipUmlJsonProperties,
  },
} as const;

export const updateRelationshipParameters = {
  ...createRelationshipParameters,
  properties: { ...createRelationshipParameters.properties, relationshipId: { type: 'string', description: RELATIONSHIP_ID } },
} as const;

export const deleteRelationshipParameters = {
  type: 'object',
  required: ['packageName', 'sourceEntityName', 'targetEntityName'],
  properties: {
    packageName: { type: 'string', description: "Package the relationship is stored under (source entity's package)" },
    sourceEntityName: { type: 'string' },
    targetEntityName: { type: 'string' },
    relationshipId: { type: 'string', description: RELATIONSHIP_ID },
  },
} as const;

// --- Helpers ----------------------------------------------------------------

function fail(error: string): MutationFailure {
  return { success: false, error };
}

function endLabel(end: RelationshipEnd): string {
  return end.multiplicity ?? (end.cardinality === Cardinality.MANY ? '0..*' : '1');
}

async function ensurePackage(packageName: string): Promise<void> {
  const { listPackages, ensurePackageDirectoryStructure } = await import('../utils/fileOperations.js');
  const existing = await listPackages();
  if (!existing.includes(packageName)) {
    await ensurePackageDirectoryStructure(packageName);
  }
}

async function packageExists(packageName: string): Promise<boolean> {
  const { listPackages } = await import('../utils/fileOperations.js');
  const existing = await listPackages();
  return existing.includes(packageName);
}

const TYPE_BOUND_FIELDS = ['validation', 'items', 'properties', 'examples', 'defaultValue'] as const;

/**
 * Build an `Entity` from the structured tool input. When `existing` is
 * provided (update path) its `uuid`/`createdAt` are preserved and the
 * provided fields become the new desired state. Attribute uuids are
 * carried over by name when the attribute already existed, so an update
 * that only adds/edits an attribute doesn't churn the unchanged uuids. Fields
 * the input leaves out of such an attribute keep their value.
 */
function buildEntity(
  input: CreateEntityInput | UpdateEntityInput,
  existing?: Entity | null,
): Entity {
  const existingByName = new Map((existing?.attributes ?? []).map(a => [a.name, a] as const));
  const attributes: Attribute[] = !input.attributes ? existing?.attributes ?? [] : input.attributes.map((a) => {
    const prior = existingByName.get(a.name);
    // Merge full field-level validation; `enumValues` shorthand folds in too.
    // Previously only enumValues survived, so maxLength/pattern/minimum/etc. the
    // model supplied were silently discarded (the tool reported false success).
    const validation = { ...(a.validation ?? {}), ...(a.enumValues ? { enumValues: a.enumValues } : {}) };
    const statesValidation = a.validation !== undefined || a.enumValues !== undefined;
    const attribute: Attribute = {
      ...prior, // what the input leaves out is kept: metadata, unique, examples…
      uuid: prior?.uuid ?? generateUUID(),
      name: a.name,
      type: (a.type as AttributeType),
      description: a.description ?? prior?.description ?? '',
      required: a.required ?? prior?.required ?? false,
      ...(a.primaryKey !== undefined ? { primaryKey: a.primaryKey } : {}),
    };
    // These describe values of the old type, so they don't survive a new one.
    if (prior && prior.type !== a.type) {
      for (const key of TYPE_BOUND_FIELDS) delete attribute[key];
    }
    if (statesValidation) {
      if (Object.keys(validation).length > 0) attribute.validation = validation;
      else delete attribute.validation;
    }
    return attribute;
  });

  return {
    ...existing, // rules, constraints… are kept: the tool doesn't cover them
    uuid: existing?.uuid ?? generateUUID(),
    name: input.name,
    description: input.description ?? existing?.description ?? '',
    ...(input.stereotype !== undefined ? { stereotype: input.stereotype } : existing?.stereotype ? { stereotype: existing.stereotype } : {}),
    ...(input.additionalStereotypes !== undefined ? { additionalStereotypes: input.additionalStereotypes } : {}),
    status: existing?.status ?? EntityStatus.DRAFT,
    attributes,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Settle the stereotypes the input asks for. One that isn't defined for entities
 * is left out (the entity keeps the main one it had) with a human-readable warning,
 * rather than failing the whole mutation. Throws when it is defined but
 * doesn't fit the entity's kind. Returns '' when there is nothing to say.
 *
 * Why drop-and-warn instead of reject: a fresh project has no stereotypes, and
 * the chat has no tool to create one, so a strict reject wedged entity creation
 * the moment the model tagged an entity (e.g. aggregate-root / action / event —
 * which it does naturally for DDD/CQRS modelling). The strict path also fed a
 * weak model an error it sometimes ignored, then reported false success. Drop-
 * and-warn keeps authoring moving and surfaces the ignored tag honestly.
 */
async function normalizeStereotype(
  entity: Entity,
  input: UpdateEntityInput,
  services: MutationServices,
  existing?: Entity,
): Promise<string> {
  const settle = (ids: string[]) => {
    const [main, ...others] = new Set(ids);
    delete entity.stereotype;
    delete entity.additionalStereotypes;
    if (main) entity.stereotype = main;
    if (others.length > 0) entity.additionalStereotypes = others;
  };
  const wanted = stereotypesOf(entity);
  // An update about something else has no say in the stereotypes.
  if (wanted.length === 0 || (input.stereotype === undefined && input.additionalStereotypes === undefined && input.kind === undefined)) {
    settle(wanted);
    return '';
  }
  const all = await services.stereotypeService.getAllStereotypes('entity');
  const before = stereotypesOf(existing ?? {});
  const notes: string[] = [];
  const settled = wanted.flatMap((id): string[] => {
    const known = all.find(s => s.id === id) ?? all.find(s => s.name === id);
    if (!known) {
      if (before.includes(id)) return [id];
      notes.push(`stereotype "${id}" was ignored — it isn't defined for entities yet (define it under /stereotypes, then re-apply)`);
      return id === input.stereotype && existing?.stereotype ? [existing.stereotype] : [];
    }
    const misfit = stereotypeMisfit(known, entity);
    if (misfit) throw new Error(misfit);
    const missing = missingTaggedValues(known, entity);
    // Creating refuses this outright; an update only says so.
    if (existing && missing.length > 0) notes.push(`stereotype ${known.id} also needs ${missing.join(', ')} (pass them in metadata)`);
    return [known.id];
  });
  settle(settled);
  return notes.join('; ');
}

/**
 * Shared semantic validation for create/update entity (#191 §2):
 * package presence, attribute types resolve, stereotype exists, no
 * duplicate attribute names, create-only duplicate-entity check, and a
 * final schema-level `validateEntity`.
 */
export async function validateEntityMutation(
  input: CreateEntityInput | UpdateEntityInput,
  entity: Entity,
  services: MutationServices,
  kind: 'create' | 'update',
): Promise<Validation> {
  // package presence — for create we auto-create (matches prior behavior),
  // so only block update against a missing package.
  if (kind === 'update' && !(await packageExists(input.packageName))) {
    return { ok: false, error: `Package "${input.packageName}" does not exist.` };
  }

  // duplicate attribute names within the entity
  const seen = new Set<string>();
  for (const a of input.attributes ?? []) {
    if (seen.has(a.name)) {
      return { ok: false, error: `Duplicate attribute name "${a.name}" in entity ${input.name}.` };
    }
    seen.add(a.name);
  }

  // every attribute type resolves to a standard or derived type
  const derivedTypes = await listDerivedTypes();
  for (const a of input.attributes ?? []) {
    if (resolveAttributeType(a.type, derivedTypes) == null) {
      return {
        ok: false,
        error: `Attribute "${a.name}" has unknown type "${a.type}". Use a standard AttributeType (${Object.values(AttributeType).join(', ')}) or a defined derived type.`,
      };
    }
  }

  // NOTE: stereotype validity is handled separately by normalizeStereotype()
  // in the execute path — an unknown stereotype is dropped-and-warned rather
  // than hard-failing the whole mutation (see that helper for why).

  // create-only: no existing entity of that name in the package
  if (kind === 'create') {
    const existing = await services.serviceService.getEntitySchema(input.packageName, input.name);
    if (existing) {
      return { ok: false, error: `Entity "${input.name}" already exists in package "${input.packageName}".` };
    }
  }

  // schema validity
  const schemaResult = validateEntity(entity);
  if (!schemaResult.valid) {
    return { ok: false, error: `Entity failed schema validation: ${schemaResult.errors.join('; ')}` };
  }

  return { ok: true };
}

// --- Entity tool cores ------------------------------------------------------

export async function executeCreateEntity(
  input: CreateEntityInput,
  services: MutationServices,
): Promise<MutationResult> {
  try {
    await ensurePackage(input.packageName);
    const entity = buildEntity(input);
    await applyEntityUml(entity, input, input.packageName, services.serviceService);
    const stereoWarning = await normalizeStereotype(entity, input, services);

    const validation = await validateEntityMutation(input, entity, services, 'create');
    if (!validation.ok) return fail(validation.error);

    const result = await services.serviceService.createEntity(input.packageName, entity);
    if (!result.success) return fail(result.errors.join('; ') || 'Failed to create entity.');

    const attrCount = entity.attributes.length;
    const stereotypes = stereotypesOf(entity);
    const stereoNote = stereotypes.length > 0 ? `, stereotype${stereotypes.length > 1 ? 's' : ''} ${stereotypes.join(', ')}` : '';
    const summary = `Created entity ${entity.name} (+${attrCount} attribute${attrCount === 1 ? '' : 's'}${stereoNote})`
      + (stereoWarning ? ` — note: ${stereoWarning}` : '');
    return {
      success: true,
      changeKind: 'created',
      elementType: 'entity',
      uuid: entity.uuid,
      name: entity.name,
      packageName: input.packageName,
      summary,
      navigate: `/packages/${input.packageName}/entities/${entity.name}`,
      highlight: entity.name,
      message: summary,
    };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}

export async function executeUpdateEntity(
  input: UpdateEntityInput,
  services: MutationServices,
): Promise<MutationResult> {
  try {
    const existing = await services.serviceService.getEntitySchema(input.packageName, input.name);
    if (!existing) {
      return fail(`Entity "${input.name}" not found in package "${input.packageName}".`);
    }

    const entity = buildEntity(input, existing);
    await applyEntityUml(entity, input, input.packageName, services.serviceService);
    const stereoWarning = await normalizeStereotype(entity, input, services, existing);

    const validation = await validateEntityMutation(input, entity, services, 'update');
    if (!validation.ok) return fail(validation.error);

    const result = await services.serviceService.updateEntity(input.packageName, entity);
    if (!result.success) return fail(result.errors.join('; ') || 'Failed to update entity.');

    const before = existing.attributes.length;
    const after = entity.attributes.length;
    const delta = after - before;
    const deltaNote = delta === 0
      ? 'attributes unchanged'
      : delta > 0
        ? `+${delta} attribute${delta === 1 ? '' : 's'}`
        : `-${Math.abs(delta)} attribute${Math.abs(delta) === 1 ? '' : 's'}`;
    const summary = `Updated ${entity.name} (${deltaNote})`
      + (stereoWarning ? ` — note: ${stereoWarning}` : '');

    // #193 — when this update ADDS an attribute, highlight that new row on
    // arrival (keyed by uuid to match the attribute table's row key,
    // getRowKey={(a) => a.uuid}). Otherwise fall back to the entity name so the
    // header flashes (covers field-level edits and whole-entity changes).
    const existingNames = new Set(existing.attributes.map((a) => a.name));
    const addedAttr = entity.attributes.find((a) => !existingNames.has(a.name));

    return {
      success: true,
      changeKind: 'updated',
      elementType: 'entity',
      uuid: entity.uuid,
      name: entity.name,
      packageName: input.packageName,
      summary,
      navigate: `/packages/${input.packageName}/entities/${entity.name}`,
      highlight: addedAttr ? addedAttr.uuid : entity.name,
      message: summary,
    };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}

export async function executeDeleteEntity(
  input: DeleteEntityInput,
  services: MutationServices,
): Promise<MutationResult> {
  try {
    const result = await services.serviceService.deleteEntity(input.packageName, input.name);
    // deleteEntity surfaces "not found" and the cascade-safety
    // ("referenced in N relationship(s)") errors — pass them through so the
    // model self-corrects rather than auto-cascading.
    if (!result.success) return fail(result.errors.join('; ') || 'Failed to delete entity.');

    const summary = `Deleted entity ${input.name}`;
    return {
      success: true,
      changeKind: 'deleted',
      elementType: 'entity',
      name: input.name,
      packageName: input.packageName,
      summary,
      // Deletes navigate to the package page (the entity page no longer exists).
      navigate: `/packages/${input.packageName}`,
      message: summary,
    };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}

// --- Relationship helpers ---------------------------------------------------

interface ResolvedEnds {
  src: { entity: Entity; packageName: string };
  tgt: { entity: Entity; packageName: string };
  homePackage: string;
}

/**
 * Resolve both relationship endpoints across packages, returning a
 * MutationFailure on any unresolved/ambiguous endpoint. The relationship
 * is stored under the source entity's package (the "home" package).
 */
async function resolveRelationshipEnds(
  sourceEntityName: string,
  targetEntityName: string,
  sourcePackage: string | undefined,
  targetPackage: string | undefined,
  services: MutationServices,
): Promise<ResolvedEnds | MutationFailure> {
  let src: { entity: Entity; packageName: string } | null;
  try {
    src = await services.serviceService.findEntityAcrossPackages(sourceEntityName, sourcePackage);
  } catch (e) {
    return fail(`Source: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!src) return fail(`Source entity "${sourceEntityName}" not found in any package.`);

  let tgt: { entity: Entity; packageName: string } | null;
  try {
    tgt = await services.serviceService.findEntityAcrossPackages(targetEntityName, targetPackage);
  } catch (e) {
    return fail(`Target: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!tgt) return fail(`Target entity "${targetEntityName}" not found in any package.`);

  return { src, tgt, homePackage: src.packageName };
}

/**
 * Shared semantic validation for create/update relationship — runs the
 * schema-level `validateRelationship` (endpoint existence is already
 * enforced by resolveRelationshipEnds before this is called).
 */
export function validateRelationshipMutation(relationship: Relationship): Validation {
  const result = validateRelationship(relationship);
  if (!result.valid) {
    return { ok: false, error: `Relationship failed schema validation: ${result.errors.join('; ')}` };
  }
  return { ok: true };
}

/**
 * An end with the multiplicity and aggregation the input asks for. An exact
 * multiplicity decides; one/many drops an exact one it no longer agrees with.
 */
function patchEnd<T extends RelationshipEnd | RelationshipEndNamed>(end: T, side: 'source' | 'target', input: UpdateRelationshipInput): T {
  const multiplicity = input[`${side}Multiplicity`];
  const cardinality = input[`${side}Cardinality`];
  let next = end;
  if (multiplicity !== undefined) next = withCardinality({ ...next, multiplicity });
  else if (cardinality !== undefined) next = withOneOrMany(next, cardinality);
  if (input.aggregation === undefined) return next;

  const { aggregation: _aggregation, stereotype, ...rest } = next;
  const isWhole = (input.whole ?? 'source') === side && input.aggregation !== 'none';
  return {
    ...rest,
    ...(stereotype !== undefined && stereotype !== 'composition' && { stereotype }), // its older spelling
    ...(isWhole && { aggregation: input.aggregation }),
  } as T;
}

function checkRelationshipInput(input: UpdateRelationshipInput): string | undefined {
  for (const value of [input.sourceMultiplicity, input.targetMultiplicity]) {
    if (value !== undefined && !parseMultiplicity(value)) return `Multiplicity "${value}" is not valid. Use for example 1, *, 0..1, 1..* or 2..5.`;
  }
  if (input.whole && !input.aggregation) return 'whole needs aggregation: "composite" or "shared".';
  return undefined;
}

function relationshipSummary(rel: Relationship): string {
  const [a, b] = [aggregationOf(rel.source), aggregationOf(rel.target)];
  const kind = a !== 'none' ? `, ${a} aggregation, whole is the source` : b !== 'none' ? `, ${b} aggregation, whole is the target` : '';
  return `${endLabel(rel.source)} → ${endLabel(rel.target)}${kind}`;
}

function withOneOrMany<T extends RelationshipEnd | RelationshipEndNamed>(end: T, cardinality: 'one' | 'many'): T {
  if (end.cardinality === cardinality) return end;
  const { multiplicity: _multiplicity, ...rest } = end;
  return { ...rest, cardinality: cardinality as Cardinality } as T;
}

function relationshipName(sourceName: string, targetName: string): string {
  return `${sourceName} → ${targetName}`;
}

// --- Relationship tool cores ------------------------------------------------

export async function executeCreateRelationship(
  input: CreateRelationshipInput,
  services: MutationServices,
): Promise<MutationResult> {
  try {
    const problem = checkRelationshipInput(input);
    if (problem) return fail(problem);
    for (const side of ['source', 'target'] as const) {
      if (!input[`${side}Multiplicity`] && !input[`${side}Cardinality`]) return fail(`Give ${side}Multiplicity or ${side}Cardinality.`);
    }
    const ends = await resolveRelationshipEnds(
      input.sourceEntityName,
      input.targetEntityName,
      input.sourcePackage,
      input.targetPackage,
      services,
    );
    if ('success' in ends) return ends; // MutationFailure

    const newEnd = (side: 'source' | 'target', entity: Entity): RelationshipEnd => {
      const name = input[`${side}Role`];
      return patchEnd({ entity: entity.uuid, cardinality: Cardinality.ONE, ...(name && { name }) }, side, input);
    };
    const relationship: Relationship = {
      uuid: generateUUID(),
      description: input.description ?? '',
      source: newEnd('source', ends.src.entity),
      target: newEnd('target', ends.tgt.entity),
    };

    const validation = validateRelationshipMutation(relationship);
    if (!validation.ok) return fail(validation.error);

    const result = await services.serviceService.createRelationship(ends.homePackage, relationship);
    if (!result.success) return fail(result.errors.join('; ') || 'Failed to create relationship.');

    const name = relationshipName(input.sourceEntityName, input.targetEntityName);
    const crossNote = ends.src.packageName !== ends.tgt.packageName
      ? `, cross-package ${ends.src.packageName} → ${ends.tgt.packageName}`
      : '';
    const summary = `Created relationship ${name} (${relationshipSummary(relationship)}${crossNote})`;
    return {
      success: true,
      changeKind: 'created',
      elementType: 'relationship',
      uuid: relationship.uuid,
      targetPackage: ends.tgt.packageName,
      name,
      packageName: ends.homePackage,
      summary,
      message: summary,
    };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}

/**
 * The stored relationship between two entities in the home package. With
 * several, it takes the id: a guess would change or delete the wrong one.
 */
async function findRelationship(
  homePackage: string,
  srcUuid: string,
  tgtUuid: string,
  sourceName: string,
  targetName: string,
  id: string | undefined,
  services: MutationServices,
): Promise<Relationship | MutationFailure> {
  const rels = await services.serviceService.getPackageRelationships(homePackage);
  const between = rels.filter(r => r.source?.entity === srcUuid && r.target?.entity === tgtUuid);
  const matches = id ? between.filter(r => r.uuid === id) : between;
  const listed = between.map((r) => {
    const roles = [r.source?.name, r.target?.name].filter(Boolean).join(' / ');
    return `${r.uuid} (${[roles && `roles ${roles}`, r.description, relationshipSummary(r)].filter(Boolean).join('; ')})`;
  }).join(', ');
  if (matches.length > 1) {
    return fail(`${matches.length} relationships link ${relationshipName(sourceName, targetName)}. Give relationshipId to say which one: ${listed}`);
  }
  const [match] = matches;
  if (!match && between.length > 0) return fail(`No relationship ${relationshipName(sourceName, targetName)} has the id ${id}. There is: ${listed}`);
  if (!match) {
    return fail(`No relationship ${relationshipName(sourceName, targetName)} found in package "${homePackage}".`);
  }
  return match;
}

export async function executeUpdateRelationship(
  input: UpdateRelationshipInput,
  services: MutationServices,
): Promise<MutationResult> {
  try {
    const problem = checkRelationshipInput(input);
    if (problem) return fail(problem);
    const ends = await resolveRelationshipEnds(
      input.sourceEntityName,
      input.targetEntityName,
      input.sourcePackage,
      input.targetPackage,
      services,
    );
    if ('success' in ends) return ends;

    const found = await findRelationship(
      ends.homePackage,
      ends.src.entity.uuid,
      ends.tgt.entity.uuid,
      input.sourceEntityName,
      input.targetEntityName,
      input.relationshipId,
      services,
    );
    if ('success' in found) return found;

    // What the input leaves out is kept.
    const [endA, endB] = normalizeRelationshipEnds(found);
    const { ends: _ends, ...kept } = found;
    const relationship = normalizeRelationship({
      ...kept,
      description: input.description ?? found.description ?? '',
      ends: [
        { ...patchEnd(endA, 'source', input), ...(input.sourceRole !== undefined && { role: input.sourceRole || undefined }) },
        { ...patchEnd(endB, 'target', input), ...(input.targetRole !== undefined && { role: input.targetRole || undefined }) },
      ],
      source: { ...patchEnd(found.source, 'source', input), ...(input.sourceRole !== undefined && { name: input.sourceRole || undefined }) },
      target: { ...patchEnd(found.target, 'target', input), ...(input.targetRole !== undefined && { name: input.targetRole || undefined }) },
    })!;

    const validation = validateRelationshipMutation(relationship);
    if (!validation.ok) return fail(validation.error);

    const result = await services.serviceService.updateRelationship(ends.homePackage, found.uuid, relationship);
    if (!result.success) return fail(result.errors.join('; ') || 'Failed to update relationship.');

    const name = relationshipName(input.sourceEntityName, input.targetEntityName);
    const summary = `Updated relationship ${name} (${relationshipSummary(relationship)})`;
    return {
      success: true,
      changeKind: 'updated',
      elementType: 'relationship',
      name,
      packageName: ends.homePackage,
      summary,
      message: summary,
    };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}

export async function executeDeleteRelationship(
  input: DeleteRelationshipInput,
  services: MutationServices,
): Promise<MutationResult> {
  try {
    // Resolve endpoints against the stated home package first so the uuid
    // match is unambiguous. The relationship lives under input.packageName.
    let src: { entity: Entity; packageName: string } | null;
    let tgt: { entity: Entity; packageName: string } | null;
    try {
      src = await services.serviceService.findEntityAcrossPackages(input.sourceEntityName, input.packageName);
    } catch (e) {
      return fail(`Source: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!src) return fail(`Source entity "${input.sourceEntityName}" not found in any package.`);
    try {
      tgt = await services.serviceService.findEntityAcrossPackages(input.targetEntityName, input.packageName);
    } catch (e) {
      return fail(`Target: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!tgt) return fail(`Target entity "${input.targetEntityName}" not found in any package.`);

    const found = await findRelationship(
      input.packageName,
      src.entity.uuid,
      tgt.entity.uuid,
      input.sourceEntityName,
      input.targetEntityName,
      input.relationshipId,
      services,
    );
    if ('success' in found) return found;

    const result = await services.serviceService.deleteRelationship(input.packageName, found.uuid);
    if (!result.success) return fail(result.errors.join('; ') || 'Failed to delete relationship.');

    const name = relationshipName(input.sourceEntityName, input.targetEntityName);
    const summary = `Deleted relationship ${name}`;
    return {
      success: true,
      changeKind: 'deleted',
      elementType: 'relationship',
      name,
      packageName: input.packageName,
      summary,
      navigate: `/packages/${input.packageName}`,
      message: summary,
    };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}
