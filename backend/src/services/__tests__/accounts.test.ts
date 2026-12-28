import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import request from 'supertest';

jest.mock('../../utils/logger');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dico-accounts-'));
jest.spyOn(os, 'homedir').mockReturnValue(home);

/* eslint-disable @typescript-eslint/no-var-requires */
const accounts = require('../accountService') as typeof import('../accountService.js');
const authRoutes = (require('../../routes/auth.routes') as typeof import('../../routes/auth.routes.js')).default;
const { UserRole } = require('../../middleware/auth') as typeof import('../../middleware/auth.js');

const FILE = path.join(home, '.dico-app', 'storage', 'accounts.json');
const SECRET = 's'.repeat(32);
const PASSWORD = 'correct horse battery';
const env = { ...process.env };
const app = express().use(express.json(), authRoutes);
const login = (username: string, password: string) => request(app).post('/api/auth/login').send({ username, password });
const me = (token: string) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

beforeEach(() => {
  fs.rmSync(FILE, { force: true });
  process.env = { ...env, PROFILE: 'team', JWT_SECRET: SECRET };
  delete process.env.DICO_ADMIN_PASSWORD;
});
afterAll(() => {
  process.env = env;
  fs.rmSync(home, { recursive: true, force: true });
});

describe('starting a server', () => {
  it.each([undefined, '', 'change-me-in-production', 'your-secret-key'])('is refused with the secret %s', async (secret) => {
    if (secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = secret;
    await expect(accounts.prepareAccounts()).rejects.toThrow('JWT_SECRET');
  });

  it('needs nothing in the local profile', async () => {
    delete process.env.JWT_SECRET;
    process.env.PROFILE = 'local';
    expect(await accounts.prepareAccounts()).toBeUndefined();
  });

  it('has no account of its own', async () => {
    expect(await accounts.prepareAccounts()).toContain('no accounts');
    for (const name of ['admin', 'editor', 'viewer']) expect((await login(name, `${name}123`)).status).toBe(401);
  });

  it('adds the first administrator once, and keeps a changed password', async () => {
    process.env.DICO_ADMIN_PASSWORD = PASSWORD;
    await accounts.prepareAccounts();
    expect((await login('admin', PASSWORD)).body.user).toMatchObject({ username: 'admin', role: 'admin' });
    await accounts.setPassword('admin', 'another long password');
    expect(await accounts.prepareAccounts()).toBeUndefined();
    expect((await login('admin', PASSWORD)).status).toBe(401);
  });

  it('is refused with a short first password, or a file that cannot be read', async () => {
    process.env.DICO_ADMIN_PASSWORD = 'short';
    await expect(accounts.prepareAccounts()).rejects.toThrow('DICO_ADMIN_PASSWORD: The password needs at least 12');
    process.env.DICO_ADMIN_PASSWORD = PASSWORD;
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, '{ broken');
    await expect(accounts.prepareAccounts()).rejects.toThrow("accounts.json can't be read");
    expect(fs.readFileSync(FILE, 'utf8')).toBe('{ broken');
  });
});

describe('an account', () => {
  it('keeps no password that can be read, and no two with one name', async () => {
    await accounts.addAccount('Zoë', UserRole.EDITOR, PASSWORD);
    expect(fs.readFileSync(FILE, 'utf8')).not.toContain(PASSWORD);
    await expect(accounts.addAccount('zoë', UserRole.VIEWER, PASSWORD)).rejects.toThrow('already');
    await expect(accounts.addAccount('a b', UserRole.VIEWER, PASSWORD)).rejects.toThrow('user name');
    expect((await login('zoË', PASSWORD)).status).toBe(200);
    expect((await login('constructor', PASSWORD)).status).toBe(401);
  });

  it('counts as it is now for a login already open', async () => {
    await accounts.addAccount('ana', UserRole.ADMIN, PASSWORD);
    const { token } = (await login('ana', PASSWORD)).body;
    await accounts.setRole('ana', UserRole.VIEWER);
    expect((await me(token)).body.user).toEqual({ id: expect.any(String), username: 'ana', role: 'viewer' });
    accounts.removeAccount('ana');
    expect((await me(token)).status).toBe(401);
  });

  it('changes its own password, which ends its other logins', async () => {
    await accounts.addAccount('ben', UserRole.VIEWER, PASSWORD);
    const { token } = (await login('ben', PASSWORD)).body;
    const change = (currentPassword: string, newPassword: string) =>
      request(app).post('/api/auth/password').set('Authorization', `Bearer ${token}`).send({ currentPassword, newPassword });
    expect((await change('wrong', 'another long password')).body.message).toBe("The current password isn't right");
    expect((await change(PASSWORD, 'short')).body.message).toContain('at least 12');
    const changed = await change(PASSWORD, 'another long password');
    expect((await me(token)).status).toBe(401);
    expect((await me(changed.body.token)).status).toBe(200);
  });

  it('is closed for a while after ten wrong passwords', async () => {
    await accounts.addAccount('cy', UserRole.VIEWER, PASSWORD);
    const statuses = await Promise.all(Array.from({ length: 12 }, async () => (await login('cy', 'wrong')).status));
    expect(statuses.filter((s) => s === 401)).toHaveLength(10);
    expect((await login('cy', PASSWORD)).status).toBe(429);
  });
});

it('accepts no token signed with the secret this app once had by default', async () => {
  const jwt = require('jsonwebtoken') as typeof import('jsonwebtoken');
  const account = await accounts.addAccount('dee', UserRole.ADMIN, PASSWORD);
  const token = jwt.sign({ id: account.id, username: 'dee', role: 'admin' }, 'your-secret-key');
  expect((await me(token)).status).toBe(401);
  expect((await me(jwt.sign({ id: account.id }, SECRET))).status).toBe(401);
  delete process.env.JWT_SECRET;
  expect((await me(token)).status).toBe(401);
});
