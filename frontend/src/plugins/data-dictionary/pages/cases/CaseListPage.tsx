import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from '../../../../navigation';
import TableHeader from '../../../../components/TableHeader';
import { Button, DataTable, EmptyState, TOOL_BUTTON, type ColumnDef } from '../../../../components/ui';
import { CASE_SERVICE_TOKEN } from '../../../../kernel/tokens';
import { useService } from '../../../../kernel/useService';
import type { Case } from '../../../../types';
import { loadEntities } from '../../components/cases/caseEntities';
import type { CaseService } from '../../services/CaseService';

interface Row extends Case {
  roots: string;
  added: string;
  annotations: number;
}

const COLUMNS: ColumnDef<Row>[] = [
  { key: 'name', header: 'Case', sortable: true, filterable: true, width: 'minmax(150px, 1fr)', accessor: (c) => c.name, render: (c) => <Link to={`/cases/${c.uuid}`} className="inline-flex items-center min-h-6 max-sm:min-h-11 hover:underline" style={{ color: 'var(--accent)', fontWeight: 600 }}>{c.name}</Link> },
  { key: 'roots', header: 'Starts from', sortable: true, filterable: true, width: 'minmax(130px, 1fr)', accessor: (c) => c.roots },
  { key: 'added', header: 'Extended with', filterable: true, width: 'minmax(130px, 1fr)', accessor: (c) => c.added },
  { key: 'description', header: 'Description', filterable: true, width: 'minmax(220px, 2fr)', accessor: (c) => c.description ?? '' },
  { key: 'annotations', header: 'Annotations', sortable: true, width: 120, align: 'center', accessor: (c) => c.annotations },
];

export default function CaseListPage() {
  const caseService = useService<CaseService>(CASE_SERVICE_TOKEN);
  const navigate = useNavigate();
  const [cases, setCases] = useState<Case[] | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [problem, setProblem] = useState('');
  const [search, setSearch] = useState('');

  const load = useCallback(() => {
    setProblem('');
    caseService.getAll().then(setCases).catch(() => setProblem('Check that the server is running.'));
    loadEntities().then((all) => setNames(new Map(all.map((e) => [e.uuid, e.name])))).catch(() => {});
  }, [caseService]);
  useEffect(load, [load]);

  const rows = useMemo(() => (cases ?? []).map((c): Row => ({
    ...c,
    roots: c.rootEntities.map((id) => names.get(id) ?? '…').join(', '),
    added: (c.nodes ?? []).filter((n) => n.traverse).map((n) => n.path.split('/').pop()).join(', '),
    annotations: (c.nodes ?? []).filter((n) => n.metadata?.length).length,
  })), [cases, names]);
  const needle = search.trim().toLowerCase();
  const shown = rows.filter((c) => [c.name, c.description, c.roots, c.added].some((text) => text?.toLowerCase().includes(needle)));
  const create = () => navigate('/cases/create');

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <TableHeader title="Cases" shown={cases ? shown.length : undefined} total={cases?.length} search={search} onSearch={setSearch}>
        <Button variant="primary" icon="plus" className={TOOL_BUTTON} title="New case" onClick={create}><span className="max-sm:sr-only">New case</span></Button>
      </TableHeader>
      {problem ? <EmptyState kind="error" title="The cases could not be loaded" message={problem} action={{ label: 'Try again', onClick: load }} />
        : !cases ? <EmptyState kind="loading" message="Loading the cases…" />
          : cases.length === 0 ? <EmptyState icon="eye" title="No cases yet" message="A case shows the part of the model one business activity needs: an entity such as Order, what it is made of, and what you add to it." action={{ label: 'New case', onClick: create }} />
            : (
              <DataTable
                columns={COLUMNS}
                rows={shown}
                getRowKey={(c) => c.uuid}
                resizeKey="cases"
                stickyHeader
                maxHeight="none"
                emptyMessage={<EmptyState inline title="No case matches the search" action={{ label: 'Clear the search', onClick: () => setSearch('') }} />}
              />
            )}
    </div>
  );
}
