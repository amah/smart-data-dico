import { useId, type CSSProperties } from 'react';
import { MULTIPLICITY_HELP, parseMultiplicity } from '../utils/uml';

/** Suggestions for any multiplicity field; free text covers ranges such as `2..5`. */
export const MultiplicityOptions = ({ id }: { id: string }) => (
  <datalist id={id}>
    <option value="1">exactly one</option>
    <option value="0..1">at most one</option>
    <option value="*">any number</option>
    <option value="1..*">at least one</option>
  </datalist>
);

interface Props {
  value: string;
  onChange: (value: string) => void;
  style?: CSSProperties;
  className?: string;
}

/** Put it inside its `<label>`. */
export default function MultiplicityInput({ value, onChange, style, className }: Props) {
  const id = useId();
  const invalid = !parseMultiplicity(value);
  return (
    <>
      <input
        type="text"
        className={className}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        list={`${id}-options`}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-help` : undefined}
        style={{ ...style, ...(invalid && { borderColor: 'var(--danger)' }) }}
      />
      <MultiplicityOptions id={`${id}-options`} />
      {invalid && <span id={`${id}-help`} role="alert" style={{ fontSize: 'var(--fs-xs)', color: 'var(--danger)' }}>{MULTIPLICITY_HELP}</span>}
    </>
  );
}
