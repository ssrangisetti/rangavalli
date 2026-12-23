import type {
  ComponentCategory,
  DirectStroke,
  FloorThemeId,
  GridType,
  MugguComponent,
  MugguDesign,
  PlacedComponent,
  Point,
  SharePayloadV1,
  SlotOverride,
  Stroke,
  StrokeKind,
  SymmetryMode,
} from '../types/muggu';
import { normalizeDiamondSpec, uid } from './geometry';

const VALID_CATEGORIES = new Set<ComponentCategory>([
  'center',
  'petal',
  'melika',
  'corner',
  'border',
  'motif',
  'custom',
]);

const VALID_STROKE_KINDS = new Set<StrokeKind>(['smooth', 'polyline', 'polygon', 'dot']);

const VALID_SYMMETRIES = new Set<SymmetryMode>([
  'cyclic-4',
  'cyclic-8',
  'dihedral-4',
  'mirror-diag-1',
  'mirror-diag-2',
  'mirror-diag-xy',
  'cyclic-2',
  'mirror-xy',
  'none',
]);

const VALID_GRID_TYPES = new Set<GridType>(['straight', 'diamond', 'staggered']);

const VALID_THEMES = new Set<FloorThemeId>([
  'kavi',
  'slate',
  'sandstone',
  'indigo',
  'emerald',
]);

function finiteNum(val: unknown, fallback: number, min = -100, max = 100): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeString(val: unknown, fallback: string, maxLen = 160): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function sanitizePoint(raw: unknown): Point | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const x = typeof obj.x === 'number' ? obj.x : Number(obj.x);
  const y = typeof obj.y === 'number' ? obj.y : Number(obj.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const pt: Point = {
    x: Math.max(-50, Math.min(50, x)),
    y: Math.max(-50, Math.min(50, y)),
  };
  if (obj.corner === true) pt.corner = true;
  return pt;
}

function sanitizeStroke(raw: unknown): Stroke | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.points)) return null;
  const points = obj.points
    .slice(0, 600)
    .map(sanitizePoint)
    .filter((p): p is Point => p !== null);
  if (points.length === 0) return null;

  const kind: StrokeKind = VALID_STROKE_KINDS.has(obj.kind as StrokeKind)
    ? (obj.kind as StrokeKind)
    : 'smooth';

  return {
    id: safeString(obj.id, uid('st'), 64),
    kind,
    points,
    closed: Boolean(obj.closed),
    smooth: obj.smooth === undefined ? undefined : Boolean(obj.smooth),
    color: typeof obj.color === 'string' ? obj.color.slice(0, 40) : 'inherit',
    fill: typeof obj.fill === 'string' ? obj.fill.slice(0, 48) : undefined,
    width: obj.width === undefined ? undefined : finiteNum(obj.width, 1, 0.2, 4),
    radius: obj.radius === undefined ? undefined : finiteNum(obj.radius, 0.14, 0.02, 2),
    doubleLine: obj.doubleLine ? true : undefined,
  };
}

export function sanitizeComponent(raw: unknown): MugguComponent | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.strokes)) return null;

  const strokes = obj.strokes
    .slice(0, 300)
    .map(sanitizeStroke)
    .filter((s): s is Stroke => s !== null);
  if (strokes.length === 0) return null;

  const rawCat = obj.category === 'sikku' ? 'melika' : obj.category;
  const category: ComponentCategory = VALID_CATEGORIES.has(rawCat as ComponentCategory)
    ? (rawCat as ComponentCategory)
    : 'custom';

  const defaultSymmetry = VALID_SYMMETRIES.has(obj.defaultSymmetry as SymmetryMode)
    ? (obj.defaultSymmetry as SymmetryMode)
    : undefined;

  const gridCols =
    obj.gridCols === undefined ? undefined : Math.round(finiteNum(obj.gridCols, 5, 1, 29));
  const gridRows =
    obj.gridRows === undefined ? undefined : Math.round(finiteNum(obj.gridRows, 5, 1, 29));

  return {
    id: safeString(obj.id, uid('comp'), 80),
    name: safeString(obj.name, 'Imported Motif', 80),
    indicName:
      typeof obj.indicName === 'string' && obj.indicName.trim()
        ? obj.indicName.trim().slice(0, 60)
        : undefined,
    category,
    description: safeString(obj.description, 'Composable Chukkala Muggu component.', 320),
    author: safeString(obj.author, 'Artist', 60),
    tags: Array.isArray(obj.tags)
      ? obj.tags
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().slice(0, 28))
          .filter(Boolean)
          .slice(0, 12)
      : [],
    gridRadius: Math.round(finiteNum(obj.gridRadius, 2, 1, 16)),
    gridCols,
    gridRows,
    defaultSymmetry,
    strokes,
    builtIn: Boolean(obj.builtIn),
    createdAt:
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now(),
  };
}

function sanitizeSlotOverrides(raw: unknown): Record<string, SlotOverride> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, SlotOverride> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== 'object' || key.length > 16) continue;
    const obj = val as Record<string, unknown>;
    const clean: SlotOverride = {};
    if (typeof obj.componentId === 'string' && obj.componentId.trim()) {
      clean.componentId = obj.componentId.trim().slice(0, 80);
    }
    if (typeof obj.color === 'string' && obj.color.trim()) {
      clean.color = obj.color.trim().slice(0, 40);
    }
    if (typeof obj.fillOverride === 'string' && obj.fillOverride.trim()) {
      clean.fillOverride = obj.fillOverride.trim().slice(0, 48);
    }
    if (obj.hidden) clean.hidden = true;
    if (typeof obj.extraRotation === 'number' && Number.isFinite(obj.extraRotation)) {
      clean.extraRotation = ((obj.extraRotation % 360) + 360) % 360;
    }
    if (Object.keys(clean).length > 0) {
      out[key] = clean;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizePlacement(raw: unknown): PlacedComponent | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.componentId !== 'string' || !obj.componentId.trim()) return null;

  const symmetry: SymmetryMode = VALID_SYMMETRIES.has(obj.symmetry as SymmetryMode)
    ? (obj.symmetry as SymmetryMode)
    : 'cyclic-4';

  const originX =
    obj.originX === undefined ? undefined : finiteNum(obj.originX, 0, -25, 25);
  const originY =
    obj.originY === undefined ? undefined : finiteNum(obj.originY, 0, -25, 25);

  return {
    id: safeString(obj.id, uid('pl'), 64),
    componentId: obj.componentId.trim().slice(0, 80),
    x: finiteNum(obj.x, 0, -25, 25),
    y: finiteNum(obj.y, 0, -25, 25),
    originX: originX === 0 ? undefined : originX,
    originY: originY === 0 ? undefined : originY,
    rotation: ((finiteNum(obj.rotation, 0, -720, 720) % 360) + 360) % 360,
    scale: finiteNum(obj.scale, 1, 0.2, 4),
    flipX: Boolean(obj.flipX),
    symmetry,
    color: safeString(obj.color, 'theme', 40),
    fillOverride:
      typeof obj.fillOverride === 'string' && obj.fillOverride.trim()
        ? obj.fillOverride.trim().slice(0, 48)
        : undefined,
    strokeScale: finiteNum(obj.strokeScale, 1, 0.3, 3),
    doubleLine: obj.doubleLine ? true : undefined,
    visible: obj.visible !== false,
    locked: obj.locked ? true : undefined,
    slotOverrides: sanitizeSlotOverrides(obj.slotOverrides),
  };
}

function sanitizeDirectStroke(raw: unknown): DirectStroke | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const stroke = sanitizeStroke(obj.stroke);
  if (!stroke) return null;

  const symmetry: SymmetryMode = VALID_SYMMETRIES.has(obj.symmetry as SymmetryMode)
    ? (obj.symmetry as SymmetryMode)
    : 'cyclic-4';
  const origin = obj.origin ? sanitizePoint(obj.origin) ?? undefined : undefined;

  return {
    id: safeString(obj.id, uid('ds'), 64),
    stroke,
    symmetry,
    origin: origin && (origin.x !== 0 || origin.y !== 0) ? origin : undefined,
  };
}

export function sanitizeDesign(raw: unknown): MugguDesign | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.placements)) return null;

  const gridType: GridType = VALID_GRID_TYPES.has(obj.gridType as GridType)
    ? (obj.gridType as GridType)
    : 'straight';
  const gridSize = Math.round(finiteNum(obj.gridSize, 9, 3, 29));
  const floorTheme: FloorThemeId = VALID_THEMES.has(obj.floorTheme as FloorThemeId)
    ? (obj.floorTheme as FloorThemeId)
    : 'kavi';

  const placements = obj.placements
    .slice(0, 200)
    .map(sanitizePlacement)
    .filter((p): p is PlacedComponent => p !== null);

  const directStrokes = Array.isArray(obj.directStrokes)
    ? obj.directStrokes
        .slice(0, 300)
        .map(sanitizeDirectStroke)
        .filter((d): d is DirectStroke => d !== null)
    : [];

  return {
    id: safeString(obj.id, uid('muggu'), 80),
    name: safeString(obj.name, 'Imported Muggu', 80),
    author: safeString(obj.author, 'Artist', 60),
    description: safeString(obj.description, 'Composable Chukkala Muggu.', 320),
    gridType,
    gridSize,
    diamondSpec:
      gridType === 'diamond' && obj.diamondSpec && typeof obj.diamondSpec === 'object'
        ? normalizeDiamondSpec(obj.diamondSpec as Record<string, number>, gridSize)
        : undefined,
    floorTheme,
    chalkTexture: obj.chalkTexture !== false,
    showDots: obj.showDots !== false,
    showAxes: Boolean(obj.showAxes),
    placements,
    directStrokes,
    builtIn: Boolean(obj.builtIn),
    createdAt:
      typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
        ? obj.createdAt
        : Date.now(),
  };
}

export function sanitizeSharePayload(raw: unknown): SharePayloadV1 {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid share payload');
  }
  const obj = raw as Record<string, unknown>;

  if (obj.v === 1 && obj.kind === 'component') {
    const component = sanitizeComponent(obj.component);
    if (!component) throw new Error('Shared component has no valid strokes');
    return { v: 1, kind: 'component', component };
  }

  if (obj.v === 1 && obj.kind === 'muggu') {
    const muggu = sanitizeDesign(obj.muggu);
    if (!muggu) throw new Error('Shared muggu data is invalid');
    const bundled = Array.isArray(obj.bundledComponents)
      ? obj.bundledComponents
          .slice(0, 60)
          .map(sanitizeComponent)
          .filter((c): c is MugguComponent => c !== null)
      : undefined;
    return {
      v: 1,
      kind: 'muggu',
      muggu,
      bundledComponents: bundled && bundled.length > 0 ? bundled : undefined,
    };
  }

  // Raw un-enveloped component or muggu JSON fallback
  if (Array.isArray(obj.strokes) && typeof obj.name === 'string') {
    const component = sanitizeComponent(obj);
    if (!component) throw new Error('Component JSON has no valid strokes');
    return { v: 1, kind: 'component', component };
  }

  if (Array.isArray(obj.placements) && typeof obj.name === 'string') {
    const muggu = sanitizeDesign(obj);
    if (!muggu) throw new Error('Muggu JSON data is invalid');
    return { v: 1, kind: 'muggu', muggu };
  }

  throw new Error('Unrecognized Muggu share format');
}
