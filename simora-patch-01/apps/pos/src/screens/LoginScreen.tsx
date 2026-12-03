import React, { useState, useCallback, useEffect } from 'react';
import { useSessionStore } from '../stores/sessionStore';
import type { CashierSession } from '../types/pos';
import db from '../lib/db/schema';

// Simple SHA-256 via SubtleCrypto — works offline in browsers
export async function hashPin(pin: string): Promise<string> {
  const salt = 'simora-pos-v1';
  const data = new TextEncoder().encode(salt + pin);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface SyncedDevice {
  id: string;
  name: string;
  prefix: string;
  device_pin_hash?: string | null;
}

const DEMO_USER_IDS = new Set([
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000099',
]);

async function authenticateCashier(
  pin: string,
  deviceId: string,
  devicePrefix: string
): Promise<CashierSession | null> {
  const pinHash = await hashPin(pin);

  // 1. Check local Dexie cache (synced from pos_staff or prior login)
  let hasRealStaff = false;
  try {
    const allStaff = await db.cashier_sessions.toArray();
    hasRealStaff = allStaff.some((s) => !DEMO_USER_IDS.has(s.user_id));
    const matched = allStaff.find((s) => s.pin_hash === pinHash);
    if (matched) {
      return {
        ...matched,
        device_id: deviceId,
        device_prefix: devicePrefix,
      };
    }
  } catch {
    // Fallback if DB not ready
  }

  // 2. Local fallback demo accounts ONLY when no real staff have been synced yet
  if (import.meta.env.DEV && !hasRealStaff && (pin === '0000' || pin === '9999')) {
    const isManager = pin === '9999';
    const demoSession: CashierSession = {
      user_id: isManager
        ? '00000000-0000-0000-0000-000000000099'
        : '00000000-0000-0000-0000-000000000001',
      full_name: isManager ? 'المدير (Owner)' : 'الكاشير التجريبي',
      role: isManager ? 'owner' : 'cashier',
      pin_hash: pinHash,
      device_id: deviceId,
      device_prefix: devicePrefix,
      shift_id: null,
    };
    try {
      await db.cashier_sessions.put(demoSession);
    } catch {
      // Ignore
    }
    return demoSession;
  }

  return null;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '↵'];

export default function LoginScreen() {
  const { setSession } = useSessionStore();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [devices, setDevices] = useState<SyncedDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    () => (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_device_id') || 'POS-01' : 'POS-01')
  );
  const [devicePassword, setDevicePassword] = useState('');
  const [deviceUnlocked, setDeviceUnlocked] = useState<boolean>(true);

  useEffect(() => {
    db.metadata
      .get('pos_devices')
      .then((meta) => {
        const list = Array.isArray(meta?.value) ? (meta.value as SyncedDevice[]) : [];
        setDevices(list);
        if (list.length > 0) {
          const active = list.find((d) => d.id === selectedDeviceId) || list[0];
          setSelectedDeviceId(active.id);
          localStorage.setItem('simora_pos_device_id', active.id);
          localStorage.setItem('simora_pos_device_prefix', active.prefix);
          if (active.device_pin_hash) {
            const unlocked = localStorage.getItem(`simora_pos_device_unlocked_${active.id}`) === active.device_pin_hash;
            setDeviceUnlocked(unlocked);
          } else {
            setDeviceUnlocked(true);
          }
        }
      })
      .catch(() => {});
  }, [selectedDeviceId]);

  const activeDevice = devices.find((d) => d.id === selectedDeviceId);
  const activePrefix = activeDevice?.prefix || (typeof localStorage !== 'undefined' ? localStorage.getItem('simora_pos_device_prefix') || 'P1' : 'P1');

  async function handleUnlockDevice(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!activeDevice?.device_pin_hash) {
      setDeviceUnlocked(true);
      return;
    }
    const h = await hashPin(devicePassword);
    if (h === activeDevice.device_pin_hash) {
      localStorage.setItem(`simora_pos_device_unlocked_${activeDevice.id}`, h);
      setDeviceUnlocked(true);
      setDevicePassword('');
    } else {
      setError('كلمة مرور الجهاز غير صحيحة');
    }
  }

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
          const session = await authenticateCashier(pin, selectedDeviceId, activePrefix);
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
    [pin, loading, setSession, selectedDeviceId, activePrefix]
  );

  useEffect(() => {
    if (!deviceUnlocked) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key >= '0' && e.key <= '9') {
        handleKey(e.key);
      } else if (e.key === 'Backspace') {
        handleKey('⌫');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleKey('↵');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleKey]);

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
        <div style={{ color: '#888', fontSize: '0.75rem', marginBottom: '16px' }}>
          {deviceUnlocked ? 'أدخل الرقم السري للدخول' : 'الجهاز مقفل — أدخل كلمة مرور الجهاز'}
        </div>

        {devices.length > 0 && (
          <div style={{ marginBottom: '16px' }}>
            <select
              value={selectedDeviceId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedDeviceId(nextId);
                localStorage.setItem('simora_pos_device_id', nextId);
                const dev = devices.find((d) => d.id === nextId);
                if (dev) localStorage.setItem('simora_pos_device_prefix', dev.prefix);
              }}
              style={{
                width: '100%', padding: '8px', background: '#1a1a1a',
                border: '1px solid #3a3a3a', color: '#c9a96e', fontSize: '0.8rem', borderRadius: '2px',
              }}
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.id})
                </option>
              ))}
            </select>
          </div>
        )}

        {!deviceUnlocked ? (
          <form onSubmit={handleUnlockDevice} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <input
              type="password"
              value={devicePassword}
              onChange={(e) => setDevicePassword(e.target.value)}
              placeholder="كلمة مرور الجهاز..."
              autoFocus
              style={{
                width: '100%', padding: '10px', background: '#1a1a1a',
                border: '1px solid #3a3a3a', color: '#fff', textAlign: 'center', boxSizing: 'border-box',
              }}
            />
            {error && <div style={{ color: '#ef4444', fontSize: '0.75rem' }}>{error}</div>}
            <button
              type="submit"
              style={{
                width: '100%', padding: '12px', background: '#c9a96e', border: 'none',
                color: '#1a1a1a', fontWeight: 700, cursor: 'pointer', borderRadius: '2px',
              }}
            >
              🔓 فتح الجهاز
            </button>
          </form>
        ) : (
          <>

        <div style={{ marginBottom: '24px', height: '20px' }}>
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
            <span key={i} style={dotStyle(i < pin.length)} />
          ))}
        </div>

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
            >
              {loading && key === '↵' ? '...' : key}
            </button>
          ))}
        </div>

        {import.meta.env.DEV && (
          <div style={{ color: '#888', fontSize: '0.7rem' }}>
            كاشير: 0000 · مدير: 9999 (dev فقط)
          </div>
        )}
          </>
        )}
      </div>
    </div>
  );
}
