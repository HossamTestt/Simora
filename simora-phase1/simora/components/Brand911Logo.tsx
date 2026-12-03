import React from "react";

interface Brand911LogoProps {
  variant?: "horizontal" | "compact" | "icon";
  theme?: "dark" | "light" | "mono";
  showDescriptor?: boolean;
  className?: string;
}

export default function Brand911Logo({
  variant = "horizontal",
  theme = "light",
  showDescriptor = false,
  className = "",
}: Brand911LogoProps) {
  const isMono = theme === "mono";
  const isDark = theme === "dark";
  const gold = isMono ? (isDark ? "#FFFFFF" : "#0A0A0A") : "#D4AF37";
  const accent = isMono ? (isDark ? "#FFFFFF" : "#0A0A0A") : "#1677FF";
  const textPrimary = isDark ? "#FFFFFF" : "#0A0A0A";
  const textMuted = isDark ? "#A3A3A8" : "#6B7280";

  const iconSvg = (
    <svg
      width={variant === "icon" ? 28 : 26}
      height={variant === "icon" ? 28 : 26}
      viewBox="0 0 36 36"
      fill="none"
      aria-label="911 Systems Mark"
    >
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="6"
        fill={isDark ? "#151515" : "#0A0A0A"}
        stroke={gold}
        strokeWidth="1.5"
      />
      <path
        d="M9 22L14.5 11H18.5L13.5 22H9ZM17.5 22L21.5 11H25.5L21.5 22H17.5Z"
        fill={gold}
      />
      <circle cx="27" cy="12" r="2.2" fill={accent} />
    </svg>
  );

  if (variant === "icon") {
    return <span className={`inline-flex items-center ${className}`}>{iconSvg}</span>;
  }

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`} dir="ltr">
      {iconSvg}
      <div className="leading-tight">
        <div className="flex items-baseline gap-1.5">
          <span
            style={{ color: textPrimary }}
            className="font-bold tracking-wider text-sm"
          >
            911
          </span>
          <span
            style={{ color: gold }}
            className="font-semibold tracking-[0.16em] text-xs uppercase"
          >
            SYSTEMS
          </span>
        </div>
        {variant === "horizontal" && showDescriptor && (
          <div
            style={{ color: textMuted }}
            className="text-[9px] tracking-[0.1em] uppercase"
          >
            Software Development & Business Solutions
          </div>
        )}
      </div>
    </div>
  );
}
