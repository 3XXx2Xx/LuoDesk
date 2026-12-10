import React, { useCallback, useRef } from "react";
import { useTheme } from "./ThemeContext";

export type GlassElevation = "base" | "elevated" | "floating" | "modal";
export type GlassTone = "default" | "accent" | "danger" | "warning" | "success" | "clear";

export interface GlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  elevation?: GlassElevation;
  tone?: GlassTone;
  interactive?: boolean;
  refraction?: boolean;
  highContrast?: boolean;
  rounded?: "md" | "lg" | "xl" | "pill";
}

/**
 * Core Liquid Glass Surface Primitive.
 * Implements multi-layer optics:
 * - Adaptive frosted blur & saturation per elevation and visual quality
 * - SVG curved edge refraction rim (`#lg-refract-edge`) in ultra quality
 * - Chromatic dispersion hairline rim + top specular inner highlight
 * - Pointer/touch specular radial sheen tracking
 */
export const GlassSurface = React.forwardRef<HTMLDivElement, GlassSurfaceProps>(
  (
    {
      elevation = "base",
      tone = "default",
      interactive = false,
      refraction = true,
      highContrast = false,
      rounded = "lg",
      className = "",
      onPointerMove,
      onPointerLeave,
      children,
      ...rest
    },
    forwardedRef,
  ) => {
    const { qualitySpec } = useTheme();
    const internalRef = useRef<HTMLDivElement | null>(null);

    const setRefs = useCallback(
      (node: HTMLDivElement | null) => {
        internalRef.current = node;
        if (typeof forwardedRef === "function") {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef],
    );

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (interactive && qualitySpec.enableSpecularTracking && internalRef.current) {
          const rect = internalRef.current.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const x = ((e.clientX - rect.left) / rect.width) * 100;
            const y = ((e.clientY - rect.top) / rect.height) * 100;
            internalRef.current.style.setProperty("--lg-px", `${x.toFixed(1)}%`);
            internalRef.current.style.setProperty("--lg-py", `${y.toFixed(1)}%`);
            internalRef.current.style.setProperty("--lg-specular-opacity", "1");
          }
        }
        onPointerMove?.(e);
      },
      [interactive, qualitySpec.enableSpecularTracking, onPointerMove],
    );

    const handlePointerLeave = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (interactive && internalRef.current) {
          internalRef.current.style.setProperty("--lg-specular-opacity", "0");
        }
        onPointerLeave?.(e);
      },
      [interactive, onPointerLeave],
    );

    const enableSvgEdge = refraction && qualitySpec.enableSvgRefraction && !highContrast;

    const classes = [
      "lg-surface",
      `lg-elev-${elevation}`,
      `lg-tone-${tone}`,
      `lg-radius-${rounded}`,
      interactive ? "lg-interactive" : "",
      highContrast ? "lg-high-contrast" : "",
      enableSvgEdge ? "lg-has-refraction" : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return (
      <div
        ref={setRefs}
        className={classes}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        {...rest}
      >
        {enableSvgEdge && <span className="lg-refraction-rim" aria-hidden="true" />}
        {interactive && qualitySpec.enableSpecularTracking && (
          <span className="lg-specular-sheen" aria-hidden="true" />
        )}
        <div className="lg-surface-content">{children}</div>
      </div>
    );
  },
);

GlassSurface.displayName = "GlassSurface";
