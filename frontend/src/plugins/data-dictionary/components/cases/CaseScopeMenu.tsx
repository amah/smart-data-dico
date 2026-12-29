/** Everything the case could be extended with, in one list, with what was hidden from it. */
import { useMemo } from 'react';
import { Link } from '../../../../navigation';
import { Button, Icon, Menu, TOOL_BUTTON } from '../../../../components/ui';
import type { ResolvedCase, ResolvedNode } from '../../../../types';
import { isOut, linkOf } from './caseTree';

interface CaseScopeMenuProps {
  resolved: ResolvedCase;
  onScope: (node: ResolvedNode, isWanted: boolean) => void;
  /** Take a linked entity out of sight, or show it again. */
  onHide: (path: string, isHidden: boolean) => void;
  onForget: (path: string) => void;
}

const nameAt = (path: string) => path.split('/').pop()!;

export default function CaseScopeMenu({ resolved, onScope, onHide, onForget }: CaseScopeMenuProps) {
  const byPath = useMemo(() => new Map(resolved.resolvedNodes.map((n) => [n.path, n])), [resolved]);
  const linked = resolved.resolvedNodes.filter(isOut);
  const hidden = (resolved.nodes ?? []).filter((n) => n.exclude);
  const lost = (resolved.lostPaths ?? []).filter((path) => !hidden.some((n) => n.path === path));

  return (
    <Menu
      align="end"
      width={340}
      label="Add to the case"
      trigger={({ open, toggle }) => (
        <Button variant="secondary" icon="plus" className={TOOL_BUTTON} title="Add to the case" aria-expanded={open} pressed={open} onClick={toggle}>
          <span className="max-sm:sr-only">Add to case</span>
        </Button>
      )}
    >
      <div className="overflow-y-auto" style={{ maxHeight: 'min(420px, 60dvh)', padding: 6, fontSize: 'var(--fs-sm)' }}>
        <Section title={linked.length > 0 ? 'Linked to what is in the case' : 'Nothing else is linked to the case'}>
          {linked.map((n) => (
            <Item key={n.path} name={n.entityName} about={`${linkOf(n, byPath)}${n.isTooDeep ? ', too deep' : ''}`}>
              <Button size="md" variant="secondary" className="max-sm:!h-11" aria-label={`Add ${n.entityName} to the case`} onClick={() => onScope(n, true)}>Add</Button>
              <Button size="md" variant="ghost" className="max-sm:!h-11" title="Don't show it here or in the table" aria-label={`Hide ${n.entityName}`} onClick={() => onHide(n.path, true)}>Hide</Button>
            </Item>
          ))}
        </Section>
        {hidden.length > 0 && (
          <Section title="Hidden">
            {hidden.map((n) => (
              <Item key={n.path} name={nameAt(n.path)} about={n.path}>
                <Button size="md" variant="secondary" className="max-sm:!h-11" aria-label={`Show ${nameAt(n.path)}`} onClick={() => onHide(n.path, false)}>Show</Button>
              </Item>
            ))}
          </Section>
        )}
        {lost.length > 0 && (
          <Section title="No longer in the model" text="An entity on the way was renamed or deleted, or is not linked any more.">
            {lost.map((path) => (
              <Item key={path} name={nameAt(path)} about={path}>
                <Button size="md" variant="secondary" className="max-sm:!h-11" aria-label={`Remove ${path}`} onClick={() => onForget(path)}>Remove</Button>
              </Item>
            ))}
          </Section>
        )}
        <Link to={`/cases/${resolved.uuid}/edit`} className="inline-flex items-center gap-1.5 min-h-8 max-sm:min-h-11 hover:underline" style={{ color: 'var(--accent)' }}>
          <Icon name="edit" size={12} />Change the root entities
        </Link>
      </div>
    </Menu>
  );
}

function Section({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 10 }}>
      <h2 style={{ fontWeight: 600, padding: '2px 0' }}>{title}</h2>
      {text && <p style={{ color: 'var(--text-muted)' }}>{text}</p>}
      <ul>{children}</ul>
    </section>
  );
}

function Item({ name, about, children }: { name: string; about: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-1.5 py-1">
      <span className="flex-1 min-w-0">
        <span className="block truncate" title={name}>{name}</span>
        <span className="block truncate" title={about} style={{ color: 'var(--text-muted)', fontSize: 'var(--fs-xs)' }}>{about}</span>
      </span>
      {children}
    </li>
  );
}
