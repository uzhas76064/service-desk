import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './components/Toast.js';
import { AuthProvider, useAuth } from './auth.js';
import { Layout } from './Layout.js';
import { Login } from './pages/Login.js';
import { NaryadList, NaryadDetail, NaryadForm } from './pages/naryads/index.js';
import { ExecutorList } from './pages/executors/index.js';
import { WorkTypeList } from './pages/work-types/index.js';
import { TemplateList } from './pages/templates/index.js';
import { ImportPage } from './pages/import/index.js';
import { OrganizationList } from './pages/organizations/OrganizationList.js';
import { KktList } from './pages/kkts/KktList.js';
import './styles.css';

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
