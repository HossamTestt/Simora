import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  fullWidth?: boolean;
}

export function Input({
  label,
  error,
  fullWidth = false,
  id,
  className: _className,
  ...props
}: InputProps) {
  const inputId = id ?? (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);

  const containerStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    width: fullWidth ? '100%' : undefined,
  };

  const labelStyle: React.CSSProperties = {
    fontSize: '0.875rem',
    color: '#a0a0a0',
    fontWeight: 500,
  };

  const inputStyle: React.CSSProperties = {
    background: '#2a2a2a',
    border: `1px solid ${error ? '#dc2626' : '#3a3a3a'}`,
    borderRadius: '0.5rem',
    padding: '8px 12px',
    color: '#f5f5f5',
    fontSize: '1rem',
    outline: 'none',
    width: fullWidth ? '100%' : undefined,
    transition: 'border-color 0.15s',
  };

  const errorStyle: React.CSSProperties = {
    fontSize: '0.75rem',
    color: '#dc2626',
  };

  return (
    <div style={containerStyle}>
      {label && (
        <label htmlFor={inputId} style={labelStyle}>
          {label}
        </label>
      )}
      <input id={inputId} style={inputStyle} {...props} />
      {error && <span style={errorStyle}>{error}</span>}
    </div>
  );
}

export default Input;
