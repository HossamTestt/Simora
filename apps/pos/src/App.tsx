import { useState, useEffect } from 'react';
import { useSessionStore } from './stores/sessionStore';
import LoginScreen from './screens/LoginScreen';
import ShiftOpenScreen from './screens/ShiftOpenScreen';
import POSScreen from './screens/POSScreen';
import { supabase } from './lib/supabase';
import db from './lib/db/schema';
import type { CashierSession } from './types/pos';

// ─── State machine ───────────────────────────────────────────────────────────
// 0. 'checking'    — verifying if existing auth session exists
// 1. 'login'       — no auth session or no cashier → LoginScreen (Email & Password)
// 2. 'shift_open'  — authenticated cashier, no open shift → ShiftOpenScreen
// 3. 'pos'         — authenticated cashier + open shift → POSScreen

type AppState = 'checking' | 'login' | 'shift_open' | 'pos';

export default function App() {
  const { cashier, shift, setSession } = useSessionStore();
  const [appState, setAppState] = useState<AppState>('checking');

  // Check auth session on startup
  useEffect(() => {
    async function checkAuth() {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session && sessionData.session.user) {
          const user = sessionData.session.user;

          // Check if session exists in Dexie
          const cachedSession = await db.cashier_sessions.where('user_id').equals(user.id).first();
          if (cachedSession) {
            setSession(cachedSession);
            setAppState('shift_open');
            return;
          }

          // Otherwise, construct session from user metadata
          const fullName = (user.user_metadata?.full_name as string) || user.email || 'الكاشير';
          const activeDeviceId = (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_id')) || 'POS-01';
          const activePrefix = (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_prefix')) || 'P1';

          const newSession: CashierSession = {
            user_id: user.id,
            full_name: fullName,
            role: 'owner',
            pin_hash: '',
            permissions: {
              pos_sell: true,
              pos_return: true,
              pos_discount_unlimited: true,
            },
            device_id: activeDeviceId,
            device_prefix: activePrefix,
            shift_id: null,
          };

          await db.cashier_sessions.put(newSession);
          setSession(newSession);
          setAppState('shift_open');
          return;
        }
      } catch (err) {
        console.warn('[App] Session check error:', err);
      }
      setAppState('login');
    }

    checkAuth();
  }, [setSession]);

  // Sync state machine when cashier or shift changes
  useEffect(() => {
    if (appState === 'checking') return;

    if (!cashier) {
      setAppState('login');
    } else if (!shift || shift.status !== 'open') {
      setAppState('shift_open');
    } else {
      setAppState('pos');
    }
  }, [cashier, shift, appState]);

  if (appState === 'checking') {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          background: '#141414',
          color: '#c9a96e',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '1.2rem',
          fontWeight: 700,
          letterSpacing: '0.15em',
        }}
      >
        SIMORA POS
      </div>
    );
  }

  if (!cashier || appState === 'login') {
    return <LoginScreen onLoginSuccess={() => setAppState('shift_open')} />;
  }

  if (!shift || shift.status !== 'open' || appState === 'shift_open') {
    return <ShiftOpenScreen />;
  }

  return <POSScreen />;
}
