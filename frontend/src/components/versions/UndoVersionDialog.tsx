import { useState } from 'react';
import { useCommand } from '../../kernel/useCommand';
import type { CommitInfo } from '../../types';
import { errorText } from '../../utils/errorText';
import { Button, Modal } from '../ui';
import VersionChangePreview, { Refusal, useVersionChange } from './VersionChangePreview';

interface UndoVersionDialogProps {
  commit: CommitInfo;
  onClose: () => void;
  onDone: (before: string, after: string) => void;
}

/** Shows what undoing a version does, and does it only when confirmed. */
export default function UndoVersionDialog({ commit, onClose, onDone }: UndoVersionDialogProps) {
  const run = useCommand();
  const change = useVersionChange({ type: 'undo', commit: commit.hash });
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string>();

  const undo = async () => {
    if (!change.preview) return;
    setIsBusy(true);
    setError(undefined);
    try {
      const { newCommitHash } = await run('data-dictionary.publish.revert', { commitHash: commit.hash, previewed: change.preview });
      onDone(change.preview.head, newCommitHash ?? 'HEAD');
    } catch (e) {
      setError(errorText(e, 'The version could not be undone.'));
      setIsBusy(false);
    }
  };

  return (
    <Modal open title="Undo this version" onClose={() => { if (!isBusy) onClose(); }} width={560}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 'var(--fs-sm)', color: 'var(--text)' }}>
        <p style={{ margin: 0 }}>
          This takes back the changes of <strong>{commit.message}</strong> ({commit.hash.slice(0, 7)}) and saves the result
          as a new version. Later versions stay, and so does the history.
        </p>
        <VersionChangePreview {...change} />
        {error && <Refusal>{error}</Refusal>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button size="lg" onClick={onClose} disabled={isBusy} autoFocus>Cancel</Button>
          <Button size="lg" variant="primary" onClick={undo} disabled={!change.isReady || isBusy}>
            {isBusy ? 'Undoing…' : 'Undo version'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
