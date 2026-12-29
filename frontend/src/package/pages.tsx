/** The pages for a host, in a part of its page: our menu and the pages about the model, without our bar, footer or chat. */
import { useEffect, useState, type ReactNode } from 'react';
import ModelLayout from '../components/ModelLayout';
import { EmptyState } from '../components/ui';
import { useMay } from '../hooks/useCanEdit';
import { usePrefs } from '../hooks/usePrefs';
import { AppLook } from '../look';
import { endModel, startModel } from '../model/access';
import { AppBase, Route, Routes } from '../navigation';
import { modelRoutes } from '../pages/modelRoutes';
import type { DictionaryModel, Look } from './plugin';

export { offerElk } from '../components/CytoscapeGraph/elk';

interface DictionaryPagesProps extends Look {
  /** The address of the pages in the host, such as `/models`. */
  base: string;
  /** Undefined while the host doesn't know it yet. */
  model?: DictionaryModel;
}

/** For one place on the page: the model and the look are there once. It fills the element it is in. */
export function DictionaryPages({ base, model, theme, tokens }: DictionaryPagesProps) {
  const [started, setStarted] = useState<DictionaryModel>();
  useEffect(() => {
    if (!model) return;
    const access = startModel(model.source, model.answers);
    setStarted(model);
    return () => { endModel(access); setStarted(undefined); };
  }, [model]);

  return (
    <AppLook theme={theme} tokens={tokens} fill>
      {/* Not a page of the model before, while the next one starts. */}
      {started && started === model
        ? <AppBase base={base}>{theme ? null : <OwnTheme />}<Routes><Route path="/" element={<Frame />}>{modelRoutes(forEditors)}</Route></Routes></AppBase>
        : <EmptyState kind="loading" title="Loading the model…" inline />}
    </AppLook>
  );
}

/** Puts the theme the person chose on our part of the page. */
function OwnTheme() {
  usePrefs();
  return null;
}

const Frame = () => <ModelLayout top={(toggleMenu) => <MenuButton onClick={toggleMenu} />} />;

/** Where there is no room for the menu beside the page. */
function MenuButton({ onClick }: { onClick: () => void }) {
  return (
    <div className="md:hidden shrink-0" style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg)' }}>
      <button type="button" className="btn btn-ghost btn-sm h-11 gap-2 normal-case" onClick={onClick}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h7" />
        </svg>
        Menu
      </button>
    </div>
  );
}

const forEditors = (page: ReactNode) => <ForEditors>{page}</ForEditors>;
function ForEditors({ children }: { children: ReactNode }) {
  return useMay('cases.save') ? children : <EmptyState title="This page is not available here" message="It is for changing the model, which can't be done here." />;
}
