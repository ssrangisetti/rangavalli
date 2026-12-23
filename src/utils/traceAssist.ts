import type { FloorThemeId, Point, ReferenceUnderlay, Stroke, UnderlayBlendMode } from '../types/muggu';
import {
  applySymmetryOpAroundOrigin,
  simplifyPoints,
  strokeToSvgPath,
  type SymmetryOp,
  uid,
} from './geometry';

export type BuilderShapeKind = 'oval' | 'circle' | 'spiral';

export function isLightFloorTheme(themeId: FloorThemeId): boolean {
  return themeId === 'sandstone';
}

export function getDefaultUnderlayBlend(themeId: FloorThemeId): UnderlayBlendMode {
  return isLightFloorTheme(themeId) ? 'multiply' : 'invert-screen';
}

function distPointToSegment(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const wx = p.x - a.x;
  const wy = p.y - a.y;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(p.x - b.x, p.y - b.y);
  const t = c1 / c2;
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

export function hitTestStroke(pt: Point, stroke: Stroke, threshold = 0.24): boolean {
  if (stroke.points.length === 0) return false;
  if (stroke.kind === 'dot' || stroke.points.length === 1) {
    const p = stroke.points[0];
    return Math.hypot(pt.x - p.x, pt.y - p.y) <= Math.max(threshold, (stroke.radius ?? 0.14) + 0.12);
  }
  const n = stroke.points.length;
  const segCount = stroke.closed || stroke.kind === 'polygon' ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    if (distPointToSegment(pt, stroke.points[i], stroke.points[(i + 1) % n]) <= threshold) {
      return true;
    }
  }
  return false;
}

function polygonSignature(pts: Point[]) {
  if (pts.length === 0) return { cx: 0, cy: 0, w: 0, h: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
}

function isSameFillRegion(aPts: Point[], bPts: Point[]): boolean {
  const a = polygonSignature(aPts);
  const b = polygonSignature(bPts);
  return (
    Math.hypot(a.cx - b.cx, a.cy - b.cy) < 0.16 &&
    Math.abs(a.w - b.w) < 0.25 &&
    Math.abs(a.h - b.h) < 0.25
  );
}

/**
 * Mirrors a bucket-filled polygon across active local symmetry ops (deduplicating central regions),
 * recolors matching pure-fill layers in-place, clears on `fillColor === 'none'`, or inserts new
 * fills cleanly behind the first outline stroke.
 */
export function applyBucketFillToStrokes(
  prev: Stroke[],
  res: { points: Point[]; centroid: Point },
  fillColor: string,
  ops: SymmetryOp[],
  symOrigin: Point
): Stroke[] {
  const uniqueTargets: Array<{ points: Point[]; centroid: Point }> = [];
  for (const op of ops) {
    const tc = applySymmetryOpAroundOrigin(res.centroid, op, symOrigin);
    if (uniqueTargets.some((u) => Math.hypot(u.centroid.x - tc.x, u.centroid.y - tc.y) < 0.2)) {
      continue;
    }
    uniqueTargets.push({
      centroid: tc,
      points: res.points.map((p) => {
        const tp = applySymmetryOpAroundOrigin(p, op, symOrigin);
        return { x: Number(tp.x.toFixed(3)), y: Number(tp.y.toFixed(3)) };
      }),
    });
  }

  let next = [...prev];
  if (fillColor === 'none') {
    return next.filter(
      (s) => s.color !== 'none' || !uniqueTargets.some((t) => isSameFillRegion(s.points, t.points))
    );
  }

  const toAdd: Stroke[] = [];
  for (const t of uniqueTargets) {
    const existingIdx = next.findIndex(
      (s) => s.color === 'none' && isSameFillRegion(s.points, t.points)
    );
    if (existingIdx >= 0) {
      next[existingIdx] = { ...next[existingIdx], fill: fillColor, points: t.points };
    } else {
      toAdd.push({
        id: uid('fill'),
        kind: 'polygon',
        smooth: true,
        closed: true,
        points: t.points,
        color: 'none',
        fill: fillColor,
        width: 1,
      });
    }
  }
  if (toAdd.length === 0) return next;
  const firstOutlineIdx = next.findIndex((s) => s.color !== 'none');
  if (firstOutlineIdx < 0) return [...next, ...toAdd];
  next.splice(firstOutlineIdx, 0, ...toAdd);
  return next;
}

// ============================================================================
// Offscreen Photo Pixel Cache (Eyedropper Color Sampling + Magnetic Ink Snap)
// ============================================================================

export interface UnderlayPixelCache {
  dataUrl: string;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  luma: Float32Array;
}

const pixelCacheMap = new Map<string, Promise<UnderlayPixelCache | null>>();

export function loadUnderlayPixelCache(dataUrl: string): Promise<UnderlayPixelCache | null> {
  if (!dataUrl) return Promise.resolve(null);
  const existing = pixelCacheMap.get(dataUrl);
  if (existing) return existing;

  const promise = new Promise<UnderlayPixelCache | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
      const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      try {
        const imgData = ctx.getImageData(0, 0, w, h);
        const rgba = imgData.data;
        const luma = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) {
          const j = i * 4;
          luma[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
        }
        resolve({ dataUrl, width: w, height: h, rgba, luma });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });

  // Keep cache bounded to 4 images
  if (pixelCacheMap.size >= 4) {
    const firstKey = pixelCacheMap.keys().next().value;
    if (firstKey) pixelCacheMap.delete(firstKey);
  }
  pixelCacheMap.set(dataUrl, promise);
  return promise;
}

/**
 * Exact inverse of ReferenceUnderlaySvgLayer's SVG transform:
 * maps a dot-grid coordinate to image pixel (px, py) in [0..width, 0..height].
 */
export function gridPointToUnderlayPixel(
  gridPt: Point,
  underlay: ReferenceUnderlay,
  spanDots: number,
  imgW: number,
  imgH: number
): { px: number; py: number; pxPerDot: number } | null {
  if (!underlay.scale || underlay.scale <= 0 || spanDots <= 0) return null;

  // Undo translate(offsetX, offsetY), rotate(rotation), scale(scale) in dot-grid units
  const dx = gridPt.x - underlay.offsetX;
  const dy = gridPt.y - underlay.offsetY;
  const rad = (-underlay.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const localX = (dx * cos - dy * sin) / underlay.scale;
  const localY = (dx * sin + dy * cos) / underlay.scale;

  // Inside the SVG <image x=-span/2 y=-span/2 width=span height=span preserveAspectRatio="xMidYMid meet">
  const aspect = imgW / Math.max(1, imgH);
  const renderedW = aspect >= 1 ? spanDots : spanDots * aspect;
  const renderedH = aspect >= 1 ? spanDots / aspect : spanDots;

  const u = localX / renderedW + 0.5;
  const v = localY / renderedH + 0.5;
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;

  return {
    px: u * (imgW - 1),
    py: v * (imgH - 1),
    pxPerDot: imgW / (renderedW * underlay.scale),
  };
}

/**
 * Inverse of gridPointToUnderlayPixel: converts an image pixel (px, py) back to dot-grid coordinates.
 */
export function underlayPixelToGridPoint(
  px: number,
  py: number,
  underlay: ReferenceUnderlay,
  spanDots: number,
  imgW: number,
  imgH: number
): Point {
  const aspect = imgW / Math.max(1, imgH);
  const renderedW = aspect >= 1 ? spanDots : spanDots * aspect;
  const renderedH = aspect >= 1 ? spanDots / aspect : spanDots;

  const localX = (px / Math.max(1, imgW - 1) - 0.5) * renderedW;
  const localY = (py / Math.max(1, imgH - 1) - 0.5) * renderedH;

  const rad = (underlay.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const sx = localX * underlay.scale;
  const sy = localY * underlay.scale;

  return {
    x: Number((underlay.offsetX + sx * cos - sy * sin).toFixed(3)),
    y: Number((underlay.offsetY + sx * sin + sy * cos).toFixed(3)),
  };
}

/**
 * Samples the averaged RGB color at a dot-grid coordinate on the reference photo
 * for the Eyedropper tool. Returns hex (stroke) and rgba (translucent rangoli fill).
 */
export function sampleUnderlayColor(
  cache: UnderlayPixelCache,
  gridPt: Point,
  underlay: ReferenceUnderlay,
  spanDots: number
): { hex: string; fillRgba: string } | null {
  const hit = gridPointToUnderlayPixel(gridPt, underlay, spanDots, cache.width, cache.height);
  if (!hit) return null;

  const cx = Math.round(hit.px);
  const cy = Math.round(hit.py);
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const yy = cy + dy;
    if (yy < 0 || yy >= cache.height) continue;
    for (let dx = -1; dx <= 1; dx++) {
      const xx = cx + dx;
      if (xx < 0 || xx >= cache.width) continue;
      const idx = (yy * cache.width + xx) * 4;
      rSum += cache.rgba[idx];
      gSum += cache.rgba[idx + 1];
      bSum += cache.rgba[idx + 2];
      count++;
    }
  }
  if (count === 0) return null;
  const r = Math.round(rSum / count);
  const g = Math.round(gSum / count);
  const b = Math.round(bSum / count);
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return {
    hex: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
    fillRgba: `rgba(${r}, ${g}, ${b}, 0.82)`,
  };
}

/**
 * Magnetic Ink Snap: gently pulls a dot-grid coordinate onto the nearest strong dark ink ridge
 * within `searchRadiusDots` of the cursor in the reference photo.
 */
export function snapGridPointToInkRidge(
  cache: UnderlayPixelCache,
  gridPt: Point,
  underlay: ReferenceUnderlay,
  spanDots: number,
  searchRadiusDots = 0.28
): Point {
  const hit = gridPointToUnderlayPixel(gridPt, underlay, spanDots, cache.width, cache.height);
  if (!hit) return gridPt;

  const radPx = Math.max(3, Math.min(20, Math.round(searchRadiusDots * hit.pxPerDot)));
  const cx = Math.round(hit.px);
  const cy = Math.round(hit.py);

  // Compute local mean luminance to detect dark ink relative to surrounding paper/fill
  let meanSum = 0;
  let meanCnt = 0;
  for (let dy = -radPx; dy <= radPx; dy += 2) {
    const yy = cy + dy;
    if (yy < 0 || yy >= cache.height) continue;
    for (let dx = -radPx; dx <= radPx; dx += 2) {
      const xx = cx + dx;
      if (xx < 0 || xx >= cache.width) continue;
      meanSum += cache.luma[yy * cache.width + xx];
      meanCnt++;
    }
  }
  if (meanCnt === 0) return gridPt;
  const localMean = meanSum / meanCnt;

  let bestScore = 0;
  let bestX = cx;
  let bestY = cy;
  const r2 = radPx * radPx;

  for (let dy = -radPx; dy <= radPx; dy++) {
    const yy = cy + dy;
    if (yy < 1 || yy >= cache.height - 1) continue;
    for (let dx = -radPx; dx <= radPx; dx++) {
      const dist2 = dx * dx + dy * dy;
      if (dist2 > r2) continue;
      const xx = cx + dx;
      if (xx < 1 || xx >= cache.width - 1) continue;
      const l = cache.luma[yy * cache.width + xx];
      // Must be noticeably darker than local mean (and dark enough to be an ink outline)
      const deficit = localMean - l;
      if (deficit < 22 || l > 185) continue;
      // Favor darker ink closer to cursor
      const proximity = 1 - Math.sqrt(dist2) / (radPx + 1.5);
      const score = deficit * (0.55 + 0.45 * proximity);
      if (score > bestScore) {
        bestScore = score;
        bestX = xx;
        bestY = yy;
      }
    }
  }

  if (bestScore <= 0) return gridPt;
  return underlayPixelToGridPoint(bestX, bestY, underlay, spanDots, cache.width, cache.height);
}

// ============================================================================
// One-Drag Motif Primitives (Spiral, 3-Point Arc, Geometric Shapes)
// ============================================================================

export function createSpiralPoints(
  center: Point,
  outerPt: Point,
  turns = 1.75,
  steps = 26
): Point[] {
  const dx = outerPt.x - center.x;
  const dy = outerPt.y - center.y;
  const maxR = Math.max(0.18, Math.hypot(dx, dy));
  const endAngle = Math.atan2(dy, dx);
  const startAngle = endAngle - turns * Math.PI * 2;
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = maxR * (0.08 + 0.92 * t);
    const a = startAngle + t * turns * Math.PI * 2;
    pts.push({
      x: Number((center.x + Math.cos(a) * r).toFixed(3)),
      y: Number((center.y + Math.sin(a) * r).toFixed(3)),
    });
  }
  return pts;
}

// ============================================================================
// Paint Bucket Flood-Fill Region Extractor (Works across intersecting strokes!)
// ============================================================================

export type BucketFillResult =
  | { ok: true; points: Point[]; centroid: Point }
  | { ok: false; reason: 'empty' | 'on-line' | 'open-region' };

function simplifyClosedLoop(pts: Point[], epsilon: number): Point[] {
  if (pts.length <= 5) return pts;
  let farIdx = Math.floor(pts.length / 2);
  let maxD = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[0].x, pts[i].y - pts[0].y);
    if (d > maxD) {
      maxD = d;
      farIdx = i;
    }
  }
  const h1 = simplifyPoints(pts.slice(0, farIdx + 1), epsilon);
  const h2 = simplifyPoints([...pts.slice(farIdx), pts[0]], epsilon);
  return [...h1, ...h2.slice(1, -1)];
}

/**
 * Rasterizes all outline strokes onto an offscreen canvas, flood-fills from `seedGridPt`,
 * dilates slightly so the fill tucks seamlessly behind stroke outlines, and traces a clean
 * closed vector polygon in dot-grid coordinates.
 */
export function computeBucketFillPolygon(
  strokes: Stroke[],
  seedGridPt: Point,
  viewHalf: number,
  cellSize: number,
  baseStrokeWidth = 4.2
): BucketFillResult {
  const outlineStrokes = strokes.filter((s) => s.kind !== 'dot' && s.color !== 'none');
  if (outlineStrokes.length === 0) return { ok: false, reason: 'empty' };

  const N = 400;
  const canvas = document.createElement('canvas');
  canvas.width = N;
  canvas.height = N;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { ok: false, reason: 'empty' };

  const scale = N / (viewHalf * 2);
  ctx.clearRect(0, 0, N, N);
  ctx.save();
  ctx.translate(N / 2, N / 2);
  ctx.scale(scale, scale);
  ctx.strokeStyle = '#000000';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const s of outlineStrokes) {
    const d = strokeToSvgPath(s, cellSize);
    if (!d) continue;
    ctx.lineWidth = Math.max(baseStrokeWidth * (s.width ?? 1), 3.4 / scale);
    ctx.stroke(new Path2D(d));
  }
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, N, N).data;
  const barrier = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    if (imgData[i * 4 + 3] > 64) barrier[i] = 1;
  }

  let sx = Math.round(((seedGridPt.x * cellSize) / (viewHalf * 2) + 0.5) * N);
  let sy = Math.round(((seedGridPt.y * cellSize) / (viewHalf * 2) + 0.5) * N);
  if (sx < 1 || sx >= N - 1 || sy < 1 || sy >= N - 1) {
    return { ok: false, reason: 'open-region' };
  }

  // If user clicked directly on an outline, nudge up to 3px to find open interior
  if (barrier[sy * N + sx]) {
    let found = false;
    for (let r = 1; r <= 3 && !found; r++) {
      for (let dy = -r; dy <= r && !found; dy++) {
        for (let dx = -r; dx <= r && !found; dx++) {
          const nx = sx + dx;
          const ny = sy + dy;
          if (nx > 0 && nx < N - 1 && ny > 0 && ny < N - 1 && !barrier[ny * N + nx]) {
            sx = nx;
            sy = ny;
            found = true;
          }
        }
      }
    }
    if (!found) return { ok: false, reason: 'on-line' };
  }

  // Iterative BFS flood fill
  const filled = new Uint8Array(N * N);
  const queue = new Int32Array(N * N);
  let head = 0;
  let tail = 0;
  const startIdx = sy * N + sx;
  filled[startIdx] = 1;
  queue[tail++] = startIdx;

  let touchedBorder = false;
  let area = 0;
  let sumX = 0;
  let sumY = 0;

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % N;
    const y = (idx - x) / N;
    area++;
    sumX += x;
    sumY += y;

    if (x === 0 || x === N - 1 || y === 0 || y === N - 1) {
      touchedBorder = true;
      break;
    }

    const n1 = idx - 1;
    if (!filled[n1] && !barrier[n1]) {
      filled[n1] = 1;
      queue[tail++] = n1;
    }
    const n2 = idx + 1;
    if (!filled[n2] && !barrier[n2]) {
      filled[n2] = 1;
      queue[tail++] = n2;
    }
    const n3 = idx - N;
    if (!filled[n3] && !barrier[n3]) {
      filled[n3] = 1;
      queue[tail++] = n3;
    }
    const n4 = idx + N;
    if (!filled[n4] && !barrier[n4]) {
      filled[n4] = 1;
      queue[tail++] = n4;
    }
  }

  if (touchedBorder || area < 16) {
    return { ok: false, reason: 'open-region' };
  }

  // Dilate by 2px so the fill polygon tucks neatly under the center of surrounding strokes
  const dilated = new Uint8Array(N * N);
  let topX = -1;
  let topY = -1;
  for (let y = 1; y < N - 1; y++) {
    const rowOff = y * N;
    for (let x = 1; x < N - 1; x++) {
      if (!filled[rowOff + x]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= N) continue;
        const nRow = ny * N;
        for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dy * dy > 5) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= N) continue;
          dilated[nRow + nx] = 1;
        }
      }
    }
  }

  // Locate top-most, left-most foreground pixel on outer contour
  for (let y = 0; y < N && topY < 0; y++) {
    const rowOff = y * N;
    for (let x = 0; x < N; x++) {
      if (dilated[rowOff + x]) {
        topX = x;
        topY = y;
        break;
      }
    }
  }
  if (topX < 0 || topY < 0) return { ok: false, reason: 'open-region' };

  // Moore-Neighbor clockwise outer boundary trace
  const DX = [1, 1, 0, -1, -1, -1, 0, 1];
  const DY = [0, 1, 1, 1, 0, -1, -1, -1];
  const boundaryPx: Array<{ x: number; y: number }> = [{ x: topX, y: topY }];
  let cx = topX;
  let cy = topY;
  let backDir = 4; // West of top-left pixel is guaranteed background
  const maxSteps = N * 10;

  for (let step = 0; step < maxSteps; step++) {
    let foundDir = -1;
    for (let k = 1; k <= 8; k++) {
      const dir = (backDir + k) % 8;
      const nx = cx + DX[dir];
      const ny = cy + DY[dir];
      if (nx >= 0 && nx < N && ny >= 0 && ny < N && dilated[ny * N + nx]) {
        foundDir = dir;
        break;
      }
    }
    if (foundDir < 0) break;
    cx += DX[foundDir];
    cy += DY[foundDir];
    backDir = (foundDir + 4) % 8;
    if (cx === topX && cy === topY && boundaryPx.length > 2) break;
    boundaryPx.push({ x: cx, y: cy });
  }

  if (boundaryPx.length < 4) return { ok: false, reason: 'open-region' };

  const pxToGrid = (px: number, py: number): Point => ({
    x: Number((((px + 0.5) / N * 2 - 1) * (viewHalf / cellSize)).toFixed(3)),
    y: Number((((py + 0.5) / N * 2 - 1) * (viewHalf / cellSize)).toFixed(3)),
  });

  const rawGridPts = boundaryPx.map((p) => pxToGrid(p.x, p.y));
  const simplified = simplifyClosedLoop(rawGridPts, 0.05);
  if (simplified.length < 3) return { ok: false, reason: 'open-region' };

  const centroid = pxToGrid(sumX / area, sumY / area);
  return { ok: true, points: simplified, centroid };
}

export function createShapePoints(
  kind: BuilderShapeKind,
  center: Point,
  corner: Point
): { points: Point[]; smooth: boolean; closed: boolean } {
  if (kind === 'spiral') {
    return {
      points: createSpiralPoints(center, corner, 1.75, 26),
      smooth: true,
      closed: false,
    };
  }

  if (kind === 'circle') {
    const r = Math.max(0.2, Math.hypot(corner.x - center.x, corner.y - center.y));
    const n = 16;
    const pts: Point[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push({
        x: Number((center.x + Math.cos(a) * r).toFixed(3)),
        y: Number((center.y + Math.sin(a) * r).toFixed(3)),
      });
    }
    return { points: pts, smooth: true, closed: true };
  }

  // oval
  const rx = Math.max(0.15, Math.abs(corner.x - center.x));
  const ry = Math.max(0.15, Math.abs(corner.y - center.y));
  const n = 16;
  const pts: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push({
      x: Number((center.x + Math.cos(a) * rx).toFixed(3)),
      y: Number((center.y + Math.sin(a) * ry).toFixed(3)),
    });
  }
  return { points: pts, smooth: true, closed: true };
}
