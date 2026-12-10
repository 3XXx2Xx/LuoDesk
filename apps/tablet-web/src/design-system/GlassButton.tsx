import React from "react";

export type GlassButtonVariant = "default" | "primary" | "ghost" | "danger" | "success" | "warning";
export type GlassButtonSize = "sm" | "md" | "lg" | "icon";

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassButtonVariant;
  size?: GlassButtonSize;
  active?: boolean;
}

export const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(
  (
    {
      variant = "default",
      size = "md",
      active = false,
      className = "",
      type = "button",
      children,
      ...rest
    },
    ref,
  ) => {
    const classes = [
      "lg-btn",
      `lg-btn-${variant}`,
      `lg-btn-${size}`,
      active ? "lg-btn-active" : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <button ref={ref} type={type} className={classes} {...rest}>
        {children}
      </button>
    );
  },
);

GlassButton.displayName = "GlassButton";
