/**
 * The pages about the model, for our app (`App.tsx`) and for other applications (`src/package/`). Each is loaded when
 * it is opened. Pages of our own server are in `App.tsx`. Nothing here may lead to its code: `packages/ui/build.mjs`
 * fails then.
 */
import type { ReactNode } from 'react';
import { Navigate, Route, useParams } from '../navigation';
import { lazyPage } from '../utils/lazyPage';

const HomePage = lazyPage(() => import('./HomePage'));
const ServiceList = lazyPage(() => import('../components/ServiceList'));
const PackageRouter = lazyPage(() => import('../components/PackageRouter'));
const VisualizationPage = lazyPage(() => import('./VisualizationPage'));
const CaseListPage = lazyPage(() => import('../plugins/data-dictionary/pages/cases/CaseListPage'));
const CaseDetailPage = lazyPage(() => import('../plugins/data-dictionary/pages/cases/CaseDetailPage'));
const CaseCreatePage = lazyPage(() => import('../plugins/data-dictionary/pages/cases/CaseCreatePage'));
const ImportExportPage = lazyPage(() => import('./ImportExportPage'));
const QualityDashboardPage = lazyPage(() => import('./QualityDashboardPage'));
const StereotypesPage = lazyPage(() => import('./StereotypesPage'));
const MetamodelPage = lazyPage(() => import('./MetamodelPage'));
const SearchComponent = lazyPage(() => import('../components/SearchComponent'));
const PackageFlatTable = lazyPage(() => import('../components/PackageFlatTable'));
const EntityFlatTable = lazyPage(() => import('../components/EntityFlatTable'));
const AttributeFlatTable = lazyPage(() => import('../components/AttributeFlatTable'));
const BehaviorFlatTable = lazyPage(() => import('../components/BehaviorFlatTable'));
const SystemFlatTable = lazyPage(() => import('../components/SystemFlatTable'));
const RuleBrowserPage = lazyPage(() => import('../plugins/data-dictionary/pages/rules/RuleBrowserPage'));
const DocumentationBrowserPage = lazyPage(() => import('../plugins/data-dictionary/pages/documentation/DocumentationBrowserPage'));
const IntegrityPage = lazyPage(() => import('./IntegrityPage'));
const LogicalDiffPage = lazyPage(() => import('./LogicalDiffPage'));
const Settings = lazyPage(() => import('./Settings'));
const DerivedTypesPage = lazyPage(() => import('./DerivedTypesPage'));
const ElementStylesPage = lazyPage(() => import('./ElementStylesPage'));
const NotFoundPage = lazyPage(() => import('./NotFoundPage'));

// Preserves the splat so /perspectives/<uuid>/edit → /cases/<uuid>/edit, etc.
function LegacyPerspectiveRedirect() {
  const rest = useParams<{ '*': string }>()['*'];
  return <Navigate to={`/cases${rest ? `/${rest}` : ''}`} replace />;
}

/** Goes inside a `<Route>` with the layout. `forEditors` is put around what only they may open. */
export const modelRoutes = (forEditors: (page: ReactNode) => ReactNode): ReactNode => (
  <>
    {/* Home */}
    <Route index element={<HomePage />} />
    <Route path="dictionaries" element={<ServiceList />} />

    {/* Packages (nested URL routing) */}
    <Route path="packages">
      <Route index element={<ServiceList />} />
      <Route path="*" element={<PackageRouter />} />
    </Route>

    {/* Cases (#121 — renamed from Perspectives) */}
    <Route path="cases">
      <Route index element={<CaseListPage />} />
      <Route path="create" element={forEditors(<CaseCreatePage />)} />
      <Route path=":id" element={<CaseDetailPage />} />
      <Route path=":id/edit" element={forEditors(<CaseCreatePage />)} />
    </Route>

    {/* Legacy /perspectives/* — redirects to /cases/* for one release */}
    <Route path="perspectives" element={<Navigate to="/cases" replace />} />
    <Route path="perspectives/*" element={<LegacyPerspectiveRedirect />} />

    {/* Diagram — org-wide, per-service, per-entity, or case overlay */}
    <Route path="diagram" element={<VisualizationPage />} />
    <Route path="diagram/:service" element={<VisualizationPage />} />
    <Route path="diagram/:service/:entity" element={<VisualizationPage />} />

    {/* Import/Export + Quality */}
    <Route path="import-export" element={<ImportExportPage />} />
    <Route path="quality" element={<QualityDashboardPage />} />

    {/* Stereotypes */}
    <Route path="stereotypes" element={<StereotypesPage />} />
    <Route path="metamodel" element={<MetamodelPage />} />

    {/* Search */}
    <Route path="search" element={<SearchComponent />} />

    {/* Flat Views */}
    <Route path="entities/flat" element={<EntityFlatTable />} />
    <Route path="flat" element={<Navigate to="/flat/packages" replace />} />
    <Route path="flat/packages" element={<PackageFlatTable />} />
    <Route path="flat/entities" element={<EntityFlatTable />} />
    <Route path="flat/attributes" element={<AttributeFlatTable />} />
    <Route path="flat/state-machines" element={<BehaviorFlatTable key="state-machines" kind="state-machines" />} />
    <Route path="flat/activities" element={<BehaviorFlatTable key="activities" kind="activities" />} />
    <Route path="flat/use-cases" element={<SystemFlatTable key="use-case" view="use-case" />} />
    <Route path="flat/components" element={<SystemFlatTable key="component" view="component" />} />
    <Route path="flat/deployment" element={<SystemFlatTable key="deployment" view="deployment" />} />
    <Route path="flat/events" element={<BehaviorFlatTable key="events" kind="events" />} />

    {/* Validation Rules (#74) — kept for back-compat; the Integrity page is the new home */}
    <Route path="rules" element={<RuleBrowserPage />} />
    <Route path="documentation" element={<DocumentationBrowserPage />} />
    <Route path="documentation/:uuid" element={<DocumentationBrowserPage />} />

    {/* Integrity (#85 R5) — unified validation + constraints + rules */}
    <Route path="integrity" element={<IntegrityPage />} />

    {/* Model Diff (#86) — logical model comparison */}
    <Route path="diff/logical" element={<LogicalDiffPage />} />
    <Route path="settings" element={<Settings />} />
    <Route path="types" element={<DerivedTypesPage />} />
    <Route path="element-styles" element={<ElementStylesPage />} />

    {/* 404 - Not Found */}
    <Route path="*" element={<NotFoundPage />} />
  </>
);
