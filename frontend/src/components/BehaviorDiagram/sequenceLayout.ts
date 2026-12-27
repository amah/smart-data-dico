/** Places a sequence on a plane: lifelines side by side, time downwards. */
import type { Lifeline, Sequence, SequenceItem } from './sequenceModel';

export type Shape =
  | { type: 'arrow'; x1: number; x2: number; y: number; text: string; style: 'call' | 'signal' | 'return'; /** Comes from or goes to nobody in the model. */ open?: 'start' | 'end' }
  | { type: 'loop'; x: number; y: number; text: string; style: 'call' | 'signal' }
  | { type: 'bar'; x: number; y: number; height: number }
  | { type: 'action'; x: number; y: number; width: number; text: string }
  | { type: 'fragment'; x: number; y: number; width: number; height: number; operator: string; operands: Array<{ y: number; guard: string }> };

export interface SequenceLayout {
  width: number;
  height: number;
  heads: Array<Lifeline & { x: number; width: number }>;
  shapes: Shape[];
}

export const TOP = 44;
export const HEAD = 34;
const BAR = 10;
const LOOP = 26;
const textWidth = (text: string): number => text.length * 6.7;
const headWidth = (l: Lifeline): number => Math.max(90, textWidth(l.name) + 40);

export function layoutSequence({ lifelines, root }: Sequence): SequenceLayout {
  const columns = new Map(lifelines.map((l, i) => [l.id, i]));
  // Room to the right of each lifeline; `gaps[0]` is what comes before the first.
  const gaps = [150, ...lifelines.map((l, i) => (headWidth(l) + (lifelines[i + 1] ? headWidth(lifelines[i + 1]) : 0)) / 2 + 24)];
  const need = (from: number, to: number, room: number) => {
    const [a, b] = from < to ? [from, to] : [to, from];
    const has = gaps.slice(a + 1, b + 1).reduce((sum, g) => sum + g, 0);
    if (has < room) gaps[b] += room - has;
  };
  const measure = (item: SequenceItem) => {
    if (item.type === 'fragment') return item.operands.forEach((o) => o.items.forEach(measure));
    const width = textWidth(item.text);
    if (item.type === 'action') {
      const at = columns.get(item.on)!;
      [at, at + 1].forEach((g) => { gaps[g] = Math.max(gaps[g], width / 2 + 40); });
      return;
    }
    const to = item.to === undefined ? undefined : columns.get(item.to)!;
    const from = item.from === undefined ? undefined : columns.get(item.from)!;
    if (from === undefined) gaps[to!] = Math.max(gaps[to!], width + 50);
    else if (to === undefined || to === from) gaps[from + 1] = Math.max(gaps[from + 1], width + LOOP + 50);
    else need(from, to, width + 50);
    if (item.type === 'call') item.body.forEach(measure);
  };
  measure(root);

  const xs: number[] = [];
  lifelines.forEach((_, i) => xs.push((xs[i - 1] ?? 0) + gaps[i]));
  const xOf = (id: string) => xs[columns.get(id)!];

  const shapes: Shape[] = [];
  /** How many calls each lifeline is busy with. */
  const busy = new Map<string, number>();
  const edge = (id: string, side: -1 | 1): number => {
    const depth = busy.get(id) ?? 0;
    return xOf(id) + (depth === 0 ? 0 : side === 1 ? BAR / 2 + (depth - 1) * BAR / 2 : -BAR / 2 + (depth - 1) * BAR / 2);
  };
  let y = TOP + HEAD + 40;
  let left = Infinity;
  let right = 0;
  const reach = (...at: number[]) => { left = Math.min(left, ...at); right = Math.max(right, ...at); };

  const place = (item: SequenceItem) => {
    if (item.type === 'action') {
      const width = textWidth(item.text) + 18;
      const x = xOf(item.on) - width / 2;
      shapes.push({ type: 'action', x, y: y - 13, width, text: item.text });
      reach(x, x + width);
      y += 38;
    } else if (item.type === 'signal') {
      if (item.from !== undefined && item.from === item.to) {
        const x = edge(item.from, 1);
        shapes.push({ type: 'loop', x, y, text: item.text, style: 'signal' });
        reach(x, x + LOOP + textWidth(item.text) + 14);
        y += 46;
        return;
      }
      const reachOut = textWidth(item.text) + 24;
      const open = item.from === undefined ? 'start' : item.to === undefined ? 'end' : undefined;
      const ahead = item.from === undefined || item.to === undefined || xOf(item.to) > xOf(item.from);
      const x1 = item.from !== undefined ? edge(item.from, ahead ? 1 : -1) : edge(item.to!, -1) - reachOut;
      const x2 = item.to !== undefined ? edge(item.to, ahead ? -1 : 1) : x1 + reachOut;
      shapes.push({ type: 'arrow', x1, x2, y, text: item.text, style: 'signal', open });
      reach(x1, x2);
      y += 40;
    } else if (item.type === 'call') {
      const { from, to } = item;
      const own = from === to;
      const ahead = from === undefined || xOf(to) > xOf(from);
      const x1 = from === undefined ? 0 : edge(from, own || ahead ? 1 : -1);
      busy.set(to, (busy.get(to) ?? 0) + 1);
      const x2 = edge(to, ahead ? -1 : 1);
      if (own) shapes.push({ type: 'loop', x: x1, y, text: item.text, style: 'call' });
      else shapes.push({ type: 'arrow', x1, x2, y, text: item.text, style: 'call' });
      reach(x1, own ? x1 + LOOP + textWidth(item.text) + 14 : x2);
      const start = own ? y + 16 : y;
      const barAt = shapes.length;
      y = start + (item.body.length > 0 ? 34 : 24);
      item.body.forEach(place);
      const end = y - (item.body.length > 0 ? 12 : 0);
      shapes.splice(barAt, 0, { type: 'bar', x: edge(to, -1), y: start, height: end - start });
      if (!own) shapes.push({ type: 'arrow', x1: x2, x2: x1, y: end, text: item.result ?? '', style: 'return' });
      busy.set(to, busy.get(to)! - 1);
      y = end + 34;
    } else {
      const [outerLeft, outerRight] = [left, right];
      left = Infinity;
      right = 0;
      const top = y - 14;
      const operands = item.operands.map((o) => {
        const at = y;
        y += 44;
        o.items.forEach(place);
        return { y: at, guard: o.guard };
      });
      if (left === Infinity) reach(0, 0);
      const x = left - 22;
      const width = Math.max(right + 22 - x, Math.max(...operands.map((o) => textWidth(o.guard))) + 74);
      const bottom = y - 14;
      const at = shapes.length;
      shapes.splice(at, 0, { type: 'fragment', x, y: top, width, height: bottom - top, operator: item.operator, operands });
      left = Math.min(outerLeft, x);
      right = Math.max(outerRight, x + width);
      y = bottom + 30;
    }
  };
  place(root);

  // Fragments can reach further left than the edge the first call comes from.
  const shift = Math.max(0, 12 - left);
  const heads = lifelines.map((l, i) => ({ ...l, x: xs[i] + shift, width: headWidth(l) }));
  const moved = shapes.map((s): Shape => (s.type === 'arrow' ? { ...s, x1: s.x1 + (s.x1 === 0 ? 0 : shift), x2: s.x2 + (s.x2 === 0 ? 0 : shift) } : { ...s, x: s.x + shift }));
  return {
    width: Math.max(right + shift, ...heads.map((h) => h.x + h.width / 2)) + 24,
    height: y + 10,
    heads,
    shapes: moved,
  };
}
