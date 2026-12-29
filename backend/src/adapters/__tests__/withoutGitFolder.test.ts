import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import request from 'supertest';
import { withoutGitFolder } from '../EntityFileAdapter.js';

jest.mock('../../utils/logger');

let dir: string;
const app = express();

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-git-'));
  fs.mkdirSync(path.join(dir, '.git'));
  fs.writeFileSync(path.join(dir, '.git', 'config'), 'password');
  fs.writeFileSync(path.join(dir, '.gitignore'), 'x');
  fs.writeFileSync(path.join(dir, 'a.yaml'), 'a: 1');
  const { WorkspaceManager, FileRouter } = await import('@hamak/filesystem-server-impl' as string);
  const manager = new (withoutGitFolder(WorkspaceManager))({ d: '.' }, { baseDirectory: dir });
  app.use(express.json(), new FileRouter(manager, {}).router);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

it.each([
  ['get', '/d/read/.git/config'],
  ['get', '/d/binary/.git/config'],
  ['get', '/d/files/.git'],
  ['get', '/d/read/%2Egit/config'],
  ['get', '/d/read/a/..%2F.git/config'],
  ['put', '/d/put/.git/config'],
  ['put', '/d/put/.GIT/config'],
  ['put', '/d/put/GIT~1/config'],
  ['put', '/d/put/.git./config'],
  ['put', '/d/binary/.git/config'],
  ['post', '/d/mkdir/sub/.git/hooks'],
  ['delete', '/d/delete/.git'],
] as const)('refuses %s %s', async (method, url) => {
  const answer = await request(app)[method](url).send({ content: 'eA==' });
  expect(answer.status).toBe(403);
  expect(fs.readFileSync(path.join(dir, '.git', 'config'), 'utf8')).toBe('password');
});

it.each([
  ['copy', ['.git', 'config'], ['b.txt']],
  ['move', ['a.yaml'], ['.git', 'hooks']],
])('refuses to %s %s to %s', async (operation, source, destination) => {
  expect((await request(app).post(`/d/${operation}`).send({ source, destination })).status).toBe(403);
});

it('leaves everything else alone', async () => {
  expect((await request(app).get('/d/read/.gitignore')).body.content).toBe('x');
  expect((await request(app).post('/d/copy').send({ source: ['a.yaml'], destination: ['b.yaml'] })).status).toBe(200);
  expect((await request(app).get('/d/read/../../x')).status).not.toBe(200);
});
