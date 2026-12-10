import React from "react";

export interface GlassSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  id?: string;
}

export const GlassSwitch: React.FC<GlassSwitchProps> = ({
  checked,
  onChange,
  label,
  description,
  disabled = false,
  id,
}) => (
  <label className={`lg-switch-row ${disabled ? "is-disabled" : ""}`} htmlFor={id}>
    {(label || description) && (
      <span className="lg-switch-meta">
        {label && <span className="lg-switch-label">{label}</span>}
        {description && <span className="lg-switch-desc">{description}</span>}
      </span>
    )}
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={`lg-switch-track ${checked ? "is-checked" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="lg-switch-thumb" />
    </button>
  </label>
);
