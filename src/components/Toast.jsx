import { useState, useEffect, useCallback } from "react";
import { COLORS, TYPOGRAPHY } from "../tokens";

const STYLES = {
  container: {
    position: "fixed",
    top: "12px",
    right: "12px",
    zIndex: 9999,
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    pointerEvents: "none",
  },
  toast: (type) => ({
    background: type === "error" ? COLORS.bgErrorStrong : type === "success" ? COLORS.bgSuccess : COLORS.bgInfo,
    border: `1px solid ${type === "error" ? COLORS.borderErrorStrong : type === "success" ? COLORS.borderSuccessStrong : COLORS.borderInfoStrong}`,
    color: type === "error" ? COLORS.dangerBright : type === "success" ? COLORS.successBright : COLORS.accentLight,
    padding: "8px 14px",
    borderRadius: "6px",
    fontSize: TYPOGRAPHY.sizeSmall,
    fontFamily: TYPOGRAPHY.fontMono,
    boxShadow: "0 4px 12px rgba(0,0,0,0.4)",
    pointerEvents: "auto",
    cursor: "pointer",
    maxWidth: "320px",
    animation: "fadeIn 0.2s ease-out",
  }),
};

let toastIdCounter = 0;
const listeners = new Set();

export function showToast(message, type = "info", duration = 4000) {
  const toast = { id: ++toastIdCounter, message, type, duration };
  listeners.forEach((fn) => fn(toast));
}

export default function ToastContainer() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    const handler = (toast) => {
      setToasts((prev) => [...prev, toast]);
      if (toast.duration > 0) {
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== toast.id));
        }, toast.duration);
      }
    };
    listeners.add(handler);
    return () => listeners.delete(handler);
  }, []);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div style={STYLES.container} data-testid="toast-container">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          style={STYLES.toast(toast.type)}
          onClick={() => dismiss(toast.id)}
          role="alert"
          data-testid={`toast-${toast.type}`}
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
}
