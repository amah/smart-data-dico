import { useEffect, useMemo, useState } from 'react';
import Markdown from '../../../../components/ui/Markdown';
import remarkGfm from 'remark-gfm';
import { Only } from '../../../../hooks/useCanEdit';
import { useParams } from '../../../../navigation';
import { model } from '../../../../model/access';
import { useAnswer } from '../../../../model/hooks';
import { errorText } from '../../../../utils/errorText';
import type { Documentation, DocumentationScope, DocumentationStatus } from '../../../../types';
import { Button, Chip, EmptyState, Input, Modal, Toolbar } from '../../../../components/ui';

const statuses: Array<DocumentationStatus | 'all'> = ['all', 'draft', 'review', 'approved', 'deprecated'];

const NO_DOCUMENTS: Documentation[] = [];

const DocumentationBrowserPage = () => {
  const { uuid } = useParams<{ uuid: string }>();
  const [selected, setSelected] = useState<Documentation | null>(null);
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<DocumentationScope | 'all'>('all');
  const [status, setStatus] = useState<DocumentationStatus | 'all'>('all');

  const { answer, refusal } = useAnswer('documents.all', [{ scope: scope === 'all' ? undefined : scope, status: status === 'all' ? undefined : status }]);
  const documents = answer ?? NO_DOCUMENTS;
  const loading = !answer && !refusal;
  const error = answer ? null : refusal?.reason;
  useEffect(() => {
    if (!uuid) return;
    const match = documents.find(document => document.uuid === uuid);
    if (match) setSelected(match);
  }, [documents, uuid]);
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return documents;
    return documents.filter(document => [
      document.title,
      document.summary,
      document.packageName,
      ...(document.tags ?? []),
      ...(document.concepts ?? []),
    ].some(value => value?.toLowerCase().includes(query)));
  }, [documents, search]);
  useEffect(() => {
    if (selected && !filtered.some(document => document.uuid === selected.uuid)) setSelected(null);
  }, [filtered, selected]);

  const save = async (draft: Documentation, before: Documentation) => {
    const saved = await model().save('documents.save', [draft.uuid, draft], before);
    setSelected(saved);
    setEditing(false);
  };

  return (
    <div className="flex flex-col min-h-0" style={{ flex: 1 }}>
      <Toolbar attached>
        <h1 style={{ margin: 0, fontSize: 'var(--fs-lg)' }}>Business documentation</h1>
        <Chip tone="neutral" soft>{filtered.length}</Chip>
        <Toolbar.Spacer />
        <select value={scope} onChange={event => setScope(event.target.value as DocumentationScope | 'all')}>
          <option value="all">All scopes</option><option value="project">Project</option><option value="package">Package</option>
        </select>
        <select value={status} onChange={event => setStatus(event.target.value as DocumentationStatus | 'all')}>
          {statuses.map(value => <option key={value} value={value}>{value === 'all' ? 'All statuses' : value}</option>)}
        </select>
        <Input size="sm" icon="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search documentation" />
      </Toolbar>

      {error && <div style={{ padding: 16, color: 'var(--danger)' }}>Failed to load documentation. {error}</div>}
      {!loading && filtered.length === 0 ? <EmptyState title="No documentation" message="Add Markdown files under a project or package documentation directory." /> : (
        // A phone has room for one of them: the list, or the document that was chosen.
        <div className="grid grid-cols-[minmax(280px,34%)_1fr] max-sm:grid-cols-1" style={{ minHeight: 0, flex: 1 }}>
          <div className={selected ? 'max-sm:hidden' : undefined} style={{ overflow: 'auto', borderRight: '1px solid var(--border)' }}>
            {filtered.map(document => (
              <button key={document.uuid} type="button" aria-current={selected?.uuid === document.uuid || undefined} onClick={() => { setSelected(document); setEditing(false); }} style={{ display: 'block', width: '100%', padding: 14, textAlign: 'left', border: 0, borderBottom: '1px solid var(--border)', background: selected?.uuid === document.uuid ? 'var(--bg-active)' : 'transparent', color: 'inherit', cursor: 'pointer' }}>
                <strong>{document.title}</strong>
                <div style={{ marginTop: 6, color: 'var(--text-muted)', fontSize: 'var(--fs-sm)' }}>{document.summary}</div>
                <div style={{ display: 'flex', gap: 5, marginTop: 8, flexWrap: 'wrap' }}>
                  <Chip tone="meta" soft>{document.scope}</Chip>
                  {document.packageName && <Chip tone="neutral" soft>{document.packageName}</Chip>}
                  {document.status && <Chip tone={document.status === 'deprecated' ? 'warning' : 'neutral'} soft>{document.status}</Chip>}
                </div>
              </button>
            ))}
          </div>
          <div className={`px-7 max-sm:px-3 py-5 ${selected ? '' : 'max-sm:hidden'}`} style={{ overflow: 'auto' }}>
            {selected && <Button className="sm:hidden mb-3" size="sm" onClick={() => { setSelected(null); setEditing(false); }}>All documents</Button>}
            {!selected ? <EmptyState title="Select a document" message="Choose a document to read its business context and provenance." /> : (
              <>
                <div style={{ display: 'flex', alignItems: 'start', gap: 12 }}>
                  <div><h2 style={{ margin: 0 }}>{selected.title}</h2><div className="mono" style={{ color: 'var(--text-subtle)', marginTop: 6 }}>{selected.sourcePath}</div></div>
                  <Toolbar.Spacer /><Only may="documents.save"><Button size="sm" onClick={() => setEditing(true)}>Edit</Button></Only>
                </div>
                <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '18px 0' }} />
                <div className="sdd-document"><Markdown remarkPlugins={[remarkGfm]}>{selected.content.replace(/^\s*<!--\s*chunk:\s*[A-Za-z0-9][\w.-]*\s*-->\s*$/gm, '')}</Markdown></div>
              </>
            )}
          </div>
        </div>
      )}
      {selected && editing && <DocumentationEditor document={selected} onClose={() => setEditing(false)} onSave={save} />}
    </div>
  );
};

const DocumentationEditor = ({ document, onClose, onSave }: { document: Documentation; onClose: () => void; onSave: (document: Documentation, before: Documentation) => Promise<void> }) => {
  // As it was when the editor opened: what is written stays when the document changes.
  const [before] = useState(document);
  const [draft, setDraft] = useState(document);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  return <Modal open title={`Edit ${document.title}`} onClose={onClose} width={920}>
    <div style={{ display: 'grid', gap: 12 }}>
      {problem && <p role="alert" style={{ margin: 0, color: 'var(--danger)' }}>{problem}</p>}
      <label>Title<input value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} style={{ width: '100%' }} /></label>
      <label>Summary<textarea rows={2} value={draft.summary ?? ''} onChange={event => setDraft({ ...draft, summary: event.target.value })} style={{ width: '100%' }} /></label>
      <label>Markdown<textarea rows={20} value={draft.content} onChange={event => setDraft({ ...draft, content: event.target.value })} className="mono" style={{ width: '100%', resize: 'vertical' }} /></label>
      <div style={{ display: 'flex', justifyContent: 'end', gap: 8 }}><Button onClick={onClose}>Cancel</Button><Button disabled={saving} onClick={async () => { setSaving(true); setProblem(null); try { await onSave(draft, before); } catch (e) { setProblem(errorText(e, 'The document could not be saved.')); } finally { setSaving(false); } }}>{saving ? 'Saving…' : 'Save'}</Button></div>
    </div>
  </Modal>;
};

export default DocumentationBrowserPage;
