/**
 * DiagramViewer — the tabs and the canvas of the diagram page.
 *
 * `?view=` says what is drawn; without it, the last choice (`sdd-diagram-view`).
 * `?of=` is the activity, sequence or state machine shown.
 */
import { useCallback } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import CytoscapeGraph from './CytoscapeGraph';
import DiagramViewTabs from './DiagramViewTabs';
import { DEFAULT_VIEW_MODE, isViewMode, type ViewMode } from './viewMode';
import { useStoredState } from '../../hooks/useStoredState';
import type { GraphMode } from './CytoscapeGraph.types';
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
  const viewMode: ViewMode = urlView && isViewMode(urlView) ? urlView : storedView;

  const { entity } = useParams<{ entity?: string }>();

  const show = useCallback((next: ViewMode, of?: string) => {
    setStoredView(next);
    setSearchParams((current) => {
      const params = new URLSearchParams(current);
      if (next === DEFAULT_VIEW_MODE) params.delete('view');
      else params.set('view', next);
      if (of) params.set('of', of);
      else params.delete('of');
      return params;
    }, { replace: !of });
  }, [setStoredView, setSearchParams]);
  const showBehavior = useCallback((id: string, kind: ViewMode) => show(kind, id), [show]);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <DiagramViewTabs value={viewMode} onChange={(next) => show(next)} />
      <div
        className="flex-1 min-h-0 border border-base-300 overflow-hidden"
        style={{ borderRadius: '0 0 var(--radius-md) var(--radius-md)' }}
      >
        {viewMode === 'process' ? (
          <SagaDiagram service={service} />
        ) : viewMode === 'activity' || viewMode === 'sequence' || viewMode === 'state-machine' ? (
          <BehaviorViewer
            service={service}
            entity={entity}
            kind={viewMode}
            selected={searchParams.get('of') ?? undefined}
            onSelect={showBehavior}
          />
        ) : (
          <CytoscapeGraph service={service} mode={mode} viewMode={viewMode} caseId={caseId} />
        )}
      </div>
    </div>
  );
};

export default DiagramViewer;
