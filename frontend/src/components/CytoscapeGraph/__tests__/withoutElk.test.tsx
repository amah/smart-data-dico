import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import CytoscapeToolbar from '../CytoscapeToolbar';

it('does not offer ELK in the options', async () => {
  render(
    <CytoscapeToolbar
      view={null} layoutName="dagre" layoutDirection="TB" onLayoutChange={vi.fn()} onDirectionChange={vi.fn()}
      onRunLayout={vi.fn()} onSearch={vi.fn()} layouts={[]} onSaveLayout={vi.fn()} onLoadLayout={vi.fn()} onDeleteLayout={vi.fn()}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Options' }));
  expect(screen.getByRole('button', { name: 'Dagre' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'ELK' })).toBeNull();
});
