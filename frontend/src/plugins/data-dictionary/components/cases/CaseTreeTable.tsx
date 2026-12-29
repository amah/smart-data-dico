/**
 * A case as a tree: its root entities, what they are made of, and what they are
 * linked to. Each linked entity can be added to the case, or taken out of it,
 * on its own row.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from '../../../../navigation';
import type { Attribute, CaseNode, Entity, MetadataEntry, ResolvedNode } from '../../../../types';
import { useStereotypeMetadata, setMetadataValue } from '../../../../hooks/useStereotypeMetadata';
import type { MetadataColumn } from '../../../../hooks/useStereotypeMetadata';
import { useStoredState } from '../../../../hooks/useStoredState';
import InlineMetadataCell from '../../../../components/InlineMetadataCell';
import { servicesApi } from '../../../../services/api';
import { Button, Chip, HeaderTools, Input, Menu, TOOL_BUTTON, TreeTable } from '../../../../components/ui';
import type { ColumnDef, TreeTableRow } from '../../../../components/ui';
import { buildTree, isIn, isOut, parentOf, type CaseRow, type EntityRow, type FieldRow } from './caseTree';

/** Escape a path for use in a CSS attribute selector (paths contain '/'). */
function cssEscape(s: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s;
}
const cellAt = (path: string) => document.querySelector<HTMLElement>(`[data-ttrowkey="${cssEscape(path)}"]`);

interface Props {
  nodes: ResolvedNode[];
  /** What the case says about its paths, for the annotations. */
  said?: CaseNode[];
  /** Called after a metadata value is saved, so the parent can re-resolve. */
  onMetadataUpdated?: () => void;
  onMetadataFailed?: (entityName: string) => void;
  /** Add an entity to the case, or take it out. Absent when the case can't be changed. */
  onScope?: (node: ResolvedNode, isWanted: boolean) => void;
  /** Path of the row whose place in the case has just changed. */
  changed?: { path: string };
  /** More controls for the header. */
  children?: ReactNode;
  /** At the end of the menu. */
  actions?: Array<{ label: string; run: () => void }>;
}

const LOCALSTORAGE_KEY = 'case-tree-table-columns';
const isFieldsMode = (raw: string): raw is 'shown' | 'hidden' => raw === 'shown' || raw === 'hidden';
const linkClass = 'inline-flex items-center min-h-6 max-sm:min-h-11 hover:underline';

const flipped = (set: Set<string>, path: string) => {
  const next = new Set(set);
  if (!next.delete(path)) next.add(path);
  return next;
};

export default function CaseTreeTable({ nodes, said, onMetadataUpdated, onMetadataFailed, onScope, changed, children, actions = [] }: Props) {
  const tree = useMemo(() => buildTree(nodes, said), [nodes, said]);
  const nodeByPath = useMemo(() => new Map(nodes.map((n) => [n.path, n])), [nodes]);
  const hasNotes = !!said?.some((n) => n.metadata?.length);

  // Everything is open until it is closed, so what comes into the case is seen.
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const toggle = useCallback((path: string) => setClosed((prev) => flipped(prev, path)), []);
  // Fields are left out until asked for, everywhere or for one entity: they would hide how entities are linked.
  const [fieldsMode, setFieldsMode] = useStoredState('sdd-case-fields', 'hidden', isFieldsMode);
  const [otherwise, setOtherwise] = useState<Set<string>>(new Set());
  const hasFields = useCallback((path: string) => (fieldsMode === 'shown') !== otherwise.has(path), [fieldsMode, otherwise]);
  const toggleFields = useCallback((path: string) => {
    setOtherwise((prev) => flipped(prev, path));
    setClosed((prev) => (prev.has(path) ? flipped(prev, path) : prev));
  }, []);
  const [filter, setFilter] = useState('');

  const goTo = useCallback((path: string) => {
    setFilter('');
    setClosed((prev) => {
      const next = new Set(prev);
      for (let p = parentOf(path); p; p = parentOf(p)) next.delete(p);
      return next;
    });
    // Once it is drawn.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const cell = cellAt(path);
      cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      cell?.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
    }));
  }, []);

  // The button that was used is gone, or does the opposite: stay on the row, and show what changed.
  const seen = useRef(changed);
  useEffect(() => {
    if (!changed || seen.current === changed) return;
    seen.current = changed;
    const cell = cellAt(changed.path);
    if (!cell) return;
    cell.scrollIntoView({ block: 'nearest' });
    cell.classList.remove('sdd-flash');
    void cell.offsetWidth;
    cell.classList.add('sdd-flash');
    if (!document.activeElement || document.activeElement === document.body) {
      cell.closest('[role="row"]')?.querySelector<HTMLElement>('[data-scope]')?.focus({ preventScroll: true });
    }
  }, [changed]);

  /** Where one is in the case, while scrolling: the names down to the first row in sight. */
  const renderStickyPath = useCallback((top: CaseRow | null): ReactNode => {
    if (!top) return null;
    const steps: string[] = [];
    for (let p = top.kind === 'field' ? top.owner.path : top.path; p; p = parentOf(p)) steps.unshift(p);
    return steps.map((path, i) => (
      <span key={path}>
        {i > 0 && <span aria-hidden style={{ margin: '0 4px' }}>›</span>}
        <button type="button" className="min-h-6 hover:underline" onClick={() => goTo(path)} style={{ color: 'var(--accent)', fontWeight: 600 }}>
          {nodeByPath.get(path)?.entityName ?? path}
        </button>
      </span>
    ));
  }, [nodeByPath, goTo]);

  // Metadata-as-columns (#93) — dual-target: entity + attribute stereotypes
  const { allColumns: entityCols, columnsByStereotype: entityColsByS } = useStereotypeMetadata('entity');
  const { allColumns: attrCols, columnsByStereotype: attrColsByS } = useStereotypeMetadata('attribute');
  const [visibleMetaCols, setVisibleMetaCols] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(LOCALSTORAGE_KEY);
      if (saved) return new Set(JSON.parse(saved));
    } catch { /* ignore */ }
    return new Set<string>();
  });

  // Persist column visibility
  const updateVisibleCols = useCallback((next: Set<string>) => {
    setVisibleMetaCols(next);
    localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify([...next]));
  }, []);

  const toggleMetaCol = useCallback((name: string) => {
    setVisibleMetaCols(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);

  const toggleMetaGroup = useCallback((cols: MetadataColumn[]) => {
    setVisibleMetaCols(prev => {
      const allOn = cols.every(c => prev.has(c.name));
      const next = new Set(prev);
      for (const col of cols) {
        if (allOn) next.delete(col.name);
        else next.add(col.name);
      }
      localStorage.setItem(LOCALSTORAGE_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);

  // Merge both targets into one unified column set for the header row.
  // Column name may collide across targets (e.g. both entity + attribute have
  // "data-owner") — disambiguate by prefixing with a target marker.
  const allMetaCols = useMemo<(MetadataColumn & { target: 'entity' | 'attribute' })[]>(() => [
    ...entityCols.map(c => ({ ...c, target: 'entity' as const })),
    ...attrCols.map(c => ({ ...c, target: 'attribute' as const })),
  ], [entityCols, attrCols]);

  const activeMetaCols = allMetaCols.filter(c => visibleMetaCols.has(`${c.target}:${c.name}`));


  /** The rows that match, and those above them. */
  const rows = useMemo<TreeTableRow<CaseRow>[]>(() => {
    const term = filter.trim().toLowerCase();
    const result: TreeTableRow<CaseRow>[] = [];
    const leaf = { hasChildren: false, isExpanded: false, toggle: () => {} };
    /** Whether anything was added. */
    const walk = (row: EntityRow, indent: number): boolean => {
      const { path, node } = row;
      const at = result.length;
      const isMatch = !term || node.entityName.toLowerCase().includes(term) || node.service.toLowerCase().includes(term) || !!node.navName?.toLowerCase().includes(term);
      const found = term ? row.fields.filter((f) => f.attribute.name.toLowerCase().includes(term)) : [];
      const fields = hasFields(path) && isMatch ? row.fields : found;
      const isExpanded = !!term || !closed.has(path);
      result.push({ row, indent, hasChildren: row.children.length > 0 || fields.length > 0, isExpanded, toggle: () => toggle(path), label: node.entityName });
      if (isExpanded) fields.forEach((f) => result.push({ ...leaf, row: f, indent: indent + 1 }));
      let hasBelow = false;
      if (isExpanded) for (const child of row.children) hasBelow = walk(child, indent + 1) || hasBelow;
      if (isMatch || found.length > 0 || hasBelow) return true;
      result.length = at;
      return false;
    };
    tree.forEach((row) => walk(row, 0));
    return result;
  }, [tree, closed, filter, hasFields, toggle]);

  const saveMeta = useCallback(async (owner: ResolvedNode, field: string | undefined, name: string, value: string | number | boolean) => {
    try {
      if (field) await saveAttrMeta(owner.service, owner.entityName, field, name, value);
      else await saveEntityMeta(owner.service, owner.entityName, name, value);
      onMetadataUpdated?.();
    } catch {
      onMetadataFailed?.(owner.entityName);
    }
  }, [onMetadataUpdated, onMetadataFailed]);

  const columns = useMemo<ColumnDef<CaseRow>[]>(() => [
    {
      key: 'entity', header: 'Entity', width: 'minmax(clamp(170px, 48vw, 340px), 1fr)',
      render: (row) => (row.kind === 'entity' ? <EntityName row={row} /> : <FieldName row={row} />),
    },
    {
      key: 'scope', header: 'In the case', width: 170,
      render: (row) => row.kind === 'entity' && <Scope node={row.node} at={row.node.alreadyAt ? nodeByPath.get(row.node.alreadyAt) : undefined} onScope={onScope} onGoTo={goTo} />,
    },
    {
      key: 'fields', header: 'Fields', width: 110,
      render: (row) => {
        if (row.kind === 'field') return <span className="mono" title={row.attribute.type} style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)' }}>{row.attribute.type}</span>;
        if (row.fields.length === 0) return null;
        return (
          <button type="button" className={linkClass} style={{ color: 'var(--accent)' }} aria-pressed={hasFields(row.path)} aria-label={`${row.fields.length} fields of ${row.node.entityName}`} onClick={() => toggleFields(row.path)}>
            {hasFields(row.path) ? 'Hide' : `${row.fields.length} field${row.fields.length === 1 ? '' : 's'}`}
          </button>
        );
      },
    },
    ...(hasNotes ? [{
      key: 'notes', header: 'Annotations', width: 180,
      render: (row: CaseRow) => {
        const text = row.notes.map((m) => `${m.name}: ${String(m.value)}`).join(', ');
        const onFields = row.kind === 'entity' && !hasFields(row.path) ? row.fields.filter((f) => f.notes.length > 0).length : 0;
        return (
          <span title={text || undefined}>
            {text}
            {onFields > 0 && row.kind === 'entity' && (
              <button type="button" className={`${linkClass} ${text ? 'ml-2' : ''}`} style={{ color: 'var(--accent)' }} aria-label={`Show the annotations on fields of ${row.node.entityName}`} onClick={() => toggleFields(row.path)}>
                {onFields} on fields
              </button>
            )}
          </span>
        );
      },
    }] : []),
    {
      key: 'package', header: 'Package', width: 140,
      render: (row) => row.kind === 'entity' && <span style={{ color: 'var(--text-muted)' }}>{row.node.service}</span>,
    },
    ...activeMetaCols.map((col): ColumnDef<CaseRow> => ({
      key: `${col.target}:${col.name}`,
      header: <span title={`${col.label}, of ${col.target === 'entity' ? 'entities' : 'fields'}${col.description ? `. ${col.description}` : ''}`}>{col.label}</span>,
      group: 'metadata',
      width: 150,
      render: (row) => {
        if ((row.kind === 'entity') !== (col.target === 'entity')) return null;
        const owner = row.kind === 'entity' ? row.node : row.owner;
        if (owner.alreadyAt) return null;
        const field = row.kind === 'field' ? row.attribute : undefined;
        return <InlineMetadataCell value={getMetaVal((field ?? owner).metadata, col.name)} column={col} onChange={(v) => saveMeta(owner, field?.name, col.name, v)} />;
      },
    })),
  ], [activeMetaCols, saveMeta, hasNotes, hasFields, toggleFields, nodeByPath, onScope, goTo]);

  const opened = useMemo(() => {
    const paths: string[] = [];
    const walk = (row: EntityRow) => { if (row.children.length > 0) paths.push(row.path); row.children.forEach(walk); };
    tree.forEach(walk);
    return paths;
  }, [tree]);
  const isAllClosed = opened.length > 0 && opened.every((p) => closed.has(p));

  return (
    <>
      <HeaderTools>
        <Input icon="search" placeholder="Search the case…" aria-label="Search the case" value={filter} onChange={(e) => setFilter(e.currentTarget.value)} className="w-40 min-w-0 max-sm:w-auto max-sm:flex-1 [&>input]:!h-7 max-sm:[&>input]:!h-11" />
        <Button variant="ghost" icon="rows" className={TOOL_BUTTON} title="Show the fields of every entity" aria-pressed={fieldsMode === 'shown'} pressed={fieldsMode === 'shown'} onClick={() => { setOtherwise(new Set()); setFieldsMode(fieldsMode === 'shown' ? 'hidden' : 'shown'); }}>
          <span className="max-sm:sr-only">Fields</span>
        </Button>
        {allMetaCols.length > 0 && (
          <Menu
            align="end"
            width={260}
            trigger={({ open, toggle: toggleOpen }) => (
              <Button variant="ghost" icon="columns" className={TOOL_BUTTON} title="Columns" aria-expanded={open} pressed={open} onClick={toggleOpen}>
                <span className="max-sm:sr-only">Columns</span>
              </Button>
            )}
          >
            <div style={{ maxHeight: 400, overflowY: 'auto' }}>
              {Object.keys(entityColsByS).length > 0 && (
                <SectionLabel>Entity metadata</SectionLabel>
              )}
              {Object.entries(entityColsByS).map(([stId, cols]) => {
                const allOn = cols.every(c => visibleMetaCols.has(`entity:${c.name}`));
                return (
                  <ChooserGroup
                    key={`e-${stId}`}
                    title={cols[0]?.stereotypeName || stId}
                    allOn={allOn}
                    onToggleGroup={() => toggleMetaGroup(cols.map(c => ({ ...c, name: `entity:${c.name}` })) as any)}
                    items={cols.map(col => ({
                      key: col.name,
                      label: col.label,
                      checked: visibleMetaCols.has(`entity:${col.name}`),
                      onToggle: () => toggleMetaCol(`entity:${col.name}`),
                    }))}
                  />
                );
              })}
              {Object.keys(attrColsByS).length > 0 && (
                <SectionLabel divider>Attribute metadata</SectionLabel>
              )}
              {Object.entries(attrColsByS).map(([stId, cols]) => {
                const allOn = cols.every(c => visibleMetaCols.has(`attribute:${c.name}`));
                return (
                  <ChooserGroup
                    key={`a-${stId}`}
                    title={cols[0]?.stereotypeName || stId}
                    allOn={allOn}
                    onToggleGroup={() => toggleMetaGroup(cols.map(c => ({ ...c, name: `attribute:${c.name}` })) as any)}
                    items={cols.map(col => ({
                      key: col.name,
                      label: col.label,
                      checked: visibleMetaCols.has(`attribute:${col.name}`),
                      onToggle: () => toggleMetaCol(`attribute:${col.name}`),
                    }))}
                  />
                );
              })}
              <div
                style={{
                  display: 'flex',
                  gap: 6,
                  marginTop: 6,
                  paddingTop: 6,
                  borderTop: '1px solid var(--border)',
                }}
              >
                <Button size="sm" variant="ghost" onClick={() => updateVisibleCols(new Set(allMetaCols.map(c => `${c.target}:${c.name}`)))}>All</Button>
                <Button size="sm" variant="ghost" onClick={() => updateVisibleCols(new Set())}>None</Button>
              </div>
            </div>
          </Menu>
        )}
        {children}
        <Menu
          align="end"
          width={190}
          trigger={({ open, toggle: toggleOpen }) => <Button variant="ghost" icon="more" className={TOOL_BUTTON} aria-label="More" title="More" aria-haspopup="menu" aria-expanded={open} pressed={open} onClick={toggleOpen} />}
        >
          {({ close }) => (
            <>
              {opened.length > 0 && <MenuItem onClick={() => { close(); setClosed(new Set(isAllClosed ? [] : opened)); }}>{isAllClosed ? 'Open all levels' : 'Close all levels'}</MenuItem>}
              {actions.map(({ label, run }) => <MenuItem key={label} onClick={() => { close(); run(); }}>{label}</MenuItem>)}
            </>
          )}
        </Menu>
      </HeaderTools>
      <TreeTable<CaseRow>
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.path}
        treeColumnKey="entity"
        label="Entities of the case"
        resizeKey="case-tree-2"
        stickyHeader
        stickyFirstColumn
        maxHeight="none"
        className="flex-1 min-h-0"
        renderStickyPath={renderStickyPath}
        emptyMessage={filter ? 'Nothing in the case matches the search.' : 'The root entities of this case are no longer in the model. Edit the case to choose others.'}
      />
    </>
  );
}

const MenuItem = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button type="button" role="menuitem" className="block w-full text-left px-2 min-h-7 max-sm:min-h-11 hover:bg-[var(--bg-hover)]" style={{ fontSize: 'var(--fs-sm)', borderRadius: 'var(--radius-sm)' }} onClick={onClick}>{children}</button>
);

function EntityName({ row: { node } }: { row: EntityRow }) {
  const role = [node.navName, node.multiplicity && `[${node.multiplicity}]`].filter(Boolean).join(' ');
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full" style={{ fontSize: 'var(--fs-md)' }}>
      <Link className={`${linkClass} shrink-0`} title={node.entityName} to={`/packages/${node.service}/entities/${encodeURIComponent(node.entityName)}`} style={{ color: isIn(node) ? 'var(--accent)' : 'var(--text-muted)', fontWeight: isIn(node) ? 600 : 400 }}>
        {node.entityName}
      </Link>
      {role && <span className="truncate" title={`${role}${node.relation ? `, ${node.relation}` : ''}`} style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>{role}</span>}
    </span>
  );
}

function FieldName({ row: { attribute } }: { row: FieldRow }) {
  return (
    <span className="inline-flex items-center gap-1.5" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
      <span className="mono" title={attribute.name}>{attribute.name}</span>
      {attribute.primaryKey && <Chip tone="neutral">PK</Chip>}
      {attribute.required && !attribute.primaryKey && <span title="Required" aria-label="required">*</span>}
    </span>
  );
}

interface ScopeProps {
  node: ResolvedNode;
  /** The same entity, where it is in the case. */
  at?: ResolvedNode;
  onScope?: Props['onScope'];
  onGoTo: (path: string) => void;
}

function Scope({ node, at, onScope, onGoTo }: ScopeProps) {
  if (at) {
    return <button type="button" className={linkClass} title={at.path.split('/').join(' › ')} aria-label={`${node.entityName} is already in the case. Go to it.`} onClick={() => onGoTo(at.path)} style={{ color: 'var(--accent)' }}>Already in the case</button>;
  }
  const canAdd = isOut(node);
  const label = node.isRoot ? 'Root' : node.isTooDeep ? 'Too deep' : canAdd ? 'Linked' : node.isComposition ? 'Part' : 'Added';
  const about = node.isRoot ? 'The case starts here' : node.isTooDeep ? 'A part, beyond the depth set for this case' : canAdd ? 'Not in the case' : node.isComposition ? 'In the case, because the one above it is made of it' : 'In the case, because it was added';
  return (
    <span className="inline-flex items-center gap-2">
      <Chip tone={node.isRoot ? 'accent' : 'neutral'} dashed={canAdd} title={about}>{label}</Chip>
      {!node.isRoot && onScope && (
        <Button
          size="md"
          variant={canAdd ? 'secondary' : 'ghost'}
          className="!h-6 max-sm:!h-11"
          data-scope
          aria-label={canAdd ? `Add ${node.entityName} to the case` : `Remove ${node.entityName} from the case`}
          onClick={() => onScope(node, canAdd)}
        >
          {canAdd ? 'Add' : 'Remove'}
        </Button>
      )}
    </span>
  );
}

/**
 * Lookup a metadata value from a raw MetadataEntry array.
 */
function getMetaVal(metadata: MetadataEntry[] | undefined, name: string): string | number | boolean | undefined {
  // The metadata value is typed `MetadataValue | undefined`; this accessor's
  // contract narrows it to the primitive shapes its callers use. Cast is
  // contract-preserving (no behavior change).
  return (metadata || []).find(m => m.name === name)?.value as string | number | boolean | undefined;
}

/**
 * Save entity-level metadata: fetch → merge → PUT.
 */
async function saveEntityMeta(
  service: string,
  entityName: string,
  metaName: string,
  value: string | number | boolean,
): Promise<void> {
  const response = await servicesApi.getEntitySchema(service, entityName);
  const entity: Entity = response.data;
  entity.metadata = setMetadataValue(entity.metadata, metaName, value);
  await servicesApi.updateEntity(service, entityName, entity);
}

/**
 * Save attribute-level metadata: fetch entity → find attr → merge → PUT.
 */
async function saveAttrMeta(
  service: string,
  entityName: string,
  attrName: string,
  metaName: string,
  value: string | number | boolean,
): Promise<void> {
  const response = await servicesApi.getEntitySchema(service, entityName);
  const entity: Entity = response.data;
  const attr = (entity.attributes || []).find((a: Attribute) => a.name === attrName);
  if (!attr) return;
  attr.metadata = setMetadataValue(attr.metadata, metaName, value);
  await servicesApi.updateEntity(service, entityName, entity);
}

// ──────────────── Column-chooser helpers ────────────────

const SectionLabel = ({ children, divider }: { children: React.ReactNode; divider?: boolean }) => (
  <div
    className="uppercase"
    style={{
      fontSize: 'var(--fs-xs)',
      color: 'var(--text-subtle)',
      letterSpacing: '0.06em',
      fontWeight: 600,
      padding: '6px 8px 4px',
      marginTop: divider ? 6 : 0,
      borderTop: divider ? '1px solid var(--border)' : undefined,
      paddingTop: divider ? 8 : 6,
    }}
  >
    {children}
  </div>
);

interface ChooserItem {
  key: string;
  label: string;
  checked: boolean;
  onToggle: () => void;
}

interface ChooserGroupProps {
  title: string;
  allOn: boolean;
  onToggleGroup: () => void;
  items: ChooserItem[];
}

const ChooserGroup = ({ title, allOn, onToggleGroup, items }: ChooserGroupProps) => (
  <div style={{ marginBottom: 6 }}>
    <ChooserRow checked={allOn} onToggle={onToggleGroup} bold>
      {title}
    </ChooserRow>
    {items.map(item => (
      <ChooserRow key={item.key} checked={item.checked} onToggle={item.onToggle} indent>
        {item.label}
      </ChooserRow>
    ))}
  </div>
);

interface ChooserRowProps {
  checked: boolean;
  onToggle: () => void;
  bold?: boolean;
  indent?: boolean;
  children: React.ReactNode;
}

const ChooserRow = ({ checked, onToggle, bold, indent, children }: ChooserRowProps) => (
  <button
    type="button"
    role="menuitemcheckbox"
    aria-checked={checked}
    onClick={onToggle}
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      width: '100%',
      textAlign: 'left',
      padding: indent ? '3px 8px 3px 24px' : '4px 8px',
      fontSize: 'var(--fs-sm)',
      fontWeight: bold ? 600 : 400,
      color: 'var(--text)',
      background: 'transparent',
      border: 'none',
      borderRadius: 'var(--radius-sm)',
      cursor: 'pointer',
    }}
    onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-hover)'; }}
    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
  >
    <span
      aria-hidden
      style={{
        width: 14,
        height: 14,
        borderRadius: 3,
        border: `1px solid ${checked ? 'var(--accent)' : 'var(--border-strong)'}`,
        background: checked ? 'var(--accent)' : 'transparent',
        color: 'var(--accent-fg)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      {checked && (
        <svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 12 5 5L20 7" />
        </svg>
      )}
    </span>
    <span style={{ flex: 1 }}>{children}</span>
  </button>
);
