import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

interface ToastItem {
  id: number;
  title: string;
  message?: string;
  type?: 'success' | 'error' | 'info';
}

const Ctx = createContext<(t: Omit<ToastItem, 'id'>) => void>(() => {});

export const useToast = () => useContext(Ctx);

let nextId = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const add = useCallback((t: Omit<ToastItem, 'id'>) => {
    const id = ++nextId;
    setItems((prev) => [...prev, { ...t, id }]);
    setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== id)), 4000);
  }, []);

  return (
    <Ctx.Provider value={add}>
      {children}
      <div className="toast-container">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.type || 'info'}`}>
            <div className="toast-title">{t.title}</div>
            {t.message && <div>{t.message}</div>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
