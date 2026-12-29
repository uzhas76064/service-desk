import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { lazy } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './components/Toast.js';
import { AuthProvider, useAuth } from './auth.js';
import { Layout } from './Layout.js';
import { Login } from './pages/Login.js';
import { NaryadList } from './pages/naryads/NaryadList.js';
import './styles.css';

const NaryadDetail = lazy(() => import('./pages/naryads/NaryadDetail.js').then((m) => ({ default: m.NaryadDetail })));
const NaryadForm = lazy(() => import('./pages/naryads/NaryadForm.js').then((m) => ({ default: m.NaryadForm })));
const ExecutorList = lazy(() => import('./pages/executors/ExecutorList.js').then((m) => ({ default: m.ExecutorList })));
const WorkTypeList = lazy(() => import('./pages/work-types/WorkTypeList.js').then((m) => ({ default: m.WorkTypeList })));
const TemplateList = lazy(() => import('./pages/templates/TemplateList.js').then((m) => ({ default: m.TemplateList })));
const ImportPage = lazy(() => import('./pages/import/ImportPage.js').then((m) => ({ default: m.ImportPage })));
const OrganizationList = lazy(() => import('./pages/organizations/OrganizationList.js').then((m) => ({ default: m.OrganizationList })));
const KktList = lazy(() => import('./pages/kkts/KktList.js').then((m) => ({ default: m.KktList })));

const qc = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

function AuthGate() {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading" style={{ marginTop: 80 }}>Загрузка...</div>;
  if (!user) return <Login />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/naryads" replace />} />
        <Route path="naryads" element={<NaryadList key="active" />} />
        <Route path="archive" element={<NaryadList key="archive" archive />} />
        <Route path="naryads/new" element={user.executor_id == null ? <NaryadForm /> : <Navigate to="/naryads" replace />} />
        <Route path="my-naryads" element={user.executor_id != null
          ? <NaryadList key="mine" mine /> : <Navigate to="/naryads" replace />} />
        <Route path="naryads/:id" element={<NaryadDetail />} />
        <Route path="naryads/:id/edit" element={<NaryadForm />} />
        <Route path="executors" element={<ExecutorList />} />
        <Route path="organizations" element={<OrganizationList />} />
        <Route path="kkts" element={<KktList />} />
        <Route path="work-types" element={<WorkTypeList />} />
        <Route path="templates" element={<TemplateList />} />
        <Route path="import" element={user.executor_id == null ? <ImportPage /> : <Navigate to="/naryads" replace />} />
      </Route>
    </Routes>
  );
}

export function App() {
  return (
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AuthGate />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
