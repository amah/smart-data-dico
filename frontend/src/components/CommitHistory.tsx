import { useState, useEffect } from 'react';
import { Link, useBrowserAddress } from '../navigation';
import UndoVersionDialog from './versions/UndoVersionDialog';
import { comparisonLink, EMPTY_TREE } from '../utils/versionLinks';
import { useCommand } from '../kernel/useCommand';
import { CommitInfo } from '../types';
import { errorText } from '../utils/errorText';
import { Button, EmptyState } from './ui';
import ChangesHeader from './versions/ChangesHeader';
import { Refusal } from './versions/VersionChangePreview';

const CommitHistory = () => {
  const [commits, setCommits] = useState<CommitInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [undoing, setUndoing] = useState<CommitInfo | null>(null);
  const [limit, setLimit] = useState(20);
  const run = useCommand();

  useEffect(() => {
    fetchCommitHistory();
  }, [limit]);

  const fetchCommitHistory = async () => {
    try {
      setLoading(true);
      setError(null);

      const data = await run('data-dictionary.git.log', { limit });
      // The framework log endpoint returns an array of log entries directly
      setCommits(data as unknown as CommitInfo[]);
    } catch (err) {
      setError(errorText(err, 'The history could not be loaded.'));
    } finally {
      setLoading(false);
    }
  };

  // The oldest of all versions has nothing before it to compare with.
  const address = useBrowserAddress();
  const isFirst = (index: number) => commits.length < limit && index === commits.length - 1;
  const linkClass = 'link inline-flex items-center min-h-6 max-sm:min-h-11';

  return (
    <div className="flex flex-col gap-4" style={{ padding: 16, fontSize: 'var(--fs-md)', color: 'var(--text)' }}>
      <ChangesHeader title="History" />

      {undoing && (
        <UndoVersionDialog
          commit={undoing}
          onClose={() => setUndoing(null)}
          // A new page load: everything on screen was read from the files before.
          onDone={(before, after) => window.location.assign(address(`${comparisonLink(before, after)}&done=undo`))}
        />
      )}

      {error && <Refusal>{error}</Refusal>}
      {loading && commits.length === 0 && <EmptyState kind="loading" inline title="Loading the versions" />}
      {!loading && !error && commits.length === 0 && (
        <EmptyState inline title="No saved version yet" message={<Link className="link" to="/version/save">Save the first version</Link>} />
      )}

      {commits.length > 0 && (
        <ol aria-label="Saved versions, newest first" style={{ margin: 0, padding: 0, listStyle: 'none', borderTop: '1px solid var(--border)' }}>
          {commits.map((commit, index) => (
            <li key={commit.hash} className="flex flex-wrap items-center gap-x-6 gap-y-1" style={{ padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
              <div className="min-w-0 flex-1 basis-80">
                <div style={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{commit.message}</div>
                <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
                  {commit.author}, <time dateTime={commit.date}>{formatDate(commit.date)}</time>, <span className="font-mono">{commit.hash.slice(0, 7)}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4" style={{ color: 'var(--accent)' }}>
                <Link
                  className={linkClass}
                  to={comparisonLink(isFirst(index) ? EMPTY_TREE : `${commit.hash}^`, commit.hash)}
                  aria-label={`What changed in ${commit.message}`}
                >
                  What changed
                </Link>
                <Link className={linkClass} to={comparisonLink(commit.hash)} aria-label={`Compare with now: ${commit.message}`}>
                  Compare with now
                </Link>
                {!isFirst(index) && (
                  <Button size="md" variant="secondary" className="max-sm:!h-11" onClick={() => setUndoing(commit)} aria-label={`Undo ${commit.message}`}>Undo…</Button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {commits.length >= limit && (
        <div>
          <Button size="md" variant="secondary" className="max-sm:!h-11" onClick={() => setLimit(limit + 50)} disabled={loading}>{loading ? 'Loading…' : 'Show older versions'}</Button>
        </div>
      )}
    </div>
  );
};

const formatDate = (date: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));

export default CommitHistory;
