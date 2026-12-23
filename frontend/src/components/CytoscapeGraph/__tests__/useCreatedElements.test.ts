import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { GraphEdge, GraphNode } from '../../../types';
import { useCreatedElements } from '../useCreatedElements';

const node = (id: string): GraphNode => ({ id, label: id, type: 'entity', service: 'orders' });
const edge = (id: string, source: string, target: string): GraphEdge => ({ id, source, target, label: id });
const noEdges: GraphEdge[] = [];
const setup = (nodes: GraphNode[]) =>
  renderHook(({ fetched }) => useCreatedElements(fetched, noEdges), { initialProps: { fetched: nodes } });

describe('useCreatedElements', () => {
  it('includes created items in the next rebuild without causing one', () => {
    const { result } = setup([node('a')]);
    const before = result.current.withCreated;
    act(() => {
      result.current.addNode(node('b'));
      result.current.addEdge(edge('ab', 'a', 'b'));
    });

    expect(result.current.withCreated).toBe(before);
    expect(result.current.withCreated().nodes.map((n) => n.id)).toEqual(['a', 'b']);
    expect(result.current.withCreated().edges.map((e) => e.id)).toEqual(['ab']);
  });

  it('draws the first entity of an empty diagram', () => {
    const { result } = setup([]);
    const before = result.current.withCreated;
    act(() => result.current.addNode(node('a')));

    expect(result.current.withCreated).not.toBe(before);
    expect(result.current.withCreated().nodes).toHaveLength(1);
  });

  it('starts afresh when other data is fetched', () => {
    const { result, rerender } = setup([node('a')]);
    act(() => result.current.addNode(node('b')));
    rerender({ fetched: [node('x')] });
    expect(result.current.withCreated().nodes.map((n) => n.id)).toEqual(['x']);
  });

  it('leaves out a relationship whose entity is not on the diagram', () => {
    const { result } = setup([node('a')]);
    act(() => result.current.addEdge(edge('az', 'a', 'z')));
    expect(result.current.withCreated().edges).toHaveLength(0);
  });
});
