import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import TableHeader from '../TableHeader';
import { AddMenu } from '../ui';

const show = (shown: number, total: number, choices: Parameters<typeof AddMenu>[0]['choices']) => {
  const onSearch = vi.fn();
  render(
    <MemoryRouter initialEntries={['/flat/use-cases']}>
      <TableHeader title="Use cases" shown={shown} total={total} search="" onSearch={onSearch}><AddMenu choices={choices} /></TableHeader>
    </MemoryRouter>,
  );
  return onSearch;
};

it('has the path, the count and the search in one place', () => {
  const onSearch = show(2, 6, [{ label: 'Add component', onChoose: vi.fn() }]);
  expect(screen.getByRole('heading', { level: 1, name: 'Use cases' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('2 of 6');
  fireEvent.change(screen.getByRole('textbox', { name: 'Search use cases' }), { target: { value: 'order' } });
  expect(onSearch).toHaveBeenCalledWith('order');
});

it('says a number once when nothing is filtered out', () => {
  show(6, 6, [{ label: 'Add component', onChoose: vi.fn() }]);
  expect(screen.getByRole('status').textContent).toBe('6');
});

it('asks what to add when there is a choice', () => {
  const addActor = vi.fn();
  show(6, 6, [{ label: 'Add use case', onChoose: vi.fn() }, { label: 'Add actor', onChoose: addActor }]);
  fireEvent.click(screen.getByRole('button', { name: 'Add…' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add actor' }));
  expect(addActor).toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Add use case' })).not.toBeInTheDocument();
});
