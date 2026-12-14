import React from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: React.ReactNode;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary: 'bg-gold text-dark font-semibold hover:bg-gold-hover',
  secondary: 'bg-surface text-light border border-border hover:bg-surface-hover',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  ghost: 'bg-transparent text-light hover:bg-surface',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2 text-base',
  lg: 'px-6 py-3 text-lg',
};

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  children,
  className = '',
  disabled,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center rounded-lg transition-colors duration-150 cursor-pointer select-none';
  const widthClass = fullWidth ? 'w-full' : '';
  const disabledClass = disabled ? 'opacity-50 cursor-not-allowed' : '';

  const style: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '0.5rem',
    transition: 'background-color 0.15s',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    width: fullWidth ? '100%' : undefined,
    fontWeight: variant === 'primary' ? 600 : 400,
    border: variant === 'secondary' ? '1px solid var(--line)' : 'none',
    ...(size === 'sm' && { padding: '6px 12px', fontSize: '0.875rem' }),
    ...(size === 'md' && { padding: '8px 16px', fontSize: '1rem' }),
    ...(size === 'lg' && { padding: '12px 24px', fontSize: '1.125rem' }),
    ...(variant === 'primary' && { background: 'var(--brand)', color: 'var(--on-brand)' }),
    ...(variant === 'secondary' && { background: 'var(--surface-2)', color: 'var(--text)' }),
    ...(variant === 'danger' && { background: '#dc2626', color: '#ffffff' }),
    ...(variant === 'ghost' && { background: 'transparent', color: 'var(--text)' }),
  };

  void base; void variantStyles; void sizeStyles; void widthClass; void disabledClass; void className;

  return (
    <button style={style} disabled={disabled} {...props}>
      {children}
    </button>
  );
}

export default Button;
