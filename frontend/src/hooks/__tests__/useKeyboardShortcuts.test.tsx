import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { AppLook } from '../../look';
import { useKeyboardShortcuts } from '../useKeyboardShortcuts';

function Pages({ save }: { save: () => void }) {
  const { showHelp } = useKeyboardShortcuts(true);
  return <><button type="submit" onClick={save}>Save</button><output>{showHelp ? 'help' : ''}</output></>;
}

it('presses only its own buttons, and leaves the keys of the host alone', () => {
  const [send, save] = [vi.fn(), vi.fn()];
  render(<MemoryRouter><button type="submit" onClick={send}>Send</button><AppLook><Pages save={save} /></AppLook></MemoryRouter>);

  expect(fireEvent.keyDown(screen.getByText('Send'), { key: 's', ctrlKey: true })).toBe(true); // not prevented
  fireEvent.keyDown(screen.getByText('Send'), { key: '?' });
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole('status').textContent).toBe('');

  fireEvent.keyDown(document.body, { key: 's', ctrlKey: true });
  fireEvent.keyDown(screen.getByText('Save'), { key: 's', ctrlKey: true });
  expect(save).toHaveBeenCalledTimes(2);
  expect(send).not.toHaveBeenCalled();
});

it('works on the whole page when the app is alone', () => {
  const save = vi.fn();
  render(<MemoryRouter><Pages save={save} /></MemoryRouter>);
  fireEvent.keyDown(document.body, { key: 's', ctrlKey: true });
  fireEvent.keyDown(document, { key: '?' });
  expect(save).toHaveBeenCalledOnce();
  expect(screen.getByRole('status').textContent).toBe('help');
});
