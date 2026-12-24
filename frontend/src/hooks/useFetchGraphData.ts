import { aggregationOf } from '../utils/uml';
import { useState, useEffect } from 'react';
import { entityApi, servicesApi, relationshipApi } from '../services/api';
import type { Entity, Relationship, GraphNode, GraphEdge, Package } from '../types';

interface FetchGraphDataResult {
  nodes: GraphNode[];
  edges: GraphEdge[];
  loading: boolean;
  error: string | null;
  services: string[];
}

export function useFetchGraphData(service?: string, entity?: string): FetchGraphDataResult {
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [services, setServices] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      try {
        setLoading(true);
        setError(null);

        const allEntities: Entity[] = [];
        const allRelationships: Relationship[] = [];
        const entityServiceMap: Record<string, string> = {};
        const serviceList: string[] = [];

        if (service && entity) {
          // Single entity + its relationships
          const entityResponse = await servicesApi.getEntitySchema(service, entity);
          const mainEntity = entityResponse.data;
          allEntities.push(mainEntity);
          entityServiceMap[mainEntity.uuid] = service;
          serviceList.push(service);

          try {
            const rels = await relationshipApi.getPackageRelationships(service);
            allRelationships.push(...rels);

            // Fetch related entities
            const relatedUuids = new Set<string>();
            rels.forEach((rel) => {
              if (!rel.source || !rel.target) return; // skip malformed (no source/target)
              if (rel.source.entity === mainEntity.uuid) relatedUuids.add(rel.target.entity);
              if (rel.target.entity === mainEntity.uuid) relatedUuids.add(rel.source.entity);
            });

            if (relatedUuids.size > 0) {
              const svcEntitiesResp = await servicesApi.getServiceEntities(service);
              const svcEntities = (svcEntitiesResp.data || []) as Entity[];
              for (const e of svcEntities) {
                if (relatedUuids.has(e.uuid) && !allEntities.find((x) => x.uuid === e.uuid)) {
                  allEntities.push(e);
                  entityServiceMap[e.uuid] = service;
                }
              }
            }
          } catch {
            // Relationships may not exist
          }
        } else if (service) {
          // All entities for one service
          const entitiesResponse = await servicesApi.getServiceEntities(service);
          const svcEntities = (entitiesResponse.data || []) as Entity[];
          allEntities.push(...svcEntities);
          svcEntities.forEach((e) => { entityServiceMap[e.uuid] = service; });
          serviceList.push(service);

          try {
            const rels = await relationshipApi.getPackageRelationships(service);
            allRelationships.push(...rels);
          } catch {
            // ok
          }
        } else {
          // Organization scope already has a bulk package-hierarchy endpoint.
          // The previous implementation fanned out to two requests per package,
          // making graph loading O(package count) HTTP round-trips (#220).
          const packages = await entityApi.getAllPackages();
          const collect = (pkg: Package, parentPath: string[] = []) => {
            const packagePath = [...parentPath, pkg.name];
            const serviceName = packagePath.join('/');
            const entities = pkg.entities ?? [];
            allEntities.push(...entities);
            allRelationships.push(...(pkg.relationships ?? []));
            entities.forEach((e) => { entityServiceMap[e.uuid] = serviceName; });
            serviceList.push(serviceName);
            for (const child of pkg.subPackages ?? []) collect(child, packagePath);
          };
          for (const pkg of packages) collect(pkg);
        }

        if (cancelled) return;

        // Build graph nodes
        const graphNodes: GraphNode[] = allEntities.map((e) => ({
          id: e.uuid,
          label: e.name,
          type: 'entity' as const,
          service: entityServiceMap[e.uuid] || '',
          data: e,
        }));

        // Build graph edges
        const entityUuids = new Set(allEntities.map((e) => e.uuid));
        const entityByUuid = new Map(allEntities.map(e => [e.uuid, e]));
        const graphEdges: GraphEdge[] = allRelationships
          .filter((rel) => rel.source && rel.target && entityUuids.has(rel.source.entity) && entityUuids.has(rel.target.entity))
          .map((rel) => {
            const srcEntity = entityByUuid.get(rel.source.entity);
            const tgtEntity = entityByUuid.get(rel.target.entity);
            // Symmetric `ends[]` shape (#99) is canonical when present; fall back
            // to the legacy `source.name` / `target.name` so older relationships
            // still surface their role labels.
            const endA = rel.ends?.[0];
            const endB = rel.ends?.[1];
            const sourceName = (endA?.role ?? rel.source.name) || undefined;
            const targetName = (endB?.role ?? rel.target.name) || undefined;
            return {
              id: rel.uuid,
              source: rel.source.entity,
              target: rel.target.entity,
              label: rel.description || `${srcEntity?.name || '?'} -> ${tgtEntity?.name || '?'}`,
              sourceCardinality: rel.source.cardinality,
              targetCardinality: rel.target.cardinality,
              sourceMultiplicity: rel.source.multiplicity,
              targetMultiplicity: rel.target.multiplicity,
              sourceAggregation: aggregationOf(endA ?? rel.source),
              targetAggregation: aggregationOf(endB ?? rel.target),
              sourceName,
              targetName,
              // Carry the relationship's metadata through to the diagram (#183).
              // Logical/physical views read `orm.*` keys and match against FK
              // constraints; the structural view ignores it.
              metadata: rel.metadata,
            };
          });

        setNodes(graphNodes);
        setEdges(graphEdges);
        setServices(serviceList);
      } catch (err: any) {
        if (!cancelled) {
          setError(err.message || 'Failed to fetch graph data');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchData();
    return () => { cancelled = true; };
  }, [service, entity]);

  return { nodes, edges, loading, error, services };
}
