import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ConvertToUml, { CONVERT_EVENT } from '../ConvertToUml';
import { projectApi } from '../../services/api';

vi.mock('../../services/api', () => ({ projectApi: { get: vi.fn(), planConversion: vi.fn(), convert: vi.fn() } }));
const api = vi.mocked(projectApi);
const plan = { name: 'shop', packages: 1, classes: 3, associations: 2, added: [], replaced: ['dico.config.json'], notes: [], modelErrors: [], blockers: [] };

describe('ConvertToUml', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    api.get.mockResolvedValue({ path: '/shop', format: 'dictionary' });
    api.planConversion.mockResolvedValue(plan);
  });

  it('shows nothing for a UML project', async () => {
    api.get.mockResolvedValue({ path: '/shop', format: 'uml' });
    render(<ConvertToUml />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('converts only after showing what will happen', async () => {
    api.convert.mockResolvedValue({ ...plan, backup: '.dico/backups/now' });
    render(<ConvertToUml />);
    fireEvent.click(await screen.findByRole('button', { name: 'Convert to UML…' }));
    await screen.findByText(/1 package, 3 classes, 2 associations/);
    expect(api.convert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Convert' }));
    await screen.findByText('.dico/backups/now');
  });

  it('offers no conversion that would lose something', async () => {
    api.planConversion.mockResolvedValue({ ...plan, blockers: ['This would be lost: x'] });
    render(<ConvertToUml />);
    fireEvent.click(await screen.findByRole('button', { name: 'Convert to UML…' }));
    expect((await screen.findByRole('alert')).textContent).toContain('This would be lost: x');
    expect(screen.queryByRole('button', { name: 'Convert' })).toBeNull();
  });

  it('says why converting failed', async () => {
    api.convert.mockRejectedValue({ response: { data: { message: 'put back as it was' } } });
    render(<ConvertToUml />);
    fireEvent.click(await screen.findByRole('button', { name: 'Convert to UML…' }));
    await screen.findByText(/1 package/);
    fireEvent.click(screen.getByRole('button', { name: 'Convert' }));
    expect((await screen.findByRole('alert')).textContent).toBe('put back as it was');
  });

  it('can be put off, and is still in the project menu', async () => {
    const { unmount } = render(<ConvertToUml />);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    unmount();
    api.get.mockClear();
    render(<ConvertToUml />);
    await waitFor(() => expect(api.get).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole('region')).toBeNull();
    act(() => { window.dispatchEvent(new Event(CONVERT_EVENT)); });
    await screen.findByText(/1 package/);
  });
});
