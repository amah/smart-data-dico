import { act, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { server } from '../../test/setup';

const status = (mode: string) => http.get('/api/status', () => HttpResponse.json({ mode, profile: mode, auth: 'jwt', version: '1' }));

/** With what the app knows about the server forgotten. */
async function open() {
  vi.resetModules();
  const { default: AuthGuard } = await import('../AuthGuard');
  const { servicesApi } = await import('../../services/api');
  const [{ startModel }, { serverSource }] = await Promise.all([import('../../model/access'), import('../../model/server')]);
  startModel(serverSource);
  const read = vi.fn();
  const Page = () => { read(); return <p>the model</p>; };
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/login" element={<p>log in</p>} />
        <Route path="*" element={<AuthGuard><Page /></AuthGuard>} />
      </Routes>
    </MemoryRouter>,
  );
  return { read, servicesApi };
}

beforeEach(() => localStorage.clear());

it('asks for a login before anything of the model is read', async () => {
  server.use(status('server'));
  const { read } = await open();
  expect(await screen.findByText('log in')).toBeInTheDocument();
  expect(read).not.toHaveBeenCalled();
});

it('asks again when the server no longer accepts the login', async () => {
  localStorage.setItem('auth_token', 'token');
  server.use(status('server'), http.get('/api/auth/me', () => HttpResponse.json({ user: { id: '1', username: 'a', role: 'viewer' } })));
  const { servicesApi } = await open();
  expect(await screen.findByText('the model')).toBeInTheDocument();
  server.use(http.get('/api/services', () => new HttpResponse(null, { status: 401 })));
  await act(async () => { await servicesApi.getAllServices().catch(() => {}); });
  expect(await screen.findByText('log in')).toBeInTheDocument();
  expect(localStorage.getItem('auth_token')).toBeNull();
});

it('asks for nothing on the own computer of the user', async () => {
  server.use(status('desktop'));
  await open();
  expect(await screen.findByText('the model')).toBeInTheDocument();
});
