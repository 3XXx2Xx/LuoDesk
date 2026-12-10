import React from "react";

export type GlassPillTone = "neutral" | "accent" | "success" | "warning" | "danger" | "demo";

export interface GlassPillProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: GlassPillTone;
  pulse?: boolean;
}

export const GlassPill: React.FC<GlassPillProps> = ({
  tone = "neutral",
  pulse = false,
  className = "",
  children,
  ...rest
}) => (
  <span
    className={["lg-pill", `lg-pill-${tone}`, pulse ? "lg-pill-pulse" : "", className]
      .filter(Boolean)
      .join(" ")}
    {...rest}
  >
    {children}
  </span>
);
