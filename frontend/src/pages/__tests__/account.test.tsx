import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import Login from '../../components/Login';
import { authApi } from '../../services/api';
import Profile from '../Profile';

vi.mock('../../hooks/useAppMode', () => ({ useAppMode: () => ({ mode: 'server' }) }));

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const refusal = (message: string) => ({ response: { data: { message } } });

beforeEach(() => { vi.restoreAllMocks(); });

it('goes back to the page that asked for the login, and says why it was refused', async () => {
  const login = vi.spyOn(authApi, 'login').mockRejectedValueOnce(refusal('Wrong username or password')).mockResolvedValue({});
  render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state: { from: { pathname: '/profile' } } }]}>
      <Routes><Route path="/login" element={<Login />} /><Route path="/profile" element={<p>the profile</p>} /></Routes>
    </MemoryRouter>,
  );
  type('Username', 'ana');
  type('Password', 'secret words');
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Wrong username or password');
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
  expect(await screen.findByText('the profile')).toBeInTheDocument();
  expect(login).toHaveBeenLastCalledWith('ana', 'secret words');
});

it('changes the password on the server, and never says so when it did not', async () => {
  vi.spyOn(authApi, 'getCurrentUser').mockResolvedValue({ id: '1', username: 'ana', role: 'viewer' });
  const change = vi.spyOn(authApi, 'changePassword').mockRejectedValueOnce(refusal("The current password isn't right")).mockResolvedValue();
  render(<MemoryRouter><Profile /></MemoryRouter>);
  await screen.findByText('ana');
  const send = () => fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
  type('Current password', 'old password 1');
  type(/^New password, /, 'new password 1');
  type('New password again', 'other password');
  send();
  expect(screen.getByRole('alert')).toHaveTextContent("isn't the same");
  expect(change).not.toHaveBeenCalled();
  type('New password again', 'new password 1');
  send();
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("The current password isn't right"));
  expect(screen.queryByRole('status')).toBeNull();
  send();
  expect(await screen.findByText(/^Password changed/)).toBeInTheDocument();
  expect(change).toHaveBeenLastCalledWith('old password 1', 'new password 1');
});
