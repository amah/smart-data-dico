/**
 * What changed, as a tree that follows the model: package, then its classes and
 * associations, then their attributes, ends, operations, states… and under each
 * the property that changed, with its value before and after.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import type { ChangeNode, PropertyChange } from '../../types/changes';
import { countsOf, kindOf, lineChanges, pathTo, propertyLabel, shortName, STATUS_LABEL, STATUS_SIGN, valuesOf, type OwnStatus } from '../../utils/changeTree';
import { Icon } from '../ui';
import './changes.css';

/** With more changes than this, only the packages show at first, with how much changed in each. */
export const MAX_OPEN = 60;

const isWhole = (n: ChangeNode) => n.status === 'added' || n.status === 'removed';
const hasInside = (n: ChangeNode) => n.children.length > 0 || n.properties.length > 0;

function Sign({ status }: { status: OwnStatus }) {
  return (
    <>
      <span aria-hidden="true" className={`change-sign change-${status}`}>{STATUS_SIGN[status]}</span>
      <span className="sr-only">{STATUS_LABEL[status]} </span>
    </>
  );
}

const Risk = ({ children }: { children: string }) => (
  <span className="change-risk"><Icon name="warning" size={12} /><span><span className="sr-only">May break: </span>{children}</span></span>
);

function Counts({ node }: { node: ChangeNode }) {
  const counts = countsOf(node.children);
  const parts = (['added', 'removed', 'changed', 'moved'] as const).filter((s) => counts[s] > 0).map((s) => `${counts[s]} ${s}`);
  return parts.length > 0 ? <span className="change-muted">{parts.join(', ')}</span> : null;
}

function PropertyLine({ property, whole }: { property: PropertyChange; whole?: boolean }) {
  const { before, after } = valuesOf(property);
  const label = (
    <span className="change-label">
      {propertyLabel(property)}
      {property.stereotype && <span className="change-muted"> «{shortName(property.stereotype)}»</span>}
    </span>
  );
  const value = after ?? before ?? '';
  if (whole) return <li className="change-property">{label}<span className="change-value whitespace-pre-line">{value}</span></li>;
  if (before !== undefined && after !== undefined && `${before}${after}`.includes('\n')) {
    return (
      <li className="change-property">
        {label}
        <div className="change-lines">
          {lineChanges(before, after).map(({ sign, text }, i) => (
            <div key={i} className={sign === '+' ? 'change-line-added' : sign ? 'change-line-removed' : undefined}>
              <span aria-hidden="true" className="inline-block w-4">{sign}</span>
              {sign && <span className="sr-only">{sign === '+' ? 'Added: ' : 'Removed: '}</span>}
              {text}
            </div>
          ))}
        </div>
      </li>
    );
  }
  return (
    <li className="change-property">
      {label}
      <span className="change-value whitespace-pre-line">
        <span className="sr-only">Before: </span>
        {before === undefined ? <span className="change-muted">not set</span> : <del>{before}</del>}
        <span aria-hidden="true" className="change-muted"> → </span>
        <span className="sr-only"> After: </span>
        {after === undefined ? <span className="change-muted">not set</span> : <ins>{after}</ins>}
      </span>
      {property.breaking && <Risk>{property.breaking}</Risk>}
    </li>
  );
}

interface RowProps {
  node: ChangeNode;
  parent?: ChangeNode;
  isOpen: (node: ChangeNode) => boolean;
  onToggle: (node: ChangeNode, open: boolean) => void;
  linkTo?: (node: ChangeNode, parent?: ChangeNode) => string | undefined;
  chosen?: string;
}

function Row({ node, parent, isOpen, onToggle, linkTo, chosen }: RowProps) {
  const open = isOpen(node);
  const isPackage = !parent;
  const link = linkTo?.(node, parent);
  const text = (
    <>
      {node.status !== 'unchanged' && <Sign status={node.status} />}
      <span className={isPackage ? 'change-package' : 'change-name'}>{node.name}</span>
      {node.oldName && <span className="change-muted">was {node.oldName}</span>}
      {!(isPackage && node.metaclass === 'Model') && <span className="change-muted">{kindOf(node, parent)}</span>}
    </>
  );
  const head = hasInside(node)
    ? (
      <button type="button" data-change-row aria-expanded={open} className="change-toggle" onClick={() => onToggle(node, !open)}>
        <Icon name={open ? 'chevron' : 'chevronR'} size={12} />
        {text}
      </button>
    )
    : <span className="change-toggle"><span aria-hidden="true" className="w-3 shrink-0" />{text}</span>;

  return (
    <li className={isPackage ? 'change-branch' : undefined}>
      <div className="change-row" data-change-key={node.key} data-chosen={chosen === node.key || undefined}>
        {isPackage ? <h2 className="m-0 min-w-0" style={{ fontSize: 'inherit', fontWeight: 'inherit' }}>{head}</h2> : head}
        {(isPackage || !open) && !isWhole(node) && <Counts node={node} />}
        {node.breaking && <Risk>{node.breaking}</Risk>}
        {link && <Link to={link} className="change-open" aria-label={`Open ${node.name}`}>Open</Link>}
      </div>
      {open && hasInside(node) && (
        <ul className="change-inside">
          {node.properties.map((p, i) => <PropertyLine key={i} property={p} whole={isWhole(node)} />)}
          {node.children.map((c) => <Row key={c.key} {...{ node: c, parent: node, isOpen, onToggle, linkTo, chosen }} />)}
        </ul>
      )}
    </li>
  );
}

interface ChangeTreeProps {
  nodes: ChangeNode[];
  /** Key of the element to show: opened, and marked. */
  chosen?: string;
  linkTo?: RowProps['linkTo'];
  /** Show everything open, whatever the number of changes. */
  open?: boolean;
}

export default function ChangeTree({ nodes, chosen, linkTo, open }: ChangeTreeProps) {
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(new Map());
  const root = useRef<HTMLUListElement>(null);
  const isMuch = !open && nodes.length > 1 && countsOf(nodes).total > MAX_OPEN;
  const around = new Set(chosen ? pathTo(nodes, chosen).map((n) => n.key) : []);
  const isPackage = (n: ChangeNode) => nodes.includes(n);
  const isOpen = (n: ChangeNode): boolean => toggled.get(n.key) ?? (around.has(n.key) || (!isWhole(n) && !(isMuch && isPackage(n))));

  const all: ChangeNode[] = [];
  const collect = (n: ChangeNode) => { if (hasInside(n)) all.push(n); n.children.forEach(collect); };
  nodes.forEach(collect);
  const isAllOpen = all.every(isOpen);

  useEffect(() => {
    if (chosen) root.current?.querySelector(`[data-change-key="${CSS.escape(chosen)}"]`)?.scrollIntoView?.({ block: 'center' });
  }, [chosen]);

  /** Arrows as in a file tree. Tab still goes through everything. */
  const onKeyDown = (e: KeyboardEvent) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-change-row]');
    if (!row || e.ctrlKey || e.metaKey || e.altKey) return;
    const rows = [...root.current!.querySelectorAll<HTMLElement>('[data-change-row]')];
    const at = rows.indexOf(row);
    const expanded = row.getAttribute('aria-expanded') === 'true';
    const go = (to: HTMLElement | null | undefined) => { e.preventDefault(); to?.focus(); };
    if (e.key === 'ArrowDown') go(rows[at + 1]);
    else if (e.key === 'ArrowUp') go(rows[at - 1]);
    else if (e.key === 'Home') go(rows[0]);
    else if (e.key === 'End') go(rows[rows.length - 1]);
    else if (e.key === 'ArrowRight') { if (expanded) go(rows[at + 1]); else { e.preventDefault(); row.click(); } }
    else if (e.key === 'ArrowLeft') {
      if (expanded) { e.preventDefault(); row.click(); }
      else go(row.closest('ul.change-inside')?.closest('li')?.querySelector<HTMLElement>('[data-change-row]'));
    }
  };

  return (
    <div className="change-tree">
      {!open && (
        <button type="button" className="change-all" onClick={() => setToggled(new Map(all.map((n) => [n.key, !isAllOpen])))}>
          {isAllOpen ? 'Close all' : 'Open all'}
        </button>
      )}
      <ul ref={root} className="change-root" onKeyDown={onKeyDown}>
        {nodes.map((n) => (
          <Row key={n.key} node={n} isOpen={isOpen} linkTo={linkTo} chosen={chosen} onToggle={(node, now) => setToggled((t) => new Map(t).set(node.key, now))} />
        ))}
      </ul>
    </div>
  );
}
