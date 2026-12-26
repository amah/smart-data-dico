import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { umlApi } from '../../../services/api';
import type { SystemModel } from '../../../types/system';
import SystemFlatTable from '../../SystemFlatTable';
import SystemDiagram from '../SystemDiagram';

vi.mock('../../../services/api', () => ({
  umlApi: { getSystem: vi.fn(), saveSystemElement: vi.fn(), deleteSystemElement: vi.fn(), getPackages: vi.fn() },
}));
const api = vi.mocked(umlApi);

const model: SystemModel = {
  canHold: true, interfaces: [], classes: [],
  elements: [
    { id: 'a', metaclass: 'Actor', name: 'Customer', package: 'sales' },
    { id: 'u', metaclass: 'UseCase', name: 'Place an order', package: 'sales', extensionPoints: ['pay'] },
    { id: 'v', metaclass: 'UseCase', name: 'Sign in', package: 'users' },
  ],
  links: [{ id: 'l', metaclass: 'Association', package: 'sales', memberEnds: [{ type: { id: 'a', name: 'Customer' } }, { type: { id: 'u', name: 'Place an order' } }] }],
};
const Address = () => { const { pathname, search } = useLocation(); return <output>{pathname + search}</output>; };
const show = (at: string) => render(
  <MemoryRouter initialEntries={[at]}>
    <Routes><Route path="/flat/use-cases" element={<SystemFlatTable view="use-case" />} /><Route path="*" element={null} /></Routes><Address />
  </MemoryRouter>,
);

beforeEach(() => {
  vi.clearAllMocks();
  api.getSystem.mockResolvedValue(model);
  api.getPackages.mockResolvedValue({ packages: [], dependencies: [] } as never);
  api.saveSystemElement.mockResolvedValue('u');
});

it('opens the details of a row, and follows a link in them', async () => {
  show('/flat/use-cases');
  fireEvent.click(await screen.findByRole('button', { name: 'Place an order' }));
  const details = await screen.findByRole('complementary', { name: 'Details of Place an order' });
  expect(screen.getByText('/flat/use-cases?of=u')).toBeInTheDocument();
  fireEvent.click(within(details).getByRole('button', { name: 'Customer' }));
  expect(await screen.findByRole('complementary', { name: 'Details of Customer' })).toBeInTheDocument();
});

it('saves an edit with everything the element had', async () => {
  show('/flat/use-cases?of=u');
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Buy' } });
  fireEvent.change(screen.getByLabelText('Add to Includes'), { target: { value: 'v' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(api.saveSystemElement).toHaveBeenCalledWith(expect.objectContaining({ id: 'u', metaclass: 'UseCase', package: 'sales', name: 'Buy', includes: ['v'], linked: ['a'], extensionPoints: ['pay'] })));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

it('keeps the form open and says why when the server refuses', async () => {
  api.saveSystemElement.mockRejectedValue({ response: { data: { message: 'There is already a use case with this name.' } } });
  show('/flat/use-cases?of=u');
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('already a use case');
});

it('says what a deletion takes with it', async () => {
  show('/flat/use-cases?of=u');
  fireEvent.click(await screen.findByRole('button', { name: 'Delete…' }));
  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveTextContent('its relations with Customer');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Delete use case' }));
  await waitFor(() => expect(api.deleteSystemElement).toHaveBeenCalledWith('u'));
});

it('says how to get them in a project of the earlier format', async () => {
  api.getSystem.mockResolvedValue({ elements: [], links: [], interfaces: [], classes: [], canHold: false });
  render(<MemoryRouter><SystemDiagram view="component" /></MemoryRouter>);
  expect(await screen.findByText(/Convert to UML/)).toBeInTheDocument();
});
