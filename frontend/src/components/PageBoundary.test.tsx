import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import PageBoundary from './PageBoundary';

it('shows that a page failed, and the next page', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const Fails = () => { throw new Error('not loaded'); };
  const { rerender } = render(<PageBoundary page="/a"><Fails /></PageBoundary>);
  expect(screen.getByRole('alert')).toHaveTextContent('This page could not be shown');
  rerender(<PageBoundary page="/b"><p>Another page</p></PageBoundary>);
  expect(screen.getByText('Another page')).toBeInTheDocument();
  error.mockRestore();
});
