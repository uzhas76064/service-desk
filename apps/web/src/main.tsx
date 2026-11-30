import React from 'react';
import ReactDOM from 'react-dom/client';
const isPortal = /^\/portal(?:\/|$)/.test(window.location.pathname);
const Root = React.lazy(async () =>
  isPortal
    ? { default: (await import('./portal/Portal.js')).Portal }
    : { default: (await import('./App.js')).App },
);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <React.Suspense fallback={<p>Загрузка…</p>}>
      <Root />
    </React.Suspense>
  </React.StrictMode>,
);
