import React from 'react';

type BadgeColor = 'gold' | 'green' | 'red' | 'blue' | 'amber' | 'gray';

interface BadgeProps {
  children: React.ReactNode;
  color?: BadgeColor;
}

const colorMap: Record<BadgeColor, { background: string; color: string }> = {
  gold: { background: 'var(--brand-soft)', color: 'var(--brand-text)' },
  green: { background: 'var(--ok-bg)', color: 'var(--ok)' },
  red: { background: 'var(--bad-bg)', color: 'var(--bad)' },
  blue: { background: 'var(--info-bg)', color: 'var(--info)' },
  amber: { background: 'var(--warn-bg)', color: 'var(--warn)' },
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
