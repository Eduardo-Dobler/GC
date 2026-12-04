import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

const icons = { success: CheckCircle2, error: CircleAlert, info: Info };

interface Toast {
  id: number;
  message: string;
  tone: keyof typeof icons;
}

type Notify = (message: string, tone?: Toast['tone']) => void;
const ToastContext = createContext<Notify>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, number>());
  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts(current => current.filter(toast => toast.id !== id));
  }, []);
  const notify = useCallback<Notify>((message, tone = 'info') => {
    const id = nextId.current++;
    setToasts(current => [...current, { id, message, tone }].slice(-3));
    timers.current.set(id, window.setTimeout(() => dismiss(id), 5000));
  }, [dismiss]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(timer => window.clearTimeout(timer));
      pending.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toast-region" aria-live="polite" aria-relevant="additions">
        {toasts.map(toast => {
          const Icon = icons[toast.tone];
          return (
            <div key={toast.id} className={`toast toast--${toast.tone}`}>
              <span className="toast__icon" aria-hidden="true"><Icon size={20} /></span>
              <span>{toast.message}</span>
              <button type="button" className="toast__dismiss" onClick={() => dismiss(toast.id)} aria-label="Fechar aviso"><X size={17} /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
