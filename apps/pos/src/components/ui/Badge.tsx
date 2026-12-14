import React from 'react';

type BadgeColor = 'gold' | 'green' | 'red' | 'blue' | 'amber' | 'gray';

interface BadgeProps {
  children: React.ReactNode;
  color?: BadgeColor;
}

const colorMap: Record<BadgeColor, { background: string; color: string }> = {
  gold: { background: 'var(--brand-soft)', color: 'var(--brand)' },
  green: { background: '#0d2b1a', color: '#4ade80' },
  red: { background: '#2b0d0d', color: '#f87171' },
  blue: { background: '#0d1b2b', color: '#60a5fa' },
  amber: { background: '#2b1f0d', color: '#fbbf24' },
  gray: { background: 'var(--surface-2)', color: 'var(--muted)' },
};

export function Badge({ children, color = 'gray' }: BadgeProps) {
  const { background, color: textColor } = colorMap[color];

  const style: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '2px 8px',
    borderRadius: '9999px',
    fontSize: '0.75rem',
    fontWeight: 600,
    background,
    color: textColor,
    whiteSpace: 'nowrap',
  };

  return <span style={style}>{children}</span>;
}

export default Badge;
