import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from '../navigation';
import { authApi, projectApi, filesystemApi } from '../services/ownServer';
import GitStatusIndicator from './GitStatusIndicator';
import SpotlightSearch from './SpotlightSearch';
import { useOffers } from '../model/hooks';
import { isOffered } from '../utils/offered';
import { useAppMode } from '../hooks/useAppMode';
import { usePrefs } from '../hooks/usePrefs';
import { CONVERT_EVENT } from './ConvertToUml';
import { Icon, DensitySwitcher } from './ui';

interface NavbarProps {
  toggleSidebar: () => void;
  toggleChat?: () => void;
  chatOpen?: boolean;
}

const RECENT_KEY = 'smart-data-dico-recent-projects';

const Navbar = ({ toggleSidebar, toggleChat, chatOpen }: NavbarProps) => {
  const [isAuthenticated, setIsAuthenticated] = useState(authApi.isAuthenticated());
  const navigate = useNavigate();
  const { theme, toggleTheme, density, setDensity, variant, setVariant } = usePrefs();
  const appStatus = useAppMode();
  const { mode } = appStatus;

  // Project state (#95)
  const [projectName, setProjectName] = useState('');
  const [projectPath, setProjectPath] = useState('');
  const [projectFormat, setProjectFormat] = useState<string>();
  const [, setProjectOpen] = useState(true);
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [showPathInput, setShowPathInput] = useState<'open' | 'init' | null>(null);
  const [pathInput, setPathInput] = useState('');
  const [projectError, setProjectError] = useState('');
  const [showAbout, setShowAbout] = useState(false);
  // When set, a project switch is in progress — show a blocking overlay until
  // the (possibly restarting) backend is back and the page reloads.
  const [switching, setSwitching] = useState<string | null>(null);
  const [recentProjects, setRecentProjects] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; }
  });

  const loadProject = useCallback(async () => {
    try {
      const info = await projectApi.get();
      setProjectName(info.name);
      setProjectPath(info.path);
      setProjectOpen(info.isOpen);
      setProjectFormat(info.format);
    } catch { /* ignore */ }
  }, []);

  const hasProjects = useOffers('projects');
  useEffect(() => { if (hasProjects) void loadProject(); }, [hasProjects, loadProject]);

  const addRecent = (p: string) => {
    const updated = [p, ...recentProjects.filter(r => r !== p)].slice(0, 8);
    setRecentProjects(updated);
    localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
  };

  const confirmIfDirty = async (action: string): Promise<boolean> => {
    try {
      const status = await projectApi.status();
      if (status.clean) return true;
      const n = status.files.length;
      return window.confirm(
        `You have ${n} uncommitted change${n === 1 ? '' : 's'} in the current project.\n\n` +
        `${action} will leave them behind (they remain on disk but won't be tracked by the new project). ` +
        `Commit or discard them first?\n\nProceed anyway?`,
      );
    } catch {
      return true;
    }
  };

  // After a managed project-switch, the backend exits and is respawned with the
  // new DATA_DIR. Poll /api/status until it answers, then reload into the new
  // project. (Outside managed mode the server doesn't restart and we reload
  // immediately — see switchProject.)
  const waitForBackendThenReload = async () => {
    const deadline = Date.now() + 30000;
    await new Promise(r => setTimeout(r, 500)); // let the old server begin exiting
    while (Date.now() < deadline) {
      try {
        const r = await fetch('/api/status', { cache: 'no-store' });
        if (r.ok) { window.location.reload(); return; }
      } catch { /* server is restarting */ }
      await new Promise(r => setTimeout(r, 500));
    }
    window.location.reload(); // timed out — reload anyway; home page surfaces any error
  };

  // Shared open/init/close/recent flow: show a blocking overlay, run the action,
  // and wait for the restart (if any) before reloading.
  const switchProject = async (label: string, action: () => Promise<any>) => {
    setProjectError('');
    setSwitching(label);
    try {
      const res = await action();
      if (res?.restarting) {
        await waitForBackendThenReload();
      } else {
        loadProject();
        window.location.reload();
      }
    } catch (e: any) {
      setSwitching(null);
      setProjectError(e?.response?.data?.message || 'Failed to switch project');
    }
  };

  const handleOpenProject = async () => {
    setProjectError('');
    if (!(await confirmIfDirty('Opening a different project'))) return;
    const target = pathInput;
    addRecent(target);            // persisted to localStorage → survives the reload
    setShowPathInput(null);
    setPathInput('');
    await switchProject(`Opening ${target} …`, () => projectApi.open(target));
  };

  const handleInitProject = async () => {
    setProjectError('');
    if (!(await confirmIfDirty('Initializing a new project'))) return;
    const target = pathInput;
    addRecent(target);
    setShowPathInput(null);
    setPathInput('');
    await switchProject(`Initializing ${target} …`, () => projectApi.init(target));
  };

  const handleCloseProject = async () => {
    if (!(await confirmIfDirty('Closing the project'))) return;
    await switchProject('Closing project …', () => projectApi.close());
  };

  const handleOpenRecent = async (p: string) => {
    if (!(await confirmIfDirty('Switching project'))) return;
    addRecent(p);
    setShowProjectMenu(false);
    await switchProject(`Opening ${p} …`, () => projectApi.open(p));
  };

  const handleLogout = () => {
    authApi.logout();
    setIsAuthenticated(false);
    navigate('/login');
  };

  // Calm or bold: the default warm neutral, or a dark palette of its own.
  const variantButton = (
    <button
      onClick={() => setVariant(variant === 'bold' ? 'calm' : 'bold')}
      title={`Switch to ${variant === 'bold' ? 'Calm' : 'Bold'} variant`}
      aria-label="Toggle variant"
      style={{
        background: variant === 'bold' ? 'var(--accent-soft)' : 'transparent',
        color: variant === 'bold' ? 'var(--accent)' : 'var(--text-muted)',
        border: 'none',
        padding: 6,
        borderRadius: 'var(--radius-sm)',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        cursor: 'pointer',
        fontSize: 'var(--fs-xs)',
        fontFamily: 'var(--font-mono)',
        fontWeight: 500,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
      }}
    >
      <Icon name="sparkle" size={11} />
      {variant === 'bold' ? 'bold' : 'calm'}
    </button>
  );

  return (
    <div
      className="gap-2.5 px-3 max-sm:gap-1.5 max-sm:px-2"
      style={{
        height: 48,
        display: 'flex',
        alignItems: 'center',
        background: 'var(--bg-raised)',
        borderBottom: '1px solid var(--border)',
        color: 'var(--text)',
        flexShrink: 0,
      }}
    >
      {/* Blocking overlay shown while switching projects (covers the restart +
          reload, so the app never just looks frozen). position:fixed → covers
          the viewport regardless of where it sits in the tree. */}
      {switching && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'var(--scrim-strong)', backdropFilter: 'blur(2px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <div
            style={{
              background: 'var(--bg-raised)', color: 'var(--text)',
              border: '1px solid var(--border)', borderRadius: 8,
              padding: '20px 28px', display: 'flex', alignItems: 'center', gap: 12,
              fontSize: 'var(--fs-sm)', boxShadow: 'var(--shadow-lg)',
            }}
          >
            <span
              style={{
                width: 18, height: 18, borderRadius: '50%',
                border: '2px solid var(--border)', borderTopColor: 'var(--accent)',
                display: 'inline-block', animation: 'sdd-nav-spin 0.8s linear infinite',
              }}
            />
            <span>{switching}</span>
          </div>
          <style>{`@keyframes sdd-nav-spin{to{transform:rotate(360deg)}}`}</style>
        </div>
      )}
      {/* Mobile sidebar toggle */}
      <button
        className="md:hidden shrink-0"
        onClick={toggleSidebar}
        aria-label="Open navigation"
        style={{
          background: 'transparent', border: 'none', padding: 6, borderRadius: 'var(--radius-sm)',
          color: 'var(--text-muted)', display: 'grid', placeItems: 'center', cursor: 'pointer',
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h7" />
        </svg>
      </button>

      {/* Product mark + breadcrumb */}
      <Link
        to="/"
        title="Home"
        className="shrink-0"
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 8,
          textDecoration: 'none', color: 'var(--text)',
        }}
      >
        <span
          className="mono"
          style={{
            width: 20, height: 20, borderRadius: 'var(--radius-sm)',
            background: 'var(--accent)', color: 'var(--accent-fg)',
            display: 'grid', placeItems: 'center',
            fontSize: 11, fontWeight: 600, letterSpacing: '-0.02em',
          }}
        >
          DD
        </span>
        <span className="max-sm:sr-only" style={{ fontSize: 'var(--fs-md)', fontWeight: 600, letterSpacing: '-0.01em' }}>
          Dictionary
        </span>
      </Link>

      {/* Project picker (#95) — preserved; dressed to match grammar */}
      {projectName && (
        <>
          <span style={{ color: 'var(--text-subtle)' }}>/</span>
          <div style={{ position: 'relative', minWidth: 96 }}>
            <button
              onClick={() => setShowProjectMenu(!showProjectMenu)}
              title={`${projectName}\n${projectPath}`}
              aria-label={`Project ${projectName}`}
              aria-expanded={showProjectMenu}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 5, maxWidth: '100%',
                background: 'transparent', border: 'none',
                color: 'var(--text-muted)', fontSize: 'var(--fs-sm)',
                padding: '4px 6px', borderRadius: 'var(--radius-sm)', cursor: 'pointer',
              }}
              onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-hover)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
            >
              <span className="max-sm:hidden shrink-0"><Icon name="folder" size={13} /></span>
              <span className="truncate" style={{ fontWeight: 500, color: 'var(--text)' }}>{projectName}</span>
              <span className="shrink-0"><Icon name="chevron" size={11} /></span>
            </button>

            {showProjectMenu && (
              <div
                style={{
                  position: 'absolute', left: 0, top: '100%', marginTop: 4,
                  zIndex: 50, minWidth: 280,
                  background: 'var(--bg-raised)', color: 'var(--text)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 'var(--radius-md)',
                  boxShadow: 'var(--shadow-md)',
                  padding: 4,
                }}
              >
                <div
                  title={projectPath}
                  className="mono"
                  style={{
                    fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)',
                    padding: '6px 8px',
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                  }}
                >
                  {projectPath}
                </div>
                <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
                <MenuItem onClick={() => { setShowProjectMenu(false); setShowPathInput('open'); setPathInput(''); setProjectError(''); }}>
                  Open Project…
                </MenuItem>
                <MenuItem onClick={() => { setShowProjectMenu(false); setShowPathInput('init'); setPathInput(''); setProjectError(''); }}>
                  New Project…
                </MenuItem>
                {projectFormat === 'dictionary' && (
                  <MenuItem onClick={() => { setShowProjectMenu(false); window.dispatchEvent(new Event(CONVERT_EVENT)); }}>
                    Convert to UML…
                  </MenuItem>
                )}
                <MenuItem tone="danger" onClick={() => { setShowProjectMenu(false); handleCloseProject(); }}>
                  Close Project
                </MenuItem>
                {recentProjects.filter(p => p !== projectPath).length > 0 && (
                  <>
                    <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
                    <div
                      className="uppercase"
                      style={{
                        fontSize: 'var(--fs-xs)', color: 'var(--text-subtle)',
                        letterSpacing: '0.06em', padding: '6px 8px', fontWeight: 600,
                      }}
                    >
                      Recent
                    </div>
                    {recentProjects.filter(p => p !== projectPath).slice(0, 5).map(p => (
                      <MenuItem key={p} mono onClick={() => handleOpenRecent(p)}>
                        {p.split('/').slice(-2).join('/')}
                      </MenuItem>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* Folder picker modal (#95) */}
      {showPathInput && (
        <FolderPickerModal
          mode={showPathInput}
          pathInput={pathInput}
          setPathInput={setPathInput}
          error={projectError}
          onConfirm={showPathInput === 'open' ? handleOpenProject : handleInitProject}
          onCancel={() => setShowPathInput(null)}
        />
      )}

      {showAbout && (
        <AboutModal
          appStatus={appStatus}
          projectName={projectName}
          projectPath={projectPath}
          onClose={() => setShowAbout(false)}
        />
      )}

      {/* Center — ⌘K live search */}
      <div className="max-md:min-w-0" style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
        <SpotlightSearch />
      </div>

      {/* Right-side controls */}
      <div className="flex items-center shrink-0 gap-1.5 max-sm:gap-0.5">
        {isOffered('/version/save') && <GitStatusIndicator />}

        {/* Mobile search shortcut */}
        {isOffered('/search') && <Link
          to="/search"
          className="md:hidden"
          aria-label="Search"
          style={{
            padding: 6, borderRadius: 'var(--radius-sm)',
            color: 'var(--text-muted)', display: 'grid', placeItems: 'center',
          }}
        >
          <Icon name="search" size={14} />
        </Link>}

        {toggleChat && (
          <button
            onClick={toggleChat}
            title="AI Assistant"
            aria-pressed={!!chatOpen}
            style={{
              background: chatOpen ? 'var(--accent-soft)' : 'transparent',
              color: chatOpen ? 'var(--accent)' : 'var(--text-muted)',
              border: 'none',
              padding: 6, borderRadius: 'var(--radius-sm)',
              display: 'grid', placeItems: 'center', cursor: 'pointer',
            }}
          >
            <Icon name="sparkle" size={14} />
          </button>
        )}

        {/* On a phone these are in the menu, to leave room for the name of the project. */}
        <div className="flex items-center gap-1.5 max-sm:hidden">
          <DensitySwitcher value={density} onChange={setDensity} />
          {variantButton}
        </div>

        <button
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle theme"
          disabled={variant === 'bold'}
          style={{
            background: 'transparent', border: 'none',
            color: 'var(--text-muted)', padding: 6,
            borderRadius: 'var(--radius-sm)',
            display: 'grid', placeItems: 'center',
            cursor: variant === 'bold' ? 'not-allowed' : 'pointer',
            opacity: variant === 'bold' ? 0.35 : 1,
          }}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={14} />
        </button>

        {/* Admin menu — DaisyUI dropdown; tokens give it the Calm palette automatically */}
        <div className="dropdown dropdown-end">
          <label
            tabIndex={0}
            title="Admin"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 4,
              padding: 6, borderRadius: 'var(--radius-sm)',
              color: 'var(--text-muted)', cursor: 'pointer',
            }}
          >
            <Icon name="gear" size={14} />
          </label>
          <ul
            tabIndex={0}
            className="menu menu-sm dropdown-content mt-1 z-[50] p-2 shadow bg-base-100 rounded-box w-52 text-base-content"
          >
            {isOffered('/metamodel') && <li><Link to="/metamodel">Metamodel</Link></li>}
            {isOffered('/stereotypes') && <li><Link to="/stereotypes">Stereotypes</Link></li>}
            {isOffered('/import-export') && <li><Link to="/import-export">Import / Export</Link></li>}
            {isOffered('/version/history') && (
              <li className="border-t border-base-300 mt-1 pt-1">
                <Link to="/version/history">Version History</Link>
              </li>
            )}
            <li className="border-t border-base-300 mt-1 pt-1">
              <button onClick={() => setShowAbout(true)}>About</button>
            </li>
            <li className="sm:hidden border-t border-base-300 mt-1 pt-1">
              <div className="flex items-center gap-2">
                <DensitySwitcher value={density} onChange={setDensity} />
                {variantButton}
              </div>
            </li>
          </ul>
        </div>

        {/* User menu — server mode only */}
        {mode === 'server' && (
          <div className="dropdown dropdown-end">
            <label
              tabIndex={0}
              aria-label="Account"
              style={{
                width: 22, height: 22, borderRadius: '50%',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                display: 'grid', placeItems: 'center',
                fontSize: 10, fontWeight: 600,
                color: 'var(--text-muted)', cursor: 'pointer',
              }}
            >
              <Icon name="home" size={11} />
            </label>
            <ul
              tabIndex={0}
              className="menu menu-sm dropdown-content mt-1 z-[50] p-2 shadow bg-base-100 rounded-box w-52 text-base-content"
            >
              {isAuthenticated ? (
                <>
                  <li><button onClick={() => setShowAbout(true)}>About</button></li>
                  <li className="border-t border-base-300 mt-1 pt-1"><Link to="/profile">Profile</Link></li>
                  <li><Link to="/settings">Settings</Link></li>
                  <li><button onClick={handleLogout}>Logout</button></li>
                </>
              ) : (
                <>
                  <li><button onClick={() => setShowAbout(true)}>About</button></li>
                  <li className="border-t border-base-300 mt-1 pt-1"><Link to="/login">Login</Link></li>
                </>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};

function AboutModal({
  appStatus,
  projectName,
  projectPath,
  onClose,
}: {
  appStatus: ReturnType<typeof useAppMode>;
  projectName: string;
  projectPath: string;
  onClose: () => void;
}) {
  const version = appStatus.version || 'unknown';
  const runtimeRows = [
    ['Version', version],
    ['Mode', appStatus.mode],
    ['Profile', appStatus.profile],
    ['Authentication', appStatus.auth === 'jwt' ? 'JWT' : 'None'],
    ['Project', projectName || 'No project loaded'],
    ['Project path', projectPath || 'Not available'],
  ];

  return (
    <dialog className="modal modal-open" style={{ zIndex: 9999 }}>
      <div className="modal-box max-w-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-bold text-lg">About Smart Data Dictionary</h3>
            <p className="text-sm text-base-content/70 mt-1">
              Collaborative data dictionary management for YAML-backed projects.
            </p>
          </div>
          <button className="btn btn-sm btn-ghost btn-circle" aria-label="Close About dialog" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>

        <div className="mt-4 rounded-lg border border-base-300 overflow-hidden">
          <dl className="divide-y divide-base-300">
            {runtimeRows.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[130px_1fr] gap-3 px-3 py-2 text-sm">
                <dt className="text-base-content/60">{label}</dt>
                <dd className={label === 'Project path' ? 'font-mono text-xs break-all' : 'font-medium'}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="mt-4 text-xs text-base-content/60">
          Backend status comes from <span className="font-mono">/api/status</span>. Project data is stored on disk and selected by the active data directory.
        </div>

        <div className="modal-action">
          <button className="btn btn-primary" onClick={onClose}>Close</button>
        </div>
      </div>
      <form method="dialog" className="modal-backdrop"><button onClick={onClose}>close</button></form>
    </dialog>
  );
}

// Lightweight menu-item row used inside the project picker dropdown.
// Kept local to avoid prematurely committing to a shared <MenuItem/> shape.
function MenuItem({
  children, onClick, tone, mono,
}: { children: React.ReactNode; onClick: () => void; tone?: 'danger'; mono?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={mono ? 'mono' : undefined}
      style={{
        display: 'flex', alignItems: 'center', gap: 8,
        width: '100%', textAlign: 'left',
        background: 'transparent', border: 'none',
        padding: '5px 8px',
        fontSize: 'var(--fs-sm)',
        color: tone === 'danger' ? 'var(--danger)' : 'var(--text)',
        borderRadius: 'var(--radius-sm)', cursor: 'pointer',
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}
      onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-hover)'; }}
      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
    >
      {children}
    </button>
  );
}

// ────────────────────────────────────────────────────────────────────────
// Folder picker modal (#95) — server-side directory browsing
// ────────────────────────────────────────────────────────────────────────

function FolderPickerModal({
  mode,
  pathInput,
  setPathInput,
  error,
  onConfirm,
  onCancel,
}: {
  mode: 'open' | 'init';
  pathInput: string;
  setPathInput: (v: string) => void;
  error: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [browsePath, setBrowsePath] = useState('');
  const [directories, setDirectories] = useState<string[]>([]);
  const [parentPath, setParentPath] = useState('');
  const [hasDataDic, setHasDataDic] = useState(false);
  const [browseLoading, setBrowseLoading] = useState(false);

  const browse = useCallback(async (dir?: string) => {
    setBrowseLoading(true);
    try {
      const result = await filesystemApi.browse(dir);
      setBrowsePath(result.path);
      setParentPath(result.parent);
      setDirectories(result.directories);
      setHasDataDic(result.hasDataDictionaries);
      setPathInput(result.path);
    } catch { /* ignore */ }
    setBrowseLoading(false);
  }, [setPathInput]);

  useEffect(() => { browse(); }, [browse]);

  return (
    <dialog className="modal modal-open" style={{ zIndex: 9999 }}>
      <div className="modal-box max-w-lg">
        <h3 className="font-bold text-lg">
          {mode === 'open' ? 'Open Project' : 'New Project'}
        </h3>
        <p className="text-sm text-base-content/70 mt-1">
          {mode === 'open'
            ? 'Browse to a project folder containing dico.config.json, or type a path'
            : 'Browse to a folder where the new project should be created'}
        </p>
        {error && <div className="alert alert-error mt-2 py-2 text-sm">{error}</div>}

        {/* Path text input */}
        <div className="form-control mt-3">
          <div className="input-group">
            <input
              type="text"
              className="input input-bordered font-mono text-sm flex-1"
              placeholder="/Users/me/projects/my-dictionary"
              value={pathInput}
              onChange={e => setPathInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') onConfirm();
              }}
            />
            <button className="btn btn-square btn-outline" onClick={() => browse(pathInput)} title="Browse this path">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </button>
          </div>
        </div>

        {/* Folder browser */}
        <div className="border border-base-300 rounded-lg mt-3 max-h-64 overflow-y-auto">
          {browseLoading ? (
            <div className="flex justify-center py-4">
              <span className="loading loading-spinner loading-sm" />
            </div>
          ) : (
            <ul className="menu menu-compact p-1">
              {/* Current path */}
              <li className="menu-title">
                <span className="text-xs font-mono truncate" title={browsePath}>{browsePath}</span>
              </li>
              {/* Up to parent */}
              {parentPath !== browsePath && (
                <li>
                  <button className="text-sm py-1" onClick={() => browse(parentPath)}>
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-base-content/40" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                    </svg>
                    ..
                  </button>
                </li>
              )}
              {/* Subdirectories */}
              {directories.map(dir => {
                const fullPath = browsePath + '/' + dir;
                return (
                  <li key={dir}>
                    <button
                      className="text-sm py-1"
                      onClick={() => browse(fullPath)}
                      onDoubleClick={() => { setPathInput(fullPath); onConfirm(); }}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-warning" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                      {dir}
                    </button>
                  </li>
                );
              })}
              {directories.length === 0 && (
                <li className="text-xs text-base-content/50 px-4 py-2">No subdirectories</li>
              )}
            </ul>
          )}
        </div>

        {/* Status hint */}
        {hasDataDic && mode === 'open' && (
          <div className="text-sm text-success mt-2 flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            dico.config.json found — project folder
          </div>
        )}

        <div className="modal-action">
          <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button
            className="btn btn-primary"
            onClick={onConfirm}
            disabled={!pathInput.trim()}
          >
            {mode === 'open' ? 'Open' : 'Create & Open'}
          </button>
        </div>
      </div>
      <form method="dialog" className="modal-backdrop"><button onClick={onCancel}>close</button></form>
    </dialog>
  );
}

export default Navbar;
