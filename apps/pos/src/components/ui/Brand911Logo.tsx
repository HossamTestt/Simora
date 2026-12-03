interface Brand911LogoProps {
  variant?: 'horizontal' | 'compact' | 'icon';
  theme?: 'dark' | 'light' | 'mono';
  showDescriptor?: boolean;
}

export function Brand911Logo({
  variant = 'compact',
  theme = 'dark',
  showDescriptor = false,
}: Brand911LogoProps) {
  const isMono = theme === 'mono';
  const isDark = theme === 'dark';
  const gold = isMono ? (isDark ? '#FFFFFF' : '#0A0A0A') : '#D4AF37';
  const accent = isMono ? (isDark ? '#FFFFFF' : '#0A0A0A') : '#1677FF';
  const textPrimary = isDark ? '#FFFFFF' : '#0A0A0A';
  const textMuted = isDark ? '#A3A3A8' : '#6B7280';

  const iconSvg = (
    <svg width={24} height={24} viewBox="0 0 36 36" fill="none" aria-label="911 Systems">
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="6"
        fill={isDark ? '#151515' : '#0A0A0A'}
        stroke={gold}
        strokeWidth="1.5"
      />
      <path d="M9 22L14.5 11H18.5L13.5 22H9ZM17.5 22L21.5 11H25.5L21.5 22H17.5Z" fill={gold} />
      <circle cx="27" cy="12" r="2.2" fill={accent} />
    </svg>
  );

  if (variant === 'icon') return iconSvg;

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', direction: 'ltr' }}>
      {iconSvg}
      <div style={{ lineHeight: 1.15 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '4px' }}>
          <span style={{ color: textPrimary, fontWeight: 800, fontSize: '0.85rem', letterSpacing: '0.06em' }}>
            911
          </span>
          <span style={{ color: gold, fontWeight: 700, fontSize: '0.72rem', letterSpacing: '0.14em' }}>
            SYSTEMS
          </span>
        </div>
        {variant === 'horizontal' && showDescriptor && (
          <div style={{ color: textMuted, fontSize: '0.6rem', letterSpacing: '0.05em' }}>
            Smart Systems. Bigger Possibilities.
          </div>
        )}
      </div>
    </div>
  );
}
