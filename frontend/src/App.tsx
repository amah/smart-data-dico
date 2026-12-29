/** Our own app: the pages about the model, with those of our server: projects, versions, databases and sign-in. */
import { lazy } from 'react';
import AuthGuard from './components/AuthGuard';
import Login from './components/Login';
import { useAppMode } from './hooks/useAppMode';
import { Navigate, Route, Routes } from './navigation';
import { modelRoutes } from './pages/modelRoutes';
import ShellLayout from './plugins/shell/ShellLayout';

const CreateDictionaryPage = lazy(() => import('./pages/CreateDictionaryPage'));
const SavePublishPage = lazy(() => import('./pages/SavePublishPage'));
const WorkspacesPage = lazy(() => import('./pages/WorkspacesPage'));
const MergePage = lazy(() => import('./pages/MergePage'));
const PhysicalDiffPage = lazy(() => import('./pages/PhysicalDiffPage'));
const CommitHistory = lazy(() => import('./components/CommitHistory'));
const Profile = lazy(() => import('./pages/Profile'));
const ReverseEngineerPage = lazy(() => import('./pages/ReverseEngineerPage'));
const DesignSystemPage = lazy(() => import('./pages/DesignSystemPage'));
const CommandsDebugPage = lazy(() => import('./pages/CommandsDebugPage'));

function App() {
  const { mode, isLoading } = useAppMode();

  return (
    <Routes>
      {/* Public Routes — redirect to home in desktop mode */}
      <Route path="/login" element={isLoading ? null : mode === 'desktop' ? <Navigate to="/" replace /> : <Login />} />
      
      {/* Protected Routes */}
      <Route path="/" element={<AuthGuard><ShellLayout /></AuthGuard>}>
        {/* Dictionary */}
        <Route path="create" element={<CreateDictionaryPage />} />

        {/* Reverse-engineer (plugin owns /reverse-engineer) */}
        <Route path="reverse-engineer" element={<ReverseEngineerPage />} />

        <Route path="diff/physical" element={<PhysicalDiffPage />} />

        {/* Commands Debug (#163 Phase 6) */}
        <Route path="commands" element={<CommandsDebugPage />} />

        {/* Version Control */}
        <Route path="version">
          <Route path="save" element={
            <AuthGuard roles={['admin', 'editor']}>
              <SavePublishPage />
            </AuthGuard>
          } />
          <Route path="history" element={<CommitHistory />} />
          <Route path="workspaces" element={<WorkspacesPage />} />
          <Route path="merge" element={
            <AuthGuard roles={['admin', 'editor']}>
              <MergePage />
            </AuthGuard>
          } />
          <Route path="commit" element={<Navigate to="/version/save" replace />} />
        </Route>
        
        {/* User Profile */}
        <Route path="profile" element={
          <AuthGuard>
            <Profile />
          </AuthGuard>
        } />

        {/* Living style guide — tokens + every ui/* primitive + the
            patterns that hold them together. */}
        <Route path="design-system" element={<DesignSystemPage />} />
        <Route path="design/tokens" element={<Navigate to="/design-system" replace />} />
        <Route path="design/primitives" element={<Navigate to="/design-system" replace />} />

        {/* The pages about the model, and the one for an unknown address */}
        {modelRoutes((page) => <AuthGuard roles={['admin', 'editor']}>{page}</AuthGuard>)}
      </Route>
    </Routes>
  );
}

export default App;
