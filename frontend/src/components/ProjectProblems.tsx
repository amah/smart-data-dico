import { useEffect, useState } from 'react';
import { useLocation } from '../navigation';
import { projectApi } from '../services/ownServer';

/** Files of the project that can't be read. The app shows the rest, and saves nothing until they are fixed. */
const ProjectProblems = () => {
  const [problems, setProblems] = useState<string[]>([]);
  const { pathname } = useLocation();

  useEffect(() => {
    let isCurrent = true;
    const load = () => {
      projectApi.get()
        .then((info) => { if (isCurrent) setProblems(info?.problems ?? []); })
        .catch(() => { /* the pages report a server that can't be reached */ });
    };
    load();
    // The files are fixed in another program.
    window.addEventListener('focus', load);
    return () => {
      isCurrent = false;
      window.removeEventListener('focus', load);
    };
  }, [pathname]);

  if (problems.length === 0) return null;
  return (
    <div
      role="alert"
      style={{
        padding: '8px 16px', fontSize: 'var(--fs-sm)', color: 'var(--text)', flexShrink: 0,
        background: 'var(--danger-soft)', borderBottom: '1px solid var(--danger)', maxHeight: '30vh', overflow: 'auto',
      }}
    >
      <strong>{problems.length === 1 ? 'A project file' : `${problems.length} project files`} can’t be read.</strong>{' '}
      What’s in {problems.length === 1 ? 'it' : 'them'} is missing below, and nothing can be saved until this is fixed.
      <ul className="mono" style={{ margin: '4px 0 0', fontSize: 'var(--fs-xs)', overflowWrap: 'anywhere' }}>
        {problems.map((p) => <li key={p}>{p.split('\n')[0].replace(/:$/, '')}</li>)}
      </ul>
    </div>
  );
};

export default ProjectProblems;
