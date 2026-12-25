/**
 * The activities, sequences or state machines in scope, one at a time: a list to
 * choose from, the diagram, and links to the behaviours it uses or is used by.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { umlApi } from '../../services/api';
import type { UmlClassifier } from '../../types/uml';
import { EmptyState } from '../ui';
import { calledOperations } from './activityGraph';
import { BehaviorDiagram, type Behavior } from './BehaviorDiagram';
import { SequenceDiagram } from './SequenceDiagram';

/** A sequence shows the same operations as an activity, but who does what. */
export type BehaviorView = Behavior['kind'] | 'sequence';

export interface OwnedBehavior {
  id: string;
  name: string;
  owner: UmlClassifier;
  behavior: Behavior;
  /** Operations it calls. */
  calls: string[];
}

/** Every activity with steps, and every state machine, of these classes. */
export function behaviorsOf(classifiers: UmlClassifier[]): OwnedBehavior[] {
  return classifiers.flatMap((owner) => [
    ...(owner.ownedOperations ?? []).filter((o) => o.method?.length).map((operation): OwnedBehavior => ({
      id: operation.id ?? `${owner.name}.${operation.name}`, name: operation.name ?? '', owner,
      behavior: { kind: 'activity', operation }, calls: calledOperations(operation.method),
    })),
    ...(owner.ownedBehaviors ?? []).map((machine): OwnedBehavior => ({
      id: machine.id ?? `${owner.name}.${machine.name}`, name: machine.name ?? '', owner,
      behavior: { kind: 'state-machine', machine },
      calls: [...new Set((machine.transitions ?? []).flatMap((t) => (t.effect ?? []).flatMap((e) => e.id ?? [])))],
    })),
  ]);
}

interface BehaviorViewerProps {
  service?: string;
  entity?: string;
  kind: BehaviorView;
  /** Id of the one to show. The first when there is no such one. */
  selected?: string;
  onSelect: (id: string, kind: BehaviorView) => void;
}

const WORDS = {
  activity: { one: 'Activity', none: 'No activities', how: 'An activity is drawn from the steps of an operation. Add them in the Actions tab of an entity.' },
  sequence: { one: 'Operation', none: 'No sequences', how: 'A sequence is worked out from the steps of an operation. Add them in the Actions tab of an entity.' },
  'state-machine': { one: 'State machine', none: 'No state machines', how: 'Add one in the State machines tab of an entity.' },
};

function Links({ label, to, kind, onSelect }: { label: string; to: OwnedBehavior[]; kind: BehaviorView; onSelect: BehaviorViewerProps['onSelect'] }) {
  if (to.length === 0) return null;
  return (
    <span className="flex items-center gap-2 flex-wrap">
      <span style={{ color: 'var(--text-subtle)' }}>{label}</span>
      {to.map((b) => (
        <button key={b.id} type="button" className="link link-primary font-mono max-sm:min-h-11" onClick={() => onSelect(b.id, b.behavior.kind === 'activity' && kind === 'sequence' ? 'sequence' : b.behavior.kind)}>{b.name}</button>
      ))}
    </span>
  );
}

export default function BehaviorViewer({ service, entity, kind, selected, onSelect }: BehaviorViewerProps) {
  const [classifiers, setClassifiers] = useState<UmlClassifier[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    setClassifiers(undefined);
    setError(undefined);
    umlApi.getDiagram({ package: service, classifier: service && entity })
      .then((model) => { if (!cancelled) setClassifiers(model.classifiers); })
      .catch((e) => { if (!cancelled) setError(e?.response?.data?.message ?? e?.message ?? 'The model could not be read'); });
    return () => { cancelled = true; };
  }, [service, entity]);

  const all = useMemo(() => behaviorsOf(classifiers ?? []), [classifiers]);
  const activities = useMemo(() => new Set(all.filter((b) => b.behavior.kind === 'activity').map((b) => b.id)), [all]);
  const hasActivity = useCallback((id: string) => activities.has(id), [activities]);
  const openActivity = useCallback((id: string) => onSelect(id, 'activity'), [onSelect]);

  // Those a sequence involves can be in any package.
  const [everyone, setEveryone] = useState<UmlClassifier[]>();
  const isSequence = kind === 'sequence';
  useEffect(() => {
    if (!isSequence || !service) return;
    let cancelled = false;
    umlApi.getDiagram().then((model) => { if (!cancelled) setEveryone(model.classifiers); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [isSequence, service]);

  const words = WORDS[kind];
  if (error) return <EmptyState kind="error" title="The model could not be read" message={error} inline />;
  if (!classifiers) return <EmptyState kind="loading" inline />;
  const choices = all.filter((b) => b.behavior.kind === (isSequence ? 'activity' : kind));
  // Of the entity the page is about first; its neighbours are there too.
  const shown = choices.find((b) => b.id === selected) ?? choices.find((b) => b.owner.name === entity) ?? choices[0];
  if (!shown) return <EmptyState title={words.none} message={words.how} inline />;

  const { owner, behavior } = shown;
  const ofOperation = behavior.kind === 'activity';
  return (
    <div className="h-full flex flex-col" style={{ fontSize: 'var(--fs-sm)' }}>
      <div className="flex items-center gap-x-5 gap-y-2 flex-wrap px-3 py-2" style={{ background: 'var(--bg-raised)' }}>
        <label className="flex items-center gap-2">
          {words.one}
          <select className="select select-bordered select-sm max-sm:h-11 font-mono" value={shown.id} onChange={(e) => onSelect(e.target.value, kind)}>
            {classifiers.map((c) => {
              const own = choices.filter((b) => b.owner === c);
              return own.length > 0 && (
                <optgroup key={c.id ?? `${c.package}/${c.name}`} label={service ? c.name : `${c.package} / ${c.name}`}>
                  {own.map((b) => <option key={b.id} value={b.id}>{c.name}::{b.name}</option>)}
                </optgroup>
              );
            })}
          </select>
        </label>
        <Links kind={kind} label={ofOperation ? 'Calls' : 'Runs'} to={all.filter((b) => shown.calls.includes(b.id))} onSelect={onSelect} />
        <Links kind={kind} label="Used by" to={all.filter((b) => ofOperation && b.calls.includes(shown.id))} onSelect={onSelect} />
        <Link className="link ml-auto max-sm:min-h-11" to={`/packages/${owner.package}/entities/${owner.name}?tab=${ofOperation ? 'actions' : 'state-machines'}`}>
          Edit in {owner.name}
        </Link>
      </div>
      <div className="flex-1 min-h-0">
        {behavior.kind === 'activity' && isSequence
          ? <SequenceDiagram owner={owner} operation={behavior.operation} model={everyone ?? classifiers} />
          : <BehaviorDiagram behavior={behavior} owner={owner.name} hasActivity={hasActivity} onOpenActivity={openActivity} />}
      </div>
    </div>
  );
}
