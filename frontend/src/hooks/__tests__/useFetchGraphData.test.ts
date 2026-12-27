import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { umlApi } from '../../services/api';
import type { DiagramModel } from '../../types/uml';
import { useFetchGraphData } from '../useFetchGraphData';

const model = (name: string): DiagramModel => ({
  packages: ['root', 'root/child'], associations: [],
  classifiers: [{ metaclass: 'Class', id: name, name, package: 'root' }],
});

afterEach(() => { vi.restoreAllMocks(); });

it('asks once for what it draws, and for an entity only within its package', async () => {
  const get = vi.spyOn(umlApi, 'getDiagram').mockResolvedValue(model('Order'));
  const { result, rerender } = renderHook(({ s, e }: { s?: string; e?: string }) => useFetchGraphData(s, e), { initialProps: {} });
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(get).toHaveBeenCalledTimes(1);
  expect(result.current).toMatchObject({ nodes: [{ id: 'Order', service: 'root' }], edges: [], services: ['root', 'root/child'], error: null });

  rerender({ s: 'root', e: 'Order' });
  await waitFor(() => expect(get).toHaveBeenLastCalledWith({ package: 'root', classifier: 'Order' }));
});

it('ignores a slow answer for what is no longer shown', async () => {
  let finishFirst!: (m: DiagramModel) => void;
  vi.spyOn(umlApi, 'getDiagram')
    .mockReturnValueOnce(new Promise((resolve) => { finishFirst = resolve; }))
    .mockResolvedValueOnce(model('Second'));
  const { result, rerender } = renderHook(({ s }) => useFetchGraphData(s), { initialProps: { s: 'a' } });
  rerender({ s: 'b' });
  await waitFor(() => expect(result.current.nodes[0]?.id).toBe('Second'));
  finishFirst(model('First'));
  await Promise.resolve();
  expect(result.current.nodes[0].id).toBe('Second');
});

it('gives the reason the server gave', async () => {
  vi.spyOn(umlApi, 'getDiagram').mockRejectedValue({ response: { data: { message: 'Package not found' } } });
  const { result } = renderHook(() => useFetchGraphData('gone'));
  await waitFor(() => expect(result.current.error).toBe('Package not found'));
});
