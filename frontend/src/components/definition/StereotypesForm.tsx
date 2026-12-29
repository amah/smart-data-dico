/** The stereotypes of an element: a block for each, a list to add one from, and the values no stereotype defines. */
import { useEffect, useMemo } from 'react';
import { useLocation } from '../../navigation';
import type { StereotypeList } from '../../types/uml';
import { choicesFor, titleOf, type Applied, type Tags } from '../../utils/classifierForm';
import { Button } from '../ui';
import { AddFrom, useFocusNext } from './parts';
import { blockId, FreeValues, STEREOTYPES_ID, StereotypeBlock } from './StereotypeBlock';

const ADD_ID = 'add-stereotype';
const keepId = (key: string) => `keep-${blockId(key)}`;

const isUsed = (tags: Tags | undefined) => Object.values(tags ?? {}).some((v) => v !== undefined);

export function StereotypesForm({ list, metaclass, heading, saved, applied, onChange }: {
  list: StereotypeList;
  /** What the element is: `Class`, `Property`, `Association`… */
  metaclass: string;
  /** Whether it needs a heading of its own. */
  heading?: boolean;
  saved: Applied;
  applied: Applied;
  onChange: (applied: Applied) => void;
}) {
  const what = metaclass === 'Property' ? 'property' : metaclass === 'Association' ? 'association' : 'classifier';
  const freeKey = list.freeKeys[what];
  const definitions = useMemo(() => new Map(list.stereotypes.map((s) => [s.key, s])), [list]);
  const focusNext = useFocusNext();
  const setTags = (key: string, tags: Tags | undefined) => {
    const { [key]: _, ...others } = applied;
    onChange(tags ? { ...applied, [key]: tags } : others);
  };
  const blocks = Object.keys(applied).filter((key) => key !== freeKey);
  const removed = Object.keys(saved).filter((key) => key !== freeKey && !applied[key]);
  const choices = choicesFor(list, metaclass, applied);
  const name = (key: string) => { const d = definitions.get(key); return d ? titleOf(d) : key; };

  // A link can lead to one of the blocks.
  const { hash, key: visit } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.focus();
  }, [hash, visit]);

  return (
    <div id={STEREOTYPES_ID} tabIndex={-1} style={{ scrollMarginTop: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        {heading && <h2 style={{ margin: 0, fontSize: 'var(--fs-lg)', fontWeight: 600 }}>Stereotypes</h2>}
        {choices.length > 0 && (
          <AddFrom id={ADD_ID} label="Add a stereotype" options={choices.flatMap(([, options]) => options.map((s) => s.key))} onAdd={(key) => { focusNext(blockId(key)); setTags(key, saved[key] ?? {}); }}>
            {choices.map(([profile, options]) => (
              <optgroup key={profile} label={profile}>
                {options.map((s) => <option key={s.key} value={s.key} title={s.description}>{titleOf(s)}</option>)}
              </optgroup>
            ))}
          </AddFrom>
        )}
      </div>
      {removed.map((key) => (
        <p key={key} role="status" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 8px', fontSize: 'var(--fs-sm)' }}>
          {name(key)}{isUsed(saved[key]) ? ' and its values are' : ' is'} removed when you save.
          <Button id={keepId(key)} size="sm" variant="ghost" onClick={() => { focusNext(blockId(key)); setTags(key, saved[key]); }}>Keep {name(key)}</Button>
        </p>
      ))}
      {blocks.map((key) => (
        <StereotypeBlock key={key} stereotypeKey={key} definition={definitions.get(key)} tags={applied[key]}
          fits={definitions.get(key)?.metaclasses.includes(metaclass) ?? true}
          otherKinds={what === 'classifier'} onChange={(tags) => setTags(key, tags)} onRemove={() => { focusNext(saved[key] ? keepId(key) : ADD_ID); setTags(key, undefined); }} />
      ))}
      <FreeValues tags={applied[freeKey] ?? {}} onChange={(tags) => setTags(freeKey, isUsed(tags) || saved[freeKey] ? tags : undefined)} />
    </div>
  );
}
