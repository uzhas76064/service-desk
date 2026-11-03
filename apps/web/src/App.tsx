import { BrowserRouter, Routes, Route, Navigate } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './components/Toast.js';
import { Layout } from './Layout.js';
import { NaryadList } from './pages/NaryadList.js';
import { NaryadDetail } from './pages/NaryadDetail.js';
import { NaryadForm } from './pages/NaryadForm.js';
import { ExecutorList } from './pages/ExecutorList.js';
import { WorkTypeList } from './pages/WorkTypeList.js';
import { TemplateList } from './pages/TemplateList.js';
import './styles.css';

const qc = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

export function App() {
  return (
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Navigate to="/naryads" replace />} />
              <Route path="naryads" element={<NaryadList />} />
              <Route path="naryads/new" element={<NaryadForm />} />
              <Route path="naryads/:id" element={<NaryadDetail />} />
              <Route path="naryads/:id/edit" element={<NaryadForm />} />
              <Route path="executors" element={<ExecutorList />} />
              <Route path="work-types" element={<WorkTypeList />} />
              <Route path="templates" element={<TemplateList />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}
