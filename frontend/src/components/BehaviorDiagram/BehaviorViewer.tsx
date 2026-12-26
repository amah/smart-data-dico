/**
 * The state machines, activities or sequences in scope: a list of all of them,
 * the diagram of the chosen one, and links to its class and to the behaviours
 * it uses or is used by.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useBehaviors } from '../../hooks/useBehaviors';
import { umlApi } from '../../services/api';
import type { ActivitySummary, BehaviorList, StateMachineSummary } from '../../types/behaviors';
import type { UmlClassifier } from '../../types/uml';
import { urlIn, type BehaviorView, type Place } from '../../utils/areas';
import { classesInvolved, drawnAs, isIn, pageOf } from '../../utils/behaviors';
import { errorText } from '../../utils/errorText';
import FavoriteButton from '../FavoriteButton';
import { EmptyState, Input } from '../ui';
import { BehaviorDiagram, type Behavior } from './BehaviorDiagram';
import { SequenceDiagram } from './SequenceDiagram';

type Drawable = StateMachineSummary | ActivitySummary;

interface BehaviorViewerProps {
  service?: string;
  /** Only those of this class. */
  entity?: Place['entity'];
  kind: BehaviorView;
  /** Id of the one to show. The first when there is no such one. */
  selected?: string;
  onSelect: (id: string, kind: BehaviorView) => void;
}

const WORDS = {
  activity: { one: 'Activity', many: 'activities', how: 'An activity is drawn from the steps of an operation. Add them in the Actions tab of an entity.' },
  sequence: { one: 'Operation', many: 'sequences', how: 'A sequence is worked out from the steps of an operation. Add them in the Actions tab of an entity.' },
  'state-machine': { one: 'State machine', many: 'state machines', how: 'Add one in the State machines tab of an entity.' },
};

/** More rows than this are slow to draw and to read; the filter finds the others. */
const MAX_ROWS = 200;

export default function BehaviorViewer({ service, entity, kind, selected, onSelect }: BehaviorViewerProps) {
  const { list, error, load } = useBehaviors();
  const words = WORDS[kind];
  const choices = useMemo(() => (list ? drawnAs(list, kind) : [])
    .filter((b) => isIn(b.package, service) && (!entity || (b.owner === entity.name && isIn(b.package, entity.package)))), [list, kind, service, entity]);

  if (error) return <EmptyState kind="error" title="The model could not be read" message={error} action={{ label: 'Try again', onClick: load }} inline />;
  if (!list) return <EmptyState kind="loading" inline />;
  // A link can lead to one in another package.
  const shown = drawnAs(list, kind).find((b) => b.id === selected) ?? choices[0];
  if (!shown) {
    return (
      <EmptyState
        title={`No ${words.many}${entity ? ` in ${entity.name}` : service ? ` in ${service}` : ''}`}
        message={<>{words.how}{(entity || service) && <> <Link className="link" to={urlIn('diagrams', { view: kind })}>Show those of the whole model</Link></>}</>}
        inline
      />
    );
  }
  const all = choices.includes(shown) ? choices : [shown, ...choices];
  return (
    <div className="h-full flex" style={{ fontSize: 'var(--fs-sm)' }}>
      <Choices choices={all} shown={shown} words={words} onSelect={(id) => onSelect(id, kind)} />
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center gap-x-5 gap-y-1 flex-wrap px-3 py-2" style={{ background: 'var(--bg-raised)', borderBottom: '1px solid var(--border)' }}>
          <label className="lg:hidden flex items-center gap-2 min-w-0 max-sm:w-full">
            {words.one}
            <select className="select select-bordered select-sm max-sm:h-11 min-w-0 flex-1" value={shown.id} onChange={(e) => onSelect(e.target.value, kind)}>
              {all.map((b) => <option key={b.id} value={b.id}>{b.owner}: {b.name}</option>)}
            </select>
          </label>
          <h2 className="max-lg:hidden" style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 600 }}>{shown.name}</h2>
          <span>
            <span style={{ color: 'var(--text-muted)' }}>of </span>
            <Link
              className="link inline-flex items-center min-h-6 max-sm:min-h-11"
              title={`Show ${shown.owner} in the class diagram`}
              to={`/diagram/${encodeURIComponent(shown.package)}?view=structural&entity=${encodeURIComponent(`${shown.package}/${shown.owner}`)}`}
            >
              {shown.owner}
            </Link>
            <span style={{ color: 'var(--text-muted)' }}> in {shown.package}</span>
          </span>
          <FavoriteButton target={{ kind: kind === 'state-machine' ? kind : 'activity', id: shown.id, name: shown.name }} />
          <Related list={list} shown={shown} kind={kind} onSelect={onSelect} />
          <Link className="link ml-auto inline-flex items-center min-h-6 max-sm:min-h-11" to={pageOf(shown, kind === 'state-machine' ? 'state-machines' : 'actions')}>
            Edit in {shown.owner}
          </Link>
        </div>
        <div className="flex-1 min-h-0">
          <Drawing key={`${kind} ${shown.id}`} list={list} shown={shown} kind={kind} onSelect={onSelect} />
        </div>
      </div>
    </div>
  );
}

function Choices({ choices, shown, words, onSelect }: { choices: Drawable[]; shown: Drawable; words: (typeof WORDS)[BehaviorView]; onSelect: (id: string) => void }) {
  const [filter, setFilter] = useState('');
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => { current.current?.scrollIntoView?.({ block: 'nearest' }); }, [shown.id]);
  const needle = filter.trim().toLowerCase();
  const found = needle ? choices.filter((b) => `${b.package}/${b.owner} ${b.name}`.toLowerCase().includes(needle)) : choices;
  const groups = new Map<string, Drawable[]>();
  for (const b of found.slice(0, MAX_ROWS)) {
    const key = `${b.package}/${b.owner}`;
    groups.set(key, [...(groups.get(key) ?? []), b]);
  }
  const label = `Filter ${words.many}`;
  return (
    <nav aria-label={words.many} className="hidden lg:flex flex-col w-64 shrink-0" style={{ borderRight: '1px solid var(--border)', background: 'var(--bg-raised)' }}>
      <div className="p-2"><Input icon="search" size="sm" value={filter} onChange={(e) => setFilter(e.currentTarget.value)} placeholder={label} aria-label={label} width="100%" /></div>
      <div className="flex-1 min-h-0 overflow-y-auto pb-3">
        {[...groups].map(([key, own]) => (
          <section key={key} aria-label={own[0].owner}>
            <h3 className="px-3 pt-2 pb-1 truncate" style={{ margin: 0, fontSize: 'var(--fs-sm)', fontWeight: 600 }}>
              {own[0].owner} <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>{own[0].package}</span>
            </h3>
            <ul className="list-none m-0 p-0">
              {own.map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    ref={b === shown ? current : undefined}
                    aria-current={b === shown ? 'true' : undefined}
                    title={b.name}
                    onClick={() => onSelect(b.id)}
                    className={`block w-full text-left truncate pl-6 pr-3 h-7 -outline-offset-2 ${b === shown ? '' : 'hover:bg-[var(--bg-hover)]'}`}
                    style={b === shown ? { background: 'var(--accent-soft)', fontWeight: 600 } : undefined}
                  >
                    {b.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {found.length === 0 && <p className="px-3 m-0" style={{ color: 'var(--text-muted)' }}>Nothing matches “{filter.trim()}”.</p>}
        {found.length > MAX_ROWS && <p className="px-3 pt-2 m-0" style={{ color: 'var(--text-muted)' }}>{found.length - MAX_ROWS} more. Type in the filter to find them.</p>}
      </div>
    </nav>
  );
}

/** What it calls, and what calls it. */
function Related({ list, shown, kind, onSelect }: { list: BehaviorList; shown: Drawable; kind: BehaviorView; onSelect: BehaviorViewerProps['onSelect'] }) {
  const operationView = kind === 'sequence' ? 'sequence' : 'activity';
  const isMachine = kind === 'state-machine';
  const groups: Array<[string, Array<{ to: Drawable; view: BehaviorView }>]> = [
    [isMachine ? 'Runs' : 'Calls', list.activities.filter((a) => shown.calls.includes(a.id)).map((to) => ({ to, view: operationView }))],
    ['Used by', isMachine ? [] : [
      ...list.activities.filter((a) => a.calls.includes(shown.id)).map((to) => ({ to, view: operationView }) as const),
      ...list.stateMachines.filter((m) => m.calls.includes(shown.id)).map((to) => ({ to, view: 'state-machine' }) as const),
    ]],
  ];
  return (
    <>
      {groups.filter(([, links]) => links.length > 0).map(([label, links]) => (
        <span key={label} className="flex items-center gap-x-2 flex-wrap">
          <span style={{ color: 'var(--text-muted)' }}>{label}</span>
          {links.map(({ to, view }) => (
            <button key={to.id} type="button" className="link min-h-6 max-sm:min-h-11" title={`${to.name} of ${to.owner}`} onClick={() => onSelect(to.id, view)}>{to.name}</button>
          ))}
        </span>
      ))}
    </>
  );
}

/** The diagram itself. Its class is read when it is shown, with the others that take part in a sequence. */
function Drawing({ list, shown, kind, onSelect }: { list: BehaviorList; shown: Drawable; kind: BehaviorView; onSelect: BehaviorViewerProps['onSelect'] }) {
  const [classes, setClasses] = useState<UmlClassifier[]>();
  const [error, setError] = useState<string>();
  const { id, package: path, owner: ownerName } = shown;

  useEffect(() => {
    let cancelled = false;
    const involved = kind === 'sequence' ? classesInvolved(list, id) : [{ package: path, owner: ownerName }];
    Promise.all(involved.map((c) => umlApi.getClassifier(c.package, c.owner)))
      .then((details) => { if (!cancelled) setClasses(details.map((d) => d.classifier)); })
      .catch((e) => { if (!cancelled) setError(errorText(e, `${ownerName} could not be read.`)); });
    return () => { cancelled = true; };
  }, [list, kind, id, path, ownerName]);

  const owner = classes?.find((c) => c.package === path && c.name === ownerName);
  const behavior = useMemo((): Behavior | undefined => {
    const isShown = (e: { id?: string; name?: string }) => (e.id ?? `${ownerName}.${e.name}`) === id;
    if (kind === 'state-machine') {
      const machine = owner?.ownedBehaviors?.find(isShown);
      return machine && { kind, machine };
    }
    const operation = owner?.ownedOperations?.find(isShown);
    return operation && { kind: 'activity', operation };
  }, [owner, ownerName, id, kind]);
  const activities = useMemo(() => new Set(list.activities.map((a) => a.id)), [list]);
  const hasActivity = useCallback((operation: string) => activities.has(operation), [activities]);
  const openActivity = useCallback((operation: string) => onSelect(operation, 'activity'), [onSelect]);

  if (error) return <EmptyState kind="error" title="The diagram could not be drawn" message={error} inline />;
  if (!classes) return <EmptyState kind="loading" inline />;
  if (!owner || !behavior) return <EmptyState title="It is no longer there" message={`${shown.name} was removed from ${ownerName}. Choose another one.`} inline />;
  return behavior.kind === 'activity' && kind === 'sequence'
    ? <SequenceDiagram owner={owner} operation={behavior.operation} model={classes} />
    : <BehaviorDiagram behavior={behavior} owner={ownerName} hasActivity={hasActivity} onOpenActivity={openActivity} />;
}
