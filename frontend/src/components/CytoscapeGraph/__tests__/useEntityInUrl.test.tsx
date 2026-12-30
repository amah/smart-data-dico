import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import { useState } from 'react';
import { headless } from '../../../test/headlessDiagram';
import type { DiagramView } from '../../../diagram';
import { useEntityInUrl } from '../useEntityInUrl';
import type { InfoPanelData } from '../CytoscapeGraph.types';

const node = (id: string, service: string, label: string) => ({ id, service, label, type: 'entity' });
const graph = () => headless([node('1', 'orders', 'Order'), node('2', 'users', 'User')]);
const details = (service: string, label: string): InfoPanelData => ({ type: 'node', service, label });

function Harness({ view, onFocus }: { view: DiagramView; onFocus: (id: string) => void }) {
  const [panel, setPanel] = useState<InfoPanelData | null>(null);
  const [focus] = useState(() => (id: string) => {
    onFocus(id);
    const { item } = view.box(id)!;
    setPanel(details(item.service, item.label));
  });
  useEntityInUrl(view, panel, setPanel, focus);
  const { search } = useLocation();
  return (
    <>
      <output>{panel?.label ?? 'none'} {decodeURIComponent(search)}</output>
      <button onClick={() => setPanel(details('users', 'User'))}>open User</button>
      <button onClick={() => setPanel({ type: 'edge', label: 'r' })}>open edge</button>
      <Link to="?entity=orders/Order">go to Order</Link>
      <Link to="?">nothing open</Link>
    </>
  );
}

function setup(address: string) {
  const { cy, view } = graph();
  const onFocus = vi.fn();
  render(<MemoryRouter initialEntries={[address]}><Harness view={view} onFocus={onFocus} /></MemoryRouter>);
  return { onFocus, settle: () => act(() => { cy.emit('layoutstop'); }) };
}
const shown = () => screen.getByRole('status').textContent;

describe('useEntityInUrl', () => {
  it('goes to the entity of the address once the layout is done', () => {
    const { onFocus, settle } = setup('/diagram?entity=orders/Order');
    expect(onFocus).not.toHaveBeenCalled();
    settle();
    expect(onFocus.mock.calls).toEqual([['1']]);
    expect(shown()).toBe('Order ?entity=orders/Order');
  });

  it('follows the details that are open, without moving the diagram', async () => {
    const { onFocus, settle } = setup('/diagram');
    settle();
    await userEvent.click(screen.getByText('open User'));
    await waitFor(() => expect(shown()).toBe('User ?entity=users/User'));
    await userEvent.click(screen.getByText('open edge'));
    await waitFor(() => expect(shown()).toBe('r '));
    expect(onFocus).not.toHaveBeenCalled();
  });

  it('follows links to another entity, or to none', async () => {
    const { settle } = setup('/diagram?entity=users/User');
    settle();
    await userEvent.click(screen.getByText('go to Order'));
    await waitFor(() => expect(shown()).toBe('Order ?entity=orders/Order'));
    await userEvent.click(screen.getByText('nothing open'));
    await waitFor(() => expect(shown()).toBe('none '));
  });

  it('ignores an entity that is not in the diagram', () => {
    const { onFocus, settle } = setup('/diagram?entity=orders/Gone');
    settle();
    expect(onFocus).not.toHaveBeenCalled();
  });
});
