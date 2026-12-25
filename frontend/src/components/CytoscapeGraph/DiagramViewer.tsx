/**
 * DiagramViewer — the single diagram viewer used everywhere a diagram canvas
 * is shown: the standalone /diagram page and the package Diagram view.
 *
 * Owns the Structural/Physical mode (sticky via the shared `sdd-diagram-view`
 * preference), renders the tab strip and the full-height bordered canvas.
 * With `syncViewToUrl`, an explicit `?view=` URL param wins over the stored
 * preference and tab clicks write it back (the default mode is omitted to
 * keep the URL clean) — only the /diagram page does this; the package view
 * already uses `?view=` for its own List/Diagram toggle.
 */
import { useCallback, useState } from 'react';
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
  syncViewToUrl?: boolean;
}

const DiagramViewer = ({ service, mode, caseId, syncViewToUrl = false }: DiagramViewerProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [storedView, setStoredView] = useStoredState('sdd-diagram-view', DEFAULT_VIEW_MODE, isViewMode);
  const urlView = syncViewToUrl ? searchParams.get('view') : null;
  const viewMode: ViewMode = urlView && isViewMode(urlView) ? urlView : storedView;

  // The activity or state machine shown: `?of=` where the view is in the URL.
  const { entity } = useParams<{ entity?: string }>();
  const [behavior, setBehavior] = useState<string>();

  const show = useCallback((next: ViewMode, of?: string) => {
    setStoredView(next);
    setBehavior(of);
    if (!syncViewToUrl) return;
    setSearchParams((current) => {
      const params = new URLSearchParams(current);
      if (next === DEFAULT_VIEW_MODE) params.delete('view');
      else params.set('view', next);
      if (of) params.set('of', of);
      else params.delete('of');
      return params;
    }, { replace: !of });
  }, [setStoredView, setSearchParams, syncViewToUrl]);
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
            entity={syncViewToUrl ? entity : undefined}
            kind={viewMode}
            selected={(syncViewToUrl ? searchParams.get('of') : undefined) ?? behavior}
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
