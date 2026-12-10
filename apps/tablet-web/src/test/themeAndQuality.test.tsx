import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  buildPaletteFromPixels,
  GlassSurface,
  THEME_LIST,
  ThemeProvider,
  useTheme,
} from "../design-system";

const ThemeHarness = () => {
  const { themeId, setThemeId, quality, setQuality, palette } = useTheme();
  return (
    <div>
      <span data-testid="theme-id">{themeId}</span>
      <span data-testid="quality-id">{quality}</span>
      <span data-testid="accent-color">{palette.accent}</span>
      <button type="button" onClick={() => setThemeId("luo-cyan")}>
        switch-luo
      </button>
      <button type="button" onClick={() => setThemeId("frost-white")}>
        switch-frost
      </button>
      <button type="button" onClick={() => setQuality("balanced")}>
        switch-balanced
      </button>
      <button type="button" onClick={() => setQuality("eco")}>
        switch-eco
      </button>
      <GlassSurface data-testid="glass-box" elevation="elevated">
        Surface Content
      </GlassSurface>
    </div>
  );
};

describe("Liquid Glass theme presets & 3-tier quality degradation", () => {
  it("supports all 6 preset themes including #66ccff luo-cyan and degrades refraction in balanced/eco", () => {
    expect(THEME_LIST).toHaveLength(6);

    const { container } = render(
      <ThemeProvider>
        <ThemeHarness />
      </ThemeProvider>,
    );

    // Default ultra enables SVG edge refraction rim
    expect(document.documentElement.dataset.quality).toBe("ultra");
    expect(container.querySelector(".lg-refraction-rim")).not.toBeNull();

    // Switch to luo-cyan (#66ccff original cyan palette)
    fireEvent.click(screen.getByText("switch-luo"));
    expect(screen.getByTestId("theme-id").textContent).toBe("luo-cyan");
    expect(screen.getByTestId("accent-color").textContent).toBe("#66ccff");
    expect(document.documentElement.dataset.theme).toBe("luo-cyan");

    // Switch to frost-white sets light color scheme
    fireEvent.click(screen.getByText("switch-frost"));
    expect(document.documentElement.dataset.colorScheme).toBe("light");

    // Switch to balanced disables heavy SVG displacement rim
    fireEvent.click(screen.getByText("switch-balanced"));
    expect(document.documentElement.dataset.quality).toBe("balanced");
    expect(container.querySelector(".lg-refraction-rim")).toBeNull();

    // Switch to eco sets base blur to 0px
    fireEvent.click(screen.getByText("switch-eco"));
    expect(document.documentElement.dataset.quality).toBe("eco");
    expect(document.documentElement.style.getPropertyValue("--lg-blur-base")).toBe("0px");
  });

  it("extracts dominant cyan-teal palette from RGBA pixel buffer for album-adaptive theme", () => {
    // 4x4 buffer of saturated cyan pixels (R=48, G=196, B=240)
    const pixels = new Uint8ClampedArray(16 * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = 48;
      pixels[i + 1] = 196;
      pixels[i + 2] = 240;
      pixels[i + 3] = 255;
    }
    const palette = buildPaletteFromPixels(pixels);
    expect(palette.orbPrimary).toBe("#30c4f0");
    expect(palette.bgDeep.startsWith("#")).toBe(true);
    expect(palette.accentSoft).toContain("rgba(");
  });
});
