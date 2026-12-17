import { create } from 'zustand';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

interface ToastState {
  toasts: ToastItem[];
  showToast: (message: string, kind?: ToastKind, durationMs?: number) => number;
  dismissToast: (id: number) => void;
}

let nextToastId = 1;
const toastTimers = new Map<number, ReturnType<typeof setTimeout>>();

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  showToast: (message, kind = 'info', durationMs = 3600) => {
    const clean = message.trim();
    if (!clean) return -1;
    const id = nextToastId++;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, message: clean, kind }],
    }));
    if (durationMs > 0) {
      const timer = setTimeout(() => {
        toastTimers.delete(id);
        get().dismissToast(id);
      }, durationMs);
      toastTimers.set(id, timer);
    }
    return id;
  },
  dismissToast: (id) => {
    const timer = toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimers.delete(id);
    }
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },
}));

export function notifyToast(message: string, kind: ToastKind = 'info', durationMs = 3600) {
  useToastStore.getState().showToast(message, kind, durationMs);
}
