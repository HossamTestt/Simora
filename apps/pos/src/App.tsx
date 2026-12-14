import { useState, useEffect, useCallback } from 'react';
import { useSessionStore } from './stores/sessionStore';
import LoginScreen from './screens/LoginScreen';
import DeviceActivationScreen, { FORCE_ACTIVATION_KEY } from './screens/DeviceActivationScreen';
import ShiftOpenScreen from './screens/ShiftOpenScreen';
import POSScreen from './screens/POSScreen';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import db from './lib/db/schema';
import type { CashierSession } from './types/pos';

// ─── State machine ───────────────────────────────────────────────────────────
// 0. 'checking'    — verifying if existing auth session / offline activation exists
//    'activation'  — fresh install: device must be activated with a license code first.
//                    Existing installs (activation_state, cached cashiers or queued sales) skip it.
// 1. 'login'       — no auth session or Quick PIN lock → LoginScreen
// 2. 'shift_open'  — authenticated cashier, no open shift → ShiftOpenScreen
// 3. 'pos'         — authenticated cashier + open shift → POSScreen

type AppState = 'checking' | 'activation' | 'login' | 'shift_open' | 'pos';

export default function App() {
  const { cashier, shift, setSession, setShift } = useSessionStore();
  const [appState, setAppState] = useState<AppState>('checking');
  const [checkNonce, setCheckNonce] = useState(0);
  const handleActivated = useCallback(() => {
    setAppState('checking');
    setCheckNonce((n) => n + 1);
  }, []);

  // Check auth session or offline activation on startup
  useEffect(() => {
    async function checkAuth() {
      try {
        if (isSupabaseConfigured) {
          const [activation, cachedCount, queuedCount] = await Promise.all([
            db.metadata.get('activation_state'),
            db.cashier_sessions.count(),
            db.outbox.count(),
          ]);
          const licensed = Boolean((activation?.value as { license_id?: string } | undefined)?.license_id);
          const forced = typeof localStorage !== 'undefined' && localStorage.getItem(FORCE_ACTIVATION_KEY) === '1';
          if ((!activation?.value && cachedCount === 0 && queuedCount === 0) || (forced && !licensed)) {
            setAppState('activation');
            return;
          }
        }

        const { data: sessionData } = await supabase.auth.getSession();
        const authUser = sessionData.session?.user ?? null;

        if (authUser) {
          const cachedSession = await db.cashier_sessions.where('user_id').equals(authUser.id).first();
          if (cachedSession) {
            // If user configured a Quick PIN, ask for PIN on fresh launch
            if (cachedSession.pin_hash) {
              setAppState('login');
              return;
            }
            setSession(cachedSession);
            const openShift = await db.shifts.where('status').equals('open').first();
            if (openShift) {
              setShift(openShift);
              setAppState('pos');
            } else {
              setAppState('shift_open');
            }
            return;
          }

          const fullName = (authUser.user_metadata?.full_name as string) || authUser.email || 'Cashier';
          const activeDeviceId = (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_id')) || 'POS-01';
          const activePrefix = (typeof localStorage !== 'undefined' && localStorage.getItem('simora_pos_device_prefix')) || 'P1';

          const newSession: CashierSession = {
            user_id: authUser.id,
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
          const openShift = await db.shifts.where('status').equals('open').first();
          if (openShift) {
            setShift(openShift);
            setAppState('pos');
          } else {
            setAppState('shift_open');
          }
          return;
        }

        // Offline fallback: if branch was previously activated on this PC, allow offline Quick PIN or cached session
        const activationMeta = await db.metadata.get('activation_state');
        if (activationMeta?.value) {
          const cachedList = await db.cashier_sessions.toArray();
          const hasPin = cachedList.some((s) => Boolean(s.pin_hash));
          if (hasPin) {
            setAppState('login');
            return;
          }
          if (cachedList.length > 0) {
            setSession(cachedList[0]);
            const openShift = await db.shifts.where('status').equals('open').first();
            if (openShift) {
              setShift(openShift);
              setAppState('pos');
            } else {
              setAppState('shift_open');
            }
            return;
          }
        }
      } catch (err) {
        console.warn('[App] Session check error:', err);
      }
      setAppState('login');
    }

    checkAuth();
  }, [setSession, setShift, checkNonce]);

  // Sync state machine when cashier or shift changes
  useEffect(() => {
    if (appState === 'checking' || appState === 'activation') return;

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
          background: 'var(--surface-0)',
          color: 'var(--brand-text)',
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

  if (appState === 'activation') {
    return (
      <DeviceActivationScreen onActivated={handleActivated} />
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
