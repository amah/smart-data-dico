/**
 * Diagram page — thin route wrapper around {@link DiagramViewer} for the full
 * organization, a specific service, or a single entity. Mounted on `/diagram`,
 * `/diagram/:service` and `/diagram/:service/:entity`; the EntityDetail and
 * CaseDetailPage links target these routes.
 *
 * One row above the diagram has the path, the kind of diagram and its controls:
 * those are drawn by the diagrams themselves, through HeaderTools.
 */
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import Breadcrumbs from '../components/Breadcrumbs';
import DiagramViewer from '../components/CytoscapeGraph/DiagramViewer';
import { HeaderToolsPlace, PageHeader } from '../components/ui';
import { CASE_SERVICE_TOKEN } from '../kernel/tokens';
import { useService } from '../kernel/useService';
import type { CaseService } from '../plugins/data-dictionary/services/CaseService';

export default function VisualizationPage() {
  const { service } = useParams<{ service?: string }>();
  const [searchParams] = useSearchParams();
  const caseId = searchParams.get('case') || searchParams.get('perspective') || undefined;
  const caseService = useService<CaseService>(CASE_SERVICE_TOKEN);
  const [caseName, setCaseName] = useState('');
  useEffect(() => {
    setCaseName('');
    if (caseId) caseService.getById(caseId).then((c) => setCaseName(c.name)).catch(() => setCaseName('Case'));
  }, [caseId, caseService]);
  const [tools, setTools] = useState<HTMLElement | null>(null);

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader className="pb-1" breadcrumb={<Breadcrumbs items={caseId ? [{ label: 'Home', path: '/' }, { label: 'Cases', path: '/cases' }, { label: caseName, path: `/cases/${caseId}` }] : undefined} />} tools={<div ref={setTools} className="flex items-center gap-1.5 min-w-0 flex-1" />} />
      <HeaderToolsPlace value={tools}>
        <DiagramViewer service={service} mode={service ? 'service' : 'organization'} caseId={caseId} />
      </HeaderToolsPlace>
    </div>
  );
}
