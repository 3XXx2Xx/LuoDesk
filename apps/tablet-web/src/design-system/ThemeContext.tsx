import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  applyThemeToDocument,
  QUALITY_SPECS,
  resolveActivePalette,
  THEME_SPECS,
  type DynamicPalette,
  type QualitySpec,
  type ThemeId,
  type ThemeSpec,
  type VisualQuality,
} from "./tokens";
import { extractAlbumPalette } from "./albumColor";

const STORAGE_THEME_KEY = "luodesk.themeId";
const STORAGE_QUALITY_KEY = "luodesk.quality";

interface ThemeContextValue {
  themeId: ThemeId;
  setThemeId: (id: ThemeId) => void;
  quality: VisualQuality;
  setQuality: (q: VisualQuality) => void;
  themeSpec: ThemeSpec;
  qualitySpec: QualitySpec;
  palette: DynamicPalette;
  albumPalette: DynamicPalette | null;
  coverUrl?: string;
  syncAlbumCover: (coverUrl?: string) => void;
  nightDim: boolean;
  setNightDim: (dim: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function loadStoredTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY) as ThemeId | null;
    if (saved && saved in THEME_SPECS) return saved;
  } catch {
    // ignore storage errors
  }
  return "album-adaptive";
}

function loadStoredQuality(): VisualQuality {
  try {
    const saved = localStorage.getItem(STORAGE_QUALITY_KEY) as VisualQuality | null;
    if (saved && saved in QUALITY_SPECS) return saved;
  } catch {
    // ignore storage errors
  }
  return "ultra";
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themeId, setThemeIdState] = useState<ThemeId>(loadStoredTheme);
  const [quality, setQualityState] = useState<VisualQuality>(loadStoredQuality);
  const [albumPalette, setAlbumPalette] = useState<DynamicPalette | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | undefined>(undefined);
  const [nightDim, setNightDim] = useState(false);

  const setThemeId = (id: ThemeId) => {
    setThemeIdState(id);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, id);
    } catch {
      // ignore
    }
  };

  const setQuality = (q: VisualQuality) => {
    setQualityState(q);
    try {
      localStorage.setItem(STORAGE_QUALITY_KEY, q);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (!coverUrl) {
      setAlbumPalette(null);
      return;
    }
    void extractAlbumPalette(coverUrl).then((extracted) => {
      if (!cancelled && extracted) {
        setAlbumPalette(extracted);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [coverUrl]);

  useEffect(() => {
    applyThemeToDocument(themeId, quality, albumPalette);
  }, [themeId, quality, albumPalette]);

  const value = useMemo<ThemeContextValue>(() => {
    const themeSpec = THEME_SPECS[themeId];
    const qualitySpec = QUALITY_SPECS[quality];
    const palette = resolveActivePalette(themeId, albumPalette);
    return {
      themeId,
      setThemeId,
      quality,
      setQuality,
      themeSpec,
      qualitySpec,
      palette,
      albumPalette,
      coverUrl,
      syncAlbumCover: setCoverUrl,
      nightDim,
      setNightDim,
    };
  }, [themeId, quality, albumPalette, coverUrl, nightDim]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}
