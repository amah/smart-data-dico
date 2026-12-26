import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import Menu from '../Menu';

it('gives the focus back to its button on Escape', () => {
  render(<Menu trigger={({ toggle }) => <button type="button" onClick={toggle}>More</button>}><button type="button">Rename</button></Menu>);
  fireEvent.click(screen.getByText('More'));
  screen.getByText('Rename').focus();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByText('Rename')).not.toBeInTheDocument();
  expect(screen.getByText('More')).toHaveFocus();
});
