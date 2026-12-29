import { useEffect, useState } from 'react';
import ChangesHeader from '../components/versions/ChangesHeader';
import VersionChangePreview, { Refusal, useVersionChange } from '../components/versions/VersionChangePreview';
import { Button } from '../components/ui';
import { useCommand } from '../kernel/useCommand';
import { errorText } from '../utils/errorText';
import { useBrowserAddress } from '../navigation';
import { comparisonLink } from '../utils/versionLinks';

const friendlyName = (branch: string) => branch.replace(/^workspace\//, '');

/** Merges another workspace into the current one, after showing what that changes. */
export default function MergePage() {
  const run = useCommand();
  const [branches, setBranches] = useState<{ current: string; others: string[] } | null>(null);
  const [source, setSource] = useState('');
  const [isMerging, setIsMerging] = useState(false);
  const [error, setError] = useState<string>();
  const change = useVersionChange(source ? { type: 'merge', source } : null);

  useEffect(() => {
    run('data-dictionary.git.listBranches').then((data) => {
      const current = typeof data.current === 'object' ? data.current.name : data.current;
      setBranches({ current, others: (data.local || data.branches || []).filter((b) => b !== current) });
    }).catch((e) => setError(errorText(e, 'The workspaces could not be loaded.')));
  }, [run]);

  const address = useBrowserAddress();
  const merge = async () => {
    if (!change.preview) return;
    setIsMerging(true);
    setError(undefined);
    try {
      const { commit } = await run('data-dictionary.publish.merge', { source, previewed: change.preview });
      // A new page load: everything on screen was read from the files before.
      window.location.assign(address(`${comparisonLink(change.preview.head, commit)}&done=merge`));
    } catch (e) {
      setError(errorText(e, 'The workspace could not be merged. Nothing was changed.'));
      setIsMerging(false);
    }
  };

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
      <ChangesHeader title="Merge a workspace" />
      <div style={{ maxWidth: 640, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <p style={{ margin: 0, color: 'var(--text-muted)' }}>
          Brings the saved changes of another workspace into {branches ? <strong>{friendlyName(branches.current)}</strong> : 'the current one'}.
          Nothing changes until you confirm.
        </p>

      {branches && branches.others.length === 0 && <p style={{ margin: 0 }}>There is no other workspace to merge.</p>}
      {branches && branches.others.length > 0 && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span>Workspace to merge</span>
          <select
            value={source}
            onChange={(e) => { setSource(e.target.value); setError(undefined); }}
            disabled={isMerging}
            style={{
              height: 34, padding: '0 8px', maxWidth: '100%', fontSize: 'var(--fs-md)', color: 'var(--text)',
              background: 'var(--bg-raised)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-sm)',
            }}
          >
            <option value="">Choose a workspace…</option>
            {branches.others.map((b) => <option key={b} value={b}>{friendlyName(b)}</option>)}
          </select>
        </label>
      )}

      {source && branches && (
        <>
          <VersionChangePreview {...change} />
          <div>
            <Button size="lg" variant="primary" onClick={merge} disabled={!change.isReady || isMerging}>
              {isMerging ? 'Merging…' : `Merge ${friendlyName(source)} into ${friendlyName(branches.current)}`}
            </Button>
          </div>
        </>
      )}
      {error && <Refusal>{error}</Refusal>}
      </div>
    </div>
  );
}
