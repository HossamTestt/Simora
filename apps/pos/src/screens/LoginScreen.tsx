import React, { useState, useCallback } from 'react';
import { useSessionStore } from '../stores/sessionStore';
import type { CashierSession } from '../types/pos';

// Simple SHA-256 via SubtleCrypto — works offline in browsers
async function hashPin(pin: string): Promise<string> {
  const salt = 'simora-pos-v1';
  const data = new TextEncoder().encode(salt + pin);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Stub: in Phase 3 this will check IndexedDB for cached sessions then Supabase
async function authenticateCashier(pin: string): Promise<CashierSession | null> {
  const pinHash = await hashPin(pin);
  console.log('[LoginScreen] Attempting auth with pin hash:', pinHash.slice(0, 8) + '...');

  // TODO (Phase 2 / 3): query Dexie cashier_sessions by pin_hash, then verify online
  // For now: stub acceptance so the UI can be tested
  if (pin === '0000') {
    return {
      user_id: 'stub-user-001',
      full_name: 'الكاشير التجريبي',
      role: 'cashier',
      pin_hash: pinHash,
      device_id: 'dev-001',
      shift_id: null,
    };
  }
  return null;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '↵'];

export default function LoginScreen() {
  const { setSession } = useSessionStore();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleKey = useCallback(
    async (key: string) => {
      if (loading) return;
      setError(null);

      if (key === '⌫') {
        setPin((p) => p.slice(0, -1));
        return;
      }

      if (key === '↵') {
        if (pin.length < 4) {
          setError('الرقم السري 4 أرقام على الأقل');
          return;
        }
        setLoading(true);
        try {
          const session = await authenticateCashier(pin);
          if (session) {
            setSession(session);
          } else {
            setError('رقم سري خاطئ — Wrong PIN');
            setPin('');
          }
        } finally {
          setLoading(false);
        }
        return;
      }

      if (pin.length < 8) {
        setPin((p) => p + key);
      }
    },
    [pin, loading, setSession]
  );

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    background: '#1a1a1a',
    color: '#f5f5f5',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    direction: 'rtl',
  };

  const cardStyle: React.CSSProperties = {
    background: '#242424',
    border: '1px solid #3a3a3a',
    borderRadius: '4px',
    padding: '40px 32px',
    width: '320px',
    textAlign: 'center',
  };

  const dotStyle = (filled: boolean): React.CSSProperties => ({
    width: '14px',
    height: '14px',
    borderRadius: '50%',
    background: filled ? '#c9a96e' : '#3a3a3a',
    border: '1px solid #c9a96e',
    display: 'inline-block',
    margin: '0 4px',
    transition: 'background 0.15s',
  });

  const keyStyle: React.CSSProperties = {
    width: '72px',
    height: '56px',
    background: '#2e2e2e',
    border: '1px solid #3a3a3a',
    color: '#f5f5f5',
    fontSize: '1.25rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background 0.1s',
    borderRadius: '2px',
  };

  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        {/* Brand */}
        <div
          style={{
            color: '#c9a96e',
            fontSize: '1.5rem',
            fontWeight: 700,
            letterSpacing: '0.2em',
            marginBottom: '8px',
          }}
        >
          SIMORA POS
        </div>
        <div style={{ color: '#888', fontSize: '0.75rem', marginBottom: '32px' }}>
          أدخل الرقم السري للدخول
        </div>

        {/* PIN dots */}
        <div style={{ marginBottom: '24px', height: '20px' }}>
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
            <span key={i} style={dotStyle(i < pin.length)} />
          ))}
        </div>

        {/* Error */}
        {error && (
          <div
            style={{
              color: '#ef4444',
              fontSize: '0.75rem',
              marginBottom: '16px',
              minHeight: '20px',
            }}
          >
            {error}
          </div>
        )}

        {/* Keypad */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '8px',
            marginBottom: '24px',
          }}
        >
          {KEYS.map((key) => (
            <button
              key={key}
              onClick={() => handleKey(key)}
              disabled={loading}
              style={{
                ...keyStyle,
                background:
                  key === '↵' ? '#c9a96e' : key === '⌫' ? '#3a3a3a' : '#2e2e2e',
                color: key === '↵' ? '#1a1a1a' : '#f5f5f5',
                opacity: loading ? 0.5 : 1,
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background =
                  key === '↵' ? '#d4b57e' : '#3e3e3e';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.background =
                  key === '↵' ? '#c9a96e' : key === '⌫' ? '#3a3a3a' : '#2e2e2e';
              }}
            >
              {loading && key === '↵' ? '...' : key}
            </button>
          ))}
        </div>

        <div style={{ color: '#555', fontSize: '0.65rem' }}>
          {`PIN: 0000 (تجريبي)`}
        </div>
      </div>
    </div>
  );
}
