/**
 * What a merge or an undo would do to the model, before it is done: the changes
 * in the words of the comparison page, or the reason why it isn't possible.
 */

import { useEffect, useState, type ReactNode } from 'react';
import { useCommand } from '../../kernel/useCommand';
import type { VersionChangePreview as Preview } from '../../plugins/data-dictionary/services/PublishService';
import { errorText } from '../../utils/errorText';
import { buildChangeRows, KIND_LABEL, SEVERITY_ORDER, type ChangeRow, type LogicalDiff } from '../../utils/modelChanges';
import { comparisonLink } from '../../utils/versionLinks';

export type VersionChange = { type: 'merge'; source: string } | { type: 'undo'; commit: string };

/** The preview of a change, read again when `change` differs. `ready` only when it can be applied. */
export function useVersionChange(change: VersionChange | null) {
  const run = useCommand();
  const [state, setState] = useState<{ preview?: Preview; rows?: ChangeRow[]; error?: string }>({});
  const key = change && JSON.stringify(change);

  useEffect(() => {
    let isCurrent = true;
    setState({});
    if (!key) return;
    const wanted = JSON.parse(key) as VersionChange;
    (async () => {
      try {
        const preview = wanted.type === 'merge'
          ? await run('data-dictionary.publish.previewMerge', { source: wanted.source })
          : await run('data-dictionary.publish.previewRevert', { commitHash: wanted.commit });
        if (isCurrent) setState({ preview });
        if (reasonAgainst(preview) || preview.files.length === 0) return;
        const diff = await run('data-dictionary.diff.getLogical', {
          left: { type: 'git-ref', ref: preview.head },
          right: { type: 'git-ref', ref: preview.result },
        });
        if (isCurrent) setState({ preview, rows: buildChangeRows(diff as LogicalDiff) });
      } catch (e) {
        if (isCurrent) setState((s) => ({ ...s, error: errorText(e, 'The preview could not be made.') }));
      }
    })();
    return () => { isCurrent = false; };
  }, [key, run]);

  const isReady = !!state.preview && !state.error && !reasonAgainst(state.preview)
    && (state.preview.files.length === 0 || !!state.rows);
  return { ...state, isReady };
}

const list = (files: string[]) => (files.length > 5 ? `${files.slice(0, 5).join(', ')} and ${files.length - 5} more` : files.join(', '));

function reasonAgainst(p: Preview): string | undefined {
  if (p.unsaved.length > 0) return `Some changes are not saved yet: ${list(p.unsaved)}. Save them first.`;
  if (p.conflicts.length > 0) return `Both versions changed the same lines in ${list(p.conflicts)}. This can't be combined automatically.`;
  if (p.problem) return p.problem;
  if (p.empty) return 'Nothing would change: the current version already has the result.';
  return undefined;
}

const SHOWN = 8;
const boxStyle = { padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', overflowWrap: 'anywhere' } as const;

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

export function Refusal({ children }: { children: ReactNode }) {
  return (
    <div role="alert" style={{ ...boxStyle, color: 'var(--text)', background: 'var(--danger-soft)', borderColor: 'var(--danger)' }}>
      {children}
    </div>
  );
}

export default function VersionChangePreview({ preview, rows, error }: { preview?: Preview; rows?: ChangeRow[]; error?: string }) {
  if (error) return <Refusal>{error}</Refusal>;
  if (!preview) return <p role="status" style={{ margin: 0 }}>Checking what would change…</p>;
  const reason = reasonAgainst(preview);
  if (reason) return <Refusal>{reason}</Refusal>;
  if (preview.files.length > 0 && !rows) return <p role="status" style={{ margin: 0 }}>Comparing the models…</p>;

  const changes = [...(rows ?? [])].sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity));
  return (
    <div style={{ ...boxStyle, background: 'var(--bg-raised)', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p role="status" style={{ margin: 0 }}>
        <strong>{changes.length > 0 ? `${count(changes.length, 'change')} in the model` : 'No change to entities, attributes, associations or rules'}</strong>
        {`, ${count(preview.files.length, 'file')}.`}
      </p>
      {changes.length > 0 && (
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {changes.slice(0, SHOWN).map((row) => (
            <li key={row.key}>
              {sentence(row)} <span style={{ color: 'var(--text-muted)' }}>({row.packageName})</span>
            </li>
          ))}
        </ul>
      )}
      <p style={{ margin: 0, color: 'var(--text-muted)' }}>
        State machines, actions, cases and events are counted in the files, but not listed.
        {preview.filesOutside.length > 0 && ` ${count(preview.filesOutside.length, 'file')} outside this project would change too: ${list(preview.filesOutside)}.`}
      </p>
      {changes.length > 0 && (
        <a href={comparisonLink(preview.head, preview.result)} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', textDecoration: 'underline' }}>
          {changes.length > SHOWN ? `See all ${changes.length} changes` : 'See the details'} (new tab)
        </a>
      )}
    </div>
  );
}

function sentence(row: ChangeRow): string {
  const kind = KIND_LABEL[row.kind];
  const what = row.scope === 'attribute' || row.scope === 'constraint' ? `${row.entityName}.${row.subject}` : row.subject;
  const scope = row.scope === 'relationship' ? 'association' : row.scope;
  const earlier = row.kind === 'rename' && row.before?.match(/^name: (.+?)(?: · |$)/)?.[1];
  if (earlier) return `Renamed ${scope} ${earlier} to ${what}`;
  return `${kind.charAt(0)}${kind.slice(1).toLowerCase()} ${scope} ${what}`;
}
