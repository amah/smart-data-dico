import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import CaseDetailPage from '../CaseDetailPage';

import { startModel } from '../../../../../model/access';
import { RefusedError, sourceFrom } from '../../../../../model/operations';

const service = { resolve: vi.fn(), upsertNode: vi.fn() };
vi.mock('../../../../../components/AreaSwitch', () => ({ default: () => null }));

const node = (path: string, more: object = {}) => ({
  entityUuid: path, entityName: path.split('/').pop(), service: 'sales', path, hopDistance: path.split('/').length - 1,
  isRoot: !path.includes('/'), isFrontier: false, isManualInclusion: false, ...more,
});
const line = node('Order/Line', { isComposition: true, navName: 'lines' });
const user = node('Order/User', { navName: 'buyer', isFrontier: true, isExpandable: true });
const caseOf = (resolvedNodes: object[], more: object = {}) => ({ uuid: 'c', name: 'Ordering', rootEntities: ['Order'], nodes: [], resolvedNodes, ...more });
const show = async () => {
  render(<MemoryRouter initialEntries={['/cases/c']}><Routes><Route path="/cases/:id" element={<CaseDetailPage />} /></Routes></MemoryRouter>);
  await screen.findByRole('link', { name: 'Order' });
};

beforeEach(() => {
  // Missing in jsdom.
  Element.prototype.scrollIntoView = vi.fn();
  service.resolve.mockReset().mockResolvedValue(caseOf([node('Order'), line, user]));
  service.upsertNode.mockReset().mockResolvedValue({});
  startModel(sourceFrom({ 'cases.resolved': service.resolve, 'cases.saveNode': service.upsertNode, 'stereotypes.all': () => [] }));
});

it('adds a linked entity, shows what it is linked to, and can undo it', async () => {
  await show();
  service.resolve.mockResolvedValue(caseOf([node('Order'), line, node('Order/User', { isManualInclusion: true }), node('Order/User/Account', { isExpandable: true })], { nodes: [{ path: 'Order/User', traverse: true }] }));
  fireEvent.click(screen.getByRole('button', { name: 'Add User to the case' }));
  expect(await screen.findByText('User is in the case. 1 more entity is linked to it.')).toBeInTheDocument();
  expect(service.upsertNode).toHaveBeenCalledWith('c', { path: 'Order/User', traverse: true });
  expect(screen.getByRole('link', { name: 'Account' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(service.upsertNode).toHaveBeenLastCalledWith('c', { path: 'Order/User', traverse: undefined, exclude: undefined }));
});

it('takes a part out, and keeps what was noted about it', async () => {
  const metadata = [{ name: 'owner', value: 'sales' }];
  service.resolve.mockResolvedValue(caseOf([node('Order'), line], { nodes: [{ path: 'Order/Line', metadata }] }));
  await show();
  expect(screen.getByText('owner: sales')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Line from the case' }));
  await waitFor(() => expect(service.upsertNode).toHaveBeenCalledWith('c', { path: 'Order/Line', traverse: false, metadata }));
});

it('keeps the tree when a change cannot be saved, and lets one try again', async () => {
  await show();
  service.upsertNode.mockRejectedValueOnce(new Error('down'));
  fireEvent.click(screen.getByRole('button', { name: 'Add User to the case' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/User is in the case/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Order' })).toBeInTheDocument();
});

it('lists what could be added, what is hidden and what is gone', async () => {
  service.resolve.mockResolvedValue(caseOf([node('Order'), user], { nodes: [{ path: 'Order/Quote', exclude: true }, { path: 'Order/Old', traverse: true }], lostPaths: ['Order/Old'] }));
  await show();
  fireEvent.click(screen.getByRole('button', { name: 'Add to case' }));
  const menu = within(screen.getByRole('dialog', { name: 'Add to the case' }));
  expect(menu.getByText('buyer of Order')).toBeInTheDocument();
  fireEvent.click(menu.getByRole('button', { name: 'Show Quote' }));
  await waitFor(() => expect(service.upsertNode).toHaveBeenCalledWith('c', { path: 'Order/Quote', exclude: undefined }));
  fireEvent.click(menu.getByRole('button', { name: 'Remove Order/Old' }));
  await waitFor(() => expect(service.upsertNode).toHaveBeenCalledWith('c', { path: 'Order/Old', exclude: undefined, traverse: undefined, metadata: undefined }));
});

it('says so when there is no such case', async () => {
  service.resolve.mockRejectedValue(new RefusedError({ kind: 'missing', reason: 'No such case' }));
  render(<MemoryRouter initialEntries={['/cases/c']}><Routes><Route path="/cases/:id" element={<CaseDetailPage />} /></Routes></MemoryRouter>);
  expect(await screen.findByText(/There is no such case/)).toBeInTheDocument();
});

it('ignores a late answer about the case shown before', async () => {
  let answer = (_: object) => {};
  service.resolve.mockImplementation((id: string) => (id === 'c' ? new Promise((done) => { answer = done; }) : Promise.resolve(caseOf([node('Invoice')], { uuid: 'd', name: 'Billing' }))));
  render(<MemoryRouter initialEntries={['/cases/c']}><Link to="/cases/d">Other case</Link><Routes><Route path="/cases/:id" element={<CaseDetailPage />} /></Routes></MemoryRouter>);
  fireEvent.click(screen.getByRole('link', { name: 'Other case' }));
  await screen.findByRole('link', { name: 'Invoice' });
  await act(async () => answer(caseOf([node('Order')])));
  expect(screen.getByRole('link', { name: 'Invoice' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Order' })).toBeNull();
});

it('says where an entity still is after it was removed in one place', async () => {
  const added = node('Order/User', { isManualInclusion: true });
  service.resolve.mockResolvedValueOnce(caseOf([node('Order'), added]));
  await show();
  service.resolve.mockResolvedValue(caseOf([node('Order'), line, node('Order/Line/User', { entityUuid: added.entityUuid })]));
  fireEvent.click(screen.getByRole('button', { name: 'Remove User from the case' }));
  expect(await screen.findByText(/still in the case, at Order\/Line\/User/)).toBeInTheDocument();
});
