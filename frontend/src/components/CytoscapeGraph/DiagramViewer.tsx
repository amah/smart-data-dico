/**
 * DiagramViewer — the kind of diagram and the canvas of the diagram page.
 *
 * `?view=` says what is drawn; without it, the last choice (`sdd-diagram-view`).
 * `?of=` is the activity, sequence or state machine shown.
 */
import { useCallback } from 'react';
import { useSearchParams } from '../../navigation';
import CytoscapeGraph from './CytoscapeGraph';
import DiagramBoundary from './DiagramBoundary';
import DiagramViewSelect from './DiagramViewSelect';
import { HeaderTools } from '../ui';
import { DEFAULT_VIEW_MODE, VIEW_MODES, isViewMode, type ViewMode } from './viewMode';
import { usePlace } from '../../hooks/usePlace';
import { useStoredState } from '../../hooks/useStoredState';
import { isBehaviorView, isSystemView } from '../../utils/areas';
import type { GraphMode } from './CytoscapeGraph.types';
import PackageDiagram from '../PackageDiagram/PackageDiagram';
import SystemDiagram from '../SystemDiagram/SystemDiagram';
import BehaviorViewer from '../BehaviorDiagram/BehaviorViewer';
import { SagaDiagram } from '../../plugins/data-dictionary/components/saga/SagaDiagram';

interface DiagramViewerProps {
  service?: string;
  mode?: GraphMode;
  caseId?: string;
}

const DiagramViewer = ({ service, mode, caseId }: DiagramViewerProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [storedView, setStoredView] = useStoredState('sdd-diagram-view', DEFAULT_VIEW_MODE, isViewMode);
  const urlView = searchParams.get('view');
  // The whole model starts with its packages: all its classes at once are slow to
  // draw, and hard to read. An address that is about classes shows them.
  const isAboutClasses = !!caseId || searchParams.has('entity') || searchParams.has('layout');
  const modes = service ? VIEW_MODES.filter((m) => m !== 'packages') : VIEW_MODES;
  const initial = service ? storedView : isAboutClasses ? DEFAULT_VIEW_MODE : 'packages';
  const asked = modes.find((m) => m === urlView);
  const viewMode: ViewMode = asked ?? modes.find((m) => m === initial && !isBehaviorView(m) && !isSystemView(m)) ?? DEFAULT_VIEW_MODE;
  const place = usePlace();

  const show = useCallback((next: ViewMode, of?: string) => {
    // Behaviours have their own entries in the menu: a package opens on its classes.
    if (service && !isBehaviorView(next) && !isSystemView(next)) setStoredView(next);
    setSearchParams((current) => {
      const params = new URLSearchParams(current);
      if (next === (service ? DEFAULT_VIEW_MODE : 'packages')) params.delete('view');
      else params.set('view', next);
      params.delete('package'); // the one chosen among the packages
      if (of) params.set('of', of);
      else params.delete('of');
      return params;
    }, { replace: !of });
  }, [service, setStoredView, setSearchParams]);
  const showBehavior = useCallback((id: string, kind: ViewMode) => show(kind, id), [show]);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <HeaderTools><DiagramViewSelect value={viewMode} onChange={(next) => show(next)} modes={modes} /></HeaderTools>
      <div
        className="flex-1 min-h-0 border border-base-300 overflow-hidden"
        style={{ borderRadius: 'var(--radius-md)' }}
      >
        <DiagramBoundary key={`${viewMode} ${service ?? ''} ${caseId ?? ''}`}>
        {viewMode === 'packages' ? (
          <PackageDiagram />
        ) : viewMode === 'process' ? (
          <SagaDiagram service={service} />
        ) : isSystemView(viewMode) ? (
          <SystemDiagram key={viewMode} service={service} view={viewMode} selected={searchParams.get('of') ?? undefined} />
        ) : isBehaviorView(viewMode) ? (
          <BehaviorViewer
            service={service}
            entity={place?.entity}
            kind={viewMode}
            selected={searchParams.get('of') ?? undefined}
            onSelect={showBehavior}
          />
        ) : (
          <CytoscapeGraph service={service} mode={mode} viewMode={viewMode} caseId={caseId} />
        )}
        </DiagramBoundary>
      </div>
    </div>
  );
};

export default DiagramViewer;
