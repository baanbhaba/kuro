import React from 'react';
import { X, AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { useToastStore } from '../../store/useToastStore';

export const ToastContainer: React.FC = () => {
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        right: 16,
        bottom: 84,
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        maxWidth: 360,
        pointerEvents: 'none',
      }}
    >
      {toasts.map((t) => {
        const iconColor =
          t.kind === 'error'
            ? 'var(--danger, #ff453a)'
            : t.kind === 'success'
              ? '#30d158'
              : 'var(--am-accent)';
        return (
          <div
            key={t.id}
            style={{
              pointerEvents: 'auto',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 12px',
              borderRadius: 12,
              background: 'var(--am-bg-elevated)',
              backdropFilter: 'blur(20px)',
              border: '1px solid var(--am-border-strong)',
              boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
              color: 'var(--am-text)',
              fontSize: 13,
              lineHeight: 1.35,
            }}
          >
            <span style={{ color: iconColor, display: 'flex', flexShrink: 0 }}>
              {t.kind === 'error' ? (
                <AlertCircle size={16} />
              ) : t.kind === 'success' ? (
                <CheckCircle2 size={16} />
              ) : (
                <Info size={16} />
              )}
            </span>
            <span style={{ flex: 1, wordBreak: 'break-word' }}>{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--am-text-secondary)',
                cursor: 'pointer',
                display: 'flex',
                padding: 2,
              }}
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
