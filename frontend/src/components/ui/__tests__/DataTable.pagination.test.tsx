import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import DataTable from '../DataTable';

interface Row {
  id: number;
  name: string;
}

const rows: Row[] = Array.from({ length: 25 }, (_, index) => ({
  id: index + 1,
  name: `Row ${String(index + 1).padStart(2, '0')}`,
}));

describe('DataTable pagination', () => {
  it('mounts only one page and navigates without losing the total', async () => {
    const user = userEvent.setup();
    render(
      <DataTable<Row>
        columns={[{ key: 'name', header: 'Name', sortable: true }]}
        rows={rows}
        getRowKey={row => row.id}
        pageSize={10}
      />,
    );

    expect(screen.getAllByRole('row')).toHaveLength(11); // header + 10 data rows
    expect(screen.getByText('1–10 of 25')).toBeInTheDocument();
    expect(screen.getByText('Row 01')).toBeInTheDocument();
    expect(screen.queryByText('Row 11')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByText('11–20 of 25')).toBeInTheDocument();
    expect(screen.getByText('Row 11')).toBeInTheDocument();
    expect(screen.queryByText('Row 01')).not.toBeInTheDocument();
  });

  it('sorts the complete row set before slicing the active page', async () => {
    const user = userEvent.setup();
    render(
      <DataTable<Row>
        columns={[{ key: 'name', header: 'Name', sortable: true }]}
        rows={[...rows].reverse()}
        getRowKey={row => row.id}
        pageSize={10}
      />,
    );

    await user.click(screen.getByText('Name'));

    const renderedNames = screen.getAllByText(/^Row /).map(node => node.textContent);
    expect(renderedNames).toEqual(rows.slice(0, 10).map(row => row.name));
  });
});
