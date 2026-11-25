import { create } from 'zustand';
import type { CashierSession, Shift } from '../types/pos';

interface SessionState {
  cashier: CashierSession | null;
  shift: Shift | null;
  isOnline: boolean;
}

interface SessionActions {
  setSession: (cashier: CashierSession) => void;
  setShift: (shift: Shift) => void;
  clearSession: () => void;
  setOnline: (online: boolean) => void;
}

type SessionStore = SessionState & SessionActions;

// Set up online/offline listeners outside store so they fire once
function setupOnlineListeners(setOnline: (v: boolean) => void) {
  window.addEventListener('online', () => setOnline(true));
  window.addEventListener('offline', () => setOnline(false));
}

export const useSessionStore = create<SessionStore>((set) => {
  // Bootstrap the online listeners once the store is created
  // We use a lazy initializer pattern
  setTimeout(() => {
    setupOnlineListeners((online) => set({ isOnline: online }));
  }, 0);

  return {
    cashier: null,
    shift: null,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,

    setSession: (cashier: CashierSession) => set({ cashier }),

    setShift: (shift: Shift) => set({ shift }),

    clearSession: () => set({ cashier: null, shift: null }),

    setOnline: (online: boolean) => set({ isOnline: online }),
  };
});

export default useSessionStore;
