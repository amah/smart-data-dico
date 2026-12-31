import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import DataTable from '../DataTable';
import type { ColumnDef } from '../DataTable.types';

interface Row { name: string; message: string }

const show = (wrap: boolean) => {
  const columns: ColumnDef<Row>[] = [{ key: 'name', header: 'Name' }, { key: 'message', header: 'Message', wrap }];
  render(<DataTable<Row> columns={columns} rows={[{ name: 'Order', message: 'A long text' }]} getRowKey={(row) => row.name} />);
  return screen.getAllByRole('cell').map((cell) => cell.style);
};

it('shows the whole text of a column that wraps, in rows that grow', () => {
  const [name, message] = show(true);
  expect(message.whiteSpace).toBe('normal');
  expect(name.whiteSpace).toBe('nowrap');
  // The other cells of the row grow with it, or their borders would end above the row's.
  for (const cell of [name, message]) expect(cell.height).toBe('');
});

it('keeps the rows of other tables at one line', () => {
  for (const cell of show(false)) {
    expect(cell.whiteSpace).toBe('nowrap');
    expect(cell.minHeight).toBe('');
  }
});
