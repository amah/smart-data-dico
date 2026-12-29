import { useState } from 'react';
import { useNavigate, useParams } from '../../../../navigation';
import { useService } from '../../../../kernel/useService';
import { useCommand } from '../../../../kernel/useCommand';
import { CASE_SERVICE_TOKEN } from '../../../../kernel/tokens';
import type { CaseService } from '../../services/CaseService';
import CaseEntityPicker from '../../components/cases/CaseEntityPicker';
import MetadataEditor from '../../../../components/MetadataEditor';
import Breadcrumbs from '../../../../components/Breadcrumbs';
import { PageHeader } from '../../../../components/ui';
import type { MetadataEntry } from '../../../../types';

export default function CaseCreatePage() {
  const caseService = useService<CaseService>(CASE_SERVICE_TOKEN);
  const run = useCommand();
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = !!id;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rootEntities, setRootEntities] = useState<string[]>([]);
  const [maxDepth, setMaxDepth] = useState(10);
  const [metadata, setMetadata] = useState<MetadataEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(!isEdit);

  // Load existing case for edit mode
  if (isEdit && !loaded) {
    caseService.getById(id).then((c) => {
      setName(c.name);
      setDescription(c.description || '');
      setRootEntities(c.rootEntities);
      setMaxDepth(c.maxDepth ?? 10);
      setMetadata(c.metadata || []);
      setLoaded(true);
    }).catch(() => { setError('The case could not be loaded. Reload the page to try again.'); setLoaded(true); });
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || rootEntities.length === 0) {
      setError('Name and at least one root entity are required');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (isEdit) {
        // Route through the command (not the service directly) so the
        // `case.changed` hook fires and listeners like the sidebar refresh.
        await run('data-dictionary.case.update', { id, data: { name, description, rootEntities, maxDepth, metadata } });
        navigate(`/cases/${id}`);
      } else {
        const result = await run('data-dictionary.case.create', { data: { name, description, rootEntities, maxDepth, metadata } });
        navigate(`/cases/${result.data.uuid}`);
      }
    } catch (err: any) {
      setError(err.response?.data?.errors?.[0] || 'The case could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!loaded) {
    return <div className="flex items-center justify-center h-64"><span className="loading loading-spinner loading-lg" /></div>;
  }

  return (
    <div className="flex flex-col gap-3 pb-6">
      <h1 className="sr-only">{isEdit ? 'Edit case' : 'New case'}</h1>
      <PageHeader
        breadcrumb={<Breadcrumbs items={[{ label: 'Home', path: '/' }, { label: 'Cases', path: '/cases' }, ...(isEdit ? [{ label: name || 'Case', path: `/cases/${id}` }, { label: 'Edit', path: '' }] : [{ label: 'New case', path: '' }])]} />}
      />

      {error && <div role="alert" className="alert alert-error max-w-2xl"><span>{error}</span></div>}

      <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl">
        <div className="form-control">
          <label className="label" htmlFor="case-name"><span className="label-text">Name</span></label>
          <input
            id="case-name"
            type="text"
            className="input input-bordered"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Ordering, Billing"
            required
          />
        </div>

        <div className="form-control">
          <label className="label" htmlFor="case-description"><span className="label-text">Description</span></label>
          <textarea
            id="case-description"
            className="textarea textarea-bordered"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What business process does this case capture?"
            rows={3}
          />
        </div>

        <fieldset className="form-control min-w-0">
          <legend className="label-text px-1 pt-2">Root entities</legend>
          <p className="px-1 pb-2 text-xs" style={{ color: 'var(--text-muted)' }}>Where the case starts, such as the root of an aggregate. The parts it is made of come along; the case then shows what else is linked, to be added.</p>
          <CaseEntityPicker selected={rootEntities} onChange={setRootEntities} />
        </fieldset>

        <div className="form-control">
          <label className="label" htmlFor="case-depth"><span className="label-text">Levels of parts</span></label>
          <input
            id="case-depth"
            type="number"
            className="input input-bordered w-24"
            value={maxDepth}
            onChange={(e) => setMaxDepth(Number(e.target.value))}
            aria-describedby="case-depth-help"
            min={1}
            max={20}
          />
          <p id="case-depth-help" className="pt-1 px-1 text-xs" style={{ color: 'var(--text-muted)' }}>How far down parts come along by themselves. What you add to the case is not limited.</p>
        </div>

        <div className="form-control">
          <h2 className="label-text px-1 py-2">Metadata</h2>
          <MetadataEditor entries={metadata} onChange={setMetadata} />
        </div>

        <div className="flex gap-2 justify-end pt-4">
          <button type="button" className="btn btn-ghost" onClick={() => navigate(isEdit ? `/cases/${id}` : '/cases')}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving || !name || rootEntities.length === 0}>
            {saving && <span className="loading loading-spinner loading-sm" />}
            {isEdit ? 'Save' : 'Create'}
          </button>
        </div>
      </form>
    </div>
  );
}
