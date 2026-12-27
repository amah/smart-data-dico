import type { ReactNode } from 'react';

interface DiagramFrameProps {
  /** UML's short name for the kind of diagram. */
  kind: 'act' | 'stm' | 'sd';
  title: string;
  height?: number;
  children: ReactNode;
}

const KINDS = { act: 'Activity', stm: 'State machine', sd: 'Sequence' };

/** The frame UML draws around a diagram, with its kind and name in the corner. */
export function DiagramFrame({ kind, title, height, children }: DiagramFrameProps) {
  return (
    <figure
      aria-label={`${KINDS[kind]} diagram of ${title}`}
      className="relative m-0 overflow-hidden"
      style={{ height: height ?? '100%', border: '1px solid var(--border-strong)', background: 'var(--bg)' }}
    >
      {children}
      <figcaption
        className="absolute top-0 left-0 font-mono"
        style={{
          maxWidth: '70%', padding: '3px 18px 4px 8px', fontSize: 'var(--fs-xs)', color: 'var(--text)', background: 'var(--bg-subtle)',
          clipPath: 'polygon(0 0, 100% 0, 100% 50%, calc(100% - 10px) 100%, 0 100%)',
        }}
      >
        <strong>{kind}</strong> {title}
      </figcaption>
    </figure>
  );
}
