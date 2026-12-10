import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { LayoutDashboard, TerminalSquare, Music2, Sparkles } from "lucide-react";
import { GlassSurface } from "../design-system";
import { useApp, type AppView } from "../state/AppContext";

interface NavItem {
  id: AppView;
  label: string;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "仪表盘", icon: <LayoutDashboard size={18} /> },
  { id: "workbench", label: "工作台", icon: <TerminalSquare size={18} /> },
  { id: "music", label: "音乐舞台", icon: <Music2 size={18} /> },
  { id: "ambient", label: "氛围模式", icon: <Sparkles size={18} /> },
];

export const FloatingNavDock: React.FC = () => {
  const { activeView, setActiveView, snapshot, autoHideDock } = useApp();
  const [revealed, setRevealed] = useState(true);

  const pendingApprovals = snapshot.pendingApprovals.filter((a) => a.status === "pending").length;
  const shouldAutoHide = autoHideDock || activeView === "ambient";

  useEffect(() => {
    if (!shouldAutoHide) {
      setRevealed(true);
      return;
    }

    let timer = setTimeout(() => setRevealed(false), 3800);
    const wake = () => {
      setRevealed(true);
      clearTimeout(timer);
      timer = setTimeout(() => setRevealed(false), 3800);
    };

    window.addEventListener("pointerdown", wake, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", wake);
    };
  }, [shouldAutoHide, activeView]);

  return (
    <>
      {shouldAutoHide && !revealed && (
        <button
          type="button"
          className="dock-reveal-handle"
          onClick={() => setRevealed(true)}
          aria-label="呼出底部导航栏"
        >
          <span className="dock-reveal-pill" />
        </button>
      )}

      <div className="floating-dock-center">
        <motion.nav
          className="floating-dock-anchor"
          aria-label="主视图导航"
          initial={false}
          animate={{
            y: revealed ? 0 : 96,
            opacity: revealed ? 1 : 0,
          }}
          transition={{ type: "spring", stiffness: 360, damping: 30 }}
        >
          <GlassSurface elevation="floating" rounded="pill" interactive className="floating-dock">
            <div className="floating-dock-items">
              {NAV_ITEMS.map((item) => {
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`dock-item ${active ? "is-active" : ""}`}
                    onClick={() => setActiveView(item.id)}
                    aria-current={active ? "page" : undefined}
                  >
                    {active && (
                      <motion.span
                        layoutId="lg-dock-indicator"
                        className="dock-active-lens"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      />
                    )}
                    <span className="dock-item-icon">{item.icon}</span>
                    <span className="dock-item-label">{item.label}</span>
                    {item.id === "workbench" && pendingApprovals > 0 && (
                      <span className="dock-badge" aria-label={`${pendingApprovals} 条待审批`}>
                        {pendingApprovals}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </GlassSurface>
        </motion.nav>
      </div>
    </>
  );
};
