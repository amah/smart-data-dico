import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { entityApi, relationshipApi, servicesApi } from '../../services/api';
import { Cardinality, type Entity, type Package, type Relationship } from '../../types';
import { useFetchGraphData } from '../useFetchGraphData';

vi.mock('../../services/api', () => ({
  entityApi: { getAllPackages: vi.fn() },
  servicesApi: {
    getAllServices: vi.fn(),
    getServiceEntities: vi.fn(),
    getEntitySchema: vi.fn(),
  },
  relationshipApi: { getPackageRelationships: vi.fn() },
}));

const entity = (uuid: string, name: string): Entity => ({
  uuid,
  name,
  attributes: [],
});

describe('useFetchGraphData organization scope', () => {
  beforeEach(() => vi.clearAllMocks());

  it('builds the full graph from one bulk package request', async () => {
    const source = entity('source-id', 'Source');
    const target = entity('target-id', 'Target');
    const relationship: Relationship = {
      uuid: 'relationship-id',
      description: 'Source to target',
      source: { entity: source.uuid, cardinality: Cardinality.ONE },
      target: { entity: target.uuid, cardinality: Cardinality.MANY },
    };
    const packages: Package[] = [{
      id: 'root-id',
      name: 'root',
      entities: [source],
      relationships: [relationship],
      subPackages: [{
        id: 'child-id',
        name: 'child',
        entities: [target],
        relationships: [],
      }],
    }];
    vi.mocked(entityApi.getAllPackages).mockResolvedValue(packages);

    const { result } = renderHook(() => useFetchGraphData());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(entityApi.getAllPackages).toHaveBeenCalledTimes(1);
    expect(servicesApi.getAllServices).not.toHaveBeenCalled();
    expect(servicesApi.getServiceEntities).not.toHaveBeenCalled();
    expect(relationshipApi.getPackageRelationships).not.toHaveBeenCalled();
    expect(result.current.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: source.uuid, service: 'root' }),
      expect.objectContaining({ id: target.uuid, service: 'root/child' }),
    ]));
    expect(result.current.edges).toEqual([
      expect.objectContaining({
        id: relationship.uuid,
        source: source.uuid,
        target: target.uuid,
      }),
    ]);
    expect(result.current.services).toEqual(['root', 'root/child']);
  });
});
