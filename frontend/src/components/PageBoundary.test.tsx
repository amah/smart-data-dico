import { Suspense } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { lazyPage } from '../utils/lazyPage';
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

it('loads a page again after that failed', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ default: () => <p>There it is</p> });
  const Page = lazyPage(load);
  render(<PageBoundary page="/a"><Suspense fallback="…"><Page /></Suspense></PageBoundary>);
  const again = await screen.findByRole('button', { name: 'Try again' });
  expect(load).toHaveBeenCalledOnce();
  await new Promise((done) => { setTimeout(done, 350); });
  fireEvent.click(again);
  expect(await screen.findByText('There it is')).toBeInTheDocument();
  error.mockRestore();
});
