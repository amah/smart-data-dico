import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ProjectProblems from '../ProjectProblems';
import { projectApi } from '../../services/api';

vi.mock('../../services/api', () => ({ projectApi: { get: vi.fn() } }));
const get = vi.mocked(projectApi.get);
const show = () => render(<MemoryRouter><ProjectProblems /></MemoryRouter>);

describe('ProjectProblems', () => {
  beforeEach(() => get.mockReset());

  it('shows nothing for a project without problems', async () => {
    get.mockResolvedValue({ problems: [] });
    show();
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('names the file and goes away once it is fixed', async () => {
    get.mockResolvedValue({ problems: ['sales/Order.uml.yaml is not valid YAML: bad indentation at line 3:\n\n  x\n'] });
    show();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('sales/Order.uml.yaml is not valid YAML: bad indentation at line 3');
    get.mockResolvedValue({ problems: [] });
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
