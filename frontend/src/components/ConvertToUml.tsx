import { useEffect, useState } from 'react';
import { projectApi, type ConversionPlan } from '../services/ownServer';
import { Button } from './ui';
import Modal from './ui/Modal';

/** Opens the dialog, from the project menu. */
export const CONVERT_EVENT = 'dico:convert-to-uml';
const LATER_KEY = 'smart-data-dico-convert-later';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const messageOf = (e: unknown): string =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? 'The server can’t be reached.';

const later = (): string[] => {
  try { return JSON.parse(localStorage.getItem(LATER_KEY) ?? '[]'); } catch { return []; }
};

/** Only administrators may; without a login everyone is one. */
const mayConvert = (): boolean => {
  try { return (JSON.parse(localStorage.getItem('auth_user') ?? 'null')?.role ?? 'admin') === 'admin'; } catch { return true; }
};

const Lines = ({ title, lines }: { title: string; lines: string[] }) => (lines.length === 0 ? null : (
  <details>
    <summary style={{ cursor: 'pointer' }}>{title}</summary>
    <ul style={{ margin: '4px 0 0', paddingLeft: 18, listStyle: 'disc', fontSize: 'var(--fs-xs)', overflowWrap: 'anywhere', maxHeight: 180, overflow: 'auto' }}>
      {lines.map((l) => <li key={l}>{l}</li>)}
    </ul>
  </details>
));

/** For a project in the earlier format: offers to convert it to UML, and does so once confirmed. */
const ConvertToUml = () => {
  const [project, setProject] = useState<{ path: string; format?: string }>();
  const [isPutOff, setIsPutOff] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [plan, setPlan] = useState<ConversionPlan>();
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [backup, setBackup] = useState<string>();

  useEffect(() => {
    let isCurrent = true;
    projectApi.get()
      .then((info) => { if (isCurrent) { setProject(info); setIsPutOff(later().includes(info?.path)); } })
      .catch(() => { /* the pages report a server that can't be reached */ });
    return () => { isCurrent = false; };
  }, []);

  useEffect(() => {
    const open = () => setIsOpen(true);
    window.addEventListener(CONVERT_EVENT, open);
    return () => window.removeEventListener(CONVERT_EVENT, open);
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    let isCurrent = true;
    setPlan(undefined);
    setError('');
    projectApi.planConversion()
      .then((p) => { if (isCurrent) setPlan(p); })
      .catch((e) => { if (isCurrent) setError(messageOf(e)); });
    return () => { isCurrent = false; };
  }, [isOpen]);

  if (project?.format !== 'dictionary' || !mayConvert()) return null;

  const putOff = () => {
    localStorage.setItem(LATER_KEY, JSON.stringify([...new Set([...later(), project.path])]));
    setIsPutOff(true);
  };
  const convert = async () => {
    setIsBusy(true);
    setError('');
    try {
      setBackup((await projectApi.convert()).backup);
    } catch (e) {
      setError(messageOf(e));
    }
    setIsBusy(false);
  };
  // Everything on screen was read from the files that are gone now.
  const close = () => {
    if (backup) window.location.reload();
    else if (!isBusy) setIsOpen(false);
  };
  const isBlocked = !!plan && plan.blockers.length > 0;

  return (
    <>
      {!isPutOff && (
        <div
          role="region"
          aria-label="Project format"
          style={{
            display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 12px', flexShrink: 0, padding: '6px 16px',
            fontSize: 'var(--fs-sm)', color: 'var(--text)', background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border)',
          }}
        >
          <span>This project is in the earlier file format. UML is now the main one.</span>
          <span style={{ display: 'flex', gap: 6 }}>
            <Button size="sm" variant="primary" onClick={() => setIsOpen(true)}>Convert to UML…</Button>
            <Button size="sm" variant="ghost" onClick={putOff}>Not now</Button>
          </span>
        </div>
      )}
      <Modal open={isOpen} title={backup ? 'Project converted' : 'Convert this project to UML'} onClose={close} width={560}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 'var(--fs-sm)', color: 'var(--text)' }}>
          {backup && (
            <>
              <p role="status" style={{ margin: 0 }}>The project is now in the UML format, and nothing was lost.</p>
              <p style={{ margin: 0 }}>The earlier files are in <code style={{ overflowWrap: 'anywhere' }}>{backup}</code>, inside the project. Git ignores that folder. Delete it when you no longer need it.</p>
            </>
          )}
          {!backup && !plan && !error && <p role="status" style={{ margin: 0 }}>Checking the project…</p>}
          {!backup && plan && (
            <>
              <p style={{ margin: 0 }}>
                <strong>{plan.name}</strong>: {count(plan.packages, 'package')}, {count(plan.classes, 'class', 'classes')}, {count(plan.associations, 'association')}.
              </p>
              {isBlocked ? (
                <div role="alert" style={{ padding: '8px 10px', background: 'var(--danger-soft)', border: '1px solid var(--danger)', borderRadius: 'var(--radius-sm)' }}>
                  <strong>This project can’t be converted yet. Nothing was changed.</strong>
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18, listStyle: 'disc', overflowWrap: 'anywhere' }}>
                    {plan.blockers.slice(0, 20).map((b) => <li key={b}>{b}</li>)}
                  </ul>
                </div>
              ) : (
                <ul style={{ margin: 0, paddingLeft: 18, listStyle: 'disc', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <li>Nothing is lost: a test conversion there and back gave the same model.</li>
                  <li>{count(plan.replaced.length, 'model file is', 'model files are')} replaced by UML files. Documentation and other files stay as they are.</li>
                  <li>The earlier files are kept in a backup folder in the project.</li>
                  <li>Everyone who works on this project needs a version of the app that reads UML projects.</li>
                </ul>
              )}
              <Lines title={count(plan.modelErrors.length, 'problem already in the model, kept as is', 'problems already in the model, kept as they are')} lines={plan.modelErrors} />
              <Lines title={count(plan.notes.length, 'note from the converter', 'notes from the converter')} lines={plan.notes} />
              <Lines title="Files that are replaced" lines={plan.replaced} />
            </>
          )}
          {error && <p role="alert" style={{ margin: 0, color: 'var(--danger)', overflowWrap: 'anywhere' }}>{error}</p>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            {backup ? <Button variant="primary" onClick={close}>Continue</Button> : (
              <>
                <Button variant="ghost" onClick={close} disabled={isBusy}>{isBlocked ? 'Close' : 'Cancel'}</Button>
                {!isBlocked && <Button variant="primary" onClick={convert} disabled={!plan || isBusy}>{isBusy ? 'Converting…' : 'Convert'}</Button>}
              </>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
};

export default ConvertToUml;
