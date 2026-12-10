import React from "react";

/**
 * Global SVG Optical Refraction & Edge Chromatic Dispersion Filters.
 * Applied selectively to Liquid Glass specular refraction rims in `ultra` quality.
 */
export const GlassFilters: React.FC = () => (
  <svg
    aria-hidden="true"
    focusable="false"
    style={{
      position: "fixed",
      width: 0,
      height: 0,
      pointerEvents: "none",
      overflow: "hidden",
    }}
  >
    <defs>
      {/* Subtle curved-edge liquid glass refraction */}
      <filter id="lg-refract-edge" x="-8%" y="-8%" width="116%" height="116%" colorInterpolationFilters="sRGB">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.012 0.018"
          numOctaves={2}
          seed={7}
          result="noise"
        />
        <feGaussianBlur in="noise" stdDeviation="2.2" result="smoothNoise" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="smoothNoise"
          scale="8"
          xChannelSelector="R"
          yChannelSelector="G"
          result="displaced"
        />
        <feSpecularLighting
          in="smoothNoise"
          surfaceScale="1.4"
          specularConstant="0.45"
          specularExponent="28"
          lightingColor="#e8f7ff"
          result="specLight"
        >
          <fePointLight x="180" y="-120" z="220" />
        </feSpecularLighting>
        <feComposite in="specLight" in2="SourceAlpha" operator="in" result="clippedSpec" />
        <feBlend in="displaced" in2="clippedSpec" mode="screen" />
      </filter>

      {/* Stronger optical displacement for floating pills & capsules */}
      <filter id="lg-refract-capsule" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.016 0.024"
          numOctaves={2}
          seed={19}
          result="capsuleNoise"
        />
        <feGaussianBlur in="capsuleNoise" stdDeviation="1.6" result="softNoise" />
        <feDisplacementMap
          in="SourceGraphic"
          in2="softNoise"
          scale="11"
          xChannelSelector="R"
          yChannelSelector="B"
        />
      </filter>
    </defs>
  </svg>
);
