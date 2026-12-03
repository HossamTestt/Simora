import { create } from 'zustand';
import type { CashierSession, Shift } from '../types/pos';
import type { POSLang } from '../lib/i18n';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import db from '../lib/db/schema';

interface SessionState {
  cashier: CashierSession | null;
  shift: Shift | null;
  isOnline: boolean;
  lang: POSLang;
}

interface SessionActions {
  setSession: (cashier: CashierSession) => void;
  setShift: (shift: Shift) => void;
  clearSession: () => void;
  signOutAccount: () => Promise<void>;
  setOnline: (online: boolean) => void;
  setLang: (lang: POSLang) => void;
  toggleLang: () => void;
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
    lang: (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_lang') === 'en' ? 'en' : 'ar') as POSLang,

    setSession: (cashier: CashierSession) => set({ cashier }),

    setShift: (shift: Shift) => set({ shift }),

    clearSession: () => set({ cashier: null, shift: null }),

    signOutAccount: async () => {
      try {
        if (isSupabaseConfigured) {
          await supabase.auth.signOut().catch(() => {});
        }
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem('simora_pos_tenant_id');
          localStorage.removeItem('simora_pos_license_cache');
        }
        await db.transaction(
          'rw',
          [db.cashier_sessions, db.catalog_products, db.catalog_variants, db.metadata],
          async () => {
            await db.cashier_sessions.clear();
            await db.catalog_products.clear();
            await db.catalog_variants.clear();
            await db.metadata.delete('activation_state');
            await db.metadata.delete('last_catalog_sync');
          }
        );
      } catch {
        // Ignore cleanup errors
      }
      set({ cashier: null, shift: null });
    },

    setOnline: (online: boolean) => set({ isOnline: online }),

    setLang: (lang: POSLang) => {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('simora_pos_lang', lang);
      }
      set({ lang });
    },

    toggleLang: () =>
      set((state) => {
        const next: POSLang = state.lang === 'ar' ? 'en' : 'ar';
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('simora_pos_lang', next);
        }
        return { lang: next };
      }),
  };
});

export default useSessionStore;
