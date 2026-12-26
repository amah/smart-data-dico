import type { BehaviorList } from '../types/behaviors';
import { MAX_DEPTH } from '../components/BehaviorDiagram/sequenceModel';
import type { BehaviorView } from './areas';

/** In the package, or in one inside it. */
export const isIn = (path: string, packageName: string | undefined): boolean =>
  !packageName || path === packageName || path.startsWith(`${packageName}/`);

/** Where a behaviour is edited: a tab of the page of its class. */
export const pageOf = ({ package: path, owner }: { package: string; owner?: string }, tab: 'actions' | 'events' | 'state-machines'): string =>
  (owner ? `/packages/${path}/entities/${encodeURIComponent(owner)}?tab=${tab}` : `/packages/${path}`);

/** What can be drawn as a view: a sequence is another way to see an activity. */
export const drawnAs = (list: BehaviorList, view: BehaviorView) => (view === 'state-machine' ? list.stateMachines : list.activities);

/**
 * The classes that take part when an operation is called: those of the operations it
 * calls, also through others, and those that wait for the events sent on the way.
 */
export function classesInvolved({ activities }: BehaviorList, id: string): Array<{ package: string; owner: string }> {
  const byId = new Map(activities.map((a) => [a.id, a]));
  const seen = new Set([id]);
  const classes = new Map<string, { package: string; owner: string }>();
  const add = (a: { package: string; owner: string }) => classes.set(`${a.package}/${a.owner}`, { package: a.package, owner: a.owner });
  let level = [id];
  // No further than the sequence itself goes.
  for (let depth = 0; depth <= MAX_DEPTH && level.length > 0; depth++) {
    const found = level.flatMap((at) => byId.get(at) ?? []);
    for (const activity of found) {
      add(activity);
      activities.filter((a) => a.receives.some((e) => activity.sends.includes(e))).forEach(add);
    }
    level = [...new Set(found.flatMap((a) => a.calls))].filter((next) => !seen.has(next));
    level.forEach((next) => seen.add(next));
  }
  return [...classes.values()];
}
