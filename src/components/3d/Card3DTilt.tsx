import React from "react";

interface Card3DTiltProps {
  children: React.ReactNode;
  className?: string;
  glowColor?: "cyan" | "violet" | "amber" | "emerald" | "none";
  maxTilt?: number;
  disabled?: boolean;
  onClick?: () => void;
}

/**
 * Clean interactive surface card following design-taste-frontend rules:
 * no 3D tilt, no glare, no violet glow — quiet 2px lift on hover when clickable.
 */
export const Card3DTilt: React.FC<Card3DTiltProps> = ({
  children,
  className = "",
  disabled = false,
  onClick
}) => {
  const interactive = Boolean(onClick) && !disabled;

  if (interactive) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`relative rounded-xl text-left w-full card-interactive cursor-pointer ${className}`}
      >
        {children}
      </button>
    );
  }

  return (
    <div className={`relative rounded-xl ${className}`}>
      {children}
    </div>
  );
};
