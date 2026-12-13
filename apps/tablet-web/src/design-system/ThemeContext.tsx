import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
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
import {
  clearLocalWallpaper,
  loadLocalWallpaper,
  saveLocalWallpaper,
  type CustomWallpaperRecord,
} from "../services/wallpaperStore";

const STORAGE_THEME_KEY = "luodesk.themeId";
const STORAGE_QUALITY_KEY = "luodesk.quality";
const STORAGE_WALLPAPER_MODE_KEY = "luodesk.wallpaperMode";

export type WallpaperMode = "custom" | "default" | "dynamic";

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
  wallpaperMode: WallpaperMode;
  setWallpaperMode: (mode: WallpaperMode) => void;
  customWallpaper: CustomWallpaperRecord | null;
  importGlobalWallpaper: (file: File) => Promise<void>;
  clearGlobalWallpaper: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function loadStoredTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY) as ThemeId | null;
    if (saved && saved in THEME_SPECS) return saved;
  } catch {
    // ignore storage errors
  }
  return "luo-cyan";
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

function loadStoredWallpaperMode(): WallpaperMode {
  try {
    const saved = localStorage.getItem(STORAGE_WALLPAPER_MODE_KEY) as WallpaperMode | null;
    if (saved === "custom" || saved === "default" || saved === "dynamic") {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return "default";
}

function hasExplicitWallpaperMode(): boolean {
  try {
    return localStorage.getItem(STORAGE_WALLPAPER_MODE_KEY) !== null;
  } catch {
    return false;
  }
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [themeId, setThemeIdState] = useState<ThemeId>(loadStoredTheme);
  const [quality, setQualityState] = useState<VisualQuality>(loadStoredQuality);
  const [albumPalette, setAlbumPalette] = useState<DynamicPalette | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | undefined>(undefined);
  const [nightDim, setNightDim] = useState(false);
  const [wallpaperMode, setWallpaperModeState] = useState<WallpaperMode>(loadStoredWallpaperMode);
  const [customWallpaper, setCustomWallpaper] = useState<CustomWallpaperRecord | null>(null);
  const customWallpaperUrlRef = useRef<string | null>(null);

  const setWallpaperMode = useCallback((mode: WallpaperMode) => {
    setWallpaperModeState(mode);
    try {
      localStorage.setItem(STORAGE_WALLPAPER_MODE_KEY, mode);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadLocalWallpaper().then((loaded) => {
      if (cancelled) {
        if (loaded?.objectUrl) URL.revokeObjectURL(loaded.objectUrl);
        return;
      }
      if (loaded) {
        if (customWallpaperUrlRef.current && customWallpaperUrlRef.current !== loaded.objectUrl) {
          URL.revokeObjectURL(customWallpaperUrlRef.current);
        }
        customWallpaperUrlRef.current = loaded.objectUrl;
        setCustomWallpaper(loaded);
        if (!hasExplicitWallpaperMode()) {
          setWallpaperMode("custom");
        }
      }
    });
    return () => {
      cancelled = true;
      if (customWallpaperUrlRef.current) {
        URL.revokeObjectURL(customWallpaperUrlRef.current);
        customWallpaperUrlRef.current = null;
      }
    };
  }, [setWallpaperMode]);

  const importGlobalWallpaper = useCallback(
    async (file: File) => {
      const saved = await saveLocalWallpaper(file);
      if (customWallpaperUrlRef.current && customWallpaperUrlRef.current !== saved.objectUrl) {
        URL.revokeObjectURL(customWallpaperUrlRef.current);
      }
      customWallpaperUrlRef.current = saved.objectUrl;
      setCustomWallpaper(saved);
      setWallpaperMode("custom");
    },
    [setWallpaperMode],
  );

  const clearGlobalWallpaper = useCallback(async () => {
    if (customWallpaperUrlRef.current) {
      URL.revokeObjectURL(customWallpaperUrlRef.current);
      customWallpaperUrlRef.current = null;
    }
    await clearLocalWallpaper();
    setCustomWallpaper(null);
    setWallpaperMode("default");
  }, [setWallpaperMode]);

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
      wallpaperMode,
      setWallpaperMode,
      customWallpaper,
      importGlobalWallpaper,
      clearGlobalWallpaper,
    };
  }, [
    themeId,
    quality,
    albumPalette,
    coverUrl,
    nightDim,
    wallpaperMode,
    setWallpaperMode,
    customWallpaper,
    importGlobalWallpaper,
    clearGlobalWallpaper,
  ]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}
