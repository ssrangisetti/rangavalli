export type GridType = 'straight' | 'diamond' | 'staggered';

export type DiamondStep = 2 | 1;

/**
 * Telugu Chukkala Muggu diamond dot specification (n × m × k):
 * - n: dots in the middle row (can be odd or even)
 * - m: number of times the middle row repeats
 * - k: dots in the first and last row (usually equals m for 4× cyclic symmetry)
 * - step: 2 = Sarala/Straight aligned rows (n, n-2, ..., k); 1 = Madhya/Interlaced rows (n, n-1, ..., k)
 */
export interface DiamondSpec {
  n: number;
  m: number;
  k: number;
  step?: DiamondStep;
}

export type SymmetryMode =
  | 'cyclic-4'
  | 'cyclic-8'
  | 'dihedral-4'
  | 'mirror-diag-1'
  | 'mirror-diag-2'
  | 'mirror-diag-xy'
  | 'cyclic-2'
  | 'mirror-xy'
  | 'none';

export type ComponentCategory =
  | 'center'
  | 'petal'
  | 'melika'
  | 'corner'
  | 'border'
  | 'motif'
  | 'custom';

export type StrokeKind = 'smooth' | 'polyline' | 'polygon' | 'dot';

export interface Point {
  x: number;
  y: number;
  /** Optional sharp cusp/corner point inside a smooth Melika Curve (omitted when smooth) */
  corner?: boolean;
}

export interface Stroke {
  id: string;
  kind: StrokeKind;
  points: Point[];
  closed?: boolean;
  smooth?: boolean;
  /** 'inherit' uses the placed component's color or floor chalk color */
  color?: string;
  /** Optional rangoli powder fill color ('none' or hex) */
  fill?: string;
  /** Multiplier on base stroke width (default 1) */
  width?: number;
  /** Radius in dot-grid units when kind === 'dot' */
  radius?: number;
  doubleLine?: boolean;
}

export interface MugguComponent {
  id: string;
  name: string;
  indicName?: string;
  category: ComponentCategory;
  description: string;
  author: string;
  tags: string[];
  /** Suggested half-size of the component patch in dot-grid units (e.g., 2 -> 5x5 grid) */
  gridRadius: number;
  /** Optional explicit patch columns (supports odd, even, and rectangular patches) */
  gridCols?: number;
  /** Optional explicit patch rows (supports odd, even, and rectangular patches) */
  gridRows?: number;
  defaultSymmetry?: SymmetryMode;
  strokes: Stroke[];
  builtIn?: boolean;
  createdAt: number;
}

export interface SlotOverride {
  /** Override component ID for this cyclic slot (undefined = use primary componentId) */
  componentId?: string;
  /** Override stroke color for this slot */
  color?: string;
  /** Override fill tint for this slot */
  fillOverride?: string;
  /** Hide just this slot */
  hidden?: boolean;
  /** Extra rotation in degrees on top of the slot's cyclic rotation */
  extraRotation?: number;
}

export interface PlacedComponent {
  id: string;
  componentId: string;
  /** Position relative to Muggu center in dot-grid units */
  x: number;
  y: number;
  /** Optional custom symmetry origin in dot-grid units (defaults to 0, 0) */
  originX?: number;
  originY?: number;
  rotation: number;
  scale: number;
  flipX: boolean;
  symmetry: SymmetryMode;
  /** 'theme' uses the active floor's primary chalk color */
  color: string;
  fillOverride?: string;
  strokeScale: number;
  doubleLine?: boolean;
  visible: boolean;
  locked?: boolean;
  /** Optional per-symmetry-slot overrides (keyed by SymmetryOp.id, e.g., r0/r90/r180/r270) */
  slotOverrides?: Record<string, SlotOverride>;
}

export interface DirectStroke {
  id: string;
  stroke: Stroke;
  symmetry: SymmetryMode;
  /** Optional custom symmetry origin in dot-grid units (defaults to 0, 0) */
  origin?: Point;
}

export type FloorThemeId = 'kavi' | 'slate' | 'sandstone' | 'indigo' | 'emerald';

export interface MugguDesign {
  id: string;
  name: string;
  author: string;
  description: string;
  gridType: GridType;
  /** Dot count across main axis (e.g. 5..15) for straight/staggered grids */
  gridSize: number;
  /** Telugu (n × m × k) diamond dot-grid specification when gridType === 'diamond' */
  diamondSpec?: DiamondSpec;
  floorTheme: FloorThemeId;
  chalkTexture: boolean;
  showDots: boolean;
  showAxes: boolean;
  placements: PlacedComponent[];
  directStrokes: DirectStroke[];
  builtIn?: boolean;
  createdAt: number;
}

export interface SharePayloadV1 {
  v: 1;
  kind: 'component' | 'muggu';
  component?: MugguComponent;
  muggu?: MugguDesign;
  /** Embedded non-built-in components needed to render a shared muggu */
  bundledComponents?: MugguComponent[];
}

export type UnderlayBlendMode = 'normal' | 'multiply' | 'invert-screen';

/**
 * Transient editor-only reference photo underlay behind the dot-grid canvas
 * for manual symmetry tracing (never serialized into share links or exported SVG/PNG).
 */
export interface ReferenceUnderlay {
  dataUrl: string;
  /** Optional original uncropped/unwarped photo so user can re-crop or refine dot pins later */
  sourceDataUrl?: string;
  visible: boolean;
  /** 0.08..0.95 */
  opacity: number;
  /** Multiplier relative to active canvas grid span (1.0 = fits dot grid) */
  scale: number;
  /** Offset in dot-grid units */
  offsetX: number;
  offsetY: number;
  /** Rotation in degrees (-180..180) */
  rotation: number;
  /** Paper-removal blend mode: 'multiply' hides white paper on light floors; 'invert-screen' shows bright ink on dark floors */
  blendMode?: UnderlayBlendMode;
}
