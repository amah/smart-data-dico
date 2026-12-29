import { useState } from 'react';
import { Only } from '../hooks/useCanEdit';
import { Link } from '../navigation';
import { model } from '../model/access';
import { useAnswer } from '../model/hooks';
import { errorTexts } from '../utils/errorText';
import StereotypeForm from '../components/StereotypeForm';
import type { Stereotype, StereotypeTarget } from '../types';
import {
  Button,
  Chip,
  EmptyState,
  Modal,
  Toolbar,
} from '../components/ui';

const TARGET_LABELS: Record<StereotypeTarget, string> = {
  entity: 'Entity Stereotypes',
  attribute: 'Attribute Stereotypes',
  package: 'Package Stereotypes',
  relationship: 'Relationship Stereotypes',
  model: 'Model Stereotypes',
};

const VISIBLE_TARGETS: StereotypeTarget[] = ['entity', 'attribute', 'relationship', 'package', 'model'];

const NO_STEREOTYPES: Stereotype[] = [];
const problemStyle = { margin: '0 0 12px', color: 'var(--danger)' };

export default function StereotypesPage() {
  const { answer, refusal, refresh } = useAnswer('stereotypes.all', []);
  const stereotypes = answer ?? NO_STEREOTYPES;
  const [problem, setProblem] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  /** As it was when its form opened. */
  const [editing, setEditing] = useState<Stereotype>();

  const save = async (change: () => Promise<void>, then: () => void) => {
    setProblem(null);
    try {
      await change();
      then();
    } catch (e) {
      setProblem(errorTexts(e, 'The stereotype could not be saved.').join(' '));
    }
  };
  const handleCreate = (data: Stereotype) => save(() => model().save('stereotypes.add', [data]), () => setShowCreate(false));
  const handleUpdate = (data: Stereotype) => save(() => model().save('stereotypes.save', [data.id, data], editing), () => setEditing(undefined));
  const handleDelete = async (id: string) => {
    if (confirm(`Delete stereotype "${id}"?`)) await save(() => model().save('stereotypes.delete', [id]), () => {});
  };

  const knownDomains = Array.from(
    new Set(stereotypes.map((s) => s.domain?.trim()).filter((d): d is string => !!d)),
  ).sort();

  // Group by domain → then by appliesTo target.
  const groupedByDomain = (() => {
    const buckets = new Map<string, Stereotype[]>();
    for (const s of stereotypes) {
      const key = (s.domain && s.domain.trim()) || 'Uncategorized';
      const arr = buckets.get(key) || [];
      arr.push(s);
      buckets.set(key, arr);
    }
    const sorted = Array.from(buckets.entries()).sort(([a], [b]) => {
      if (a === 'Uncategorized') return 1;
      if (b === 'Uncategorized') return -1;
      return a.localeCompare(b);
    });
    return sorted.map(([domain, items]) => ({
      domain,
      byTarget: VISIBLE_TARGETS
        .map((target) => ({
          target,
          label: TARGET_LABELS[target],
          items: items.filter((s) => s.appliesTo === target),
        }))
        .filter((g) => g.items.length > 0),
    }));
  })();

  if (!answer && refusal) {
    return <EmptyState kind="error" title="The stereotypes could not be loaded" message={refusal.reason} action={{ label: 'Try again', onClick: () => void refresh() }} />;
  }
  if (!answer) {
    return <EmptyState kind="loading" message="Loading stereotypes…" />;
  }

  return (
    <div className="flex flex-col min-h-0" style={{ flex: 1, gap: 12 }}>
      <Toolbar>
        <div>
          <h1
            style={{
              margin: 0,
              fontSize: 'var(--fs-lg)',
              fontWeight: 600,
              color: 'var(--text)',
            }}
          >
            Stereotypes
          </h1>
          <p
            style={{
              margin: 0,
              marginTop: 2,
              fontSize: 'var(--fs-xs)',
              color: 'var(--text-subtle)',
            }}
          >
            Qualify model elements and give them extra fields. Each one extends a UML metaclass.
          </p>
        </div>
        <Toolbar.Spacer />
        <Only may="stereotypes.add">
          <Button
            size="md"
            variant="primary"
            icon="plus"
            onClick={() => setShowCreate(true)}
          >
            Create Stereotype
          </Button>
        </Only>
      </Toolbar>

      {problem && !showCreate && !editing && <p role="alert" style={problemStyle}>{problem}</p>}
      {groupedByDomain.length === 0 && (
        <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-subtle)' }}>
          No stereotypes defined yet.
        </p>
      )}

      {groupedByDomain.map(({ domain, byTarget }) => (
        <section
          key={domain}
          style={{
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-subtle)',
            padding: 12,
          }}
        >
          <h2
            className="uppercase"
            style={{
              fontSize: 'var(--fs-xs)',
              fontWeight: 700,
              color: 'var(--text-subtle)',
              letterSpacing: '0.06em',
              margin: 0,
              marginBottom: 10,
            }}
          >
            {domain}
          </h2>

          {byTarget.map(({ target, label, items }) => (
            <div key={target} style={{ marginBottom: 12 }}>
              <h3
                style={{
                  fontSize: 'var(--fs-sm)',
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  marginBottom: 6,
                }}
              >
                {label}
                {items[0].metaclass && <span style={{ fontWeight: 400, color: 'var(--text-subtle)' }}> (UML {[...new Set(items.map((s) => s.metaclass))].join(', ')})</span>}
              </h3>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                  gap: 10,
                }}
              >
                {items.map((s) => (
                  <StereotypeCard
                    key={s.id}
                    stereotype={s}
                    onEdit={() => setEditing(s)}
                    onDelete={() => handleDelete(s.id)}
                  />
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}

      <Modal open={showCreate} title="Create Stereotype" onClose={() => { setShowCreate(false); setProblem(null); }} width={640}>
        {problem && <p role="alert" style={problemStyle}>{problem}</p>}
        <StereotypeForm
          knownDomains={knownDomains}
          onSubmit={handleCreate}
          onCancel={() => setShowCreate(false)}
        />
      </Modal>

      <Modal open={!!editing} title="Edit Stereotype" onClose={() => { setEditing(undefined); setProblem(null); }} width={640}>
        {problem && <p role="alert" style={problemStyle}>{problem}</p>}
        {editing && (
          <StereotypeForm
            initialValues={editing}
            knownDomains={knownDomains}
            onSubmit={handleUpdate}
            onCancel={() => setEditing(undefined)}
            isEdit
          />
        )}
      </Modal>
    </div>
  );
}

// ──────────────── Card ────────────────

interface StereotypeCardProps {
  stereotype: Stereotype;
  onEdit: () => void;
  onDelete: () => void;
}

const StereotypeCard = ({ stereotype: s, onEdit, onDelete }: StereotypeCardProps) => (
  <div
    style={{
      padding: 12,
      background: 'var(--bg-raised)',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-md)',
      display: 'flex',
      flexDirection: 'column',
      gap: 6,
    }}
  >
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: 'var(--fs-md)',
            fontWeight: 600,
            color: 'var(--text)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {s.name}
        </div>
        <Chip tone="neutral">{s.id}</Chip>
        {s.showInDiagrams === false && <> <Chip tone="meta">Not in diagrams</Chip></>}
        {s.specializes && <span style={{ marginLeft: 6, fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)' }}>extends {s.specializes}</span>}
      </div>
      {s.profile ? (
        <Link to="/metamodel" className="underline" style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>From a profile</Link>
      ) : (
      <div style={{ display: 'inline-flex', gap: 4 }}>
        <Only may="stereotypes.save"><Button size="sm" variant="ghost" icon="edit" iconOnly aria-label="edit" onClick={onEdit} /></Only>
        <Only may="stereotypes.delete"><Button size="sm" variant="ghost" icon="close" iconOnly aria-label="delete" onClick={onDelete} /></Only>
      </div>
      )}
    </div>
    {s.description && (
      <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
        {s.description}
      </p>
    )}
    <div>
      <div
        className="uppercase"
        style={{
          fontSize: 'var(--fs-xs)',
          color: 'var(--text-subtle)',
          letterSpacing: '0.04em',
          fontWeight: 600,
          marginBottom: 4,
        }}
      >
        Fields ({s.metadataDefinitions.length})
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {s.metadataDefinitions.map((d) => (
          <Chip key={d.name} tone={d.required ? 'accent' : 'neutral'} soft={!d.required}>
            {d.name}: {d.type}
          </Chip>
        ))}
      </div>
    </div>
  </div>
);
