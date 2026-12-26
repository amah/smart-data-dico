/** The stereotypes of an attribute or an association, edited on the UML model itself. */
import { useMemo } from 'react';
import { umlApi } from '../../services/api';
import type { StereotypeList, UmlElement } from '../../types/uml';
import { appliedOf, appliedPatch, type Applied } from '../../utils/classifierForm';
import { SaveBar } from './parts';
import { StereotypesForm } from './StereotypesForm';
import { useDraft, useSaving } from './useDraft';

export default function ElementStereotypes({ element, metaclass, list, onSaved }: {
  element: UmlElement & { id?: string };
  metaclass: 'Property' | 'Association';
  list: StereotypeList;
  onSaved: () => Promise<void>;
}) {
  const saved = useMemo(() => appliedOf(element), [element]);
  const { draft, setDraft, ownSave } = useDraft<Applied>(saved);
  const { saving, error, setError, run } = useSaving();
  const patch = useMemo(() => appliedPatch(saved, draft), [saved, draft]);
  const save = () => run(() => ownSave(async () => {
    await umlApi.saveStereotypes(element.id!, patch);
    await onSaved();
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 760 }}>
      <StereotypesForm list={list} metaclass={metaclass} saved={saved} applied={draft} onChange={(applied) => { setDraft(applied); setError(null); }} />
      <SaveBar dirty={Object.keys(patch).length > 0} saving={saving} error={error} onSave={() => void save()} onDiscard={() => { setDraft(saved); setError(null); }} />
    </div>
  );
}
