import { expect, it } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '../../test/setup';
import { useStereotypeMetadata } from '../useStereotypeMetadata';

it('gives a field shared by several stereotypes one column, but lists it under each', async () => {
  const field = { name: 'bounded-context', type: 'string' };
  server.use(http.get('/api/stereotypes', () => HttpResponse.json({ data: [
    { id: 'aggregate-root', name: 'Aggregate Root', appliesTo: 'entity', metadataDefinitions: [field] },
    { id: 'priced', name: 'Priced', specializes: 'aggregate-root', appliesTo: 'entity', metadataDefinitions: [field, { name: 'currency', type: 'string' }] },
  ] })));
  const { result } = renderHook(() => useStereotypeMetadata('entity'));
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.allColumns.map((c) => c.name)).toEqual(['bounded-context', 'currency']);
  expect(result.current.columnsByStereotype.priced).toHaveLength(2);
});
