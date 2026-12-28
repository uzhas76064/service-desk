import { useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

export function Dialog({ title, children }: { title: string; children: ReactNode }) {
  const nav = useNavigate(),
    close = () => nav('/requests');
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') nav('/requests');
      if (event.key === 'Tab') {
        const controls = panel.current?.querySelectorAll<HTMLElement>(
          'a[href],button:not(:disabled),input:not(:disabled),select,textarea,[tabindex="0"]',
        );
        if (!controls?.length) return;
        const first = controls[0],
          last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      previous?.focus();
    };
  }, [nav]);
  return (
    <div className="mw on">
      <div className="mbg" onClick={close} />
      <div
        className="mod"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={panel}
      >
        <div className="mh">
          <h3>{title}</h3>
          <button className="ib" aria-label="Закрыть" onClick={close}>
            ✕
          </button>
        </div>
        <div className="mc">{children}</div>
      </div>
    </div>
  );
}
