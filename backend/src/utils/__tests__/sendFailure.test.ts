import type { Response } from 'express';
import { BackendError } from '../../storage/contract/errors.js';
import { sendFailure } from '../sendFailure.js';

it('gives the reason of a refused change, and hides other errors behind what failed', () => {
  const sent: unknown[] = [];
  const res = { status(code: number) { sent.push(code); return this; }, json(body: unknown) { sent.push(body); return this; } } as unknown as Response;
  sendFailure(res, 'Error updating', new BackendError('Two classes are called A', 'invalid-argument'));
  expect(sent).toEqual([400, { message: 'Two classes are called A', errors: ['Two classes are called A'] }]);
  sendFailure(res, 'Error updating', new Error('disk'));
  expect(sent[2]).toBe(500);
});
