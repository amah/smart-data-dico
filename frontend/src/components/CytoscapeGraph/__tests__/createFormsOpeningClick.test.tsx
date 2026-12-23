import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { stereotypeApi } from '../../../services/api';
import CreateEntityModal from '../CreateEntityModal';
import CreateRelationshipModal from '../CreateRelationshipModal';

const forms = {
  relationship: (onConfirm: () => void, onCancel: () => void) => (
    <CreateRelationshipModal sourceLabel="Order" targetLabel="Item" onConfirm={onConfirm} onCancel={onCancel} />
  ),
  entity: (onConfirm: () => void, onCancel: () => void) => (
    <CreateEntityModal packageOptions={['orders']} defaultPackage="orders" onConfirm={onConfirm} onCancel={onCancel} />
  ),
};

describe.each(Object.entries(forms))('%s form opened by a double click', (_name, form) => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('ignores the second click, then works normally', () => {
    vi.spyOn(stereotypeApi, 'getAll').mockResolvedValue([]);
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(form(onConfirm, onCancel));
    const name = screen.getAllByRole('textbox', { hidden: true })[0];
    fireEvent.change(name, { target: { value: 'Refund' } });
    const backdrop = screen.getByRole('button', { name: 'close', hidden: true });
    const create = screen.getByRole('button', { name: 'Create', hidden: true });

    now.mockReturnValue(1150); // a second tap that the browser doesn't count
    fireEvent.click(backdrop, { detail: 1 });
    now.mockReturnValue(1400); // a slow double click
    fireEvent.click(backdrop, { detail: 2 });
    fireEvent.click(create, { detail: 2 });
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();

    // A separate, quick click counts.
    fireEvent.click(create, { detail: 1 });
    expect(onConfirm).toHaveBeenCalledOnce();
    fireEvent.click(backdrop, { detail: 1 });
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('never blocks the keyboard', () => {
    vi.spyOn(stereotypeApi, 'getAll').mockResolvedValue([]);
    const onCancel = vi.fn();
    render(form(vi.fn(), onCancel));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel', hidden: true }), { detail: 0 });
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
