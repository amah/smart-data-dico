import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Relationship, RelationshipType, type AggregationKind } from '../types';
import { aggregationOf, multiplicityOf, parseMultiplicity, withMultiplicities } from '../utils/uml';
import MultiplicityInput from './MultiplicityInput';
import { entityApi, relationshipApi } from '../services/api';
import {
  useStereotypeMetadata,
  getMetadataValue,
  setMetadataValue,
} from '../hooks/useStereotypeMetadata';
import type { MetadataColumn } from '../hooks/useStereotypeMetadata';
import {
  BatchActionBar,
  Button,
  Chip,
  ColumnChooser,
  DataTable,
  Field,
  fieldStyle,
  fieldStyleMono,
  Icon,
  Input,
  MetadataField,
  RelationshipKindChip,
  Toolbar,
} from './ui';
import type { ColumnDef } from './ui';
import type { RelationshipKind } from './ui';

/**
 * RelationshipList — Phase 4.2 redesign.
 *
 * Grammar:
 *   Standard: Field · Leads to · Multiplicity · Opposite end · Kind · Description,
 *     as seen from this entity, the way UML reads an association
 *   Metadata: Owner, Cascade, CDC, Navigability, … (stereotype-driven)
 *   Cross-service targets carry a dashed `xsvc` chip next to the name.
 *
 * All writes still flow through relationshipApi.updateRelationship —
 * this is chrome only. Inline cardinality-edits from the old table
 * are merged into the 480px side-panel editor to match the AttributeList
 * (#117 4.1) pattern.
 */

interface RelationshipListProps {
  relationships: Relationship[];
  /** Package each is stored in, by uuid, when it isn't this entity's. */
  packageOf: ReadonlyMap<string, string>;
  entityUuid: string;
  entityName: string;
  serviceName: string;
  onRelationshipUpdated?: () => void;
}

type EntityLookup = Record<string, { name: string; service: string }>;

const RelationshipList = ({
  relationships,
  packageOf,
  entityUuid,
  entityName,
  serviceName,
  onRelationshipUpdated,
}: RelationshipListProps) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [entityMap, setEntityMap] = useState<EntityLookup>({});
  const { allColumns } = useStereotypeMetadata('relationship');

  const META_KEY = 'relationship-list-columns-v2';
  const [metaVisible, setMetaVisible] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(META_KEY);
      if (saved) return new Set(JSON.parse(saved));
    } catch { /* ignore */ }
    return new Set<string>();
  });

  useEffect(() => {
    if (relationships.length === 0 || allColumns.length === 0 || metaVisible.size > 0) return;
    const used = new Set<string>();
    for (const rel of relationships) {
      for (const entry of rel.metadata || []) {
        if (allColumns.some(c => c.name === entry.name)) used.add(entry.name);
      }
    }
    if (used.size > 0) setMetaVisible(used);
  }, [relationships, allColumns]);

  useEffect(() => {
    localStorage.setItem(META_KEY, JSON.stringify([...metaVisible]));
  }, [metaVisible]);

  // Build entity UUID → {name, service} lookup so From/To can show real
  // names and we can detect cross-service references.
  useEffect(() => {
    let cancelled = false;
    entityApi.getAllPackages().then((pkgs) => {
      if (cancelled) return;
      const map: EntityLookup = {};
      for (const pkg of pkgs) {
        for (const e of pkg.entities || []) {
          map[e.uuid] = { name: e.name, service: pkg.name };
        }
      }
      setEntityMap(map);
    }).catch(() => { /* best effort */ });
    return () => { cancelled = true; };
  }, []);

  const [editRel, setEditRel] = useState<Relationship | null>(null);
  const [selection, setSelection] = useState<Set<string | number>>(() => new Set());
  const [bulkSaving, setBulkSaving] = useState(false);

  const saveRelationship = useCallback(async (
    rel: Relationship,
    updater: (r: Relationship) => Relationship,
  ) => {
    const updated = updater(rel);
    await relationshipApi.updateRelationship(packageOf.get(rel.uuid) ?? serviceName, rel.uuid, updated);
    onRelationshipUpdated?.();
  }, [packageOf, serviceName, onRelationshipUpdated]);

  // Prune stale uuids so the header checkbox tri-state stays accurate
  // when relationships are removed (by this action or another client).
  useEffect(() => {
    setSelection(prev => {
      if (prev.size === 0) return prev;
      const alive = new Set(relationships.map(r => r.uuid));
      let changed = false;
      const next = new Set<string | number>();
      for (const k of prev) {
        if (alive.has(String(k))) next.add(k);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [relationships]);

  // Unlike AttributeList (one updateEntity call covers N attrs), each
  // relationship has its own DELETE endpoint — so we fan out with
  // Promise.allSettled and let a partial failure leave the survivors
  // intact rather than crashing the whole batch.
  const handleBulkDelete = useCallback(async () => {
    const n = selection.size;
    if (n === 0) return;
    const ok = window.confirm(
      `Delete ${n} relationship${n === 1 ? '' : 's'}? This cannot be undone.`,
    );
    if (!ok) return;
    setBulkSaving(true);
    try {
      const ids = Array.from(selection).map(String);
      const results = await Promise.allSettled(
        ids.map(uuid => relationshipApi.deleteRelationship(packageOf.get(uuid) ?? serviceName, uuid)),
      );
      const failed = results.filter(r => r.status === 'rejected').length;
      if (failed > 0) {
        console.error(`Bulk delete: ${failed}/${n} relationships failed`);
      }
      setSelection(new Set());
      onRelationshipUpdated?.();
    } finally {
      setBulkSaving(false);
    }
  }, [selection, packageOf, serviceName, onRelationshipUpdated]);

  const filtered = useMemo(() => {
    const needle = searchTerm.trim().toLowerCase();
    if (!needle) return relationships;
    return relationships.filter(rel => {
      const { field, opposite, entity } = seenFrom(entityUuid, rel);
      return (
        (entityMap[entity]?.name ?? entity).toLowerCase().includes(needle) ||
        [field, opposite].some((name) => name?.toLowerCase().includes(needle)) ||
        (rel.description || '').toLowerCase().includes(needle)
      );
    });
  }, [relationships, searchTerm, entityMap, entityUuid]);

  const activeMetaColumns = allColumns.filter(c => metaVisible.has(c.name));

  const columns: ColumnDef<Relationship>[] = useMemo(() => {
    const std: ColumnDef<Relationship>[] = [
      {
        key: 'field',
        header: 'Field',
        group: 'standard',
        mono: true,
        sortable: true,
        filterable: true,
        width: 'minmax(120px, 0.8fr)',
        accessor: (r) => seenFrom(entityUuid, r).field ?? '',
        render: (r) => seenFrom(entityUuid, r).field ?? <Missing title="This entity has no field for it">not navigable</Missing>,
      },
      {
        key: 'to',
        header: 'Leads to',
        group: 'standard',
        mono: true,
        sortable: true,
        filterable: true,
        width: 'minmax(160px, 1fr)',
        accessor: (r) => { const { entity } = seenFrom(entityUuid, r); return entityMap[entity]?.name ?? entity; },
        render: (r) => renderEntity(seenFrom(entityUuid, r).entity, entityMap, serviceName),
      },
      {
        key: 'multiplicity',
        header: 'Multiplicity',
        group: 'standard',
        mono: true,
        width: 110,
        accessor: (r) => seenFrom(entityUuid, r).multiplicity,
      },
      {
        key: 'opposite',
        header: 'Opposite end',
        group: 'standard',
        mono: true,
        width: 'minmax(120px, 0.8fr)',
        accessor: (r) => { const e = seenFrom(entityUuid, r); return [e.opposite, `[${e.oppositeMultiplicity}]`].filter(Boolean).join(' '); },
      },
      {
        key: 'kind',
        header: 'Kind',
        group: 'standard',
        sortable: true,
        width: 130,
        accessor: (r) => kindOf(r),
        render: (r) => renderKind(r, entityUuid),
      },
      {
        key: 'description',
        header: 'Description',
        group: 'standard',
        filterable: true,
        width: 'minmax(220px, 1.6fr)',
        accessor: (r) => r.description || '',
        render: (r) => r.description
          ? <span style={{ color: 'var(--text-muted)' }}>{r.description}</span>
          : <span style={{ color: 'var(--text-subtle)', fontStyle: 'italic' }}>no description</span>,
      },
    ];

    const meta: ColumnDef<Relationship>[] = activeMetaColumns.map((col) => ({
      key: `meta:${col.name}`,
      header: col.label,
      group: 'metadata',
      width: 120,
      accessor: (r) => {
        const v = getMetadataValue({ metadata: r.metadata } as any, col.name);
        return v === undefined ? '' : (typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v));
      },
      render: (r) => renderRelationshipMeta(r, col),
    }));

    return [...std, ...meta];
  }, [activeMetaColumns, entityMap, entityUuid, serviceName]);

  const chooserCols = useMemo(() => columns as unknown as ColumnDef<unknown>[], [columns]);

  const allVisibleKeys = useMemo(() => {
    const set = new Set<string>();
    for (const c of columns) {
      if ((c.group ?? 'standard') === 'standard') set.add(c.key);
    }
    for (const name of metaVisible) set.add(`meta:${name}`);
    return set;
  }, [columns, metaVisible]);

  // The editor page works within one package, so it opens from an entity of that package.
  const editorPath = (rel: Relationship) => {
    const at = packageOf.get(rel.uuid) ?? serviceName;
    const local = [rel.source.entity, rel.target.entity].map((id) => entityMap[id]).find((e) => e?.service === at);
    return `/packages/${at}/entities/${at === serviceName ? entityName : local?.name ?? entityName}/relationships/${rel.uuid}/edit`;
  };

  const handleVisibleChange = useCallback((next: Set<string>) => {
    const nextMeta = new Set<string>();
    next.forEach((key) => {
      if (key.startsWith('meta:')) nextMeta.add(key.slice(5));
    });
    setMetaVisible(nextMeta);
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <Toolbar attached>
        <Input
          icon="search"
          size="sm"
          placeholder="Search relationships…"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.currentTarget.value)}
          width={280}
        />
        <ColumnChooser
          columns={chooserCols}
          visible={allVisibleKeys}
          onChange={handleVisibleChange}
        />
        <Toolbar.Spacer />
        <Link
          to={`/packages/${serviceName}/entities/${entityName}/relationships/create`}
        >
          <Button size="md" variant="primary" icon="plus">Add relationship</Button>
        </Link>
      </Toolbar>

      <DataTable<Relationship>
        columns={columns}
        rows={filtered}
        getRowKey={(r) => r.uuid}
        visibleColumns={allVisibleKeys}
        onVisibleColumnsChange={handleVisibleChange}
        onRowClick={(r) => setEditRel(r)}
        selection={selection}
        onSelectionChange={setSelection}
        resizeKey="relationship-list-ends"
        showFilterRow
        attached
        emptyMessage={
          relationships.length === 0
            ? 'No relationships defined for this entity.'
            : 'No relationships match these filters.'
        }
      />

      <BatchActionBar
        count={selection.size}
        onClear={() => setSelection(new Set())}
        label={selection.size === 1 ? 'relationship' : 'relationships'}
        actions={[
          {
            label: 'Delete',
            icon: 'close',
            tone: 'danger',
            disabled: bulkSaving,
            onClick: handleBulkDelete,
          },
        ]}
      />

      {editRel && (
        <RelationshipSidePanel
          rel={editRel}
          entityMap={entityMap}
          currentService={serviceName}
          editorPath={editorPath(editRel)}
          metaColumns={allColumns}
          onClose={() => setEditRel(null)}
          onSave={async (patch) => {
            await saveRelationship(editRel, (r) => ({ ...r, ...patch }));
          }}
          onMetadataChange={(col, value) => {
            saveRelationship(editRel, (r) => ({
              ...r,
              metadata: setMetadataValue(r.metadata, col.name, value),
            })).catch((err) => console.error('Failed to update metadata:', err));
          }}
        />
      )}
    </div>
  );
};

// ──────────────── Cell renderers ────────────────

interface EndsSeen {
  /** What this entity calls the other one. Undefined when it can't reach it. */
  field?: string;
  entity: string;
  multiplicity: string;
  /** What the other one calls this entity. */
  opposite?: string;
  oppositeMultiplicity: string;
  /** This entity owns the other one, or shares it. */
  aggregation: AggregationKind;
  isSource: boolean;
}

/** An association as one of its entities sees it. An end is stored with its own entity's field. */
export function seenFrom(entityUuid: string, rel: Relationship): EndsSeen {
  const isSource = rel.source.entity === entityUuid;
  const [mine, other] = isSource ? [0, 1] : [1, 0];
  const ends = [rel.source, rel.target];
  const nameOf = (i: number) => rel.ends?.[i]?.role || ends[i].name || undefined;
  return {
    field: nameOf(mine), entity: ends[other].entity, multiplicity: multiplicityOf(ends[other]),
    opposite: nameOf(other), oppositeMultiplicity: multiplicityOf(ends[mine]),
    aggregation: aggregationOf(rel.ends?.[mine] ?? ends[mine]), isSource,
  };
}

const Missing = ({ title, children }: { title: string; children: ReactNode }) => (
  <span title={title} style={{ color: 'var(--text-subtle)', fontFamily: 'var(--font-sans)' }}>{children}</span>
);

function renderEntity(uuid: string, entityMap: EntityLookup, currentService: string): ReactNode {
  const info = entityMap[uuid];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }} title={info && `${info.name} (${info.service})`}>
        {info?.name ?? uuid}
      </span>
      {!!info && info.service !== currentService && <Chip tone="info" dashed className="mono" title={`in ${info.service}`}>xsvc</Chip>}
    </span>
  );
}

function kindOf(rel: Relationship): RelationshipKind | 'lineage' {
  if (rel.type === 'lineage') return 'lineage';
  const hasRefs =
    (rel.source.referenceAttributes?.length ?? 0) > 0 ||
    (rel.target.referenceAttributes?.length ?? 0) > 0;
  return hasRefs ? 'reference' : 'embedded';
}

function renderKind(rel: Relationship, entityUuid: string): ReactNode {
  const k = kindOf(rel);
  const { aggregation, isSource } = seenFrom(entityUuid, rel);
  if (k === 'lineage') return <Chip tone="info" soft>{isSource ? 'lineage to' : 'lineage from'}</Chip>;
  if (aggregation !== 'none') return <Chip tone="accent" soft>{aggregation === 'composite' ? 'owns' : 'shares'}</Chip>;
  return <RelationshipKindChip kind={k} />;
}

function renderRelationshipMeta(rel: Relationship, col: MetadataColumn): ReactNode {
  const v = getMetadataValue({ metadata: rel.metadata } as any, col.name);
  if (v === undefined || v === null || v === '') {
    return <span style={{ color: 'var(--text-subtle)' }}>—</span>;
  }
  if (col.type === 'flag' || col.type === 'boolean') {
    return v
      ? <Chip tone="success" soft>yes</Chip>
      : <Chip tone="neutral">no</Chip>;
  }
  return <span style={{ color: 'var(--text-muted)' }}>{String(v)}</span>;
}

// ──────────────── Side panel ────────────────

interface SidePanelProps {
  rel: Relationship;
  entityMap: EntityLookup;
  currentService: string;
  editorPath: string;
  metaColumns: MetadataColumn[];
  onClose: () => void;
  onSave: (patch: Partial<Relationship>) => Promise<void>;
  onMetadataChange: (col: MetadataColumn, value: string | number | boolean) => void;
}

const RelationshipSidePanel = ({
  rel,
  entityMap,
  currentService,
  editorPath,
  metaColumns,
  onClose,
  onSave,
  onMetadataChange,
}: SidePanelProps) => {
  const [srcCard, setSrcCard] = useState(multiplicityOf(rel.source));
  const [tgtCard, setTgtCard] = useState(multiplicityOf(rel.target));
  const [description, setDescription] = useState(rel.description || '');
  const [type, setType] = useState<RelationshipType>(rel.type || 'structural');
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  useEffect(() => {
    setSrcCard(multiplicityOf(rel.source));
    setTgtCard(multiplicityOf(rel.target));
    setDescription(rel.description || '');
    setType(rel.type || 'structural');
    setSavedAt(null);
  }, [rel.uuid]);

  const dirty =
    srcCard !== multiplicityOf(rel.source) ||
    tgtCard !== multiplicityOf(rel.target) ||
    description !== (rel.description || '') ||
    type !== (rel.type || 'structural');

  const valid = !!parseMultiplicity(srcCard) && !!parseMultiplicity(tgtCard);

  const handleSave = async () => {
    if (!dirty || !valid) return;
    setSaving(true);
    try {
      await onSave({
        ...withMultiplicities(rel, srcCard, tgtCard),
        description: description || undefined,
        type,
      });
      setSavedAt(Date.now());
    } catch (err) {
      console.error('Failed to save relationship:', err);
    } finally {
      setSaving(false);
    }
  };

  const fromInfo = entityMap[rel.source.entity];
  const toInfo = entityMap[rel.target.entity];
  const fromLabel = fromInfo?.name || rel.source.name || rel.source.entity;
  const toLabel = toInfo?.name || rel.target.name || rel.target.entity;

  return (
    <>
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.25)', zIndex: 40 }}
      />
      <aside
        role="dialog"
        aria-label="Edit relationship"
        style={{
          position: 'fixed',
          top: 0, right: 0, bottom: 0,
          width: 480,
          background: 'var(--bg-raised)',
          borderLeft: '1px solid var(--border)',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 50,
          animation: 'sddSlide var(--dur-med) ease-out',
        }}
      >
        <style>{`
          @keyframes sddSlide {
            from { transform: translateX(100%); opacity: 0.7; }
            to   { transform: translateX(0);     opacity: 1;   }
          }
        `}</style>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '12px 14px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span
            className="uppercase mono"
            style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', letterSpacing: '0.04em' }}
          >
            edit relationship
          </span>
          <div style={{ flex: 1 }} />
          <Link to={editorPath}>
            <Button size="sm" variant="ghost" icon="edit">Full editor</Button>
          </Link>
          <Button size="sm" variant="ghost" icon="close" onClick={onClose} iconOnly aria-label="close" />
        </div>

        <div
          style={{
            padding: '10px 14px 6px',
            borderBottom: '1px solid var(--border)',
            fontSize: 'var(--fs-sm)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono" style={{ fontWeight: 500 }}>{fromLabel}</span>
            <Icon name="chevronR" size={12} style={{ color: 'var(--text-subtle)' }} />
            <span className="mono" style={{ fontWeight: 500 }}>{toLabel}</span>
            {toInfo && toInfo.service !== currentService && (
              <Chip tone="info" dashed className="mono" title={`in ${toInfo.service}`}>xsvc</Chip>
            )}
          </div>
          <div
            className="mono"
            style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)', marginTop: 4 }}
          >
            {srcCard} → {tgtCard} · {type}
          </div>
        </div>

        <div
          style={{
            flex: 1,
            overflow: 'auto',
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', gap: 10 }}>
            <Field label="Source multiplicity" grow>
              <MultiplicityInput value={srcCard} onChange={setSrcCard} style={fieldStyleMono} />
            </Field>
            <Field label="Target multiplicity" grow>
              <MultiplicityInput value={tgtCard} onChange={setTgtCard} style={fieldStyleMono} />
            </Field>
          </div>

          <Field label="Type">
            <select
              value={type}
              onChange={(e) => setType(e.target.value as RelationshipType)}
              style={fieldStyleMono}
            >
              <option value="structural">structural</option>
              <option value="lineage">lineage</option>
            </select>
          </Field>

          <Field label="Description">
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              style={{ ...fieldStyle, minHeight: 60, padding: '6px 8px', fontFamily: 'inherit' }}
            />
          </Field>

          {metaColumns.length > 0 && (
            <div>
              <div
                className="uppercase"
                style={{
                  fontSize: 'var(--fs-xs)',
                  color: 'var(--meta-label)',
                  letterSpacing: '0.06em',
                  fontWeight: 600,
                  marginTop: 8,
                  marginBottom: 6,
                  paddingBottom: 4,
                  borderBottom: '1px dashed var(--meta-border)',
                }}
              >
                Governance metadata
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {metaColumns.map((col) => (
                  <MetadataField
                    key={col.name}
                    column={col}
                    value={getMetadataValue({ metadata: rel.metadata } as any, col.name)}
                    onChange={(v) => onMetadataChange(col, v)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div
          style={{
            padding: '10px 14px',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Button
            size="md"
            variant="primary"
            icon="check"
            onClick={handleSave}
            disabled={!dirty || !valid || saving}
          >
            {saving ? 'Saving…' : 'Save'}
          </Button>
          <Button size="md" variant="ghost" onClick={onClose}>Cancel</Button>
          {savedAt && !dirty && (
            <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--success)' }}>Saved</span>
          )}
        </div>
      </aside>
    </>
  );
};

export default RelationshipList;
