/** The messages of a sequence by who exchanges them: a UML communication diagram. */
import type { Lifeline, Sequence, SequenceItem } from './sequenceModel';

export interface Message {
  /** `1.2` is sent while 1 is handled. */
  number: string;
  text: string;
  /** Only sent when it holds. */
  guard?: string;
  from?: string;
  to?: string;
}
export interface MessageGroup { key: string; a: Placed; /** Absent for messages to itself, and from or to outside the model. */ b?: Placed; x: number; y: number; lines: string[] }
export type Placed = Lifeline & { x: number; y: number; width: number };
export interface Communication { width: number; height: number; people: Placed[]; groups: MessageGroup[] }

export function messagesOf({ root }: Sequence): Message[] {
  const messages: Message[] = [];
  const visit = (items: SequenceItem[], prefix: string) => {
    let n = 0;
    const each = (list: SequenceItem[], guard: string | undefined) => {
      for (const item of list) {
        if (item.type === 'fragment') item.operands.forEach((o) => each(o.items, guard ? `${guard} ${o.guard}` : o.guard));
        // What an object does on its own is not a message.
        else if (item.type !== 'action') {
          const number = `${prefix}${++n}`;
          messages.push({ number, text: item.text, from: item.from, to: item.to, ...(guard && { guard }) });
          if (item.type === 'call') visit(item.body, `${number}.`);
        }
      }
    };
    each(items, undefined);
  };
  visit([root], '');
  return messages;
}

export const LINE_HEIGHT = 17;
export const BOX_HEIGHT = 36;
const MARGIN = 24;
const textWidth = (text: string): number => text.length * 6.7;
const widthOf = (g: MessageGroup): number => Math.max(...g.lines.map(textWidth));
const ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
const arrow = (from: Placed, to: Placed): string => ARROWS[(Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4)) + 8) % 8];

export function layoutCommunication(sequence: Sequence): Communication {
  const { lifelines } = sequence;
  const messages = messagesOf(sequence);
  const textOf = (m: Message) => `${m.guard ? `${m.guard} ` : ''}${m.number}: ${m.text}`;
  const widest = Math.max(0, ...messages.filter((m) => m.from && m.to && m.from !== m.to).map((m) => textWidth(textOf(m)) + 14));

  // Around an ellipse, the one that is called first at the top: its lines go down and its own text is above.
  const count = lifelines.length;
  const rx = count < 3 ? 0 : Math.max(110 + 35 * count, widest * 0.75 + 20);
  const ry = count === 1 ? 0 : 90 + 30 * count;
  const people = lifelines.map((l, i): Placed => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / count;
    return { ...l, x: rx * Math.cos(angle), y: ry * Math.sin(angle), width: Math.max(90, textWidth(l.name) + 40) };
  });
  const byId = new Map(people.map((p) => [p.id, p]));

  const groups = new Map<string, MessageGroup>();
  for (const m of messages) {
    const [from, to] = [m.from, m.to].map((id) => (id === undefined ? undefined : byId.get(id)));
    if (from && to && from !== to) {
      const [a, b] = people.indexOf(from) < people.indexOf(to) ? [from, to] : [to, from];
      const key = `${a.id} ${b.id}`;
      // Not in the middle, where lines cross.
      const at = count > 2 ? 0.6 : 0.5;
      if (!groups.has(key)) groups.set(key, { key, a, b, x: a.x + (b.x - a.x) * at, y: a.y + (b.y - a.y) * at, lines: [] });
      groups.get(key)!.lines.push(`${arrow(from, to)} ${textOf(m)}`);
    } else {
      const own = (to ?? from)!;
      const isBelow = own.y > 1;
      if (!groups.has(own.id)) groups.set(own.id, { key: own.id, a: own, x: own.x, y: own.y + (isBelow ? BOX_HEIGHT / 2 + 8 : -BOX_HEIGHT / 2 - 8), lines: [] });
      groups.get(own.id)!.lines.push(`${from && to ? '↻' : to ? '●→' : '→●'} ${textOf(m)}`);
    }
  }
  // Text above a box grows upwards, below it downwards, on a line both ways.
  for (const g of groups.values()) {
    const height = g.lines.length * LINE_HEIGHT;
    g.y += g.b ? -height / 2 : g.a.y > 1 ? 0 : -height;
  }

  // Texts that would still cover each other go one below the other.
  const placed: MessageGroup[] = [];
  for (const g of [...groups.values()].sort((p, q) => p.y - q.y)) {
    for (const other of placed) {
      const isBeside = Math.abs(g.x - other.x) >= widthOf(g) / 2 + widthOf(other) / 2 + 8;
      if (!isBeside) g.y = Math.max(g.y, other.y + other.lines.length * LINE_HEIGHT);
    }
    placed.push(g);
  }

  const boxes = [
    ...people.map((p) => [p.x - p.width / 2, p.y - BOX_HEIGHT / 2, p.x + p.width / 2, p.y + BOX_HEIGHT / 2]),
    ...[...groups.values()].map((g) => { const w = widthOf(g) / 2; return [g.x - w, g.y, g.x + w, g.y + g.lines.length * LINE_HEIGHT]; }),
  ];
  const left = Math.min(...boxes.map((b) => b[0])) - MARGIN;
  // The name of the frame is above.
  const top = Math.min(...boxes.map((b) => b[1])) - MARGIN - 24;
  for (const p of people) { p.x -= left; p.y -= top; }
  for (const g of groups.values()) { g.x -= left; g.y -= top; }
  return {
    width: Math.max(...boxes.map((b) => b[2])) - left + MARGIN,
    height: Math.max(...boxes.map((b) => b[3])) - top + MARGIN,
    people, groups: [...groups.values()],
  };
}
