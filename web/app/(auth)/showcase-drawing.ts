export type SceneId = "surface" | "calculus" | "distribution";
export type CanvasTheme = "light" | "dark";

export interface ScenePointer {
  /** Normalized drag/hover yaw offset in radians (-1.4 .. 1.4) */
  yawOffset: number;
  /** Normalized drag/hover pitch offset in radians (-0.35 .. 0.48) */
  pitchOffset: number;
  /** Normalized cursor x in canvas [0 .. 1] for 2D calculus scrubbing */
  scrubX: number | null;
  /** Whether the user is actively dragging the canvas */
  dragging: boolean;
}

export interface MathTelemetry {
  formula: string;
  readout: string;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface ProjPoint {
  x: number;
  y: number;
  depth: number;
}

interface Palette {
  dark: boolean;
  glowPrimary: string;
  glowSecondary: string;
  glowFade: string;
  gridAxis: string;
  gridMinor: string;
  contourPrimary: string;
  contourSecondary: string;
  axisLine: string;
  axisLabel: string;
  tickLabel: string;
  principalMain: string;
  principalSub: string;
  dropLine: string;
  rightAngle: string;
  tangentFill: string;
  tangentStroke: string;
  tangentLabel: string;
  normalStroke: string;
  pointCore: string;
  pointGlow: string;
  pointLabel: string;
  footCore: string;
  footGlow: string;
  footLabel: string;
  curveGlow: string;
  curveMain: string;
  riemannFill: string;
  riemannStroke: string;
  taylorStroke: string;
  osculatingFill: string;
  osculatingStroke: string;
  sliceStroke: string;
  sliceBase: string;
  peak1Line: string;
  peak1Core: string;
  peak1Glow: string;
  peak1Label: string;
  peak2Line: string;
  peak2Core: string;
  peak2Glow: string;
  peak2Label: string;
}

const LIGHT_PALETTE: Palette = {
  dark: false,
  glowPrimary: "rgba(18, 107, 98, 0.085)",
  glowSecondary: "rgba(196, 140, 48, 0.055)",
  glowFade: "rgba(247, 250, 248, 0)",
  gridAxis: "rgba(24, 58, 52, 0.24)",
  gridMinor: "rgba(18, 107, 98, 0.10)",
  contourPrimary: "rgba(18, 107, 98, 0.28)",
  contourSecondary: "rgba(184, 122, 34, 0.28)",
  axisLine: "rgba(38, 72, 65, 0.50)",
  axisLabel: "rgba(24, 48, 43, 0.82)",
  tickLabel: "rgba(66, 94, 87, 0.72)",
  principalMain: "rgba(14, 104, 94, 0.88)",
  principalSub: "rgba(18, 112, 101, 0.62)",
  dropLine: "rgba(176, 114, 24, 0.68)",
  rightAngle: "rgba(176, 114, 24, 0.62)",
  tangentFill: "rgba(202, 142, 42, 0.16)",
  tangentStroke: "rgba(178, 116, 22, 0.90)",
  tangentLabel: "#965F0E",
  normalStroke: "#B87414",
  pointCore: "#9E5E0A",
  pointGlow: "rgba(202, 142, 42, 0.42)",
  pointLabel: "#142925",
  footCore: "#B87414",
  footGlow: "rgba(202, 142, 42, 0.30)",
  footLabel: "#8C5910",
  curveGlow: "rgba(18, 107, 98, 0.14)",
  curveMain: "#106E63",
  riemannFill: "rgba(18, 107, 98, 0.095)",
  riemannStroke: "rgba(18, 107, 98, 0.24)",
  taylorStroke: "rgba(184, 118, 22, 0.82)",
  osculatingFill: "rgba(202, 142, 42, 0.08)",
  osculatingStroke: "rgba(182, 116, 20, 0.65)",
  sliceStroke: "#B87414",
  sliceBase: "rgba(178, 116, 22, 0.45)",
  peak1Line: "rgba(14, 104, 94, 0.72)",
  peak1Core: "#0E6A5F",
  peak1Glow: "rgba(18, 107, 98, 0.32)",
  peak1Label: "#0D5A51",
  peak2Line: "rgba(184, 116, 20, 0.82)",
  peak2Core: "#B87414",
  peak2Glow: "rgba(202, 142, 42, 0.40)",
  peak2Label: "#9A5E0D",
};

const DARK_PALETTE: Palette = {
  dark: true,
  glowPrimary: "rgba(72, 214, 196, 0.13)",
  glowSecondary: "rgba(240, 198, 116, 0.04)",
  glowFade: "rgba(7, 19, 22, 0)",
  gridAxis: "rgba(155, 195, 188, 0.24)",
  gridMinor: "rgba(120, 178, 170, 0.10)",
  contourPrimary: "rgba(82, 214, 196, 0.24)",
  contourSecondary: "rgba(240, 198, 116, 0.26)",
  axisLine: "rgba(182, 214, 208, 0.50)",
  axisLabel: "rgba(202, 232, 226, 0.78)",
  tickLabel: "rgba(164, 198, 192, 0.58)",
  principalMain: "rgba(116, 238, 222, 0.80)",
  principalSub: "rgba(116, 238, 222, 0.55)",
  dropLine: "rgba(240, 198, 116, 0.62)",
  rightAngle: "rgba(240, 198, 116, 0.55)",
  tangentFill: "rgba(240, 198, 116, 0.17)",
  tangentStroke: "rgba(240, 198, 116, 0.84)",
  tangentLabel: "rgba(246, 214, 146, 0.94)",
  normalStroke: "#F6D386",
  pointCore: "#FFF5DC",
  pointGlow: "rgba(246, 211, 134, 0.70)",
  pointLabel: "#FFF5DC",
  footCore: "#F0C674",
  footGlow: "rgba(240, 198, 116, 0.35)",
  footLabel: "rgba(240, 198, 116, 0.86)",
  curveGlow: "rgba(82, 214, 196, 0.22)",
  curveMain: "#67E3D4",
  riemannFill: "rgba(82, 214, 196, 0.11)",
  riemannStroke: "rgba(82, 214, 196, 0.22)",
  taylorStroke: "rgba(240, 198, 116, 0.78)",
  osculatingFill: "rgba(240, 198, 116, 0.06)",
  osculatingStroke: "rgba(240, 198, 116, 0.56)",
  sliceStroke: "rgba(255, 232, 178, 0.92)",
  sliceBase: "rgba(246, 211, 134, 0.45)",
  peak1Line: "rgba(103, 227, 212, 0.72)",
  peak1Core: "#8CF2E6",
  peak1Glow: "rgba(82, 214, 196, 0.65)",
  peak1Label: "#A4F4EA",
  peak2Line: "rgba(246, 211, 134, 0.85)",
  peak2Core: "#FFF4D6",
  peak2Glow: "rgba(240, 198, 116, 0.75)",
  peak2Label: "#F6D386",
};

const MATH_FONT_ITALIC =
  'italic 600 13px var(--font-serif), "STIX Two Math", Georgia, "Times New Roman", serif';
const MONO_FONT = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function fmtSigned(n: number, digits = 2): string {
  const fixed = Math.abs(n) < 0.005 ? (0).toFixed(digits) : Math.abs(n).toFixed(digits);
  return n < -0.005 ? `−${fixed}` : fixed;
}

function makeProjector(
  cx: number,
  cy: number,
  scale: number,
  yaw: number,
  pitch: number,
) {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const camDist = 7.4;

  return (p: Vec3): ProjPoint => {
    const rx = p.x * cosY - p.y * sinY;
    const ry = p.x * sinY + p.y * cosY;
    const rz = p.z;

    const ty = ry * cosP - rz * sinP;
    const tz = ry * sinP + rz * cosP;

    const persp = camDist / (camDist - ty * 0.42);
    return {
      x: cx + rx * scale * persp,
      y: cy - tz * scale * persp,
      depth: ty,
    };
  };
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth = 1.5,
  headSize = 7,
) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - headSize * Math.cos(angle - 0.38),
    y2 - headSize * Math.sin(angle - 0.38),
  );
  ctx.lineTo(
    x2 - headSize * Math.cos(angle + 0.38),
    y2 - headSize * Math.sin(angle + 0.38),
  );
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawGlowDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  coreColor: string,
  glowColor: string,
) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, radius * 3.6);
  g.addColorStop(0, glowColor);
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.beginPath();
  ctx.arc(x, y, radius * 3.6, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = coreColor;
  ctx.fill();
}

function drawVectorLabel(
  ctx: CanvasRenderingContext2D,
  letter: string,
  x: number,
  y: number,
  color: string,
) {
  ctx.save();
  ctx.font = MATH_FONT_ITALIC;
  ctx.fillStyle = color;
  ctx.fillText(letter, x, y);
  const w = Math.max(8, ctx.measureText(letter).width);
  const arrowY = y - 11.5;
  ctx.beginPath();
  ctx.moveTo(x - 0.5, arrowY);
  ctx.lineTo(x + w + 1.5, arrowY);
  ctx.moveTo(x + w - 1.5, arrowY - 2.3);
  ctx.lineTo(x + w + 1.8, arrowY);
  ctx.lineTo(x + w - 1.5, arrowY + 2.3);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.15;
  ctx.stroke();
  ctx.restore();
}

/* ============================================================================
   Scene 1: Spatial Analytic Geometry — Hyperbolic Paraboloid + Tangent Plane
   ============================================================================ */
function renderSurfaceScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  pointer: ScenePointer,
  reducedMotion: boolean,
  pal: Palette,
): MathTelemetry {
  const phase = reducedMotion ? 1.15 : t * 0.42;
  const yaw = -0.68 + (reducedMotion ? 0 : Math.sin(t * 0.16) * 0.24) + pointer.yawOffset;
  const pitch = clamp(0.46 + pointer.pitchOffset, 0.14, 1.05);

  const compact = h < 230;
  const scale = Math.min(w * (compact ? 0.195 : 0.214), h * (compact ? 0.305 : 0.34));
  const cx = w * 0.52;
  const cy = h * (compact ? 0.55 : 0.53);
  const project = makeProjector(cx, cy, scale, yaw, pitch);

  const k = 0.44;
  const f = (x: number, y: number) => k * (x * x - y * y);
  const extent = 1.6;
  const steps = 16;
  const baseZ = -1.22;

  const bgGlow = ctx.createRadialGradient(cx, cy - scale * 0.1, scale * 0.1, cx, cy, scale * 2.35);
  bgGlow.addColorStop(0, pal.glowPrimary);
  bgGlow.addColorStop(0.55, pal.glowSecondary);
  bgGlow.addColorStop(1, pal.glowFade);
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, w, h);

  // 1. xOy reference base grid
  ctx.lineWidth = 0.85;
  for (let i = -4; i <= 4; i++) {
    const v = (i / 4) * extent;
    const isAxis = i === 0;
    const p1 = project({ x: -extent, y: v, z: baseZ });
    const p2 = project({ x: extent, y: v, z: baseZ });
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.strokeStyle = isAxis ? pal.gridAxis : pal.gridMinor;
    ctx.stroke();

    const q1 = project({ x: v, y: -extent, z: baseZ });
    const q2 = project({ x: v, y: extent, z: baseZ });
    ctx.beginPath();
    ctx.moveTo(q1.x, q1.y);
    ctx.lineTo(q2.x, q2.y);
    ctx.strokeStyle = isAxis ? pal.gridAxis : pal.gridMinor;
    ctx.stroke();
  }

  // Projected hyperbola level contours on base plane
  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.lineWidth = 0.95;
  for (const c of [0.55, 1.15]) {
    for (const sign of [-1, 1]) {
      for (const branch of [1, -1]) {
        ctx.beginPath();
        let started = false;
        for (let s = -1.25; s <= 1.25; s += 0.08) {
          const major = branch * Math.sqrt(c + s * s);
          const x = sign > 0 ? major : s;
          const y = sign > 0 ? s : major;
          if (Math.abs(x) <= extent && Math.abs(y) <= extent) {
            const p = project({ x, y, z: baseZ });
            if (!started) {
              ctx.moveTo(p.x, p.y);
              started = true;
            } else {
              ctx.lineTo(p.x, p.y);
            }
          }
        }
        ctx.strokeStyle = sign > 0 ? pal.contourPrimary : pal.contourSecondary;
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // 2. Depth-sorted surface facets
  const grid: ProjPoint[][] = [];
  const rawZ: number[][] = [];
  for (let i = 0; i <= steps; i++) {
    grid[i] = [];
    rawZ[i] = [];
    const x = -extent + (2 * extent * i) / steps;
    for (let j = 0; j <= steps; j++) {
      const y = -extent + (2 * extent * j) / steps;
      const z = f(x, y);
      grid[i][j] = project({ x, y, z });
      rawZ[i][j] = z;
    }
  }

  interface Facet {
    pts: [ProjPoint, ProjPoint, ProjPoint, ProjPoint];
    depth: number;
    avgZ: number;
    edgeI: boolean;
    edgeJ: boolean;
  }
  const facets: Facet[] = [];
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const p00 = grid[i][j];
      const p10 = grid[i + 1][j];
      const p11 = grid[i + 1][j + 1];
      const p01 = grid[i][j + 1];
      const depth = (p00.depth + p10.depth + p11.depth + p01.depth) * 0.25;
      const avgZ = (rawZ[i][j] + rawZ[i + 1][j] + rawZ[i + 1][j + 1] + rawZ[i][j + 1]) * 0.25;
      facets.push({
        pts: [p00, p10, p11, p01],
        depth,
        avgZ,
        edgeI: i % 2 === 0,
        edgeJ: j % 2 === 0,
      });
    }
  }
  facets.sort((a, b) => a.depth - b.depth);

  for (const facet of facets) {
    const [a, b, c, d] = facet.pts;
    const heightNorm = clamp((facet.avgZ + 1.1) / 2.2, 0, 1);
    const depthAlpha = clamp(0.46 + (facet.depth + 2.2) / 5.5, 0.3, 1);

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();

    if (pal.dark) {
      const r = Math.round(24 + heightNorm * 52);
      const g = Math.round(118 + heightNorm * 82);
      const bl = Math.round(126 + heightNorm * 68);
      ctx.fillStyle = `rgba(${r}, ${g}, ${bl}, ${(0.075 * depthAlpha).toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(98, 224, 206, ${((facet.edgeI || facet.edgeJ ? 0.34 : 0.14) * depthAlpha).toFixed(3)})`;
    } else {
      // Copperplate studio daylight shading: crisp mineral celadon fill + deep jade wireframe
      const r = Math.round(22 + heightNorm * 42);
      const g = Math.round(114 + heightNorm * 40);
      const bl = Math.round(104 + heightNorm * 32);
      ctx.fillStyle = `rgba(${r}, ${g}, ${bl}, ${(0.065 * depthAlpha).toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(18, 107, 98, ${((facet.edgeI || facet.edgeJ ? 0.34 : 0.15) * depthAlpha).toFixed(3)})`;
    }
    ctx.lineWidth = facet.edgeI || facet.edgeJ ? 0.95 : 0.55;
    ctx.stroke();
  }

  // Highlighted principal parabolas
  const mid = steps / 2;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const p = grid[i][mid];
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = pal.principalMain;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  ctx.beginPath();
  for (let j = 0; j <= steps; j++) {
    const p = grid[mid][j];
    if (j === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = pal.principalSub;
  ctx.lineWidth = 1.35;
  ctx.stroke();

  // 3. 3D Coordinate Axes
  const origin = project({ x: 0, y: 0, z: baseZ });
  const xEnd = project({ x: extent * 1.24, y: 0, z: baseZ });
  const yEnd = project({ x: 0, y: extent * 1.24, z: baseZ });
  const zEnd = project({ x: 0, y: 0, z: 1.52 });

  drawArrow(ctx, origin.x, origin.y, xEnd.x, xEnd.y, pal.axisLine, 1.15, 6);
  drawArrow(ctx, origin.x, origin.y, yEnd.x, yEnd.y, pal.axisLine, 1.15, 6);
  drawArrow(ctx, origin.x, origin.y, zEnd.x, zEnd.y, pal.axisLine, 1.2, 6);

  ctx.font = MATH_FONT_ITALIC;
  ctx.fillStyle = pal.axisLabel;
  ctx.fillText("x", xEnd.x + 6, xEnd.y + 4);
  ctx.fillText("y", yEnd.x + 6, yEnd.y + 4);
  ctx.fillText("z", zEnd.x + 6, zEnd.y + 2);

  // 4. Live point P + Tangent Plane Π + Unit Normal n
  const x0 = 0.92 * Math.cos(phase);
  const y0 = 0.78 * Math.sin(phase * 0.85);
  const z0 = f(x0, y0);
  const dzdx = 2 * k * x0;
  const dzdy = -2 * k * y0;

  const patchR = 0.48;
  const planeCorners: Vec3[] = [
    { x: x0 - patchR, y: y0 - patchR, z: z0 - patchR * dzdx - patchR * dzdy },
    { x: x0 + patchR, y: y0 - patchR, z: z0 + patchR * dzdx - patchR * dzdy },
    { x: x0 + patchR, y: y0 + patchR, z: z0 + patchR * dzdx + patchR * dzdy },
    { x: x0 - patchR, y: y0 + patchR, z: z0 - patchR * dzdx + patchR * dzdy },
  ];
  const projCorners = planeCorners.map(project);

  const pProj = project({ x: x0, y: y0, z: z0 });
  const hProj = project({ x: x0, y: y0, z: baseZ });

  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(pProj.x, pProj.y);
  ctx.lineTo(hProj.x, hProj.y);
  ctx.strokeStyle = pal.dropLine;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();

  const raA = project({ x: x0, y: y0, z: baseZ + 0.16 });
  const raB = project({ x: x0 - 0.16 * Math.sign(x0 || 1), y: y0, z: baseZ + 0.16 });
  const raC = project({ x: x0 - 0.16 * Math.sign(x0 || 1), y: y0, z: baseZ });
  ctx.beginPath();
  ctx.moveTo(raA.x, raA.y);
  ctx.lineTo(raB.x, raB.y);
  ctx.lineTo(raC.x, raC.y);
  ctx.strokeStyle = pal.rightAngle;
  ctx.lineWidth = 1.05;
  ctx.stroke();

  drawGlowDot(ctx, hProj.x, hProj.y, 2.8, pal.footCore, pal.footGlow);
  ctx.font = MATH_FONT_ITALIC;
  ctx.fillStyle = pal.footLabel;
  ctx.fillText("H", hProj.x + 7, hProj.y + 4);

  // Tangent plane Π
  ctx.beginPath();
  ctx.moveTo(projCorners[0].x, projCorners[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(projCorners[i].x, projCorners[i].y);
  ctx.closePath();
  ctx.fillStyle = pal.tangentFill;
  ctx.fill();
  ctx.strokeStyle = pal.tangentStroke;
  ctx.lineWidth = 1.3;
  ctx.stroke();

  const rightCorner = projCorners.reduce((best, cur) => (cur.x > best.x ? cur : best), projCorners[0]);
  ctx.font = MATH_FONT_ITALIC;
  ctx.fillStyle = pal.tangentLabel;
  ctx.fillText("Π", rightCorner.x + 6, rightCorner.y + 4);

  // Unit normal vector n
  const normLen = Math.hypot(-dzdx, -dzdy, 1);
  const nx = -dzdx / normLen;
  const ny = -dzdy / normLen;
  const nz = 1 / normLen;
  const nTip = project({
    x: x0 + nx * 0.88,
    y: y0 + ny * 0.88,
    z: z0 + nz * 0.88,
  });
  drawArrow(ctx, pProj.x, pProj.y, nTip.x, nTip.y, pal.normalStroke, 2.0, 8);

  drawGlowDot(ctx, pProj.x, pProj.y, 4.2, pal.pointCore, pal.pointGlow);
  ctx.font = MATH_FONT_ITALIC;
  ctx.fillStyle = pal.pointLabel;
  ctx.fillText("P", pProj.x - 16, pProj.y + 14);
  drawVectorLabel(ctx, "n", nTip.x + 8, nTip.y + 4, pal.normalStroke);

  return {
    formula: "z = x²/a² − y²/b²",
    readout: `P(${fmtSigned(x0)}, ${fmtSigned(y0)}, ${fmtSigned(z0)})  ·  n = (${fmtSigned(nx)}, ${fmtSigned(ny)}, ${fmtSigned(nz)})`,
  };
}

/* ============================================================================
   Scene 2: Calculus — Curve, Osculating Circle (曲率圆), Taylor T₃(x) & Integral
   ============================================================================ */
function renderCalculusScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  pointer: ScenePointer,
  reducedMotion: boolean,
  pal: Palette,
): MathTelemetry {
  const f = (x: number) => 1.02 * Math.sin(x) + 0.36 * Math.cos(2 * x);
  const df = (x: number) => 1.02 * Math.cos(x) - 0.72 * Math.sin(2 * x);
  const d2f = (x: number) => -1.02 * Math.sin(x) - 1.44 * Math.cos(2 * x);
  const d3f = (x: number) => -1.02 * Math.cos(x) + 2.88 * Math.sin(2 * x);

  const xMin = -3.6;
  const xMax = 3.6;
  const padX = w * 0.08;
  const unit = Math.min((w - padX * 2) / (xMax - xMin), h * 0.25);
  const ox = w * 0.5;
  const oy = h * 0.54;

  const toPx = (x: number, y: number): [number, number] => [ox + x * unit, oy - y * unit];

  const glow = ctx.createRadialGradient(ox, oy, unit * 0.2, ox, oy, unit * 4.2);
  glow.addColorStop(0, pal.glowPrimary);
  glow.addColorStop(1, pal.glowFade);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.lineWidth = 0.8;
  for (let gx = -3; gx <= 3; gx++) {
    const [px] = toPx(gx * (Math.PI / 2), 0);
    ctx.beginPath();
    ctx.moveTo(px, oy - unit * 2.15);
    ctx.lineTo(px, oy + unit * 2.15);
    ctx.strokeStyle = gx === 0 ? pal.gridAxis : pal.gridMinor;
    ctx.stroke();
  }
  for (let gy = -2; gy <= 2; gy++) {
    const [, py] = toPx(0, gy);
    ctx.beginPath();
    ctx.moveTo(ox - unit * 3.55, py);
    ctx.lineTo(ox + unit * 3.55, py);
    ctx.strokeStyle = gy === 0 ? pal.gridAxis : pal.gridMinor;
    ctx.stroke();
  }

  const [axL] = toPx(-3.55, 0);
  const [axR] = toPx(3.55, 0);
  const [, ayT] = toPx(0, 2.2);
  const [, ayB] = toPx(0, -2.1);
  drawArrow(ctx, axL, oy, axR, oy, pal.axisLine, 1.15, 6);
  drawArrow(ctx, ox, ayB, ox, ayT, pal.axisLine, 1.15, 6);

  ctx.font = MONO_FONT;
  ctx.fillStyle = pal.tickLabel;
  const ticks: Array<[number, string]> = [
    [-Math.PI, "−π"],
    [-Math.PI / 2, "−π/2"],
    [Math.PI / 2, "π/2"],
    [Math.PI, "π"],
  ];
  for (const [val, text] of ticks) {
    const [tx] = toPx(val, 0);
    ctx.beginPath();
    ctx.moveTo(tx, oy - 3);
    ctx.lineTo(tx, oy + 3);
    ctx.strokeStyle = pal.axisLine;
    ctx.stroke();
    ctx.fillText(text, tx - 10, oy + 16);
  }
  ctx.font = MATH_FONT_ITALIC;
  ctx.fillStyle = pal.axisLabel;
  ctx.fillText("x", axR + 6, oy + 4);
  ctx.fillText("y", ox + 7, ayT + 4);

  const autoX = reducedMotion ? 1.05 : 1.75 * Math.sin(t * 0.48);
  const x0 =
    pointer.scrubX !== null
      ? clamp((pointer.scrubX * w - ox) / unit, -2.75, 2.75)
      : autoX;
  const y0 = f(x0);
  const slope = df(x0);
  const curv2 = d2f(x0);
  const curv3 = d3f(x0);

  // 1. Riemann integral strips
  const stripCount = 12;
  const dx = x0 / stripCount;
  if (Math.abs(x0) > 0.06) {
    for (let i = 0; i < stripCount; i++) {
      const xm = i * dx + dx * 0.5;
      const ym = f(xm);
      const [xA] = toPx(i * dx, 0);
      const [xB] = toPx((i + 1) * dx, 0);
      const [, yTop] = toPx(0, ym);
      const left = Math.min(xA, xB);
      const width = Math.abs(xB - xA) - 1;
      const top = Math.min(oy, yTop);
      const rectH = Math.abs(oy - yTop);
      ctx.fillStyle = pal.riemannFill;
      ctx.fillRect(left + 0.5, top, Math.max(1, width), rectH);
      ctx.strokeStyle = pal.riemannStroke;
      ctx.lineWidth = 0.75;
      ctx.strokeRect(left + 0.5, top, Math.max(1, width), rectH);
    }
  }

  // 2. Main curve f(x)
  ctx.beginPath();
  const samples = 220;
  for (let i = 0; i <= samples; i++) {
    const x = xMin + ((xMax - xMin) * i) / samples;
    const [px, py] = toPx(x, f(x));
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = pal.curveGlow;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = pal.curveMain;
  ctx.lineWidth = 2.25;
  ctx.stroke();

  // 3. 3rd-order Taylor polynomial T₃(x)
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  let tStarted = false;
  for (let s = -1.35; s <= 1.35; s += 0.04) {
    const x = x0 + s;
    const yt = y0 + slope * s + 0.5 * curv2 * s * s + (curv3 * s * s * s) / 6;
    if (yt > -2.3 && yt < 2.3 && x > xMin && x < xMax) {
      const [px, py] = toPx(x, yt);
      if (!tStarted) {
        ctx.moveTo(px, py);
        tStarted = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
  }
  ctx.strokeStyle = pal.taylorStroke;
  ctx.lineWidth = 1.55;
  ctx.stroke();
  ctx.restore();

  // 4. Osculating circle (曲率圆)
  const denom = Math.pow(1 + slope * slope, 1.5);
  const kappa = Math.abs(curv2) / denom;
  const radiusMath = kappa > 0.22 ? 1 / kappa : null;
  const [p0x, p0y] = toPx(x0, y0);

  if (radiusMath !== null && radiusMath < 2.4) {
    const sign = curv2 >= 0 ? 1 : -1;
    const invT = 1 / Math.hypot(1, slope);
    const nx = -slope * invT * sign;
    const ny = 1 * invT * sign;
    const cxM = x0 + nx * radiusMath;
    const cyM = y0 + ny * radiusMath;
    const [cpx, cpy] = toPx(cxM, cyM);
    const rPx = radiusMath * unit;

    ctx.beginPath();
    ctx.arc(cpx, cpy, rPx, 0, Math.PI * 2);
    ctx.fillStyle = pal.osculatingFill;
    ctx.fill();
    ctx.strokeStyle = pal.osculatingStroke;
    ctx.lineWidth = 1.35;
    ctx.stroke();

    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.lineTo(cpx, cpy);
    ctx.strokeStyle = pal.dropLine;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();

    drawGlowDot(ctx, cpx, cpy, 2.8, pal.footCore, pal.footGlow);
    ctx.font = MATH_FONT_ITALIC;
    ctx.fillStyle = pal.footLabel;
    ctx.fillText("C", cpx + 6, cpy + 4);
  }

  // 5. Tangent line at P
  const tanSpan = 1.25 / Math.hypot(1, slope);
  const [tx1, ty1] = toPx(x0 - tanSpan, y0 - slope * tanSpan);
  const [tx2, ty2] = toPx(x0 + tanSpan, y0 + slope * tanSpan);
  drawArrow(ctx, tx1, ty1, tx2, ty2, pal.normalStroke, 1.9, 7);

  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(p0x, p0y);
  ctx.lineTo(p0x, oy);
  ctx.strokeStyle = pal.axisLine;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  drawGlowDot(ctx, p0x, p0y, 4.4, pal.pointCore, pal.pointGlow);
  ctx.font = MATH_FONT_ITALIC;
  ctx.fillStyle = pal.pointLabel;
  ctx.fillText("P", p0x + 8, p0y - 8);
  ctx.fillStyle = pal.tangentLabel;
  ctx.fillText("T₃(x)", tx2 - 22, ty2 - 8);

  return {
    formula: "T₃(x) = ∑ f⁽ᵏ⁾(x₀)(x−x₀)ᵏ / k!",
    readout: `x₀ = ${fmtSigned(x0)}  ·  f'(x₀) = ${fmtSigned(slope)}  ·  κ = ${kappa.toFixed(2)}`,
  };
}

/* ============================================================================
   Scene 3: Learning Analytics — Bivariate Gaussian Mastery Surface + Contours
   ============================================================================ */
function renderDistributionScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  pointer: ScenePointer,
  reducedMotion: boolean,
  pal: Palette,
): MathTelemetry {
  const yaw = -0.60 + (reducedMotion ? 0 : Math.sin(t * 0.14) * 0.20) + pointer.yawOffset;
  const pitch = clamp(0.50 + pointer.pitchOffset, 0.20, 0.96);
  const compact = h < 230;
  const scale = Math.min(w * (compact ? 0.156 : 0.168), h * (compact ? 0.245 : 0.262));
  const cx = w * 0.52;
  const cy = h * (compact ? 0.58 : 0.565);
  const project = makeProjector(cx, cy, scale, yaw, pitch);

  const peak1 = { x: -0.58, y: -0.22, sx: 0.78, sy: 0.72, a: 1.42 };
  const peak2 = { x: 0.92, y: 0.58, sx: 0.52, sy: 0.50, a: 0.92 };

  const g1 = (x: number, y: number) =>
    peak1.a *
    Math.exp(-(((x - peak1.x) ** 2) / (2 * peak1.sx ** 2) + ((y - peak1.y) ** 2) / (2 * peak1.sy ** 2)));
  const g2 = (x: number, y: number) =>
    peak2.a *
    Math.exp(-(((x - peak2.x) ** 2) / (2 * peak2.sx ** 2) + ((y - peak2.y) ** 2) / (2 * peak2.sy ** 2)));
  const density = (x: number, y: number) => g1(x, y) + g2(x, y);

  const extent = 1.95;
  const steps = 20;

  const glow = ctx.createRadialGradient(cx, cy - scale * 0.25, scale * 0.15, cx, cy, scale * 2.4);
  glow.addColorStop(0, pal.glowPrimary);
  glow.addColorStop(0.55, pal.glowSecondary);
  glow.addColorStop(1, pal.glowFade);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // 1. Projected contour ellipses on base plane z = 0
  for (const level of [0.55, 1.05, 1.45]) {
    ctx.beginPath();
    for (let a = 0; a <= 48; a++) {
      const th = (a / 48) * Math.PI * 2;
      const p = project({
        x: peak1.x + Math.cos(th) * peak1.sx * level,
        y: peak1.y + Math.sin(th) * peak1.sy * level,
        z: 0,
      });
      if (a === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = pal.contourPrimary;
    ctx.lineWidth = 0.95;
    ctx.stroke();
  }
  for (const level of [0.65, 1.2]) {
    ctx.beginPath();
    for (let a = 0; a <= 40; a++) {
      const th = (a / 40) * Math.PI * 2;
      const p = project({
        x: peak2.x + Math.cos(th) * peak2.sx * level,
        y: peak2.y + Math.sin(th) * peak2.sy * level,
        z: 0,
      });
      if (a === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = pal.contourSecondary;
    ctx.lineWidth = 1.05;
    ctx.stroke();
  }

  // 2. Reference 3D axes anchored at back corner (-extent, -extent, 0)
  const axOrigin = project({ x: -extent, y: -extent, z: 0 });
  const axX = project({ x: extent * 1.12, y: -extent, z: 0 });
  const axY = project({ x: -extent, y: extent * 1.12, z: 0 });
  const axP = project({ x: -extent, y: -extent, z: 1.62 });
  drawArrow(ctx, axOrigin.x, axOrigin.y, axX.x, axX.y, pal.axisLine, 1.05, 5.5);
  drawArrow(ctx, axOrigin.x, axOrigin.y, axY.x, axY.y, pal.axisLine, 1.05, 5.5);
  drawArrow(ctx, axOrigin.x, axOrigin.y, axP.x, axP.y, pal.axisLine, 1.05, 5.5);
  ctx.font = MATH_FONT_ITALIC;
  ctx.fillStyle = pal.axisLabel;
  ctx.fillText("x", axX.x + 6, axX.y + 4);
  ctx.fillText("y", axY.x + 6, axY.y + 4);
  ctx.fillText("p", axP.x + 6, axP.y + 3);

  // 3. Depth-sorted Gaussian mixture surface facets
  const grid: ProjPoint[][] = [];
  const val1: number[][] = [];
  const val2: number[][] = [];
  for (let i = 0; i <= steps; i++) {
    grid[i] = [];
    val1[i] = [];
    val2[i] = [];
    const x = -extent + (2 * extent * i) / steps;
    for (let j = 0; j <= steps; j++) {
      const y = -extent + (2 * extent * j) / steps;
      const v1 = g1(x, y);
      const v2 = g2(x, y);
      val1[i][j] = v1;
      val2[i][j] = v2;
      grid[i][j] = project({ x, y, z: v1 + v2 });
    }
  }

  interface DistFacet {
    pts: [ProjPoint, ProjPoint, ProjPoint, ProjPoint];
    depth: number;
    zAvg: number;
    hotRatio: number;
    major: boolean;
  }
  const facets: DistFacet[] = [];
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const p00 = grid[i][j];
      const p10 = grid[i + 1][j];
      const p11 = grid[i + 1][j + 1];
      const p01 = grid[i][j + 1];
      const depth = (p00.depth + p10.depth + p11.depth + p01.depth) * 0.25;
      const v1 = (val1[i][j] + val1[i + 1][j] + val1[i + 1][j + 1] + val1[i][j + 1]) * 0.25;
      const v2 = (val2[i][j] + val2[i + 1][j] + val2[i + 1][j + 1] + val2[i][j + 1]) * 0.25;
      const zAvg = v1 + v2;
      const hotRatio = zAvg > 0.05 ? v2 / zAvg : 0;
      facets.push({
        pts: [p00, p10, p11, p01],
        depth,
        zAvg,
        hotRatio,
        major: i % 2 === 0 || j % 2 === 0,
      });
    }
  }
  facets.sort((a, b) => a.depth - b.depth);

  for (const facet of facets) {
    const [a, b, c, d] = facet.pts;
    const hNorm = clamp(facet.zAvg / 1.48, 0, 1);
    const hot = facet.hotRatio;

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();

    if (pal.dark) {
      const r = Math.round(40 + hot * 200);
      const g = Math.round(188 + hot * 10);
      const bl = Math.round(184 - hot * 86);
      ctx.fillStyle = `rgba(${r}, ${g}, ${bl}, ${(0.03 + hNorm * 0.16).toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${r}, ${g}, ${bl}, ${((facet.major ? 0.16 : 0.08) + hNorm * 0.34).toFixed(3)})`;
    } else {
      const r = Math.round(18 + hot * 172);
      const g = Math.round(108 + hot * 12);
      const bl = Math.round(98 - hot * 74);
      ctx.fillStyle = `rgba(${r}, ${g}, ${bl}, ${(0.025 + hNorm * 0.14).toFixed(3)})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${r}, ${g}, ${bl}, ${((facet.major ? 0.16 : 0.08) + hNorm * 0.36).toFixed(3)})`;
    }
    ctx.lineWidth = facet.major ? 0.95 : 0.55;
    ctx.stroke();
  }

  // 4. Sweeping cross-section slice y = ySlice with translucent vertical curtain
  const ySlice = reducedMotion ? 0.38 : Math.sin(t * 0.42) * 1.05;
  const sliceSamples = 56;
  const topPts: ProjPoint[] = [];
  for (let i = 0; i <= sliceSamples; i++) {
    const x = -extent + (2 * extent * i) / sliceSamples;
    topPts.push(project({ x, y: ySlice, z: density(x, ySlice) + 0.015 }));
  }
  const sA = project({ x: -extent, y: ySlice, z: 0 });
  const sB = project({ x: extent, y: ySlice, z: 0 });

  // Translucent curtain filling between slice curve and z = 0 base line
  ctx.beginPath();
  ctx.moveTo(sA.x, sA.y);
  for (const pt of topPts) ctx.lineTo(pt.x, pt.y);
  ctx.lineTo(sB.x, sB.y);
  ctx.closePath();
  ctx.fillStyle = pal.dark ? "rgba(246, 211, 134, 0.10)" : "rgba(196, 134, 34, 0.12)";
  ctx.fill();

  // Crisp glowing top edge of the cross-section
  ctx.beginPath();
  for (let i = 0; i < topPts.length; i++) {
    if (i === 0) ctx.moveTo(topPts[i].x, topPts[i].y);
    else ctx.lineTo(topPts[i].x, topPts[i].y);
  }
  ctx.strokeStyle = pal.sliceStroke;
  ctx.lineWidth = 2.05;
  ctx.stroke();

  // Base trace of the slice on z = 0
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(sA.x, sA.y);
  ctx.lineTo(sB.x, sB.y);
  ctx.strokeStyle = pal.sliceBase;
  ctx.lineWidth = 1.05;
  ctx.stroke();
  ctx.restore();

  // 5. Peak markers μ₁ (core mastery) & μ₂ (review hotspot) — safely inside viewport
  const m1Base = project({ x: peak1.x, y: peak1.y, z: density(peak1.x, peak1.y) });
  const m1Top = project({ x: peak1.x, y: peak1.y, z: density(peak1.x, peak1.y) + 0.28 });
  ctx.beginPath();
  ctx.moveTo(m1Base.x, m1Base.y);
  ctx.lineTo(m1Top.x, m1Top.y);
  ctx.strokeStyle = pal.peak1Line;
  ctx.lineWidth = 1.15;
  ctx.stroke();
  drawGlowDot(ctx, m1Base.x, m1Base.y, 3.6, pal.peak1Core, pal.peak1Glow);
  ctx.font = MATH_FONT_ITALIC;
  ctx.fillStyle = pal.peak1Label;
  ctx.fillText("μ₁", m1Top.x + 6, m1Top.y + 4);

  const m2Base = project({ x: peak2.x, y: peak2.y, z: density(peak2.x, peak2.y) });
  const m2Top = project({ x: peak2.x, y: peak2.y, z: density(peak2.x, peak2.y) + 0.30 });
  ctx.beginPath();
  ctx.moveTo(m2Base.x, m2Base.y);
  ctx.lineTo(m2Top.x, m2Top.y);
  ctx.strokeStyle = pal.peak2Line;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  drawGlowDot(ctx, m2Base.x, m2Base.y, 4.0, pal.peak2Core, pal.peak2Glow);
  ctx.font = MATH_FONT_ITALIC;
  ctx.fillStyle = pal.peak2Label;
  ctx.fillText("μ₂", m2Top.x + 6, m2Top.y + 4);

  return {
    formula: "p(x, y) = w₁N(μ₁, Σ₁) + w₂N(μ₂, Σ₂)",
    readout: `y = ${fmtSigned(ySlice)}  ·  μ₁(−0.58, −0.22)  ·  μ₂(0.92, 0.58)`,
  };
}

export function renderMathScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: SceneId,
  timeSec: number,
  pointer: ScenePointer,
  reducedMotion: boolean,
  theme: CanvasTheme = "light",
): MathTelemetry {
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const pal = theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  if (scene === "surface") {
    return renderSurfaceScene(ctx, width, height, timeSec, pointer, reducedMotion, pal);
  }
  if (scene === "calculus") {
    return renderCalculusScene(ctx, width, height, timeSec, pointer, reducedMotion, pal);
  }
  return renderDistributionScene(ctx, width, height, timeSec, pointer, reducedMotion, pal);
}
