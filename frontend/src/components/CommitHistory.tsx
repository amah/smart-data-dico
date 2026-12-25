import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import UndoVersionDialog from './versions/UndoVersionDialog';
import { comparisonLink, EMPTY_TREE } from '../utils/versionLinks';
import { useCommand } from '../kernel/useCommand';
import { CommitInfo } from '../types';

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
      console.error('Error fetching commit history:', err);
      setError('Failed to load commit history. Please try again later.');
    } finally {
      setLoading(false);
    }
  };

  // The oldest of all versions has nothing before it to compare with.
  const isFirst = (index: number) => commits.length < limit && index === commits.length - 1;
  const linkClass = 'btn btn-sm btn-ghost';

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  };

  return (
    <div className="card bg-base-100 shadow-xl">
      <div className="card-body">
        <div className="flex justify-between items-center mb-6">
          <h1 className="card-title text-2xl">Version history</h1>
          
          <div className="form-control">
            <select
              aria-label="Number of versions"
              className="select select-bordered select-sm"
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
            >
              <option value={10}>Last 10 commits</option>
              <option value={20}>Last 20 commits</option>
              <option value={50}>Last 50 commits</option>
              <option value={100}>Last 100 commits</option>
            </select>
          </div>
        </div>
        
        {undoing && (
          <UndoVersionDialog
            commit={undoing}
            onClose={() => setUndoing(null)}
            // A new page load: everything on screen was read from the files before.
            onDone={(before, after) => window.location.assign(`${comparisonLink(before, after)}&done=undo`)}
          />
        )}

        {loading ? (
          <div className="flex justify-center items-center h-64">
            <span className="loading loading-spinner loading-lg"></span>
          </div>
        ) : error ? (
          <div className="alert alert-error">
            <svg xmlns="http://www.w3.org/2000/svg" className="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{error}</span>
          </div>
        ) : commits.length === 0 ? (
          <div className="alert alert-info">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" className="stroke-current shrink-0 w-6 h-6">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
            </svg>
            <span>No commit history found. Make your first commit to start tracking changes.</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table table-zebra w-full">
              <thead>
                <tr>
                  <th>Commit</th>
                  <th>Message</th>
                  <th>Author</th>
                  <th>Date</th>
                  <th>Compare</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {commits.map((commit, index) => (
                  <tr key={commit.hash} className="hover">
                    <td className="font-mono">{commit.hash.substring(0, 7)}</td>
                    <td className="max-w-xs truncate">{commit.message}</td>
                    <td>{commit.author}</td>
                    <td>{formatDate(commit.date)}</td>
                    <td>
                      <div className="flex gap-1">
                        <Link
                          className={linkClass}
                          to={comparisonLink(isFirst(index) ? EMPTY_TREE : `${commit.hash}^`, commit.hash)}
                          aria-label={`What changed in ${commit.message}`}
                        >
                          What changed
                        </Link>
                        <Link className={linkClass} to={comparisonLink(commit.hash)} aria-label={`Compare ${commit.message} with now`}>
                          With now
                        </Link>
                      </div>
                    </td>
                    <td>
                      {!isFirst(index) && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          onClick={() => setUndoing(commit)}
                          aria-label={`Undo ${commit.message}`}
                        >
                          Undo…
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default CommitHistory;