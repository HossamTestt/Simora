import React from 'react';
import { useSessionStore } from '../../stores/sessionStore';
import { Badge } from '../ui/Badge';

interface POSLayoutProps {
  left: React.ReactNode;
  right: React.ReactNode;
}

export function POSLayout({ left, right }: POSLayoutProps) {
  const { cashier, shift, isOnline } = useSessionStore();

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
      {/* Header */}
      <header style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ color: '#c9a96e', fontWeight: 700, fontSize: '1.125rem' }}>
            SIMORA POS
          </span>
          {shift && (
            <Badge color="gold">
              Shift #{shift.id.slice(0, 8)}
            </Badge>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Badge color={isOnline ? 'green' : 'red'}>
            {isOnline ? '● Online' : '● Offline'}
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
