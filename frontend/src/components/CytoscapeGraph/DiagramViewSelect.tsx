/** The kind of diagram to show. The menu has the main ones too; this one keeps the package and has all of them. */
import { HeaderSelect } from '../ui';
import { VIEW_GROUPS, VIEW_MODE_LABELS, type ViewMode } from './viewMode';

interface DiagramViewSelectProps {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
  modes: readonly ViewMode[];
}

export default function DiagramViewSelect({ value, onChange, modes }: DiagramViewSelectProps) {
  return (
    <HeaderSelect aria-label="Kind of diagram" title="Kind of diagram" className="shrink-0 max-sm:w-32" style={{ fontWeight: 600 }} value={value} onChange={(e) => onChange(e.target.value as ViewMode)}>
      {Object.entries(VIEW_GROUPS).map(([label, group]) => (
        <optgroup key={label} label={label}>
          {group.filter((m) => modes.includes(m)).map((m) => <option key={m} value={m}>{VIEW_MODE_LABELS[m]}</option>)}
        </optgroup>
      ))}
    </HeaderSelect>
  );
}
