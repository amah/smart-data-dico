import { expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import PackageDetails from '../PackageDetails';

const node = (name: string) => ({ name, classifierCount: 1, caseCount: 2, inside: [] });

it('says where to go from a package, what it needs, and why', async () => {
  const onSelect = vi.fn();
  const uses = [{ kind: 'association' as const, from: 'Order', to: 'User' }];
  render(
    <MemoryRouter>
      <PackageDetails
        node={node('sales')} compact={false} onClose={() => undefined} onSelect={onSelect} openDependency="users"
        graph={{ packages: [node('sales'), node('users')], dependencies: [{ from: 'sales', to: 'users', count: 60, uses }] }}
      />
    </MemoryRouter>,
  );
  expect(screen.getByRole('link', { name: 'Open its diagram' })).toHaveAttribute('href', '/diagram/sales');
  expect(screen.getByRole('link', { name: 'List its entities' })).toHaveAttribute('href', '/flat/entities?package=sales');
  expect(screen.getByText('1 entity, 2 cases')).toBeInTheDocument();
  expect(screen.getByText('and 59 more')).toBeVisible();
  expect(screen.getByText('No other package.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Show users' }));
  expect(onSelect).toHaveBeenCalledWith('users');
});
