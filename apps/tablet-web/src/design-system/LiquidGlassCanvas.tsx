import React, { useEffect, useRef } from "react";
import { useTheme } from "./ThemeContext";

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0");
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0.1,
    Number.isFinite(g) ? g : 0.25,
    Number.isFinite(b) ? b : 0.4,
  ];
}

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec2 v_uv;
out vec4 outColor;

uniform float u_time;
uniform vec2 u_resolution;
uniform vec3 u_bgDeep;
uniform vec3 u_bgMid;
uniform vec3 u_orbA;
uniform vec3 u_orbB;
uniform vec3 u_orbC;
uniform float u_isLight;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  float t = u_time * 0.16;
  float warp = noise(p * 1.9 + vec2(t * 0.7, -t * 0.5)) * 0.18;
  float warp2 = noise(p * 3.1 + vec2(-t * 0.45, t * 0.65) + warp) * 0.11;
  vec2 q = p + vec2(warp, warp2);

  // Smooth organic atmospheric light pools
  vec2 c1 = vec2(sin(t * 0.9) * 0.42 - 0.25, cos(t * 0.7) * 0.22 + 0.12);
  vec2 c2 = vec2(cos(t * 0.65) * 0.38 + 0.32, sin(t * 0.85) * 0.26 - 0.16);
  vec2 c3 = vec2(sin(t * 0.45 + 1.4) * 0.28, cos(t * 0.55 + 2.1) * 0.28);

  float g1 = exp(-dot(q - c1, q - c1) * 2.5);
  float g2 = exp(-dot(q - c2, q - c2) * 2.9);
  float g3 = exp(-dot(q - c3, q - c3) * 3.4);

  vec3 base = mix(u_bgDeep, u_bgMid, smoothstep(0.0, 1.0, uv.y * 0.75 + uv.x * 0.25));
  float strength = mix(0.56, 0.32, u_isLight);

  vec3 col = base;
  col = mix(col, u_orbA, clamp(g1 * strength, 0.0, 0.75));
  col = mix(col, u_orbB, clamp(g2 * strength * 0.85, 0.0, 0.70));
  col = mix(col, u_orbC, clamp(g3 * strength * 0.65, 0.0, 0.55));

  // Soft caustic refraction ripple
  float caustic = sin((q.x * 5.2 + q.y * 3.8) + t * 2.2) * 0.5 + 0.5;
  float causticMask = smoothstep(0.35, 0.95, g1 + g2 * 0.7) * caustic * mix(0.06, 0.04, u_isLight);
  col += vec3(causticMask);

  // Subtle vignette for depth without darkening frost-white harshly
  float vig = smoothstep(1.35, 0.22, length(p));
  col *= mix(0.84, 1.0, mix(vig, 1.0, u_isLight * 0.65));

  outColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export interface LiquidGlassCanvasProps {
  paused?: boolean;
}

/**
 * Layer 1 of LuoDesk Liquid Glass Engine:
 * WebGL2 fluid ambient light field with Canvas2D fallback & eco static gradient mode.
 */
function buildSoftCoverTile(img: HTMLImageElement): HTMLCanvasElement | null {
  try {
    // Two-stage downscale produces hardware-agnostic ultra-smooth liquid blur without CSS filter GPU bugs
    const tiny = document.createElement("canvas");
    tiny.width = 18;
    tiny.height = 18;
    const tCtx = tiny.getContext("2d");
    if (!tCtx) return null;
    tCtx.imageSmoothingEnabled = true;
    tCtx.imageSmoothingQuality = "high";
    tCtx.drawImage(img, 0, 0, 18, 18);

    const tile = document.createElement("canvas");
    tile.width = 48;
    tile.height = 48;
    const ctx = tile.getContext("2d");
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(tiny, 0, 0, 48, 48);
    return tile;
  } catch {
    return null;
  }
}

const FIXED_WALLPAPER_URL = "/user-wallpaper.jpg";

export const LiquidGlassCanvas: React.FC<LiquidGlassCanvasProps> = ({ paused = false }) => {
  const { palette, qualitySpec, coverUrl, nightDim, wallpaperMode, customWallpaper } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const coverCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const coverTileRef = useRef<HTMLCanvasElement | null>(null);
  const [hasCoverTile, setHasCoverTile] = React.useState(false);
  const [fixedWallpaperOk, setFixedWallpaperOk] = React.useState(true);

  const showCustomWallpaper = wallpaperMode === "custom" && Boolean(customWallpaper);
  const showDefaultWallpaper = !showCustomWallpaper && wallpaperMode !== "dynamic" && fixedWallpaperOk;
  const wallpaperCoversCanvas = showCustomWallpaper || showDefaultWallpaper;
  const showFlowingCover = !wallpaperCoversCanvas && Boolean(coverUrl) && !palette.isLight;

  useEffect(() => {
    if (!showFlowingCover || !coverUrl) {
      coverTileRef.current = null;
      setHasCoverTile(false);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      const tile = buildSoftCoverTile(img);
      if (tile) {
        coverTileRef.current = tile;
        setHasCoverTile(true);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        coverTileRef.current = null;
        setHasCoverTile(false);
      }
    };
    img.src = coverUrl;
    return () => {
      cancelled = true;
    };
  }, [coverUrl, showFlowingCover]);

  // Single-canvas mobile-GPU-safe flowing album-art liquid renderer (zero CSS blur/blend glitches)
  useEffect(() => {
    const canvas = coverCanvasRef.current;
    if (!canvas || !showFlowingCover || !hasCoverTile) {
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = 320;
    canvas.height = 200;

    let rafId = 0;
    let disposed = false;
    let lastFrame = 0;
    const animate = qualitySpec.enableWebGL && !paused;
    const minFrameMs = 33; // Smooth ~30fps liquid drift with minimal tablet battery draw

    const drawFrame = (nowMs: number) => {
      const tile = coverTileRef.current;
      if (!tile) return;
      const w = canvas.width;
      const h = canvas.height;
      const t = nowMs * 0.00028;

      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.fillStyle = palette.bgDeep;
      ctx.fillRect(0, 0, w, h);

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      // Layer 1: Full-bleed gently breathing & rotating base cover
      ctx.save();
      ctx.translate(w * 0.5 + Math.sin(t * 0.7) * 18, h * 0.5 + Math.cos(t * 0.6) * 14);
      ctx.rotate(t * 0.22);
      const s1 = Math.max(w, h) * 1.45;
      ctx.globalAlpha = 0.82;
      ctx.drawImage(tile, -s1 * 0.5, -s1 * 0.5, s1, s1);
      ctx.restore();

      // Layer 2: Counter-rotating luminous lobe (internal canvas blend, zero DOM mix-blend-mode)
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.translate(w * (0.28 + Math.sin(t * 0.9) * 0.18), h * (0.34 + Math.cos(t * 0.75) * 0.16));
      ctx.rotate(-t * 0.31);
      const s2 = Math.max(w, h) * 1.05;
      ctx.globalAlpha = 0.34;
      ctx.drawImage(tile, -s2 * 0.5, -s2 * 0.5, s2, s2);
      ctx.restore();

      // Layer 3: Drifting warm/cool counterbalance lobe
      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.translate(w * (0.72 + Math.cos(t * 0.65) * 0.16), h * (0.68 + Math.sin(t * 0.85) * 0.14));
      ctx.rotate(t * 0.26 + 1.2);
      const s3 = Math.max(w, h) * 1.08;
      ctx.globalAlpha = 0.42;
      ctx.drawImage(tile, -s3 * 0.5, -s3 * 0.5, s3, s3);
      ctx.restore();

      // Layer 4: Subtle dark radial readability veil for crisp Liquid Glass cards & white text
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      const veil = ctx.createRadialGradient(w * 0.48, h * 0.38, w * 0.08, w * 0.5, h * 0.5, w * 0.72);
      veil.addColorStop(0, "rgba(6, 12, 22, 0.26)");
      veil.addColorStop(1, "rgba(5, 10, 18, 0.58)");
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, w, h);
    };

    drawFrame(performance.now());
    if (!animate) {
      return;
    }

    const loop = (nowMs: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(loop);
      if (nowMs - lastFrame < minFrameMs) return;
      lastFrame = nowMs;
      drawFrame(nowMs);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
    };
  }, [showFlowingCover, hasCoverTile, qualitySpec.enableWebGL, paused, palette.bgDeep]);
  const targetColorsRef = useRef({
    bgDeep: hexToRgbNorm(palette.bgDeep),
    bgMid: hexToRgbNorm(palette.bgMid),
    orbA: hexToRgbNorm(palette.orbPrimary),
    orbB: hexToRgbNorm(palette.orbSecondary),
    orbC: hexToRgbNorm(palette.orbTertiary),
    isLight: palette.isLight ? 1 : 0,
  });

  useEffect(() => {
    targetColorsRef.current = {
      bgDeep: hexToRgbNorm(palette.bgDeep),
      bgMid: hexToRgbNorm(palette.bgMid),
      orbA: hexToRgbNorm(palette.orbPrimary),
      orbB: hexToRgbNorm(palette.orbSecondary),
      orbC: hexToRgbNorm(palette.orbTertiary),
      isLight: palette.isLight ? 1 : 0,
    };
  }, [palette]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !qualitySpec.enableWebGL || paused || wallpaperCoversCanvas) {
      return;
    }

    let rafId = 0;
    let disposed = false;
    const minFrameMs = qualitySpec.targetFps > 0 ? 1000 / qualitySpec.targetFps : 33;

    const current = {
      bgDeep: [...targetColorsRef.current.bgDeep] as [number, number, number],
      bgMid: [...targetColorsRef.current.bgMid] as [number, number, number],
      orbA: [...targetColorsRef.current.orbA] as [number, number, number],
      orbB: [...targetColorsRef.current.orbB] as [number, number, number],
      orbC: [...targetColorsRef.current.orbC] as [number, number, number],
      isLight: targetColorsRef.current.isLight,
    };

    const lerpColor = (cur: [number, number, number], tgt: [number, number, number]) => {
      cur[0] += (tgt[0] - cur[0]) * 0.045;
      cur[1] += (tgt[1] - cur[1]) * 0.045;
      cur[2] += (tgt[2] - cur[2]) * 0.045;
    };

    const resize = () => {
      const scale = qualitySpec.id === "ultra" ? 0.55 : 0.35;
      const w = Math.max(320, Math.floor(window.innerWidth * scale));
      const h = Math.max(200, Math.floor(window.innerHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();
    window.addEventListener("resize", resize);

    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      });
    } catch {
      gl = null;
    }

    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      const prog = vs && fs ? gl.createProgram() : null;

      if (vs && fs && prog) {
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);

        if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
            gl.STATIC_DRAW,
          );
          const posLoc = gl.getAttribLocation(prog, "a_pos");
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

          const uTime = gl.getUniformLocation(prog, "u_time");
          const uRes = gl.getUniformLocation(prog, "u_resolution");
          const uBgDeep = gl.getUniformLocation(prog, "u_bgDeep");
          const uBgMid = gl.getUniformLocation(prog, "u_bgMid");
          const uOrbA = gl.getUniformLocation(prog, "u_orbA");
          const uOrbB = gl.getUniformLocation(prog, "u_orbB");
          const uOrbC = gl.getUniformLocation(prog, "u_orbC");
          const uIsLight = gl.getUniformLocation(prog, "u_isLight");

          let lastDraw = 0;
          const start = performance.now();

          const render = (now: number) => {
            if (disposed || !gl) return;
            rafId = requestAnimationFrame(render);
            if (now - lastDraw < minFrameMs) return;
            lastDraw = now;

            const tgt = targetColorsRef.current;
            lerpColor(current.bgDeep, tgt.bgDeep);
            lerpColor(current.bgMid, tgt.bgMid);
            lerpColor(current.orbA, tgt.orbA);
            lerpColor(current.orbB, tgt.orbB);
            lerpColor(current.orbC, tgt.orbC);
            current.isLight += (tgt.isLight - current.isLight) * 0.06;

            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.useProgram(prog);
            gl.uniform1f(uTime, (now - start) / 1000);
            gl.uniform2f(uRes, canvas.width, canvas.height);
            gl.uniform3fv(uBgDeep, current.bgDeep);
            gl.uniform3fv(uBgMid, current.bgMid);
            gl.uniform3fv(uOrbA, current.orbA);
            gl.uniform3fv(uOrbB, current.orbB);
            gl.uniform3fv(uOrbC, current.orbC);
            gl.uniform1f(uIsLight, current.isLight);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
          };

          rafId = requestAnimationFrame(render);

          return () => {
            disposed = true;
            cancelAnimationFrame(rafId);
            window.removeEventListener("resize", resize);
            gl?.deleteBuffer(buf);
            gl?.deleteProgram(prog);
            gl?.deleteShader(vs);
            gl?.deleteShader(fs);
          };
        }
      }
    }

    // Canvas2D graceful fallback when WebGL2 is unavailable
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) {
      return () => {
        window.removeEventListener("resize", resize);
      };
    }

    let last2d = 0;
    const render2d = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(render2d);
      if (now - last2d < minFrameMs) return;
      last2d = now;

      const t = now * 0.00022;
      const w = canvas.width;
      const h = canvas.height;
      const grad = ctx2d.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, palette.bgDeep);
      grad.addColorStop(1, palette.bgMid);
      ctx2d.fillStyle = grad;
      ctx2d.fillRect(0, 0, w, h);

      const drawOrb = (x: number, y: number, r: number, color: string, alpha: number) => {
        const g = ctx2d.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx2d.save();
        ctx2d.globalAlpha = alpha;
        ctx2d.fillStyle = g;
        ctx2d.fillRect(x - r, y - r, r * 2, r * 2);
        ctx2d.restore();
      };

      drawOrb(w * (0.28 + Math.sin(t) * 0.14), h * (0.34 + Math.cos(t * 0.8) * 0.12), w * 0.48, palette.orbPrimary, 0.36);
      drawOrb(w * (0.74 + Math.cos(t * 0.7) * 0.12), h * (0.68 + Math.sin(t * 0.9) * 0.12), w * 0.44, palette.orbSecondary, 0.30);
      drawOrb(w * (0.52 + Math.sin(t * 0.5) * 0.16), h * (0.48 + Math.cos(t * 0.6) * 0.14), w * 0.36, palette.orbTertiary, 0.22);
    };

    rafId = requestAnimationFrame(render2d);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [qualitySpec, paused, palette, wallpaperCoversCanvas]);

  const useCoverCanvas = showFlowingCover && hasCoverTile;

  return (
    <div className="lg-ambient-stage" aria-hidden="true">
      {showCustomWallpaper && customWallpaper ? (
        <>
          {customWallpaper.kind === "video" ? (
            <video
              key={customWallpaper.objectUrl}
              src={customWallpaper.objectUrl}
              autoPlay
              loop
              muted
              playsInline
              className="lg-fixed-wallpaper"
            />
          ) : (
            <img
              src={customWallpaper.objectUrl}
              alt=""
              className="lg-fixed-wallpaper"
            />
          )}
          <div className="lg-fixed-wallpaper-veil" />
        </>
      ) : showDefaultWallpaper ? (
        <>
          <img
            src={FIXED_WALLPAPER_URL}
            alt=""
            className="lg-fixed-wallpaper"
            onError={() => setFixedWallpaperOk(false)}
          />
          <div className="lg-fixed-wallpaper-veil" />
        </>
      ) : useCoverCanvas ? (
        <canvas ref={coverCanvasRef} className="lg-ambient-canvas" />
      ) : qualitySpec.enableWebGL && !paused ? (
        <canvas ref={canvasRef} className="lg-ambient-canvas" />
      ) : (
        <div
          className="lg-ambient-static"
          style={{
            background: `radial-gradient(62% 58% at 24% 26%, ${palette.orbPrimary}44, transparent 70%), radial-gradient(56% 52% at 78% 74%, ${palette.orbSecondary}3c, transparent 72%), linear-gradient(145deg, ${palette.bgDeep}, ${palette.bgMid})`,
          }}
        />
      )}
      {nightDim && <div className="lg-night-veil" />}
    </div>
  );
};
