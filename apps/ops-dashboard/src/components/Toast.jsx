import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

const ToastContext = createContext(null);

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

const STYLES = {
  success: "border-emerald-400/40",
  error: "border-rose-400/45",
  info: "border-violet-400/35",
};

const ICON_STYLES = {
  success: "text-emerald-300",
  error: "text-rose-300",
  info: "text-violet-300",
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const counter = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((items) => items.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message, type = "info", duration = 5000) => {
      counter.current += 1;
      const id = counter.current;
      setToasts((items) => [...items, { id, message: String(message || ""), type }]);
      window.setTimeout(() => dismiss(id), duration);
      return id;
    },
    [dismiss]
  );

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(390px,calc(100vw-2rem))] flex-col gap-2.5"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((item) => {
          const type = ICONS[item.type] ? item.type : "info";
          const Icon = ICONS[type];
          return (
            <div
              key={item.id}
              role="status"
              className={`pointer-events-auto flex animate-[toast-in_0.22s_ease-out] items-start gap-3 rounded-xl border bg-slate-950/95 px-3.5 py-3 text-sm text-slate-100 shadow-2xl shadow-black/50 backdrop-blur-xl ${STYLES[type]}`}
            >
              <Icon className={`mt-0.5 h-4 w-4 flex-none ${ICON_STYLES[type]}`} aria-hidden="true" />
              <p className="min-w-0 flex-1 break-words leading-relaxed">{item.message}</p>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="rounded-md p-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider.");
  return context;
}
