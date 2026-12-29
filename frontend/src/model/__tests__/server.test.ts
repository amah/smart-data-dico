import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { server } from '../../test/setup';
import { model } from '../access';

it('gives the reasons of our server', async () => {
  server.use(
    http.delete('/api/services/orders/entities/Order', () => HttpResponse.json({ message: 'Line refers to Order.' }, { status: 409 })),
    http.put('/api/config/types', () => HttpResponse.json({ errors: ['email: no base type', 'x: circular'] }, { status: 400 })),
    http.put('/api/config/hide-rules', () => HttpResponse.error()),
  );
  expect(await model().change('classes.delete', ['orders', 'Order'])).toEqual({ saved: false, refusal: { kind: 'conflict', reason: 'Line refers to Order.' } });
  expect(await model().change('settings.saveTypes', [[]])).toEqual({
    saved: false, refusal: { kind: 'invalid', reason: 'email: no base type', details: ['email: no base type', 'x: circular'] },
  });
  expect(await model().change('settings.saveHideRules', [[]])).toMatchObject({ saved: false, refusal: { kind: 'unavailable', reason: expect.stringMatching(/does not answer/) } });
});

it('gives the value itself, however the route wraps it', async () => {
  const order = { uuid: '1', name: 'Order', attributes: [] };
  server.use(
    http.get('/api/services/orders/entities', () => HttpResponse.json([order])),
    http.post('/api/services/orders/entities', () => HttpResponse.json({ message: 'Created', data: order })),
  );
  expect(await model().read('classes.ofPackage', ['orders'])).toEqual([order]);
  expect(await model().change('classes.add', ['orders', order as never])).toEqual({ saved: true, answer: order });
});
