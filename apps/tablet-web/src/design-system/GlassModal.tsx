import React, { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { GlassSurface } from "./GlassSurface";
import { GlassButton } from "./GlassButton";

export interface GlassModalProps {
  open: boolean;
  onClose?: () => void;
  title?: string;
  subtitle?: string;
  highContrast?: boolean;
  dismissible?: boolean;
  maxWidth?: number;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

export const GlassModal: React.FC<GlassModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  highContrast = false,
  dismissible = true,
  maxWidth = 760,
  headerRight,
  children,
}) => {
  useEffect(() => {
    if (!open || !dismissible || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, dismissible, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={`lg-modal-backdrop ${highContrast ? "lg-modal-backdrop-strong" : ""}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => {
            if (dismissible && onClose) onClose();
          }}
        >
          <motion.div
            className="lg-modal-shell"
            style={{ maxWidth }}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: "spring", stiffness: 360, damping: 30, mass: 0.85 }}
            onClick={(e) => e.stopPropagation()}
          >
            <GlassSurface
              elevation="modal"
              highContrast={highContrast}
              refraction={!highContrast}
              rounded="xl"
              className="lg-modal-card"
            >
              {(title || headerRight || (dismissible && onClose)) && (
                <div className="lg-modal-header">
                  <div>
                    {title && <h2 className="lg-modal-title">{title}</h2>}
                    {subtitle && <p className="lg-modal-subtitle">{subtitle}</p>}
                  </div>
                  <div className="lg-modal-header-actions">
                    {headerRight}
                    {dismissible && onClose && (
                      <GlassButton
                        variant="ghost"
                        size="icon"
                        aria-label="关闭弹窗"
                        onClick={onClose}
                      >
                        <X size={18} />
                      </GlassButton>
                    )}
                  </div>
                </div>
              )}
              <div className="lg-modal-body">{children}</div>
            </GlassSurface>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
