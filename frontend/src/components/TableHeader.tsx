/** The one row above a table: the path, how many rows are shown, and the controls. */
import type { ReactNode } from 'react';
import Breadcrumbs from './Breadcrumbs';
import { Input, PageHeader } from './ui';

interface TableHeaderProps {
  title: string;
  shown?: number;
  total?: number;
  search: string;
  onSearch: (text: string) => void;
  /** The other controls. */
  children?: ReactNode;
}

export default function TableHeader({ title, shown, total, search, onSearch, children }: TableHeaderProps) {
  const label = `Search ${title.toLowerCase()}`;
  return (
    <>
      {/* The path shows it. */}
      <h1 className="sr-only">{title}</h1>
      <PageHeader
        className="pb-1"
        breadcrumb={<Breadcrumbs />}
        meta={<span role="status" className="whitespace-nowrap" title={shown === total ? undefined : `${shown} of ${total} match`} style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>{total !== undefined && (shown === total ? total : `${shown} of ${total}`)}</span>}
        tools={(
          <>
            <Input icon="search" size="sm" placeholder={`${label}…`} aria-label={label} value={search} onChange={(e) => onSearch(e.currentTarget.value)} className="w-40 min-w-0 max-sm:w-auto max-sm:flex-1 [&>input]:!h-7 max-sm:[&>input]:!h-11" />
            {children}
          </>
        )}
      />
    </>
  );
}
