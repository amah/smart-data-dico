import {
  Case,
  ResolvedNode,
  ResolvedAttribute,
  ResolvedCase,
  CaseNode,
  Cardinality,
  Entity,
  MetadataEntry,
} from '../models/EntitySchema.js';
import { listCases, readCaseFile, getAllRelationships, listPackages, loadPackage } from '../utils/fileOperations.js';
import { scopeOf } from '../uml/caseScope.js';
import { logger } from '../utils/logger.js';
import { readUmlModel } from './umlModelService.js';
import { generateUUID } from '../utils/uuid.js';
import { getProjection } from '../storage/projection/ProjectionRegistry.js';
import { wsId } from '../storage/contract/types.js';
import type { LogicalPath } from '../storage/projection/LogicalProjection.js';

interface EntityInfo {
  uuid: string;
  name: string;
  service: string;
  /** Slim attribute list for display in the case tree view. */
  attributes: ResolvedAttribute[];
  /** Entity-level metadata entries (for metadata-as-columns in the tree). */
  metadata: MetadataEntry[];
}

/**
 * Flatten an Entity's attributes to the slim shape used on ResolvedNode.
 * Keeps only the fields the case tree renders, so we don't ship
 * validation/metadata/nested items for every node.
 *
 * Also honours the legacy `metadata: [{ name: 'isPrimaryKey', value: true }]`
 * shape that predates the top-level `Attribute.primaryKey` field — some
 * older sample data and imported dictionaries still use it, and the tree
 * view should flag those columns as PK without a data migration.
 */
function slimAttributes(entity: Entity): ResolvedAttribute[] {
  return (entity.attributes || []).map(a => {
    const out: ResolvedAttribute = {
      name: a.name,
      type: a.type,
      required: !!a.required,
    };
    const legacyPk = (a.metadata || []).some(
      m => m.name === 'isPrimaryKey' && m.value === true,
    );
    if (a.primaryKey || legacyPk) out.primaryKey = true;
    if (a.metadata && a.metadata.length > 0) out.metadata = a.metadata;
    return out;
  });
}

/**
 * Resolve the home package for a case so the caller can construct a
 * logical path of the form `packages/<pkg>/cases/<Name>`. Mirrors the
 * heuristic that `fileOperations.writeCaseFile` uses internally:
 *
 *   1. If a file already owns the case (lookup by uuid), use that package.
 *   2. Otherwise, use the package of the first root entity.
 *   3. Otherwise, fall back to the first package on disk.
 *   4. If nothing is found, return null.
 *
 * The projection's `writeCase` validates name vs path but does NOT enforce
 * that the path's package segment matches the on-disk owning package — the
 * underlying `writeCaseFile` is uuid-keyed and will still place the file
 * correctly even if the heuristic guessed a different package.
 */
async function resolveCaseHomePackage(c: Case): Promise<string | null> {
  const packages = await listPackages();
  // 1. Existing-owner lookup.
  for (const pkg of packages) {
    try {
      const model = await loadPackage(pkg);
      if (model.ownership.caseByUuid.has(c.uuid)) return pkg;
    } catch { /* skip */ }
  }
  // 2. First root entity's package.
  if (c.rootEntities && c.rootEntities.length > 0) {
    const rootUuid = c.rootEntities[0];
    for (const pkg of packages) {
      try {
        const model = await loadPackage(pkg);
        if (model.ownership.entityByUuid.has(rootUuid)) return pkg;
      } catch { /* skip */ }
    }
  }
  // 3. First package.
  return packages[0] || null;
}

class CaseService {
  // --- CRUD ---

  async getAll(): Promise<Case[]> {
    return listCases();
  }

  async getById(uuid: string): Promise<Case | null> {
    return readCaseFile(uuid);
  }

  async create(data: Partial<Case>): Promise<{ success: boolean; case?: Case; errors?: string[] }> {
    if (!data.name) return { success: false, errors: ['Name is required'] };
    if (!data.rootEntities?.length) return { success: false, errors: ['At least one root entity is required'] };

    const newCase: Case = {
      uuid: data.uuid || generateUUID(),
      name: data.name,
      description: data.description,
      rootEntities: data.rootEntities,
      nodes: data.nodes || [],
      maxDepth: data.maxDepth ?? 10,
      metadata: data.metadata || [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Slice 6e.1: route through the registered projection.
    const targetPackage = await resolveCaseHomePackage(newCase);
    if (!targetPackage) return { success: false, errors: ['Cannot resolve home package for case'] };
    const projection = getProjection(wsId('dictionaries'));
    const caseLogicalPath = `packages/${targetPackage}/cases/${newCase.name}` as LogicalPath;
    try {
      await projection.writeCase(caseLogicalPath, newCase);
      return { success: true, case: newCase };
    } catch (e) {
      return { success: false, errors: [`Failed to write case file: ${(e as Error).message}`] };
    }
  }

  async update(uuid: string, data: Partial<Case>): Promise<{ success: boolean; case?: Case; errors?: string[] }> {
    const existing = await readCaseFile(uuid);
    if (!existing) return { success: false, errors: ['Case not found'] };

    const updated: Case = {
      ...existing,
      name: data.name ?? existing.name,
      description: data.description ?? existing.description,
      rootEntities: data.rootEntities ?? existing.rootEntities,
      nodes: data.nodes ?? existing.nodes,
      maxDepth: data.maxDepth ?? existing.maxDepth,
      metadata: data.metadata ?? existing.metadata,
      updatedAt: new Date().toISOString(),
    };

    const targetPackage = await resolveCaseHomePackage(updated);
    if (!targetPackage) return { success: false, errors: ['Cannot resolve home package for case'] };
    const projection = getProjection(wsId('dictionaries'));
    const caseLogicalPath = `packages/${targetPackage}/cases/${updated.name}` as LogicalPath;
    try {
      await projection.writeCase(caseLogicalPath, updated);
      return { success: true, case: updated };
    } catch (e) {
      return { success: false, errors: [`Failed to write case file: ${(e as Error).message}`] };
    }
  }

  async delete(uuid: string): Promise<{ success: boolean; errors?: string[] }> {
    // Need the case to derive its logical path. `readCaseFile` scans packages
    // by uuid; the path-shape projection.deleteCase wants both pkg + name.
    const existing = await readCaseFile(uuid);
    if (!existing) return { success: false, errors: ['Case not found'] };
    const targetPackage = await resolveCaseHomePackage(existing);
    if (!targetPackage) return { success: false, errors: ['Case not found'] };
    const projection = getProjection(wsId('dictionaries'));
    const caseLogicalPath = `packages/${targetPackage}/cases/${existing.name}` as LogicalPath;
    const ok = await projection.deleteCase(caseLogicalPath);
    if (!ok) return { success: false, errors: ['Case not found'] };
    return { success: true };
  }

  // --- Node (annotation) management ---

  async upsertNode(uuid: string, node: CaseNode): Promise<{ success: boolean; errors?: string[] }> {
    const c = await readCaseFile(uuid);
    if (!c) return { success: false, errors: ['Case not found'] };

    const nodes = c.nodes || [];
    const idx = nodes.findIndex(n => n.path === node.path);
    // One that says nothing is the same as none.
    const isEmpty = node.traverse === undefined && !node.exclude && !node.metadata?.length;
    if (isEmpty) {
      if (idx < 0) return { success: true };
      nodes.splice(idx, 1);
    } else if (idx >= 0) {
      nodes[idx] = node;
    } else {
      nodes.push(node);
    }
    c.nodes = nodes;
    c.updatedAt = new Date().toISOString();

    const targetPackage = await resolveCaseHomePackage(c);
    if (!targetPackage) return { success: false, errors: ['Failed to write'] };
    const projection = getProjection(wsId('dictionaries'));
    const caseLogicalPath = `packages/${targetPackage}/cases/${c.name}` as LogicalPath;
    try {
      await projection.writeCase(caseLogicalPath, c);
      return { success: true };
    } catch {
      return { success: false, errors: ['Failed to write'] };
    }
  }

  // --- What is in it ---

  async resolve(uuid: string): Promise<ResolvedCase | null> {
    const c = await readCaseFile(uuid);
    if (!c) return null;

    const [reader, entities] = await Promise.all([readUmlModel(), this.buildEntityMap()]);
    const scope = scopeOf(reader, c.rootEntities, c.nodes, c.maxDepth);

    const resolvedNodes = scope.nodes.flatMap(({ id, path, depth, link, is, added, at }): ResolvedNode[] => {
      const info = entities.get(id);
      if (!info) return [];
      const isOut = is === 'out' || is === 'too-deep';
      const cardinality = (multiplicity = '1') => (/^(0\.\.)?1$/.test(multiplicity) ? Cardinality.ONE : Cardinality.MANY);
      return [{
        entityUuid: id,
        entityName: info.name,
        service: info.service,
        path,
        hopDistance: depth,
        isRoot: depth === 0,
        isFrontier: isOut || (is === 'in' && c.nodes?.some((n) => n.path === path && n.traverse === false) === true),
        isManualInclusion: added === true,
        ...(link && {
          isComposition: link.isPart, relation: link.relation, navName: link.name, multiplicity: link.multiplicity,
          navCardinality: { from: cardinality(link.fromMultiplicity), to: cardinality(link.multiplicity) },
        }),
        ...(is === 'out' && { isExpandable: true }),
        ...(is === 'too-deep' && { isTooDeep: true }),
        ...(is === 'elsewhere' && { alreadyAt: at }),
        attributes: info.attributes,
        metadata: info.metadata.length > 0 ? info.metadata : undefined,
      }];
    });
    return { ...c, resolvedNodes, ...(scope.lost.length > 0 && { lostPaths: scope.lost }) };
  }

  // --- Graph Data ---

  async getGraphData(uuid: string): Promise<{ nodes: any[]; edges: any[] } | null> {
    const resolved = await this.resolve(uuid);
    if (!resolved) return null;

    // Deduplicate entities for graph display (same entity shown once as node)
    const entityUuids = new Set(resolved.resolvedNodes.map(n => n.entityUuid));
    const entityMap = await this.buildEntityMap();

    const nodes = [...entityUuids].map(eUuid => {
      const info = entityMap.get(eUuid);
      const resolvedNode = resolved.resolvedNodes.find(n => n.entityUuid === eUuid && !n.alreadyAt);
      return {
        id: eUuid,
        label: info?.name || eUuid,
        type: 'entity',
        service: info?.service || '',
        isRoot: resolvedNode?.isRoot || false,
        isFrontier: resolvedNode?.isFrontier || false,
      };
    });

    // Get all relationships that connect entities within the resolved set
    const allRels = await getAllRelationships();
    const edges: any[] = [];
    for (const { relationships } of allRels) {
      for (const rel of relationships) {
        if (entityUuids.has(rel.source.entity) && entityUuids.has(rel.target.entity)) {
          edges.push({
            id: rel.uuid,
            source: rel.source.entity,
            target: rel.target.entity,
            label: rel.description || '',
            sourceCardinality: rel.source.cardinality,
            targetCardinality: rel.target.cardinality,
          });
        }
      }
    }

    return { nodes, edges };
  }

  // --- Internal helpers ---

  private async buildEntityMap(): Promise<Map<string, EntityInfo>> {
    const map = new Map<string, EntityInfo>();
    for (const service of await listPackages()) {
      // Once per package: reading each entity by itself searches the package again.
      const pkg = await loadPackage(service).catch((e) => { logger.warn(`Package ${service} is left out of the case: ${e}`); });
      for (const entity of pkg?.entities ?? []) {
        map.set(entity.uuid, { uuid: entity.uuid, name: entity.name, service, attributes: slimAttributes(entity), metadata: entity.metadata || [] });
      }
    }
    return map;
  }
}

export const caseService = new CaseService();
