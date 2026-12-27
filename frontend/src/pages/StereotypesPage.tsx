import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useService } from '../kernel/useService';
import { STEREOTYPE_SERVICE_TOKEN } from '../kernel/tokens';
import type { StereotypeService } from '../plugins/data-dictionary/services/StereotypeService';
import StereotypeForm from '../components/StereotypeForm';
import type { Stereotype, StereotypeTarget } from '../types';
import { useCommand } from '../kernel/useCommand';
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

export default function StereotypesPage() {
  const service = useService<StereotypeService>(STEREOTYPE_SERVICE_TOKEN);
  const run = useCommand();

  // EPHEMERAL UI state only — modal open / row being edited. Per
  // patterns.md §1.5 ("Ephemeral UI state … does still use useState").
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // FILE IO state — loading / loaded / error — comes from the Store FS
  // node, NOT from useState. Per patterns.md §2 ("Loading, error, dirty —
  // never useState").
  const file = service.useFile();
  const stereotypes: Stereotype[] = file?.content ?? [];
  // Cookbook-canonical loading derivation from patterns.md §2 (lines 40-41):
  //   const loading = file?.state.contentLoading ?? false;
  // The expression below is the logical-equivalent form that handles the
  // "no node yet" case correctly:
  //   const loading = !file || (!file.state.contentLoaded && !file.state.contentLoadError);
  // Rationale for not consulting `contentLoading`: in this pilot the framework
  // never mutates that field on our path. There is no GET_REQUEST/GET_COMPLETED
  // flow because we use the legacy REST shim — we drive Store FS purely via
  // setFile, which sets `contentLoaded` directly without touching
  // `contentLoading`. (`contentLoading` is the GET-in-flight flag, set by
  // the store-sync middleware on rfsActions.ofGetRequest, which this pilot
  // bypasses per Risk 1.) Including it in the derivation would be
  // misleading dead weight.
  const loading = !file || (!file.state.contentLoaded && !file.state.contentLoadError);
  const loaded = file?.state.contentLoaded ?? false;

  // Hydrate cache on first mount. Subsequent reads come from Store FS via
  // useFile(). The effect itself is fine — patterns.md only forbids the
  // useState flags, not the imperative dispatcher.
  useEffect(() => {
    // Only fire if we haven't loaded yet (node has not had setFile called
    // with contentIsPresent: true). This is the Store-FS-native equivalent
    // of "loaded ?": ask the node, not a ref/useState.
    if (!loaded) {
      void run('data-dictionary.stereotype.loadAll').catch(() => {
        // Error already surfaced via the notification toast (StereotypeService
        // calls notify('error', …) on failure). No useState<Error> needed.
      });
    }
    // We deliberately run on every mount-with-not-loaded; the imperative
    // call is idempotent at the service layer and re-fetches under the
    // pilot's "no debounce" rule (Risk noted in service JSDoc).
  }, [run, loaded]);

  const handleCreate = async (data: Stereotype) => {
    try {
      await run('data-dictionary.stereotype.create', { data });
      setShowCreate(false);
    } catch {
      // Notify-via-service path handles this via the command handler.
    }
  };

  const handleUpdate = async (data: Stereotype) => {
    try {
      await run('data-dictionary.stereotype.update', { id: data.id, data });
      setEditingId(null);
    } catch {
      // Same comment as handleCreate.
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(`Delete stereotype "${id}"?`)) return;
    try {
      await run('data-dictionary.stereotype.delete', { id });
    } catch {
      // Same comment as handleCreate.
    }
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

  if (loading) {
    return <EmptyState kind="loading" message="Loading stereotypes…" />;
  }

  // errorMessage is from contentLoadError on the node. The notification
  // toast handles user-facing error display; the page renders no inline
  // banner — toasts replace the legacy red banner that used useState<Error>.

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
        <Button
          size="md"
          variant="primary"
          icon="plus"
          onClick={() => setShowCreate(true)}
        >
          Create Stereotype
        </Button>
      </Toolbar>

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
                    onEdit={() => setEditingId(s.id)}
                    onDelete={() => handleDelete(s.id)}
                  />
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}

      <Modal open={showCreate} title="Create Stereotype" onClose={() => setShowCreate(false)} width={640}>
        <StereotypeForm
          knownDomains={knownDomains}
          onSubmit={handleCreate}
          onCancel={() => setShowCreate(false)}
        />
      </Modal>

      <Modal open={!!editingId} title="Edit Stereotype" onClose={() => setEditingId(null)} width={640}>
        {editingId && (
          <StereotypeForm
            initialValues={stereotypes.find((s) => s.id === editingId)}
            knownDomains={knownDomains}
            onSubmit={handleUpdate}
            onCancel={() => setEditingId(null)}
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
        <Button size="sm" variant="ghost" icon="edit" iconOnly aria-label="edit" onClick={onEdit} />
        <Button size="sm" variant="ghost" icon="close" iconOnly aria-label="delete" onClick={onDelete} />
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
