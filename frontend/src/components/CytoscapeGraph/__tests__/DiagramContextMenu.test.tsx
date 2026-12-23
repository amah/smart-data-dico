import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DiagramContextMenu from '../DiagramContextMenu';

function Harness({ onConnect = vi.fn() }: { onConnect?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Before</button>
      {open && (
        <DiagramContextMenu x={10} y={10} entityLabel="Order" onConnect={onConnect} onOpen={vi.fn()} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

describe('DiagramContextMenu', () => {
  it('works from the keyboard', async () => {
    const onConnect = vi.fn();
    render(<Harness onConnect={onConnect} />);
    await userEvent.click(screen.getByText('Before'));

    expect(screen.getByRole('menuitem', { name: 'Connect to...' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Open entity' })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(onConnect).toHaveBeenCalledOnce();
  });

  it('closes on Esc alone and gives focus back', async () => {
    const otherEsc = vi.fn();
    document.addEventListener('keydown', otherEsc);
    render(<Harness />);
    await userEvent.click(screen.getByText('Before'));
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByText('Before')).toHaveFocus();
    expect(otherEsc).not.toHaveBeenCalled();
    document.removeEventListener('keydown', otherEsc);
  });

  it('closes on a press outside and keeps the browser menu away', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('Before'));
    expect(fireEvent.contextMenu(screen.getByRole('menu'))).toBe(false);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
