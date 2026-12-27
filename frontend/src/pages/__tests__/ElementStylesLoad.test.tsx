import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { configApi } from '../../services/api';
import ElementStylesPage from '../ElementStylesPage';

afterEach(() => { vi.restoreAllMocks(); });

it('offers no editing when the stored styles could not be read, since saving would replace them', async () => {
  vi.spyOn(configApi, 'getElementStyles').mockResolvedValue([{ name: 'warm' }]);
  vi.spyOn(configApi, 'getStyleRules').mockResolvedValue([]);
  vi.spyOn(configApi, 'getEffectiveShapes').mockResolvedValue([]);
  vi.spyOn(configApi, 'getShapes').mockRejectedValueOnce(new Error('down')).mockResolvedValue([]);
  render(<ElementStylesPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
  expect(screen.queryByRole('button', { name: /save/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByDisplayValue('warm')).toBeInTheDocument();
});
