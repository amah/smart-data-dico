import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Breadcrumbs from '../../../../components/Breadcrumbs';
import { Button, EmptyState, HeaderToolsPlace, PageHeader, TOOL_BUTTON } from '../../../../components/ui';
import { CASE_SERVICE_TOKEN } from '../../../../kernel/tokens';
import { useCommand } from '../../../../kernel/useCommand';
import { useService } from '../../../../kernel/useService';
import type { CaseNode, ResolvedCase, ResolvedNode } from '../../../../types';
import CaseScopeMenu from '../../components/cases/CaseScopeMenu';
import CaseTreeTable from '../../components/cases/CaseTreeTable';
import { isIn, isOut, scopeFor } from '../../components/cases/caseTree';
import type { CaseService } from '../../services/CaseService';

type Said = Pick<CaseNode, 'traverse' | 'exclude' | 'metadata'>;

/** What has just happened, and what can be done about it. */
interface Notice {
  text: string;
  isProblem?: boolean;
  action?: { label: string; run: () => void };
}

const LIST = [{ label: 'Home', path: '/' }, { label: 'Cases', path: '/cases' }];
const nameAt = (path: string) => path.split('/').pop()!;

export default function CaseDetailPage() {
  const caseService = useService<CaseService>(CASE_SERVICE_TOKEN);
  const run = useCommand();
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [resolved, setResolved] = useState<ResolvedCase | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [changed, setChanged] = useState<{ path: string }>();
  const [tools, setTools] = useState<HTMLElement | null>(null);

  const load = useCallback(() => {
    setProblem(null);
    setResolved(null);
    setNotice(null);
    caseService.resolve(id).then(setResolved).catch((e) => setProblem(e?.response?.status === 404 ? 'There is no such case. It may have been deleted.' : 'The case could not be loaded. Check that the server is running.'));
  }, [id, caseService]);
  useEffect(load, [load]);

  /** Save what the case says about a path, and show what that changes. */
  const say = async (path: string, change: Said, done: (next: ResolvedCase) => string) => {
    const { path: _, ...before }: CaseNode = resolved?.nodes?.find((n) => n.path === path) ?? { path };
    try {
      await caseService.upsertNode(id, { path, ...before, ...change });
      const next = await caseService.resolve(id);
      setResolved(next);
      setChanged({ path });
      const undo = Object.fromEntries(Object.keys(change).map((key) => [key, before[key as keyof Said]]));
      setNotice({ text: done(next), action: { label: 'Undo', run: () => void say(path, undo, () => 'Undone.') } });
    } catch {
      setNotice({ isProblem: true, text: `The case was not changed: ${nameAt(path)} could not be saved.`, action: { label: 'Try again', run: () => void say(path, change, done) } });
    }
  };

  const scope = (node: ResolvedNode, isWanted: boolean) => void say(node.path, scopeFor(node, isWanted), (next) => {
    if (!isWanted) return `${node.entityName} is no longer in the case.`;
    const linked = next.resolvedNodes.filter((n) => n.path.startsWith(`${node.path}/`) && isOut(n)).length;
    return `${node.entityName} is in the case.${linked ? ` ${linked} more ${linked === 1 ? 'entity is' : 'entities are'} linked to it.` : ''}`;
  });

  const remove = async () => {
    if (!window.confirm(`Delete the case "${resolved?.name}"? The entities in it stay.`)) return;
    try {
      await run('data-dictionary.case.delete', { id });
      navigate('/cases');
    } catch {
      setNotice({ isProblem: true, text: 'The case could not be deleted.', action: { label: 'Try again', run: () => void remove() } });
    }
  };

  // An entity can be linked to several of those in the case.
  const count = (which: (n: ResolvedNode) => boolean) => new Set(resolved?.resolvedNodes.filter(which).map((n) => n.entityUuid)).size;
  const inside = count(isIn);
  const linked = count(isOut);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <h1 className="sr-only">{resolved?.name ?? 'Case'}</h1>
      <PageHeader
        className="pb-1"
        breadcrumb={<Breadcrumbs items={[...LIST, { label: resolved?.name ?? 'Case', path: `/cases/${id}` }]} />}
        description={resolved?.description}
        meta={resolved && (
          <span className="whitespace-nowrap max-sm:sr-only" title="Entities in the case, and those linked to them that could be added" style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-muted)' }}>
            {inside} in the case{linked > 0 && `, ${linked} linked`}
          </span>
        )}
        tools={<div ref={setTools} className="flex items-center gap-1.5 min-w-0 flex-1" />}
      />
      <HeaderToolsPlace value={tools}>
        {problem ? <EmptyState kind="error" title="No case to show" message={problem} action={{ label: 'Try again', onClick: load }} />
          : !resolved ? <EmptyState kind="loading" message="Loading the case…" />
            : (
              <CaseTreeTable
                key={id}
                nodes={resolved.resolvedNodes}
                said={resolved.nodes}
                changed={changed}
                onScope={scope}
                actions={[{ label: 'Edit the case', run: () => navigate(`/cases/${id}/edit`) }, { label: 'Delete the case', run: () => void remove() }]}
                onMetadataUpdated={() => { caseService.resolve(id).then(setResolved).catch(() => {}); }}
                onMetadataFailed={(name) => setNotice({ isProblem: true, text: `The value for ${name} could not be saved.` })}
              >
                <CaseScopeMenu
                  resolved={resolved}
                  onScope={scope}
                  onHide={(path, isHidden) => void say(path, { exclude: isHidden || undefined }, () => `${nameAt(path)} is ${isHidden ? 'hidden from the case' : 'shown again'}.`)}
                  onForget={(path) => void say(path, { exclude: undefined, traverse: undefined, metadata: undefined }, () => `${path} is removed from the case.`)}
                />
              </CaseTreeTable>
            )}
      </HeaderToolsPlace>
      {/* Always there, so that screen readers notice what comes into it. */}
      <div role="status">
        {notice && (
          <div className="flex items-center gap-2 mt-1.5" style={{ padding: '4px 4px 4px 10px', fontSize: 'var(--fs-sm)', background: notice.isProblem ? 'var(--danger-soft)' : 'var(--bg-raised)', border: `1px solid ${notice.isProblem ? 'var(--danger)' : 'var(--border-strong)'}`, borderRadius: 'var(--radius-md)' }}>
            <span className="flex-1 min-w-0">{notice.text}</span>
            {notice.action && <Button variant="secondary" className="shrink-0 max-sm:!h-11" onClick={notice.action.run}>{notice.action.label}</Button>}
            <Button variant="ghost" icon="close" className={TOOL_BUTTON} aria-label="Close this message" onClick={() => setNotice(null)} />
          </div>
        )}
      </div>
    </div>
  );
}
