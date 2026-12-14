"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Box, ChartNoAxesColumn, Pause, Play, Spline } from "lucide-react";
import { useTranslation } from "react-i18next";
import { COMPETITION_PRODUCT_NAME } from "@/lib/competition-mode";
import {
  renderMathScene,
  type CanvasTheme,
  type SceneId,
  type ScenePointer,
} from "./showcase-drawing";
import styles from "./auth.module.css";

const SCENE_ORDER: readonly SceneId[] = ["surface", "calculus", "distribution"];
const CYCLE_INTERVAL_MS = 11000;
const MOTIF_EULER_BASE = "e";
const MOTIF_EULER_EXP = "iθ";
const INITIAL_FORMULA = "z = x²/a² − y²/b²";
const INITIAL_READOUT = "P(0.64, −0.42, 0.11)";

export function AuthBrand({ subtitle }: { subtitle?: string }) {
  return (
    <div className={styles.brand}>
      <div className={styles.brandMark}>
        <Image src="/shujian-mark.svg" alt="" width={36} height={36} priority />
      </div>
      <div className={styles.brandText}>
        <span className={styles.brandName}>{COMPETITION_PRODUCT_NAME}</span>
        {subtitle && <span className={styles.brandSub}>{subtitle}</span>}
      </div>
    </div>
  );
}

/**
 * Full-bleed mathematical blackboard backdrop & architectural motifs.
 * Pure decoration (pointer-events: none), shared across the entire viewport
 * so the login card floats over one cohesive mathematical space.
 */
export function AuthBackdrop() {
  return (
    <div className={styles.backdrop} aria-hidden="true">
      <div className={styles.atmosphere} />
      <div className={styles.gridOverlay} />

      {/* Architectural giant outlined calculus watermark */}
      <div className={styles.watermark}>∫ ∂ ∇</div>

      {/* Top drafting radian ruler */}
      <svg
        className={styles.rulerTop}
        viewBox="0 0 1200 28"
        preserveAspectRatio="none"
        focusable="false"
      >
        <line x1="0" y1="27.5" x2="1200" y2="27.5" className={styles.rulerLine} />
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => {
          const x = i * 100;
          const major = i % 2 === 0;
          return (
            <g key={i}>
              <line
                x1={x}
                y1={major ? 14 : 20}
                x2={x}
                y2={27.5}
                className={major ? styles.rulerTickMajor : styles.rulerTick}
              />
            </g>
          );
        })}
        <text x="12" y="12" className={styles.rulerLabel}>0</text>
        <text x="206" y="12" className={styles.rulerLabel}>π/2</text>
        <text x="406" y="12" className={styles.rulerLabel}>π</text>
        <text x="606" y="12" className={styles.rulerLabel}>3π/2</text>
        <text x="806" y="12" className={styles.rulerLabel}>2π</text>
      </svg>

      {/* Subtle corner geometric diagram motif (unit circle & orthogonal basis) */}
      <svg
        className={styles.cornerMotif}
        viewBox="0 0 220 220"
        focusable="false"
      >
        <circle cx="110" cy="110" r="82" className={styles.motifThin} />
        <ellipse cx="110" cy="110" rx="82" ry="28" className={styles.motifDashed} />
        <line x1="18" y1="110" x2="202" y2="110" className={styles.motifThin} />
        <line x1="110" y1="18" x2="110" y2="202" className={styles.motifThin} />
        <line x1="110" y1="110" x2="168" y2="52" className={styles.motifAccent} />
        <path d="M 110 110 L 168 110 L 168 52" className={styles.motifDashed} />
        <rect x="160" y="102" width="8" height="8" className={styles.motifThin} />
        <circle cx="168" cy="52" r="2.8" className={styles.motifDot} />
        <text x="174" y="50" className={styles.motifLabel}>
          {MOTIF_EULER_BASE}
          <tspan dy="-4.5" fontSize="8.5">{MOTIF_EULER_EXP}</tspan>
        </text>
        <text x="126" y="104" className={styles.motifLabel}>θ</text>
      </svg>
    </div>
  );
}

export default function AuthShowcase() {
  const { t } = useTranslation();
  const [scene, setScene] = useState<SceneId>("surface");
  const [copyVisible, setCopyVisible] = useState(true);
  const [displayedScene, setDisplayedScene] = useState<SceneId>("surface");
  const [autoplay, setAutoplay] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [canvasTheme, setCanvasTheme] = useState<CanvasTheme>("light");

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const formulaRef = useRef<HTMLSpanElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);

  const pointerRef = useRef<ScenePointer>({
    yawOffset: 0,
    pitchOffset: 0,
    scrubX: null,
    dragging: false,
  });
  const targetOffsetRef = useRef({ yaw: 0, pitch: 0 });
  const dragStartRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const inputFocusedRef = useRef(false);
  const showcaseHoveredRef = useRef(false);
  const redrawStaticFrameRef = useRef<(() => void) | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const scenes: Record<
    SceneId,
    {
      pill: string;
      tag: string;
      line1: string;
      line2: string;
      lede: string;
      hint: string;
      icon: typeof Box;
    }
  > = {
    surface: {
      pill: t("Interactive courseware"),
      tag: t("Interactive courseware · Spatial analytic geometry"),
      line1: t("Equations shape the surface"),
      line2: t("Turn once and see it clearly"),
      lede: t(
        "Rotate quadric surfaces, tangent planes, and normals live so abstract definitions become immediate spatial intuition.",
      ),
      hint: t("Drag to orbit 3D surface"),
      icon: Box,
    },
    calculus: {
      pill: t("Classroom practice"),
      tag: t("Classroom practice · Calculus reasoning"),
      line1: t("Every derivation step"),
      line2: t("Echoes in live geometry"),
      lede: t(
        "Track in-class answers step by step—see tangents, curvature circles, and Taylor approximations respond to every idea.",
      ),
      hint: t("Move pointer to trace x₀"),
      icon: Spline,
    },
    distribution: {
      pill: t("Learning review"),
      tag: t("Learning review · Class diagnostics"),
      line1: t("Where the whole class lands"),
      line2: t("Pinpoints what to teach next"),
      lede: t(
        "Aggregate class mastery distributions and recurring sticking points so every lecture review targets what matters most.",
      ),
      hint: t("Drag to inspect mastery field"),
      icon: ChartNoAxesColumn,
    },
  };

  // Sync canvas palette with html.dark / html.theme-glass automatically
  useEffect(() => {
    const root = document.documentElement;
    const syncTheme = () => {
      const isDark = root.classList.contains("dark") || root.classList.contains("theme-glass");
      setCanvasTheme(isDark ? "dark" : "light");
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  // Detect system prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const sync = () => {
      setReducedMotion(mq.matches);
      if (mq.matches) setAutoplay(false);
    };
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  // Cross-fade editorial copy smoothly when switching scenes
  const switchScene = useCallback(
    (nextScene: SceneId, manual: boolean) => {
      if (manual) setAutoplay(false);
      setScene(nextScene);
      pointerRef.current.scrubX = null;

      if (reducedMotion) {
        setDisplayedScene(nextScene);
        setCopyVisible(true);
        return;
      }

      setCopyVisible(false);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setDisplayedScene(nextScene);
        setCopyVisible(true);
      }, 160);
    },
    [reducedMotion],
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Pause auto-cycle while typing in login/register inputs
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) {
        inputFocusedRef.current = true;
      }
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        inputFocusedRef.current = Boolean(
          active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName),
        );
      }, 0);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  const handleDockKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const current = SCENE_ORDER.indexOf(scene);
    const offset = event.key === "ArrowLeft" ? -1 : 1;
    const next = SCENE_ORDER[(current + offset + SCENE_ORDER.length) % SCENE_ORDER.length];
    switchScene(next, true);
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-scene-button="${next}"]`)?.focus();
  };

  // Auto-cycle scenes cleanly
  useEffect(() => {
    if (!autoplay || reducedMotion) return;
    const timer = window.setInterval(() => {
      if (inputFocusedRef.current || showcaseHoveredRef.current || document.hidden) return;
      const idx = SCENE_ORDER.indexOf(scene);
      switchScene(SCENE_ORDER[(idx + 1) % SCENE_ORDER.length], false);
    }, CYCLE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoplay, reducedMotion, scene, switchScene]);

  // High-DPI real-time interactive math canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 0;
    let rafId = 0;
    let lastReadoutTs = 0;
    const startTs = performance.now();

    const drawFrame = (now: number) => {
      if (width > 0 && height > 0) {
        // Smooth damping toward pointer target offset
        const ptr = pointerRef.current;
        const smoothing = reducedMotion ? 1 : 0.12;
        ptr.yawOffset += (targetOffsetRef.current.yaw - ptr.yawOffset) * smoothing;
        ptr.pitchOffset += (targetOffsetRef.current.pitch - ptr.pitchOffset) * smoothing;

        const elapsed = (now - startTs) / 1000;
        const telemetry = renderMathScene(
          ctx,
          width,
          height,
          scene,
          elapsed,
          ptr,
          reducedMotion,
          canvasTheme,
        );

        if (reducedMotion || now - lastReadoutTs > 90) {
          lastReadoutTs = now;
          if (formulaRef.current && formulaRef.current.textContent !== telemetry.formula) {
            formulaRef.current.textContent = telemetry.formula;
          }
          if (readoutRef.current) {
            readoutRef.current.textContent = telemetry.readout;
          }
        }
      }
    };

    const resize = () => {
      const rect = stage.getBoundingClientRect();
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (rect.width < 10 || rect.height < 10) return;
      if (rect.width === width && rect.height === height && nextDpr === dpr) return;
      width = rect.width;
      height = rect.height;
      dpr = nextDpr;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFrame(performance.now());
    };

    const animate = (now: number) => {
      drawFrame(now);
      rafId = window.requestAnimationFrame(animate);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stage);
    redrawStaticFrameRef.current = reducedMotion ? () => drawFrame(performance.now()) : null;

    const onVisibility = () => {
      if (document.hidden && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!document.hidden && !reducedMotion && !rafId) {
        rafId = window.requestAnimationFrame(animate);
      }
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      redrawStaticFrameRef.current = null;
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [scene, reducedMotion, canvasTheme]);

  // Pointer orbit / calculus scrub handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scene === "calculus") return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointerRef.current.dragging = true;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      yaw: targetOffsetRef.current.yaw,
      pitch: targetOffsetRef.current.pitch,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (scene === "calculus") {
      pointerRef.current.scrubX = (e.clientX - rect.left) / rect.width;
      redrawStaticFrameRef.current?.();
      return;
    }

    if (dragStartRef.current && pointerRef.current.dragging) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      targetOffsetRef.current.yaw = Math.max(-1.4, Math.min(1.4, dragStartRef.current.yaw + dx * 0.008));
      targetOffsetRef.current.pitch = Math.max(-0.32, Math.min(0.45, dragStartRef.current.pitch + dy * 0.006));
    } else {
      // Gentle hover parallax when not actively dragging
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      targetOffsetRef.current.yaw = nx * 0.34;
      targetOffsetRef.current.pitch = ny * 0.16;
    }
    redrawStaticFrameRef.current?.();
  };

  const handlePointerUp = () => {
    pointerRef.current.dragging = false;
    dragStartRef.current = null;
  };

  const handlePointerLeave = () => {
    pointerRef.current.dragging = false;
    dragStartRef.current = null;
    pointerRef.current.scrubX = null;
    redrawStaticFrameRef.current?.();
  };

  const activeCopy = scenes[displayedScene];
  const activeHint = scenes[scene].hint;

  return (
    <aside
      className={styles.showcase}
      data-scene={scene}
      onMouseEnter={() => {
        showcaseHoveredRef.current = true;
      }}
      onMouseLeave={() => {
        showcaseHoveredRef.current = false;
      }}
    >
      <header className={styles.showcaseHeader}>
        <AuthBrand subtitle={t("University mathematics classroom")} />
      </header>

      {/* Interactive Mathematical Figure Stage */}
      <div
        ref={stageRef}
        className={styles.mathStage}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
      >
        <canvas ref={canvasRef} className={styles.mathCanvas} aria-hidden="true" />
        <div className={styles.telemetryBar} aria-hidden="true">
          <span ref={formulaRef} className={styles.formulaText}>
            {INITIAL_FORMULA}
          </span>
          <span className={styles.telemetrySep} />
          <span ref={readoutRef} className={styles.readoutText}>
            {INITIAL_READOUT}
          </span>
        </div>
        <span className={styles.stageHint} aria-hidden="true">
          {activeHint}
        </span>
      </div>

      {/* Editorial Discipline Copy + Scene Switcher Dock */}
      <div className={styles.showcaseFooter}>
        <div
          className={`${styles.copyBlock} ${copyVisible ? "" : styles.copyOut}`}
          aria-live={autoplay ? "off" : "polite"}
        >
          <p className={styles.sceneTag}>{activeCopy.tag}</p>
          <h1 className={styles.heroTitle}>
            <span className={styles.heroLine1}>{activeCopy.line1}</span>
            <span className={styles.heroLine2}>{activeCopy.line2}</span>
          </h1>
          <p className={styles.heroLede}>{activeCopy.lede}</p>
        </div>

        <div className={styles.dockRow}>
          <div
            className={styles.sceneDock}
            role="group"
            aria-label={t("Choose a classroom preview")}
            onKeyDown={handleDockKeyDown}
          >
            {SCENE_ORDER.map((id) => {
              const { icon: Icon, pill } = scenes[id];
              const active = scene === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={styles.dockPill}
                  data-scene-button={id}
                  aria-pressed={active}
                  onClick={() => switchScene(id, true)}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{pill}</span>
                  {active && autoplay && !reducedMotion && (
                    <span
                      key={`${id}-${autoplay}`}
                      className={styles.dockProgress}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
            {!reducedMotion && (
              <button
                type="button"
                className={styles.dockPlayBtn}
                aria-label={autoplay ? t("Pause preview cycle") : t("Resume preview cycle")}
                title={autoplay ? t("Pause preview cycle") : t("Resume preview cycle")}
                onClick={() => setAutoplay((prev) => !prev)}
              >
                {autoplay ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}
