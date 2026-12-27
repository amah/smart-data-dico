import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { accessRules } from '../accessRules.js';

jest.mock('../../utils/logger');

const app = express();
app.use(accessRules);
app.all('*', (_req, res) => res.json({ reached: true }));
const as = (role: string) => `Bearer ${jwt.sign({ id: role, username: role, role }, process.env.JWT_SECRET || 'your-secret-key')}`;

const before = process.env.PROFILE;
beforeEach(() => { process.env.PROFILE = 'team'; });
afterAll(() => { if (before === undefined) delete process.env.PROFILE; else process.env.PROFILE = before; });

// Status without a login, as viewer, as editor and as admin.
it.each([
  ['post', '/api/auth/login', [200, 200, 200, 200]],
  ['get', '/api/status', [200, 200, 200, 200]],
  ['get', '/api/services', [200, 200, 200, 200]],
  ['post', '/api/ai/chat', [401, 200, 200, 200]],
  ['post', '/api/ai/chat/approve', [401, 200, 200, 200]],
  ['get', '/api/ai/conversations', [401, 200, 200, 200]],
  ['post', '/api/ai/prompts', [401, 403, 200, 200]],
  ['get', '/api/ai/config', [401, 403, 403, 200]],
  ['post', '/api/ai/config', [401, 403, 403, 200]],
  ['post', '/API/AI//mcp/connections/', [401, 403, 403, 200]],
  ['post', '/api/entities', [401, 403, 200, 200]],
  ['post', '/api/entities/', [401, 403, 200, 200]],
  ['post', '/api/dictionaries', [401, 403, 200, 200]],
  ['post', '/api/something-new', [401, 200, 200, 200]],
  ['get', '/fs/raw/dictionaries/read/a.yaml', [401, 200, 200, 200]],
  ['put', '/fs/raw/dictionaries/put/a.yaml', [401, 403, 200, 200]],
  ['delete', '/fs/logical/dictionaries/delete/a', [401, 403, 200, 200]],
  ['post', '/api/git/dictionaries/commit/.', [401, 403, 200, 200]],
] as const)('%s %s', async (method, path, expected) => {
  const statuses = [];
  for (const role of [undefined, 'viewer', 'editor', 'admin']) {
    const call = request(app)[method](path);
    statuses.push((await (role ? call.set('Authorization', as(role)) : call)).status);
  }
  expect(statuses).toEqual(expected);
});

it('lets everybody do everything on their own computer', async () => {
  process.env.PROFILE = 'local';
  expect((await request(app).post('/api/ai/config')).status).toBe(200);
});
