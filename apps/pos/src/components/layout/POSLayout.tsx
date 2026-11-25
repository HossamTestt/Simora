import React, { useEffect, useState, useCallback } from 'react';
import { useSessionStore } from '../../stores/sessionStore';
import { Badge } from '../ui/Badge';
import { flushOutbox, getPendingCount } from '../../lib/sync/syncEngine';

interface POSLayoutProps {
  left: React.ReactNode;
  right: React.ReactNode;
  onSyncComplete?: () => void;
}

export function POSLayout({ left, right, onSyncComplete }: POSLayoutProps) {
  const { cashier, shift, isOnline } = useSessionStore();
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [schemaError, setSchemaError] = useState(false);

  const refreshPending = useCallback(async () => {
    try {
      const count = await getPendingCount();
      setPendingCount(count);
    } catch {
      // Ignore if IndexedDB not ready
    }
  }, []);

  const handleSyncNow = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await flushOutbox();
      setPendingCount(res.pendingRemaining);
      if (res.schemaIncompatible) {
        setSchemaError(true);
      }
      onSyncComplete?.();
    } finally {
      setSyncing(false);
    }
  }, [syncing, onSyncComplete]);

  useEffect(() => {
    refreshPending();
    const timer = setInterval(() => {
      refreshPending();
      if (navigator.onLine) {
        handleSyncNow();
      }
    }, 30_000);
    return () => clearInterval(timer);
  }, [refreshPending, handleSyncNow]);

  useEffect(() => {
    if (isOnline) {
      handleSyncNow();
    }
  }, [isOnline, handleSyncNow]);

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    height: '100vh',
    background: '#1a1a1a',
    color: '#f5f5f5',
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 16px',
    background: '#242424',
    borderBottom: '1px solid #3a3a3a',
    height: '48px',
    flexShrink: 0,
  };

  const bodyStyle: React.CSSProperties = {
    display: 'flex',
    flex: 1,
    overflow: 'hidden',
  };

  const leftPaneStyle: React.CSSProperties = {
    flex: '1 1 60%',
    overflowY: 'auto',
    borderRight: '1px solid #3a3a3a',
    padding: '12px',
  };

  const rightPaneStyle: React.CSSProperties = {
    flex: '0 0 380px',
    overflowY: 'auto',
    padding: '12px',
    display: 'flex',
    flexDirection: 'column',
  };

  return (
    <div style={containerStyle}>
      {schemaError && (
        <div
          style={{
            background: '#7f1d1d',
            color: '#fef2f2',
            padding: '8px 16px',
            fontSize: '0.85rem',
            fontWeight: 700,
            textAlign: 'center',
          }}
        >
          ⚠ تحديث مطلوب: إصدار التطبيق غير متوافق مع الخادم — Update Required
        </div>
      )}

      {/* Header */}
      <header style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ color: '#c9a96e', fontWeight: 700, fontSize: '1.125rem' }}>
            SIMORA POS
          </span>
          {shift && <Badge color="gold">Shift #{shift.id.slice(0, 8)}</Badge>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {pendingCount > 0 && (
            <Badge color="gold">
              ⏳ {pendingCount} بانتظار المزامنة
            </Badge>
          )}
          <button
            onClick={handleSyncNow}
            disabled={syncing || !isOnline}
            style={{
              background: '#2e2e2e',
              border: '1px solid #3a3a3a',
              color: isOnline ? '#c9a96e' : '#666',
              padding: '4px 10px',
              fontSize: '0.75rem',
              cursor: isOnline && !syncing ? 'pointer' : 'not-allowed',
              borderRadius: '2px',
            }}
          >
            {syncing ? 'جاري المزامنة...' : '↻ مزامنة الآن'}
          </button>
          <Badge color={isOnline ? 'green' : 'red'}>
            {isOnline ? '● متصل Online' : '● أوفلاين Offline'}
          </Badge>
          {cashier && (
            <span style={{ fontSize: '0.875rem', color: '#a0a0a0' }}>
              {cashier.full_name}
            </span>
          )}
        </div>
      </header>

      {/* Body: split layout */}
      <div style={bodyStyle}>
        <main style={leftPaneStyle}>{left}</main>
        <aside style={rightPaneStyle}>{right}</aside>
      </div>
    </div>
  );
}

export default POSLayout;
