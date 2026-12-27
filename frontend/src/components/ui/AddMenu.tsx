import Button from './Button';
import { TOOL_BUTTON } from './HeaderTools';
import Menu from './Menu';

/** One button to add something; with more than one kind of thing, it asks which. */
export default function AddMenu({ choices }: { choices: Array<{ label: string; onChoose: () => void }> }) {
  if (choices.length === 1) {
    const [{ label, onChoose }] = choices;
    return <Button variant="primary" icon="plus" className={TOOL_BUTTON} title={label} onClick={onChoose}><span className="max-sm:sr-only">{label}</span></Button>;
  }
  return (
    <Menu
      align="end"
      width={180}
      className="shrink-0"
      trigger={({ open, toggle }) => <Button variant="primary" icon="plus" className={TOOL_BUTTON} aria-expanded={open} onClick={toggle}><span className="max-sm:sr-only">Add…</span></Button>}
    >
      {({ close }) => choices.map(({ label, onChoose }) => (
        <button
          key={label}
          type="button"
          className="block w-full text-left px-2 min-h-8 max-sm:min-h-11 hover:bg-[var(--bg-hover)]"
          style={{ borderRadius: 'var(--radius-sm)', fontSize: 'var(--fs-sm)', color: 'var(--text)' }}
          onClick={() => { close(); onChoose(); }}
        >
          {label}
        </button>
      ))}
    </Menu>
  );
}
