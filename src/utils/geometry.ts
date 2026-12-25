import type {
  DiamondSpec,
  GridType,
  MugguDesign,
  Point,
  Stroke,
  SymmetryMode,
} from '../types/muggu';

export interface SymmetryOp {
  id: string;
  angleDeg: number;
  scaleX: number;
  scaleY: number;
}

export const SYMMETRY_LABELS: Record<
  SymmetryMode,
  { short: string; label: string; copies: number; description: string }
> = {
  'cyclic-4': {
    short: '4× Cyclic',
    label: '4-Fold Cyclic (C4)',
    copies: 4,
    description: 'Traditional Muggu rotation: 0°, 90°, 180°, 270° around origin',
  },
  'cyclic-8': {
    short: '8× 45° Spin',
    label: '8-Fold 45° Cyclic (C8)',
    copies: 8,
    description: '45° cyclic rotation around origin: 0°, 45°, 90°, ..., 315°',
  },
  'dihedral-4': {
    short: '8× Mandala',
    label: '4-Fold Mirror (D4)',
    copies: 8,
    description: '4 cyclic rotations plus mirror reflection (8 copies)',
  },
  'mirror-diag-1': {
    short: '2× Diag ↘',
    label: '45° Diagonal Mirror (↘)',
    copies: 2,
    description: 'Mirrored across the 45° top-left to bottom-right diagonal',
  },
  'mirror-diag-2': {
    short: '2× Diag ↗',
    label: '135° Diagonal Mirror (↗)',
    copies: 2,
    description: 'Mirrored across the 135° bottom-left to top-right diagonal',
  },
  'mirror-diag-xy': {
    short: '4× Diag ✕',
    label: '45° Cross-Diagonal Mirror (✕)',
    copies: 4,
    description: 'Mirrored across both 45° and 135° diagonal axes',
  },
  'cyclic-2': {
    short: '2× Spin',
    label: '2-Fold Cyclic (C2)',
    copies: 2,
    description: 'Half-turn symmetry: 0° and 180°',
  },
  'mirror-xy': {
    short: '4× Mirror +',
    label: 'Quad Axis Mirror (+)',
    copies: 4,
    description: 'Reflected across horizontal and vertical axes',
  },
  none: {
    short: '1× Single',
    label: 'Single (No Repeat)',
    copies: 1,
    description: 'Place once without repetition (great for center pieces)',
  },
};

export function getSymmetryOps(mode: SymmetryMode): SymmetryOp[] {
  switch (mode) {
    case 'cyclic-4':
      return [
        { id: 'r0', angleDeg: 0, scaleX: 1, scaleY: 1 },
        { id: 'r90', angleDeg: 90, scaleX: 1, scaleY: 1 },
        { id: 'r180', angleDeg: 180, scaleX: 1, scaleY: 1 },
        { id: 'r270', angleDeg: 270, scaleX: 1, scaleY: 1 },
      ];
    case 'cyclic-8':
      return [
        { id: 'r0', angleDeg: 0, scaleX: 1, scaleY: 1 },
        { id: 'r45', angleDeg: 45, scaleX: 1, scaleY: 1 },
        { id: 'r90', angleDeg: 90, scaleX: 1, scaleY: 1 },
        { id: 'r135', angleDeg: 135, scaleX: 1, scaleY: 1 },
        { id: 'r180', angleDeg: 180, scaleX: 1, scaleY: 1 },
        { id: 'r225', angleDeg: 225, scaleX: 1, scaleY: 1 },
        { id: 'r270', angleDeg: 270, scaleX: 1, scaleY: 1 },
        { id: 'r315', angleDeg: 315, scaleX: 1, scaleY: 1 },
      ];
    case 'dihedral-4':
      return [
        { id: 'r0', angleDeg: 0, scaleX: 1, scaleY: 1 },
        { id: 'r90', angleDeg: 90, scaleX: 1, scaleY: 1 },
        { id: 'r180', angleDeg: 180, scaleX: 1, scaleY: 1 },
        { id: 'r270', angleDeg: 270, scaleX: 1, scaleY: 1 },
        { id: 'm0', angleDeg: 0, scaleX: -1, scaleY: 1 },
        { id: 'm90', angleDeg: 90, scaleX: -1, scaleY: 1 },
        { id: 'm180', angleDeg: 180, scaleX: -1, scaleY: 1 },
        { id: 'm270', angleDeg: 270, scaleX: -1, scaleY: 1 },
      ];
    case 'mirror-diag-1':
      // Reflection across y = x (45° ↘ diagonal): (x, y) -> (y, x)
      return [
        { id: 'r0', angleDeg: 0, scaleX: 1, scaleY: 1 },
        { id: 'd45', angleDeg: 90, scaleX: 1, scaleY: -1 },
      ];
    case 'mirror-diag-2':
      // Reflection across y = -x (135° ↗ diagonal): (x, y) -> (-y, -x)
      return [
        { id: 'r0', angleDeg: 0, scaleX: 1, scaleY: 1 },
        { id: 'd135', angleDeg: 90, scaleX: -1, scaleY: 1 },
      ];
    case 'mirror-diag-xy':
      // Closed 4-element reflection group across both 45° and 135° diagonals
      return [
        { id: 'r0', angleDeg: 0, scaleX: 1, scaleY: 1 },
        { id: 'd45', angleDeg: 90, scaleX: 1, scaleY: -1 },
        { id: 'd135', angleDeg: 90, scaleX: -1, scaleY: 1 },
        { id: 'r180', angleDeg: 180, scaleX: 1, scaleY: 1 },
      ];
    case 'cyclic-2':
      return [
        { id: 'r0', angleDeg: 0, scaleX: 1, scaleY: 1 },
        { id: 'r180', angleDeg: 180, scaleX: 1, scaleY: 1 },
      ];
    case 'mirror-xy':
      return [
        { id: 'q1', angleDeg: 0, scaleX: 1, scaleY: 1 },
        { id: 'q2', angleDeg: 0, scaleX: -1, scaleY: 1 },
        { id: 'q3', angleDeg: 0, scaleX: 1, scaleY: -1 },
        { id: 'q4', angleDeg: 0, scaleX: -1, scaleY: -1 },
      ];
    case 'none':
    default:
      return [{ id: 'id', angleDeg: 0, scaleX: 1, scaleY: 1 }];
  }
}

export function symmetryOpToSvgTransform(op: SymmetryOp): string {
  const parts: string[] = [];
  if (op.angleDeg !== 0) {
    parts.push(`rotate(${op.angleDeg})`);
  }
  if (op.scaleX !== 1 || op.scaleY !== 1) {
    parts.push(`scale(${op.scaleX}, ${op.scaleY})`);
  }
  return parts.join(' ');
}

export function applySymmetryOpToPoint(p: Point, op: SymmetryOp): Point {
  const sx = p.x * op.scaleX;
  const sy = p.y * op.scaleY;
  const rad = (op.angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: sx * cos - sy * sin,
    y: sx * sin + sy * cos,
  };
}

export function applySymmetryOpAroundOrigin(p: Point, op: SymmetryOp, origin: Point): Point {
  const rel = { x: p.x - origin.x, y: p.y - origin.y };
  const transformed = applySymmetryOpToPoint(rel, op);
  return {
    x: transformed.x + origin.x,
    y: transformed.y + origin.y,
  };
}

export function symmetryOpAroundOriginSvgTransform(
  op: SymmetryOp,
  origin: Point,
  cellSize: number
): string {
  const base = symmetryOpToSvgTransform(op);
  if (origin.x === 0 && origin.y === 0) return base;
  const ox = origin.x * cellSize;
  const oy = origin.y * cellSize;
  return `translate(${ox}, ${oy}) ${base} translate(${-ox}, ${-oy})`.trim();
}

/**
 * Normalizes a Telugu (n × m × k) diamond dot-grid specification.
 * For step=2 (Sarala/Straight aligned rows), k is constrained to share parity with n
 * so rows taper cleanly by 2 dots per row (e.g., 8×2×2 -> 2,4,6,8,8,6,4,2; 9×3×3 -> 3,5,7,9,9,9,7,5,3).
 */
export function normalizeDiamondSpec(
  spec: Partial<DiamondSpec> | undefined,
  fallbackSize = 9
): Required<DiamondSpec> {
  const step = spec?.step === 1 ? 1 : 2;
  const n = Math.max(3, Math.min(29, Math.round(spec?.n ?? fallbackSize)));
  const minK = step === 2 ? (n % 2 === 0 ? 2 : 1) : 1;
  let k = Math.max(minK, Math.min(n, Math.round(spec?.k ?? minK)));
  if (step === 2 && (n - k) % 2 !== 0) {
    k = k + 1 <= n ? k + 1 : Math.max(minK, k - 1);
  }
  const m = Math.max(1, Math.min(n, Math.round(spec?.m ?? k)));
  return { n, m, k, step };
}

/**
 * Returns the sequence of dot counts per row for a Telugu (n × m × k) diamond grid.
 */
export function getDiamondRowCounts(spec: DiamondSpec): number[] {
  const { n, m, k, step } = normalizeDiamondSpec(spec);
  const top: number[] = [];
  for (let c = n - step; c >= k; c -= step) {
    top.unshift(c);
  }
  const middle = Array.from({ length: m }, () => n);
  const bottom: number[] = [];
  for (let c = n - step; c >= k; c -= step) {
    bottom.push(c);
  }
  return [...top, ...middle, ...bottom];
}

/**
 * Generates traditional Chukkalu dot coordinates centered at (0, 0).
 * Coordinates are in dot-grid spacing units (1.0 = distance between adjacent dots).
 */
export function generateDotGrid(
  gridType: GridType,
  gridSize: number,
  diamondSpec?: DiamondSpec
): Point[] {
  const size = Math.max(3, gridSize);
  const half = (size - 1) / 2;
  const dots: Point[] = [];

  if (gridType === 'straight') {
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        dots.push({ x: col - half, y: row - half });
      }
    }
    return dots;
  }

  if (gridType === 'diamond') {
    const spec = normalizeDiamondSpec(diamondSpec, size);
    const rows = getDiamondRowCounts(spec);

    if (spec.step === 2) {
      // Straight-aligned Telugu (n × m × k) diamond: vertical row spacing = 1.0
      const yHalf = (rows.length - 1) / 2;
      rows.forEach((count, rowIdx) => {
        const y = rowIdx - yHalf;
        const xHalf = (count - 1) / 2;
        for (let i = 0; i < count; i++) {
          dots.push({ x: i - xHalf, y });
        }
      });
      return dots;
    }

    // Madhya / Sandi Chukka (interlaced step = 1):
    // Tapered rows shift by 0.5 horizontally and 0.5 vertically (exact 4-fold 45° lattice when m=1,k=1);
    // repeated middle rows of identical count n space by 1.0 vertically so dots never crowd.
    const ys: number[] = [];
    for (let i = 0; i < rows.length; i++) {
      if (i === 0) {
        ys.push(0);
      } else {
        const dy = rows[i] === rows[i - 1] ? 1.0 : 0.5;
        ys.push(ys[i - 1] + dy);
      }
    }
    const yMid = ys.length > 0 ? (ys[0] + ys[ys.length - 1]) / 2 : 0;
    rows.forEach((count, rowIdx) => {
      const y = Number((ys[rowIdx] - yMid).toFixed(3));
      const xHalf = (count - 1) / 2;
      for (let i = 0; i < count; i++) {
        dots.push({ x: Number((i - xHalf).toFixed(3)), y });
      }
    });
    return dots;
  }

  // 'staggered' (Sandi Chukkalu / interlaced dots): main dots + interstitial half-dots in inner cells
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      dots.push({ x: col - half, y: row - half });
    }
  }
  for (let row = 0; row < size - 1; row++) {
    for (let col = 0; col < size - 1; col++) {
      dots.push({ x: col - half + 0.5, y: row - half + 0.5 });
    }
  }
  return dots;
}

/**
 * Computes the half-extent (in dot-grid units) from precomputed dot coordinates.
 */
export function getDotGridRadiusFromDots(
  dots: Point[],
  gridType: GridType,
  gridSize: number
): number {
  let maxExtent = gridType === 'diamond' ? 0 : (Math.max(3, gridSize) - 1) / 2;
  for (const d of dots) {
    const ax = Math.abs(d.x);
    const ay = Math.abs(d.y);
    if (ax > maxExtent) maxExtent = ax;
    if (ay > maxExtent) maxExtent = ay;
  }
  return Math.max(2, maxExtent);
}

/**
 * Computes the half-extent (in dot-grid units) of a dot grid for balanced canvas framing.
 */
export function getDotGridRadius(
  gridType: GridType,
  gridSize: number,
  diamondSpec?: DiamondSpec
): number {
  const dots = generateDotGrid(gridType, gridSize, diamondSpec);
  return getDotGridRadiusFromDots(dots, gridType, gridSize);
}

/**
 * Formats a concise human-readable label for a Muggu's dot grid (e.g. "8×2×2 Diamond", "9×9 Straight").
 */
export function formatGridLabel(design: Pick<MugguDesign, 'gridType' | 'gridSize' | 'diamondSpec'>): string {
  if (design.gridType === 'diamond') {
    const s = normalizeDiamondSpec(design.diamondSpec, design.gridSize);
    return `${s.n}×${s.m}×${s.k} ${s.step === 1 ? 'Madhya' : 'Diamond'}`;
  }
  if (design.gridType === 'staggered') {
    return `${design.gridSize}×${design.gridSize} Sandi`;
  }
  return `${design.gridSize}×${design.gridSize} Sarala`;
}

/**
 * Snaps a dot-grid coordinate to the given resolution (e.g., 0.5 = dots & midpoints, 0.25 = quarter-dots).
 */
export function snapValue(v: number, step: number): number {
  if (step <= 0) return Math.round(v * 100) / 100;
  return Math.round(v / step) * step;
}

export function snapPoint(p: Point, step: number): Point {
  return {
    x: snapValue(p.x, step),
    y: snapValue(p.y, step),
  };
}

export interface MinorSnapTileDot {
  cx: number;
  cy: number;
  isHalfStep: boolean;
}

/**
 * Generates minor snap-guide dot coordinates inside a single `cellSize × cellSize`
 * SVG pattern tile shifted by `(-cellSize/8, -cellSize/8)` so every snap dot stays
 * strictly inside tile bounds and aligns cleanly with `snapPoint(_, step)`.
 */
export function getMinorSnapTileDots(step: number, cellSize: number): MinorSnapTileDot[] {
  if (step <= 0 || step > 1) return [];
  const count = Math.round(1 / step);
  if (count <= 0 || Math.abs(count * step - 1) > 1e-6) return [];
  const offset = cellSize / 8;
  const dots: MinorSnapTileDot[] = [];
  for (let iy = 0; iy < count; iy++) {
    const uy = iy * step;
    const isHalfY = Math.abs(uy * 2 - Math.round(uy * 2)) < 1e-6;
    for (let ix = 0; ix < count; ix++) {
      const ux = ix * step;
      const isHalfX = Math.abs(ux * 2 - Math.round(ux * 2)) < 1e-6;
      dots.push({
        cx: Number((ux * cellSize + offset).toFixed(2)),
        cy: Number((uy * cellSize + offset).toFixed(2)),
        isHalfStep: isHalfX && isHalfY,
      });
    }
  }
  return dots;
}

/**
 * Converts a Stroke (in dot-grid units) into an SVG path string scaled by `cellSize`.
 * Uses Catmull-Rom to Cubic Bezier conversion for silky-smooth Melika Muggu loops.
 */
export function strokeToSvgPath(stroke: Stroke, cellSize: number): string {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return '';

  const scaled = pts.map((p) => ({
    x: p.x * cellSize,
    y: p.y * cellSize,
    corner: Boolean(p.corner),
  }));
  const fmt = (n: number) => Number(n.toFixed(2));

  if (stroke.kind === 'dot') {
    return '';
  }

  const isClosed = Boolean(stroke.closed || stroke.kind === 'polygon');
  const isSmooth =
    stroke.kind === 'smooth' || (stroke.kind === 'polygon' && stroke.smooth !== false);

  if (scaled.length === 1) {
    const p = scaled[0];
    return `M ${fmt(p.x)} ${fmt(p.y)} L ${fmt(p.x + 0.01)} ${fmt(p.y + 0.01)}`;
  }

  if (!isSmooth || scaled.length === 2) {
    const segs = scaled.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p.x)} ${fmt(p.y)}`);
    if (isClosed) segs.push('Z');
    return segs.join(' ');
  }

  // Overshoot-free Centripetal Catmull-Rom spline with optional sharp cusp corners
  const n = scaled.length;
  const segCount = isClosed ? n : n - 1;
  const distRoot = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.max(1e-3, Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)));

  let d = `M ${fmt(scaled[0].x)} ${fmt(scaled[0].y)}`;
  for (let i = 0; i < segCount; i++) {
    const p1 = scaled[i];
    const p2 = scaled[(i + 1) % n];
    const d1 = distRoot(p1, p2);
    const s1x = (p2.x - p1.x) / d1;
    const s1y = (p2.y - p1.y) / d1;

    const isBreak1 = p1.corner || (!isClosed && i === 0);
    const isBreak2 = p2.corner || (!isClosed && i === segCount - 1);

    if (isBreak1 && isBreak2) {
      d += ` L ${fmt(p2.x)} ${fmt(p2.y)}`;
      continue;
    }

    let m1x = s1x;
    let m1y = s1y;
    if (!isBreak1) {
      const p0 = scaled[(i - 1 + n) % n];
      const d0 = distRoot(p0, p1);
      const s0x = (p1.x - p0.x) / d0;
      const s0y = (p1.y - p0.y) / d0;
      const denom = d0 + d1;
      m1x = (d1 * s0x + d0 * s1x) / denom;
      m1y = (d1 * s0y + d0 * s1y) / denom;
    }

    let m2x = s1x;
    let m2y = s1y;
    if (!isBreak2) {
      const p3 = scaled[(i + 2) % n];
      const d2 = distRoot(p2, p3);
      const s2x = (p3.x - p2.x) / d2;
      const s2y = (p3.y - p2.y) / d2;
      const denom = d1 + d2;
      m2x = (d2 * s1x + d1 * s2x) / denom;
      m2y = (d2 * s1y + d1 * s2y) / denom;
    }

    // Natural zero-curvature tangent at open ends or sharp corners
    if (isBreak1) {
      m1x = 1.5 * s1x - 0.5 * m2x;
      m1y = 1.5 * s1y - 0.5 * m2y;
    } else if (isBreak2) {
      m2x = 1.5 * s1x - 0.5 * m1x;
      m2y = 1.5 * s1y - 0.5 * m1y;
    }

    const cp1x = p1.x + (d1 / 3) * m1x;
    const cp1y = p1.y + (d1 / 3) * m1y;
    const cp2x = p2.x - (d1 / 3) * m2x;
    const cp2y = p2.y - (d1 / 3) * m2y;

    d += ` C ${fmt(cp1x)} ${fmt(cp1y)}, ${fmt(cp2x)} ${fmt(cp2y)}, ${fmt(p2.x)} ${fmt(p2.y)}`;
  }

  return isClosed ? `${d} Z` : d;
}

/**
 * Computes the bounding box of a list of strokes in dot-grid units.
 */
export function getStrokesBounds(strokes: Stroke[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const s of strokes) {
    const pad = s.kind === 'dot' ? s.radius ?? 0.15 : 0.15;
    for (const p of s.points) {
      if (p.x - pad < minX) minX = p.x - pad;
      if (p.x + pad > maxX) maxX = p.x + pad;
      if (p.y - pad < minY) minY = p.y - pad;
      if (p.y + pad > maxY) maxY = p.y + pad;
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: -1, maxX: 1, minY: -1, maxY: 1 };
  }
  return { minX, maxX, minY, maxY };
}

/**
 * Simplifies dense freehand points using Ramer-Douglas-Peucker in dot-grid units.
 */
export function simplifyPoints(points: Point[], epsilon = 0.06): Point[] {
  if (points.length <= 2) return points;

  const perpDist = (p: Point, a: Point, b: Point) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const magSq = dx * dx + dy * dy;
    if (magSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / magSq));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };

  let maxDist = 0;
  let index = 0;
  const end = points.length - 1;

  for (let i = 1; i < end; i++) {
    const d = perpDist(points[i], points[0], points[end]);
    if (d > maxDist) {
      maxDist = d;
      index = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyPoints(points.slice(0, index + 1), epsilon);
    const right = simplifyPoints(points.slice(index), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [points[0], points[end]];
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}
