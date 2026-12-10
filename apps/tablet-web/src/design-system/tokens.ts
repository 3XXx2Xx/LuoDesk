export type ThemeId =
  | "sky-cyan"
  | "frost-white"
  | "obsidian"
  | "aurora"
  | "luo-cyan"
  | "album-adaptive";

export type VisualQuality = "ultra" | "balanced" | "eco";

export interface DynamicPalette {
  bgDeep: string;
  bgMid: string;
  orbPrimary: string;
  orbSecondary: string;
  orbTertiary: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  isLight: boolean;
}

export interface ThemeSpec {
  id: ThemeId;
  name: string;
  subtitle: string;
  isLight: boolean;
  swatch: [string, string, string];
  palette: DynamicPalette;
  glassFillBase: string;
  glassFillElevated: string;
  glassFillFloating: string;
  glassFillModal: string;
  glassBorder: string;
  glassRimTop: string;
  glassChromaticA: string;
  glassChromaticB: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  shadowColor: string;
}

export interface QualitySpec {
  id: VisualQuality;
  label: string;
  description: string;
  enableWebGL: boolean;
  enableSvgRefraction: boolean;
  enableSpecularTracking: boolean;
  targetFps: number;
  blurBasePx: number;
  blurElevatedPx: number;
  blurFloatingPx: number;
  blurModalPx: number;
  saturatePercent: number;
}

export const QUALITY_SPECS: Record<VisualQuality, QualitySpec> = {
  ultra: {
    id: "ultra",
    label: "Ultra · 光学全开",
    description: "WebGL2 流体环境光 + SVG 曲面折射 + 动态镜面追踪",
    enableWebGL: true,
    enableSvgRefraction: true,
    enableSpecularTracking: true,
    targetFps: 60,
    blurBasePx: 18,
    blurElevatedPx: 26,
    blurFloatingPx: 32,
    blurModalPx: 36,
    saturatePercent: 175,
  },
  balanced: {
    id: "balanced",
    label: "Balanced · 均衡高刷",
    description: "流畅环境光 + 多层高光与接触阴影（关闭重度折射滤镜）",
    enableWebGL: true,
    enableSvgRefraction: false,
    enableSpecularTracking: true,
    targetFps: 30,
    blurBasePx: 14,
    blurElevatedPx: 20,
    blurFloatingPx: 24,
    blurModalPx: 28,
    saturatePercent: 150,
  },
  eco: {
    id: "eco",
    label: "Eco · 省电常驻",
    description: "静止渐变基底 + 零重度模糊，适配长时间桌搭与低功耗",
    enableWebGL: false,
    enableSvgRefraction: false,
    enableSpecularTracking: false,
    targetFps: 0,
    blurBasePx: 0,
    blurElevatedPx: 4,
    blurFloatingPx: 8,
    blurModalPx: 12,
    saturatePercent: 115,
  },
};

export const THEME_SPECS: Record<ThemeId, ThemeSpec> = {
  "sky-cyan": {
    id: "sky-cyan",
    name: "Sky Cyan",
    subtitle: "天青玻璃 · 晴空光学通透",
    isLight: false,
    swatch: ["#0c2338", "#38bdf8", "#bae6fd"],
    palette: {
      bgDeep: "#071523",
      bgMid: "#0d263d",
      orbPrimary: "#38bdf8",
      orbSecondary: "#7dd3fc",
      orbTertiary: "#22d3ee",
      accent: "#38bdf8",
      accentSoft: "rgba(56, 189, 248, 0.22)",
      accentText: "#bae6fd",
      isLight: false,
    },
    glassFillBase: "rgba(18, 42, 66, 0.42)",
    glassFillElevated: "rgba(24, 54, 82, 0.50)",
    glassFillFloating: "rgba(14, 34, 54, 0.68)",
    glassFillModal: "rgba(10, 24, 40, 0.86)",
    glassBorder: "rgba(186, 230, 253, 0.24)",
    glassRimTop: "rgba(240, 249, 255, 0.56)",
    glassChromaticA: "rgba(125, 211, 252, 0.42)",
    glassChromaticB: "rgba(255, 255, 255, 0.34)",
    textPrimary: "#f2f9ff",
    textSecondary: "rgba(224, 242, 254, 0.78)",
    textMuted: "rgba(186, 230, 253, 0.54)",
    shadowColor: "rgba(2, 10, 20, 0.52)",
  },
  "frost-white": {
    id: "frost-white",
    name: "Frost White",
    subtitle: "冰霜玻璃 · 极简日光水晶",
    isLight: true,
    swatch: ["#eef5fb", "#c8e3f6", "#0284c7"],
    palette: {
      bgDeep: "#dfeaf4",
      bgMid: "#f4f8fc",
      orbPrimary: "#7dd3fc",
      orbSecondary: "#cbd5e1",
      orbTertiary: "#93c5fd",
      accent: "#0284c7",
      accentSoft: "rgba(2, 132, 199, 0.14)",
      accentText: "#0369a1",
      isLight: true,
    },
    glassFillBase: "rgba(255, 255, 255, 0.56)",
    glassFillElevated: "rgba(255, 255, 255, 0.68)",
    glassFillFloating: "rgba(252, 254, 255, 0.78)",
    glassFillModal: "rgba(248, 252, 255, 0.93)",
    glassBorder: "rgba(14, 46, 74, 0.14)",
    glassRimTop: "rgba(255, 255, 255, 0.96)",
    glassChromaticA: "rgba(56, 189, 248, 0.36)",
    glassChromaticB: "rgba(255, 255, 255, 0.85)",
    textPrimary: "#0b1f33",
    textSecondary: "rgba(15, 38, 62, 0.74)",
    textMuted: "rgba(30, 58, 84, 0.52)",
    shadowColor: "rgba(15, 35, 58, 0.16)",
  },
  obsidian: {
    id: "obsidian",
    name: "Obsidian",
    subtitle: "曜石黑玻璃 · 冷银夜间桌搭",
    isLight: false,
    swatch: ["#080a0f", "#263240", "#cbd5e1"],
    palette: {
      bgDeep: "#05070b",
      bgMid: "#101620",
      orbPrimary: "#475569",
      orbSecondary: "#64748b",
      orbTertiary: "#38bdf8",
      accent: "#cbd5e1",
      accentSoft: "rgba(203, 213, 225, 0.16)",
      accentText: "#f1f5f9",
      isLight: false,
    },
    glassFillBase: "rgba(18, 22, 30, 0.58)",
    glassFillElevated: "rgba(26, 32, 42, 0.66)",
    glassFillFloating: "rgba(15, 19, 26, 0.78)",
    glassFillModal: "rgba(11, 14, 20, 0.92)",
    glassBorder: "rgba(226, 232, 240, 0.16)",
    glassRimTop: "rgba(248, 250, 252, 0.42)",
    glassChromaticA: "rgba(148, 163, 184, 0.34)",
    glassChromaticB: "rgba(248, 250, 252, 0.22)",
    textPrimary: "#f8fafc",
    textSecondary: "rgba(226, 232, 240, 0.76)",
    textMuted: "rgba(148, 163, 184, 0.56)",
    shadowColor: "rgba(0, 0, 0, 0.66)",
  },
  aurora: {
    id: "aurora",
    name: "Aurora",
    subtitle: "极光玻璃 · 青绿冰蓝大气散射",
    isLight: false,
    swatch: ["#071c22", "#2dd4bf", "#7dd3fc"],
    palette: {
      bgDeep: "#041418",
      bgMid: "#0a252d",
      orbPrimary: "#2dd4bf",
      orbSecondary: "#38bdf8",
      orbTertiary: "#6ee7b7",
      accent: "#2dd4bf",
      accentSoft: "rgba(45, 212, 191, 0.20)",
      accentText: "#a7f3d0",
      isLight: false,
    },
    glassFillBase: "rgba(12, 39, 46, 0.44)",
    glassFillElevated: "rgba(16, 49, 58, 0.54)",
    glassFillFloating: "rgba(9, 31, 38, 0.72)",
    glassFillModal: "rgba(7, 23, 28, 0.89)",
    glassBorder: "rgba(153, 246, 228, 0.22)",
    glassRimTop: "rgba(236, 253, 245, 0.50)",
    glassChromaticA: "rgba(45, 212, 191, 0.42)",
    glassChromaticB: "rgba(125, 211, 252, 0.34)",
    textPrimary: "#f0fdfa",
    textSecondary: "rgba(204, 251, 241, 0.78)",
    textMuted: "rgba(153, 246, 228, 0.54)",
    shadowColor: "rgba(1, 14, 18, 0.56)",
  },
  "luo-cyan": {
    id: "luo-cyan",
    name: "Luo Cyan",
    subtitle: "天依青 · #66CCFF 冰透青光谱",
    isLight: false,
    swatch: ["#0b2538", "#66ccff", "#e8f8ff"],
    palette: {
      bgDeep: "#081c2c",
      bgMid: "#10324c",
      orbPrimary: "#66ccff",
      orbSecondary: "#a8e6ff",
      orbTertiary: "#38bdf8",
      accent: "#66ccff",
      accentSoft: "rgba(102, 204, 255, 0.24)",
      accentText: "#d8f3ff",
      isLight: false,
    },
    glassFillBase: "rgba(18, 52, 78, 0.40)",
    glassFillElevated: "rgba(24, 66, 98, 0.48)",
    glassFillFloating: "rgba(14, 42, 66, 0.68)",
    glassFillModal: "rgba(10, 28, 44, 0.88)",
    glassBorder: "rgba(168, 230, 255, 0.28)",
    glassRimTop: "rgba(242, 251, 255, 0.66)",
    glassChromaticA: "rgba(102, 204, 255, 0.52)",
    glassChromaticB: "rgba(255, 255, 255, 0.44)",
    textPrimary: "#f5fcff",
    textSecondary: "rgba(224, 246, 255, 0.82)",
    textMuted: "rgba(176, 228, 255, 0.58)",
    shadowColor: "rgba(3, 14, 26, 0.50)",
  },
  "album-adaptive": {
    id: "album-adaptive",
    name: "Album Adaptive",
    subtitle: "封面自适应 · 实时专辑色谱",
    isLight: false,
    swatch: ["#132436", "#58b4e8", "#9ad8c6"],
    palette: {
      bgDeep: "#0b1724",
      bgMid: "#152b40",
      orbPrimary: "#58b4e8",
      orbSecondary: "#7accc0",
      orbTertiary: "#a5d8ff",
      accent: "#66ccff",
      accentSoft: "rgba(102, 204, 255, 0.22)",
      accentText: "#e0f2fe",
      isLight: false,
    },
    glassFillBase: "rgba(20, 34, 48, 0.44)",
    glassFillElevated: "rgba(26, 44, 62, 0.54)",
    glassFillFloating: "rgba(14, 26, 38, 0.72)",
    glassFillModal: "rgba(10, 19, 28, 0.89)",
    glassBorder: "rgba(226, 240, 252, 0.22)",
    glassRimTop: "rgba(248, 252, 255, 0.52)",
    glassChromaticA: "rgba(125, 211, 252, 0.40)",
    glassChromaticB: "rgba(255, 255, 255, 0.30)",
    textPrimary: "#f4f9fd",
    textSecondary: "rgba(226, 238, 248, 0.78)",
    textMuted: "rgba(186, 210, 230, 0.54)",
    shadowColor: "rgba(2, 9, 16, 0.55)",
  },
};

export const THEME_LIST: ThemeSpec[] = [
  THEME_SPECS["sky-cyan"],
  THEME_SPECS["luo-cyan"],
  THEME_SPECS["frost-white"],
  THEME_SPECS["obsidian"],
  THEME_SPECS["aurora"],
  THEME_SPECS["album-adaptive"],
];

export function resolveActivePalette(
  themeId: ThemeId,
  albumPalette: DynamicPalette | null,
): DynamicPalette {
  if (themeId === "album-adaptive" && albumPalette) {
    return albumPalette;
  }
  return THEME_SPECS[themeId].palette;
}

export function applyThemeToDocument(
  themeId: ThemeId,
  quality: VisualQuality,
  albumPalette: DynamicPalette | null,
): void {
  if (typeof document === "undefined") {
    return;
  }
  const root = document.documentElement;
  const spec = THEME_SPECS[themeId];
  const palette = resolveActivePalette(themeId, albumPalette);
  const q = QUALITY_SPECS[quality];

  root.dataset.theme = themeId;
  root.dataset.quality = quality;
  root.dataset.colorScheme = spec.isLight ? "light" : "dark";

  root.style.setProperty("--lg-bg-deep", palette.bgDeep);
  root.style.setProperty("--lg-bg-mid", palette.bgMid);
  root.style.setProperty("--lg-orb-primary", palette.orbPrimary);
  root.style.setProperty("--lg-orb-secondary", palette.orbSecondary);
  root.style.setProperty("--lg-orb-tertiary", palette.orbTertiary);
  root.style.setProperty("--lg-accent", palette.accent);
  root.style.setProperty("--lg-accent-soft", palette.accentSoft);
  root.style.setProperty("--lg-accent-text", palette.accentText);

  root.style.setProperty("--lg-fill-base", spec.glassFillBase);
  root.style.setProperty("--lg-fill-elevated", spec.glassFillElevated);
  root.style.setProperty("--lg-fill-floating", spec.glassFillFloating);
  root.style.setProperty("--lg-fill-modal", spec.glassFillModal);
  root.style.setProperty("--lg-border", spec.glassBorder);
  root.style.setProperty("--lg-rim-top", spec.glassRimTop);
  root.style.setProperty("--lg-chromatic-a", spec.glassChromaticA);
  root.style.setProperty("--lg-chromatic-b", spec.glassChromaticB);

  root.style.setProperty("--lg-text-primary", spec.textPrimary);
  root.style.setProperty("--lg-text-secondary", spec.textSecondary);
  root.style.setProperty("--lg-text-muted", spec.textMuted);
  root.style.setProperty("--lg-shadow", spec.shadowColor);

  root.style.setProperty("--lg-blur-base", `${q.blurBasePx}px`);
  root.style.setProperty("--lg-blur-elevated", `${q.blurElevatedPx}px`);
  root.style.setProperty("--lg-blur-floating", `${q.blurFloatingPx}px`);
  root.style.setProperty("--lg-blur-modal", `${q.blurModalPx}px`);
  root.style.setProperty("--lg-saturate", `${q.saturatePercent}%`);
}
