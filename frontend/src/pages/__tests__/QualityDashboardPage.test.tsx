import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { startModel } from '../../model/access';
import { sourceFrom } from '../../model/operations';
import QualityDashboardPage from '../QualityDashboardPage';

const run = vi.fn();

const order = { uuid: 'o', name: 'Order', metaclass: 'Class' };
const buy = { uuid: 'u', name: 'Buy', metaclass: 'UseCase' };
const scored = { descriptionFilled: false, attributeCount: 0, attributeDescriptionRate: 100, stereotypeCompliant: true, hasRelationships: true, score: 70 };
const packageOf = (name: string, findingCount: number, entities: object[]) =>
  ({ name, entityCount: entities.length, descriptionCoverage: 40, metadataCoverage: 100, relationshipCoverage: 90, overallScore: 70, findingCount, entities });
const report = {
  overall: 70, totalEntities: 2, totalAttributes: 0,
  packages: [packageOf('sales', 2, [{ ...order, ...scored }, { ...buy, ...scored }]), packageOf('stock', 0, [])],
  findings: [
    { severity: 'error', message: "has type 'Money', which can't be found", package: 'sales', element: order, at: 'sales::Order::total' },
    { severity: 'advice', message: 'has no description', package: 'sales', element: buy },
  ],
};
const show = (address: string) => render(<MemoryRouter initialEntries={[address]}><QualityDashboardPage /></MemoryRouter>);

beforeEach(() => { run.mockReset(); run.mockResolvedValue(report); startModel(sourceFrom({ 'quality.report': run })); });

it('goes from the score of a package to what to improve in it', async () => {
  show('/quality');
  fireEvent.click(await screen.findByRole('button', { name: 'Show 2 things to improve in sales' }));
  expect(await screen.findByText(/Has no description/)).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Show' })).toHaveValue('findings');
  expect(screen.getByRole('combobox', { name: 'Filter by package' })).toHaveValue('sales');
});

it('leads to the page of each kind of element', async () => {
  show('/quality?view=findings');
  expect(await screen.findByRole('link', { name: 'Order' })).toHaveAttribute('href', '/packages/sales/entities/Order');
  expect(screen.getByRole('link', { name: 'Buy' })).toHaveAttribute('href', '/flat/use-cases?package=sales&of=u');
});

it('shows the elements of a package under it', async () => {
  show('/quality');
  fireEvent.click(await screen.findByRole('button', { name: 'Elements of sales' }));
  expect(within(screen.getByRole('table', { name: 'Scores by package' })).getByRole('link', { name: 'Buy' })).toBeInTheDocument();
});

it('can be tried again after a failure', async () => {
  run.mockRejectedValueOnce(new Error('down'));
  show('/quality');
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('All packages')).toBeInTheDocument();
});

it('has everything about a finding in two columns on a phone', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
  show('/quality?view=findings');
  const link = await screen.findByRole('link', { name: 'Order' });
  expect(screen.getAllByRole('columnheader').map((head) => head.textContent)).toEqual(['Severity', 'What to improve']);
  expect(link.closest('[role=cell]')).toHaveTextContent("OrderHas type 'Money', which can't be found · sales::Order::totalClass in sales");
  fireEvent.change(screen.getAllByPlaceholderText('filter…')[1], { target: { value: 'buy' } });
  expect(screen.queryByRole('link', { name: 'Order' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Buy' })).toBeInTheDocument();
  vi.unstubAllGlobals();
});
