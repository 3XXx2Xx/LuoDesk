import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { GlassFilters, LiquidGlassCanvas, ThemeProvider } from "./design-system";
import { AppProvider, useApp } from "./state/AppContext";
import { TopStatusBar } from "./components/TopStatusBar";
import { FloatingNavDock } from "./components/FloatingNavDock";
import { OverlayQueue } from "./components/OverlayQueue";
import { ConnectionPairingModal } from "./components/ConnectionPairingModal";
import { SettingsDrawer } from "./components/SettingsDrawer";
import { DashboardView } from "./views/DashboardView";
import { WorkbenchView } from "./views/WorkbenchView";
import { MusicView } from "./views/MusicView";
import { AmbientView } from "./views/AmbientView";

const LuoDeskShell: React.FC = () => {
  const { activeView } = useApp();

  return (
    <div className="luodesk-root">
      <GlassFilters />
      <LiquidGlassCanvas />

      <div className="luodesk-chrome">
        <TopStatusBar />

        <main className="luodesk-viewport">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              className="luodesk-view-frame"
              initial={{ opacity: 0, y: 10, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.994 }}
              transition={{ type: "spring", stiffness: 320, damping: 30, mass: 0.85 }}
            >
              {activeView === "dashboard" && <DashboardView />}
              {activeView === "workbench" && <WorkbenchView />}
              {activeView === "music" && <MusicView />}
              {activeView === "ambient" && <AmbientView />}
            </motion.div>
          </AnimatePresence>
        </main>

        <FloatingNavDock />
      </div>

      <ConnectionPairingModal />
      <SettingsDrawer />
      <OverlayQueue />
    </div>
  );
};

export const App: React.FC = () => (
  <ThemeProvider>
    <AppProvider>
      <LuoDeskShell />
    </AppProvider>
  </ThemeProvider>
);

export default App;
