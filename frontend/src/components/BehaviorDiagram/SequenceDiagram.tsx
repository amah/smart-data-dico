/** What happens when an operation is called: a UML sequence diagram, or the same messages as a communication diagram. */
import { useMemo, useState } from 'react';
import type { UmlClassifier, UmlOperation } from '../../types/uml';
import { operationText } from '../../utils/umlElement';
import { Button } from '../ui';
import { BOX_HEIGHT, layoutCommunication, LINE_HEIGHT } from './communication';
import { DiagramFrame } from './DiagramFrame';
import { HEAD, layoutSequence, TOP, type Shape } from './sequenceLayout';
import { sequenceOf, type Sequence } from './sequenceModel';

const LINE = 'var(--text-muted)';
const FONT = { fontFamily: 'var(--font-mono, monospace)', fontSize: 11, fill: 'var(--text)' } as const;
/** Keeps text readable where a lifeline passes behind it. */
const HALO = { ...FONT, paintOrder: 'stroke', stroke: 'var(--bg)', strokeWidth: 5, strokeLinejoin: 'round' } as const;

function Tip({ x, y, left, filled }: { x: number; y: number; left: boolean; filled: boolean }) {
  const back = x + (left ? 9 : -9);
  return <path d={`M${back},${y - 5} L${x},${y} L${back},${y + 5}${filled ? 'Z' : ''}`} fill={filled ? LINE : 'none'} stroke={LINE} strokeWidth={1.4} />;
}

function Drawn({ shape: s }: { shape: Shape }) {
  switch (s.type) {
    case 'bar': return <rect x={s.x} y={s.y} width={10} height={s.height} fill="var(--bg-raised)" stroke={LINE} />;
    case 'action': return (
      <g>
        <rect x={s.x} y={s.y} width={s.width} height={24} rx={6} fill="var(--bg-raised)" stroke={LINE} />
        <text x={s.x + s.width / 2} y={s.y + 16} textAnchor="middle" style={FONT}>{s.text}</text>
      </g>
    );
    case 'loop': return (
      <g>
        <path d={`M${s.x},${s.y} h26 v16 h-20`} fill="none" stroke={LINE} strokeWidth={1.4} />
        <Tip x={s.x + 5} y={s.y + 16} left filled={s.style === 'call'} />
        <text x={s.x + 32} y={s.y + 12} style={HALO}>{s.text}</text>
      </g>
    );
    case 'arrow': return (
      <g>
        <line x1={s.x1} x2={s.x2} y1={s.y} y2={s.y} stroke={LINE} strokeWidth={1.4} strokeDasharray={s.style === 'return' ? '5 4' : undefined} />
        <Tip x={s.x2} y={s.y} left={s.x2 < s.x1} filled={s.style === 'call'} />
        {s.open && <circle cx={s.open === 'start' ? s.x1 : s.x2} cy={s.y} r={4.5} fill={LINE} />}
        {s.text && <text x={(s.x1 + s.x2) / 2} y={s.y - 6} textAnchor="middle" style={HALO}>{s.text}</text>}
      </g>
    );
    case 'fragment': return (
      <g>
        <rect x={s.x} y={s.y} width={s.width} height={s.height} fill="none" stroke={LINE} />
        <path d={`M${s.x},${s.y} h42 v10 l-8,9 h-34 z`} fill="var(--bg-subtle)" stroke={LINE} />
        <text x={s.x + 8} y={s.y + 13} style={{ ...FONT, fontWeight: 700 }}>{s.operator}</text>
        {s.operands.map((o, i) => (
          <g key={o.y}>
            {i > 0 && <line x1={s.x} x2={s.x + s.width} y1={o.y - 14} y2={o.y - 14} stroke={LINE} strokeDasharray="6 4" />}
            <text x={s.x + (i > 0 ? 8 : 52)} y={o.y} style={HALO}>{o.guard}</text>
          </g>
        ))}
      </g>
    );
  }
}

interface SequenceDiagramProps {
  owner: UmlClassifier;
  operation: UmlOperation;
  /** Where called operations and receivers of signals are looked for. */
  model: UmlClassifier[];
}

const STORED = 'sdd-sequence-by';

export function SequenceDiagram({ owner, operation, model }: SequenceDiagramProps) {
  const sequence = useMemo(() => sequenceOf(owner, operation, model), [owner, operation, model]);
  const [byParticipant, setByParticipant] = useState(() => localStorage.getItem(STORED) === 'participant');
  const choose = (value: boolean) => {
    localStorage.setItem(STORED, value ? 'participant' : 'time');
    setByParticipant(value);
  };
  return (
    <div className="h-full flex flex-col">
      <div role="group" aria-label="Show messages" className="flex items-center gap-1 px-3 py-1.5">
        <Button size="sm" className="max-sm:min-h-11" pressed={!byParticipant} aria-pressed={!byParticipant} onClick={() => choose(false)}>In order</Button>
        <Button size="sm" className="max-sm:min-h-11" pressed={byParticipant} aria-pressed={byParticipant} title="UML communication diagram" onClick={() => choose(true)}>By participant</Button>
      </div>
      <div className="flex-1 min-h-0">
        <DiagramFrame kind="sd" title={`${owner.name}::${operationText(operation)}`}>
          {/* Scrolls rather than shrinks, so the text keeps its size. */}
          <div className="w-full h-full overflow-auto" tabIndex={0} role="group" aria-label={byParticipant ? 'Messages by participant' : 'Messages in order'}>
            {byParticipant ? <ByParticipant sequence={sequence} /> : <InOrder sequence={sequence} />}
          </div>
        </DiagramFrame>
      </div>
    </div>
  );
}

function InOrder({ sequence }: { sequence: Sequence }) {
  const { width, height, heads, shapes } = useMemo(() => layoutSequence(sequence), [sequence]);
  return (
    <svg width={width} height={height} style={{ display: 'block' }}>
      {heads.map((h) => (
        <g key={h.id}>
          <line x1={h.x} x2={h.x} y1={TOP + HEAD} y2={height - 10} stroke={LINE} strokeDasharray="4 5" />
          <rect x={h.x - h.width / 2} y={TOP} width={h.width} height={HEAD} fill="var(--bg-raised)" stroke={LINE} strokeDasharray={h.external ? '4 3' : undefined} />
          <text x={h.x} y={TOP + 21} textAnchor="middle" style={{ ...FONT, fontWeight: 600 }}>: {h.name}</text>
        </g>
      ))}
      {shapes.map((s, i) => <Drawn key={i} shape={s} />)}
    </svg>
  );
}

function ByParticipant({ sequence }: { sequence: Sequence }) {
  const { width, height, people, groups } = useMemo(() => layoutCommunication(sequence), [sequence]);
  return (
    <svg width={width} height={height} style={{ display: 'block' }}>
      {groups.map(({ key, a, b }) => b && <line key={key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={LINE} strokeWidth={1.4} />)}
      {people.map((p) => (
        <g key={p.id}>
          <rect x={p.x - p.width / 2} y={p.y - BOX_HEIGHT / 2} width={p.width} height={BOX_HEIGHT} fill="var(--bg-raised)" stroke={LINE} strokeDasharray={p.external ? '4 3' : undefined} />
          <text x={p.x} y={p.y + 4} textAnchor="middle" style={{ ...FONT, fontWeight: 600 }}>: {p.name}</text>
        </g>
      ))}
      {groups.map(({ key, x, y, lines }) => lines.map((line, i) => <text key={`${key} ${i}`} x={x} y={y + (i + 0.75) * LINE_HEIGHT} textAnchor="middle" style={HALO}>{line}</text>))}
    </svg>
  );
}
