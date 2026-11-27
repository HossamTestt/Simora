import { useState, useEffect } from 'react';
import { useSessionStore } from './stores/sessionStore';
import LoginScreen from './screens/LoginScreen';
import ShiftOpenScreen from './screens/ShiftOpenScreen';
import POSScreen from './screens/POSScreen';
import DeviceActivationScreen from './screens/DeviceActivationScreen';
import db from './lib/db/schema';

// ─── State machine ───────────────────────────────────────────────────────────
// 0. 'checking'    — reading Dexie metadata to determine initial state
// 1. 'activation'  — device not yet activated → DeviceActivationScreen
// 2. 'login'       — activated, no cashier logged in → LoginScreen
// 3. 'shift_open'  — cashier logged in, no open shift → ShiftOpenScreen
// 4. 'pos'         — cashier + open shift → POSScreen
// ShiftCloseScreen is a modal overlay triggered from POSScreen

type AppState = 'checking' | 'activation' | 'login' | 'shift_open' | 'pos';

export default function App() {
  const { cashier, shift } = useSessionStore();
  const [appState, setAppState] = useState<AppState>('checking');

  // Check activation on mount
  useEffect(() => {
    db.metadata
      .get('activation_state')
      .then((meta) => {
        if (meta?.value && typeof meta.value === 'object') {
          const state = meta.value as { tenant_id?: string; device_id?: string };
          if (state.tenant_id && state.device_id) {
            // Activated → proceed to login flow
            setAppState('login');
            return;
          }
        }
        // Not activated
        setAppState('activation');
      })
      .catch(() => setAppState('activation'));
  }, []);

  // After activation state is confirmed, let session drive screen selection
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
          background: '#1a1a1a',
          color: '#c9a96e',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '1rem',
          letterSpacing: '0.1em',
        }}
      >
        SIMORA POS
      </div>
    );
  }

  if (appState === 'activation') {
    return (
      <DeviceActivationScreen
        onActivated={() => setAppState('login')}
      />
    );
  }

  if (!cashier || appState === 'login') {
    return <LoginScreen />;
  }

  if (!shift || shift.status !== 'open' || appState === 'shift_open') {
    return <ShiftOpenScreen />;
  }

  return <POSScreen />;
}
