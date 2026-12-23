import type { Point } from '../types/muggu';

/** Normalized crop rectangle in [0..1] image coordinates */
export interface NormalizedCropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A matched pair linking a target Chukkalu dot on the canvas to a clicked dot on the cropped photo */
export interface DotPinPair {
  id: string;
  /** Target dot coordinate in canvas dot-grid units */
  gridPt: Point;
  /** Source dot coordinate normalized [0..1] within the cropped photo */
  photoNorm: Point;
}

export type WarpKind = 'fit' | 'shift' | 'similarity' | 'tps';

export function getWarpKindForPinCount(count: number): WarpKind {
  if (count <= 0) return 'fit';
  if (count === 1) return 'shift';
  if (count === 2) return 'similarity';
  return 'tps';
}

export function getWarpLabel(kind: WarpKind, pinCount: number): string {
  switch (kind) {
    case 'fit':
      return 'Simple Crop Fit';
    case 'shift':
      return '1 Pin · Center Anchor';
    case 'similarity':
      return `${pinCount} Pins · Scale & Rotate`;
    case 'tps':
      return pinCount === 3
        ? '3 Pins · Stretch & Skew'
        : `${pinCount} Pins · Rubber-Sheet Warp (TPS)`;
  }
}

/** Solves A * x = b using Gaussian elimination with partial pivoting. Returns null if singular. */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-9) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= pivot;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row[n]);
}

function arePointsCollinear(pts: Point[]): boolean {
  if (pts.length < 3) return true;
  let a = pts[0];
  let b = pts[1];
  let maxDist = 0;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y);
      if (d > maxDist) {
        maxDist = d;
        a = pts[i];
        b = pts[j];
      }
    }
  }
  if (maxDist < 1e-4) return true;
  let maxPerp = 0;
  for (const p of pts) {
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    const perp = Math.abs(cross) / maxDist;
    if (perp > maxPerp) maxPerp = perp;
  }
  return maxPerp < maxDist * 0.06;
}

type InverseMapper = (gx: number, gy: number) => { sx: number; sy: number };

/** Least-squares 2D similarity (scale + rotation + translation) using all pinned pairs. */
function buildSimilarityMapper(dst: Point[], src: Point[]): InverseMapper | null {
  const n = dst.length;
  if (n < 2) return null;
  let dcx = 0;
  let dcy = 0;
  let scx = 0;
  let scy = 0;
  for (let i = 0; i < n; i++) {
    dcx += dst[i].x;
    dcy += dst[i].y;
    scx += src[i].x;
    scy += src[i].y;
  }
  dcx /= n;
  dcy /= n;
  scx /= n;
  scy /= n;

  let denom = 0;
  let numA = 0;
  let numB = 0;
  for (let i = 0; i < n; i++) {
    const dx = dst[i].x - dcx;
    const dy = dst[i].y - dcy;
    const sx = src[i].x - scx;
    const sy = src[i].y - scy;
    denom += dx * dx + dy * dy;
    numA += dx * sx + dy * sy;
    numB += dx * sy - dy * sx;
  }
  if (denom < 1e-6) return null;
  const a = numA / denom;
  const b = numB / denom;
  return (gx, gy) => {
    const dx = gx - dcx;
    const dy = gy - dcy;
    return { sx: scx + a * dx - b * dy, sy: scy + b * dx + a * dy };
  };
}

function tpsKernel(r2: number): number {
  return r2 <= 1e-10 ? 0 : r2 * Math.log(r2);
}

/**
 * Regularized Thin-Plate Spline (TPS) inverse warp: exact affine for 3 non-collinear pins,
 * smooth minimum-bending rubber-sheet warp for 4+ pins without projective blow-up.
 */
function buildTpsMapper(dst: Point[], src: Point[]): InverseMapper | null {
  const n = dst.length;
  if (n < 3 || arePointsCollinear(dst)) return null;
  const dim = n + 3;
  const A: number[][] = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
  const bx = new Array<number>(dim).fill(0);
  const by = new Array<number>(dim).fill(0);
  const reg = 1e-4;

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) {
        A[i][j] = reg;
      } else {
        const dx = dst[i].x - dst[j].x;
        const dy = dst[i].y - dst[j].y;
        A[i][j] = tpsKernel(dx * dx + dy * dy);
      }
    }
    A[i][n] = 1;
    A[i][n + 1] = dst[i].x;
    A[i][n + 2] = dst[i].y;
    A[n][i] = 1;
    A[n + 1][i] = dst[i].x;
    A[n + 2][i] = dst[i].y;
    bx[i] = src[i].x;
    by[i] = src[i].y;
  }

  const wx = solveLinearSystem(A, bx);
  const wy = solveLinearSystem(A, by);
  if (!wx || !wy) return null;

  return (gx, gy) => {
    let sx = wx[n] + wx[n + 1] * gx + wx[n + 2] * gy;
    let sy = wy[n] + wy[n + 1] * gx + wy[n + 2] * gy;
    for (let i = 0; i < n; i++) {
      const dx = gx - dst[i].x;
      const dy = gy - dst[i].y;
      const k = tpsKernel(dx * dx + dy * dy);
      sx += wx[i] * k;
      sy += wy[i] * k;
    }
    return { sx, sy };
  };
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode reference image.'));
    img.src = src;
  });
}

export function renderCroppedImageCanvas(
  img: HTMLImageElement,
  crop: NormalizedCropRect,
  maxDim = 1200,
  minDim = 640
): HTMLCanvasElement {
  const natW = Math.max(1, img.naturalWidth || img.width);
  const natH = Math.max(1, img.naturalHeight || img.height);
  const sx = Math.max(0, Math.min(natW - 1, Math.round(crop.x * natW)));
  const sy = Math.max(0, Math.min(natH - 1, Math.round(crop.y * natH)));
  const sw = Math.max(8, Math.min(natW - sx, Math.round(crop.w * natW)));
  const sh = Math.max(8, Math.min(natH - sy, Math.round(crop.h * natH)));

  const maxSide = Math.max(sw, sh);
  const scale = maxSide > maxDim ? maxDim / maxSide : maxSide < minDim ? minDim / maxSide : 1;
  const outW = Math.max(8, Math.round(sw * scale));
  const outH = Math.max(8, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
  }
  return canvas;
}

export interface WarpedUnderlayOutput {
  dataUrl: string;
  scale: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  warpKind: WarpKind;
}

export function buildCroppedAndWarpedUnderlay(
  img: HTMLImageElement,
  crop: NormalizedCropRect,
  pins: DotPinPair[],
  baseSpanDots: number,
  outputSize = 760
): WarpedUnderlayOutput {
  const croppedCanvas = renderCroppedImageCanvas(img, crop, 1280);
  const srcW = croppedCanvas.width;
  const srcH = croppedCanvas.height;

  const fallbackFit = (): WarpedUnderlayOutput => ({
    dataUrl: croppedCanvas.toDataURL('image/png'),
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
    warpKind: 'fit',
  });

  if (pins.length === 0) return fallbackFit();

  if (pins.length === 1) {
    const p = pins[0];
    const aspect = srcW / Math.max(1, srcH);
    const renderedW = aspect >= 1 ? baseSpanDots : baseSpanDots * aspect;
    const renderedH = aspect >= 1 ? baseSpanDots / aspect : baseSpanDots;
    return {
      dataUrl: croppedCanvas.toDataURL('image/png'),
      scale: 1,
      offsetX: Number((p.gridPt.x - (p.photoNorm.x - 0.5) * renderedW).toFixed(3)),
      offsetY: Number((p.gridPt.y - (p.photoNorm.y - 0.5) * renderedH).toFixed(3)),
      rotation: 0,
      warpKind: 'shift',
    };
  }

  const dstPts = pins.map((p) => p.gridPt);
  const srcPxPts = pins.map((p) => ({
    x: p.photoNorm.x * (srcW - 1),
    y: p.photoNorm.y * (srcH - 1),
  }));

  let warpKind: WarpKind = 'similarity';
  let mapper = pins.length >= 3 ? buildTpsMapper(dstPts, srcPxPts) : null;
  if (mapper) {
    warpKind = 'tps';
  } else {
    mapper = buildSimilarityMapper(dstPts, srcPxPts);
  }
  if (!mapper) return fallbackFit();

  const srcCtx = croppedCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) return fallbackFit();
  const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

  const padDots = Math.max(1.1, baseSpanDots * 0.16);
  const totalDots = baseSpanDots + padDots * 2;
  const halfDots = totalDots / 2;

  const M = 64;
  const mStride = M + 1;
  const meshSx = new Float32Array(mStride * mStride);
  const meshSy = new Float32Array(mStride * mStride);
  for (let my = 0; my <= M; my++) {
    const gy = (my / M) * totalDots - halfDots;
    const rowOff = my * mStride;
    for (let mx = 0; mx <= M; mx++) {
      const gx = (mx / M) * totalDots - halfDots;
      const mapped = mapper(gx, gy);
      meshSx[rowOff + mx] = mapped.sx;
      meshSy[rowOff + mx] = mapped.sy;
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outputSize;
  outCanvas.height = outputSize;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return fallbackFit();

  const outImg = outCtx.createImageData(outputSize, outputSize);
  const out = outImg.data;
  const maxX = srcW - 1.001;
  const maxY = srcH - 1.001;

  for (let oy = 0; oy < outputSize; oy++) {
    const fy = ((oy + 0.5) / outputSize) * M;
    const my0 = Math.min(M - 1, Math.floor(fy));
    const ty = fy - my0;
    const row0 = my0 * mStride;
    const row1 = row0 + mStride;
    const outRow = oy * outputSize;

    for (let ox = 0; ox < outputSize; ox++) {
      const fx = ((ox + 0.5) / outputSize) * M;
      const mx0 = Math.min(M - 1, Math.floor(fx));
      const tx = fx - mx0;

      const i00 = row0 + mx0;
      const i10 = i00 + 1;
      const i01 = row1 + mx0;
      const i11 = i01 + 1;

      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const sx = w00 * meshSx[i00] + w10 * meshSx[i10] + w01 * meshSx[i01] + w11 * meshSx[i11];
      const sy = w00 * meshSy[i00] + w10 * meshSy[i10] + w01 * meshSy[i01] + w11 * meshSy[i11];

      const dstIdx = (outRow + ox) * 4;
      if (sx < 0 || sy < 0 || sx > maxX || sy > maxY) {
        out[dstIdx] = 255;
        out[dstIdx + 1] = 255;
        out[dstIdx + 2] = 255;
        out[dstIdx + 3] = 0;
        continue;
      }

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const ax = sx - x0;
      const ay = sy - y0;
      const s00 = (y0 * srcW + x0) * 4;
      const s10 = s00 + 4;
      const s01 = s00 + srcW * 4;
      const s11 = s01 + 4;

      const bw00 = (1 - ax) * (1 - ay);
      const bw10 = ax * (1 - ay);
      const bw01 = (1 - ax) * ay;
      const bw11 = ax * ay;

      out[dstIdx] = Math.round(
        bw00 * srcData[s00] + bw10 * srcData[s10] + bw01 * srcData[s01] + bw11 * srcData[s11]
      );
      out[dstIdx + 1] = Math.round(
        bw00 * srcData[s00 + 1] + bw10 * srcData[s10 + 1] + bw01 * srcData[s01 + 1] + bw11 * srcData[s11 + 1]
      );
      out[dstIdx + 2] = Math.round(
        bw00 * srcData[s00 + 2] + bw10 * srcData[s10 + 2] + bw01 * srcData[s01 + 2] + bw11 * srcData[s11 + 2]
      );
      out[dstIdx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);

  return {
    dataUrl: outCanvas.toDataURL('image/png'),
    scale: Number((totalDots / Math.max(1e-3, baseSpanDots)).toFixed(4)),
    offsetX: 0,
    offsetY: 0,
    rotation: 0,
    warpKind,
  };
}
