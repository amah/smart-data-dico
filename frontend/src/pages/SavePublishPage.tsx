/**
 * Save and publish: what changed in the model since the last saved version,
 * beside the form that saves it, so nobody saves something they haven't seen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from '../navigation';
import ChangeTree from '../components/changes/ChangeTree';
import { Button, EmptyState } from '../components/ui';
import ChangesHeader from '../components/versions/ChangesHeader';
import { Refusal } from '../components/versions/VersionChangePreview';
import { useCommand } from '../kernel/useCommand';
import { model } from '../model/access';
import type { GitStatusDTO } from '../plugins/git/services/GitService';
import type { SavePreview } from '../plugins/data-dictionary/services/PublishService';
import type { ChangeNode } from '../types/changes';
import { sentencesOf, STATUS_LABEL, STATUS_SIGN } from '../utils/changeTree';
import { errorText } from '../utils/errorText';
import { comparisonLink, VERSIONS_CHANGED } from '../utils/versionLinks';

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** What to call a version when the user doesn't say. */
export function describeChanges(changes: ChangeNode[], files: number): string {
  const sentences = sentencesOf(changes);
  if (sentences.length === 0) return `Update ${count(files, 'file')}`;
  if (sentences.length <= 2) return sentences.map((s) => s.text).join('; ');
  const packages = [...new Set(sentences.map((s) => (s.package === 'Whole project' ? 'the whole project' : s.package)))];
  return `${count(sentences.length, 'change')} in ${packages.length > 3 ? count(packages.length, 'package') : packages.join(', ')}`;
}

interface Unsaved {
  preview?: SavePreview;
  changes?: ChangeNode[];
  /** Why the files can't be read, or why the models can't be compared. */
  error?: string;
  compareError?: string;
}

function useUnsaved() {
  const run = useCommand();
  const [unsaved, setUnsaved] = useState<Unsaved>({});
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    const show = (next: Unsaved) => { if (mine === latest.current) setUnsaved(next); };
    let preview: SavePreview;
    try {
      preview = await run('data-dictionary.publish.previewSave');
    } catch (e) {
      return show({ error: errorText(e, 'The unsaved changes could not be read.') });
    }
    if (preview.files.length === 0) return show({ preview, changes: [] });
    // The changes shown before stay until the new ones are there.
    if (mine === latest.current) setUnsaved((u) => ({ preview, changes: u.changes?.length ? u.changes : undefined }));
    try {
      const { changes } = await model().read('versions.changes', [preview.head, '']);
      show({ preview, changes });
    } catch (e) {
      show({ preview, compareError: errorText(e, 'The models could not be compared.') });
    }
  }, [run]);
  useEffect(() => {
    void load();
    // The files can change outside the app.
    const again = () => void load();
    window.addEventListener('focus', again);
    return () => { latest.current++; window.removeEventListener('focus', again); };
  }, [load]);
  return { ...unsaved, load };
}

type Shared = { name: string; tracking: boolean; ahead: number; behind: number };

function sharedOf(status: GitStatusDTO): Shared {
  const branch = typeof status.branch === 'object' ? status.branch : undefined;
  const ahead = branch?.ahead ?? status.ahead ?? 0;
  return {
    name: branch?.current ?? (typeof status.branch === 'string' ? status.branch : status.current) ?? 'main',
    tracking: !!branch?.tracking || ahead > 0,
    ahead,
    behind: branch?.behind ?? status.behind ?? 0,
  };
}

const panel = { padding: 14, border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--bg-raised)' } as const;
const heading = { margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 600 } as const;
const hint = { margin: 0, color: 'var(--text-muted)' } as const;

export default function SavePublishPage() {
  const run = useCommand();
  const { preview, changes, error, compareError, load } = useUnsaved();
  const [shared, setShared] = useState<Shared>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<'save' | 'publish' | 'sync'>();
  const [done, setDone] = useState<{ text: string; version?: { before: string; after: string } }>();
  const [failure, setFailure] = useState<string>();

  const loadShared = useCallback(() => {
    run('data-dictionary.git.getStatus').then((s) => setShared(sharedOf(s))).catch(() => setShared(undefined));
  }, [run]);
  useEffect(loadShared, [loadShared]);

  const act = async (what: 'save' | 'publish' | 'sync', work: () => Promise<NonNullable<typeof done>>, problem: string) => {
    setBusy(what);
    setDone(undefined);
    setFailure(undefined);
    try {
      setDone(await work());
    } catch (e) {
      setFailure(errorText(e, problem));
    }
    await load();
    loadShared();
    window.dispatchEvent(new Event(VERSIONS_CHANGED));
    setBusy(undefined);
  };

  const files = preview?.files ?? [];
  const proposed = describeChanges(changes ?? [], files.length);
  const save = () => act('save', async () => {
    const { commitHash } = await run('data-dictionary.publish.save', { message: message.trim() || proposed });
    setMessage('');
    return { text: 'Your changes are saved as a new version.', version: commitHash ? { before: preview!.head, after: commitHash } : undefined };
  }, 'The changes could not be saved.');
  const publish = () => act('publish', async () => {
    await run('data-dictionary.publish.publish', {});
    return { text: 'Your versions are published to the team.' };
  }, 'The versions could not be published. Get the latest from the team first, then publish again.');
  const sync = () => act('sync', async () => {
    await run('data-dictionary.publish.sync', {});
    return { text: 'You have the latest versions of the team.' };
  }, 'The latest versions could not be fetched. Save your changes first, then try again.');

  const modelChanges = sentencesOf(changes ?? []);
  const breaking = modelChanges.filter((c) => c.breaking).length;

  return (
    <div className="flex flex-col gap-4" style={{ padding: 16, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
      <ChangesHeader title="Save and publish" />

      {done && (
        <p role="status" style={{ margin: 0, padding: '8px 12px', background: 'var(--success-soft)', border: '1px solid var(--success)', borderRadius: 'var(--radius-sm)' }}>
          {done.text}{' '}
          {done.version && <Link className="link" to={comparisonLink(done.version.before, done.version.after)}>See what it contains</Link>}
        </p>
      )}
      {failure && <Refusal>{failure}</Refusal>}

      <div className="grid gap-6 items-start lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <section aria-labelledby="save-title" className="flex flex-col gap-3" style={panel}>
            <h2 id="save-title" style={heading}>Save a version</h2>
            <label className="flex flex-col gap-1">
              <span>What did you change? <span style={{ color: 'var(--text-muted)' }}>(optional)</span></span>
              <textarea
                rows={3}
                value={message}
                placeholder={files.length > 0 ? proposed : undefined}
                onChange={(e) => setMessage(e.target.value)}
                className="placeholder:text-[var(--text-muted)] placeholder:opacity-100"
                style={{ padding: '6px 8px', font: 'inherit', color: 'var(--text)', background: 'var(--bg)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-sm)', resize: 'vertical' }}
              />
            </label>
            <Button size="lg" variant="primary" className="max-sm:!h-11 justify-center" onClick={save} disabled={!!busy || files.length === 0}>
              {busy === 'save' ? 'Saving…' : files.length > 0 ? `Save ${count(files.length, 'file')}` : 'Nothing to save'}
            </Button>
          </section>

          <section aria-labelledby="publish-title" className="flex flex-col gap-3" style={panel}>
            <h2 id="publish-title" style={heading}>Share with the team</h2>
            <p style={hint}>
              {!shared ? 'The shared copy can\'t be reached.'
                : !shared.tracking ? <>The workspace <strong>{shared.name}</strong> has no shared copy yet.</>
                  : <>
                    Workspace <strong>{shared.name}</strong>: {shared.ahead === 0 ? 'every saved version is published' : `${count(shared.ahead, 'version')} not published yet`}
                    {shared.behind > 0 && `, ${count(shared.behind, 'new version')} from the team`}.
                  </>}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="lg" variant="secondary" className="max-sm:!h-11" onClick={publish} disabled={!!busy || !shared?.ahead}>
                {busy === 'publish' ? 'Publishing…' : 'Publish'}
              </Button>
              <Button size="lg" variant="ghost" className="max-sm:!h-11" onClick={sync} disabled={!!busy || !shared?.tracking}>
                {busy === 'sync' ? 'Getting…' : 'Get the latest'}
              </Button>
            </div>
          </section>
        </div>

        <section aria-labelledby="changes-title" className="flex flex-col gap-3 min-w-0">
          <h2 id="changes-title" style={heading}>Not saved yet</h2>
          {error && <Refusal>{error}</Refusal>}
          {!preview && !error && <EmptyState kind="loading" inline title="Looking for changes" />}
          {preview && files.length === 0 && <EmptyState inline title="Everything is saved" message="Your files are the same as in the last version." />}
          {files.length > 0 && (
            <>
              {compareError && <Refusal>{compareError} You can still save the files.</Refusal>}
              {!changes && !compareError && <EmptyState kind="loading" inline title="Comparing with the last version" />}
              {changes && (
                <p role="status" style={hint}>
                  {modelChanges.length === 0 ? 'No change to the model' : <strong style={{ color: 'var(--text)' }}>{count(modelChanges.length, 'change')} in the model</strong>}
                  {breaking > 0 && `, ${breaking} may break something`}, {count(files.length, 'file')}.{' '}
                  {modelChanges.length > 0 && <Link className="link" style={{ color: 'var(--accent)' }} to={`${comparisonLink(preview!.head)}&view=diagram`}>Show as a diagram</Link>}
                </p>
              )}
              {changes && changes.length > 0 && <ChangeTree nodes={changes} />}
              <details open={changes?.length === 0 || !!compareError}>
                <summary className="cursor-pointer min-h-6 max-sm:min-h-11" style={{ color: 'var(--text-muted)' }}>Files ({files.length})</summary>
                <ul style={{ margin: '4px 0 0', padding: 0, listStyle: 'none' }}>
                  {files.map((f) => (
                    <li key={f.path} className="flex gap-2" style={{ padding: '2px 0', overflowWrap: 'anywhere' }}>
                      <span aria-hidden="true" className="font-mono shrink-0" style={{ width: 14 }}>{STATUS_SIGN[f.status]}</span>
                      <span className="sr-only">{STATUS_LABEL[f.status]}: </span>
                      <span className="font-mono min-w-0">{f.path}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
