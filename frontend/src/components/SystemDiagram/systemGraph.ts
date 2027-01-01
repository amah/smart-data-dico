/** The boxes and lines of a use case, component or deployment diagram. */
import type { SystemElement, SystemMetaclass, SystemModel } from '../../types/system';
import type { TypeRef } from '../../types/uml';
import type { SystemView } from '../../utils/areas';
import { isIn } from '../../utils/behaviors';
import { isNode, VIEW_OF } from '../../utils/system';

export interface SystemBox {
  id: string;
  /** The element it stands for. An artifact has a box on each node it is on. */
  element: string;
  kind: SystemMetaclass | 'Interface';
  name: string;
  isAbstract?: boolean;
  /** Box it is drawn in. */
  parent?: string;
  /** It has others in it. */
  isFrame?: boolean;
  /** Names of the other systems it belongs to: it can only be drawn in one. */
  alsoIn?: string[];
  /** Of another package: only there because of what it has to do with this one. */
  isContext?: boolean;
}
export interface SystemLine { id: string; from: string; to: string; kind: 'link' | 'generalization' | 'dependency' | 'provides'; label?: string }
export interface SystemGraph { boxes: SystemBox[]; lines: SystemLine[] }

export function systemGraph(model: SystemModel, view: SystemView, packageName?: string): SystemGraph {
  const byId = new Map(model.elements.map((e) => [e.id, e]));
  const own = model.elements.filter((e) => VIEW_OF[e.metaclass] === view && isIn(e.package, packageName));
  const isOwn = new Set(own.map((e) => e.id));
  const boxes = new Map<string, SystemBox>();
  const lines = new Map<string, SystemLine>();
  const box = (e: SystemElement, more: Partial<SystemBox> = {}): string => {
    const id = more.id ?? e.id;
    if (!boxes.has(id)) boxes.set(id, { id, element: e.id, kind: e.metaclass, name: e.name, ...(e.isAbstract && { isAbstract: true }), ...(!isIn(e.package, packageName) && { isContext: true }), ...more });
    return id;
  };
  const line = (from: string, to: string, kind: SystemLine['kind'], label?: string) => {
    const id = `${from} ${kind}${label ? ` ${label}` : ''} ${to}`;
    lines.set(id, { id, from, to, kind, ...(label && { label }) });
  };
  const known = (ref: TypeRef | undefined) => (ref?.id ? byId.get(ref.id) : undefined);

  if (view === 'use-case') {
    const draw = (e: SystemElement): string => {
      const [subject] = (e.subjects ?? []).flatMap((ref) => known(ref) ?? []);
      const others = (e.subjects ?? []).filter((ref) => ref.id !== subject?.id).map((ref) => ref.name);
      return box(e, {
        ...(subject && { parent: box(subject, { id: `in ${subject.id}`, isFrame: true, isContext: undefined }) }),
        ...(others.length > 0 && { alsoIn: others }),
      });
    };
    own.forEach(draw);
    for (const e of model.elements.filter((x) => VIEW_OF[x.metaclass] === view)) {
      const to = (ref: TypeRef, kind: SystemLine['kind'], label?: string) => {
        const other = known(ref);
        if (other && (isOwn.has(e.id) || isOwn.has(other.id))) line(draw(e), draw(other), kind, label);
      };
      e.generalizations?.forEach((r) => to(r, 'generalization'));
      e.includes?.forEach((r) => to(r, 'dependency', '«include»'));
      e.extends?.forEach((x) => to(x.extendedCase, 'dependency', ['«extend»', x.extensionPoint, x.condition && `[${x.condition}]`].filter(Boolean).join('\n')));
    }
    linksBetween(draw);
  } else if (view === 'component') {
    own.forEach((e) => box(e));
    const used = new Set(own.flatMap((e) => [...(e.provided ?? []), ...(e.required ?? [])].map((r) => r.id)));
    for (const e of model.elements.filter((x) => x.metaclass === 'Component')) {
      for (const [key, kind] of [['provided', 'provides'], ['required', 'dependency']] as const) {
        for (const ref of e[key] ?? []) {
          if (!ref.id || !used.has(ref.id)) continue;
          // The other component of an interface shows what is connected to what.
          const from = box(e);
          if (!boxes.has(ref.id)) boxes.set(ref.id, { id: ref.id, element: ref.id, kind: 'Interface', name: ref.name });
          line(from, ref.id, kind, kind === 'dependency' ? '«use»' : undefined);
        }
      }
    }
  } else {
    const draw = (e: SystemElement, deployments = e.deployments): string => {
      const id = box(e, isNode(e.metaclass) && e.deployments?.some(known) ? { isFrame: true } : {});
      deployments?.forEach((ref) => {
        const artifact = known(ref);
        if (artifact) manifest(artifact, box(artifact, { id: `${artifact.id} on ${e.id}`, parent: id }));
      });
      return id;
    };
    const manifest = (artifact: SystemElement, at: string) => artifact.manifestations?.forEach((ref) => {
      const component = known(ref);
      if (component) line(at, box(component), 'dependency', '«manifest»');
    });
    own.filter((e) => isNode(e.metaclass)).forEach((e) => draw(e));
    // A node of another package that has something of this one on it: only that, as there may be much more.
    for (const e of model.elements.filter((x) => isNode(x.metaclass) && !isOwn.has(x.id))) {
      const ours = e.deployments?.filter((ref) => ref.id && isOwn.has(ref.id)) ?? [];
      if (ours.length > 0) draw(e, ours);
    }
    const installed = new Set([...boxes.values()].map((b) => b.element));
    own.filter((e) => e.metaclass === 'Artifact' && !installed.has(e.id)).forEach((e) => manifest(e, box(e)));
    linksBetween(draw);
  }
  return { boxes: [...boxes.values()], lines: [...lines.values()] };

  function linksBetween(draw: (e: SystemElement) => string) {
    for (const { memberEnds, name } of model.links) {
      const [a, b] = memberEnds.map((end) => known(end.type));
      if (a && b && VIEW_OF[a.metaclass] === view && (isOwn.has(a.id) || isOwn.has(b.id))) line(draw(a), draw(b), 'link', name);
    }
  }
}
