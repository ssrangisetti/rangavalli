import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  ChevronDown,
  Copy,
  Crosshair,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Grid3X3,
  Image as ImageIcon,
  Layers,
  Link2,
  MousePointer2,
  PenTool,
  Plus,
  Redo2,
  RotateCw,
  Search,
  Share2,
  Shuffle,
  Sparkles,
  Stamp,
  Trash2,
  Undo2,
  Unlink,
  X,
} from 'lucide-react';
import type {
  ComponentCategory,
  DiamondSpec,
  DiamondStep,
  DirectStroke,
  FloorThemeId,
  GridType,
  MugguComponent,
  MugguDesign,
  PlacedComponent,
  Point,
  SlotOverride,
  SymmetryMode,
} from '../types/muggu';
import {
  applySymmetryOpAroundOrigin,
  generateDotGrid,
  getDiamondRowCounts,
  getDotGridRadiusFromDots,
  getSymmetryOps,
  normalizeDiamondSpec,
  simplifyPoints,
  snapPoint,
  strokeToSvgPath,
  SYMMETRY_LABELS,
  symmetryOpAroundOriginSvgTransform,
  symmetryOpToSvgTransform,
  uid,
} from '../utils/geometry';
import { exportSvgElementToPng, exportSvgElementToSvg } from '../utils/exportArtwork';
import { FILL_PALETTE, FLOOR_THEMES, RANGOLI_PALETTE } from '../utils/themes';
import {
  ChalkDefs,
  ComponentThumbnail,
  PlacementGroup,
  StrokeSvg,
} from './MugguRenderer';

type CanvasMode = 'select' | 'stamp' | 'draw';

interface MugguStudioProps {
  design: MugguDesign;
  components: MugguComponent[];
  activeStampComponentId: string | null;
  onSelectStampComponent: (id: string | null) => void;
  onChangeDesign: (updater: (prev: MugguDesign) => MugguDesign, recordHistory?: boolean) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCreateComponent: () => void;
  onEditComponent: (comp: MugguComponent) => void;
  onShareComponent: (comp: MugguComponent) => void;
  onShareMuggu: (design: MugguDesign) => void;
  onSaveMugguToGallery: (design: MugguDesign) => void;
  onExtractDirectStrokesAsComponent: (directStrokes: DirectStroke[]) => void;
}

const SLOT_NICE_LABELS: Record<string, string> = {
  r0: '0° Top / N',
  r45: '45° NE',
  r90: '90° Right / E',
  r135: '135° SE',
  r180: '180° Bottom / S',
  r225: '225° SW',
  r270: '270° Left / W',
  r315: '315° NW',
  d45: '45° Diag ↘',
  d135: '135° Diag ↗',
  q1: 'Top-Right',
  q2: 'Top-Left',
  q3: 'Bottom-Right',
  q4: 'Bottom-Left',
  m0: '0° Mirror',
  m90: '90° Mirror',
  m180: '180° Mirror',
  m270: '270° Mirror',
};

const CATEGORY_FILTERS: { id: 'all' | 'mine' | ComponentCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'mine', label: 'My Custom' },
  { id: 'center', label: 'Center' },
  { id: 'petal', label: 'Petal' },
  { id: 'melika', label: 'Melika' },
  { id: 'corner', label: 'Corner' },
  { id: 'border', label: 'Border' },
  { id: 'motif', label: 'Motif' },
];

const TELUGU_DIAMOND_PRESETS: { label: string; spec: Required<DiamondSpec> }[] = [
  { label: '7×1×1', spec: { n: 7, m: 1, k: 1, step: 2 } },
  { label: '8×2×2', spec: { n: 8, m: 2, k: 2, step: 2 } },
  { label: '9×1×1', spec: { n: 9, m: 1, k: 1, step: 2 } },
  { label: '9×3×3', spec: { n: 9, m: 3, k: 3, step: 2 } },
  { label: '10×2×2', spec: { n: 10, m: 2, k: 2, step: 2 } },
  { label: '11×3×3', spec: { n: 11, m: 3, k: 3, step: 2 } },
  { label: '12×4×4', spec: { n: 12, m: 4, k: 4, step: 2 } },
  { label: '13×3×3', spec: { n: 13, m: 3, k: 3, step: 2 } },
  { label: '15×3×3', spec: { n: 15, m: 3, k: 3, step: 2 } },
  { label: '24×2×2', spec: { n: 24, m: 2, k: 2, step: 2 } },
  { label: '25×3×3', spec: { n: 25, m: 3, k: 3, step: 2 } },
  { label: '7×1×1 Madhya', spec: { n: 7, m: 1, k: 1, step: 1 } },
  { label: '9×1×5 Madhya', spec: { n: 9, m: 1, k: 5, step: 1 } },
];

export const MugguStudio: React.FC<MugguStudioProps> = ({
  design,
  components,
  activeStampComponentId,
  onSelectStampComponent,
  onChangeDesign,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onCreateComponent,
  onEditComponent,
  onShareComponent,
  onShareMuggu,
  onSaveMugguToGallery,
  onExtractDirectStrokesAsComponent,
}) => {
  const theme = FLOOR_THEMES[design.floorTheme] ?? FLOOR_THEMES.kavi;
  const componentMap = useMemo(
    () => new Map(components.map((c) => [c.id, c])),
    [components]
  );

  // Studio UI states
  const [mode, setMode] = useState<CanvasMode>(activeStampComponentId ? 'stamp' : 'select');
  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(
    design.placements[0]?.id ?? null
  );
  const [snapStep, setSnapStep] = useState<number>(0.5);
  const [searchQuery, setSearchQuery] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | 'mine' | ComponentCategory>('all');

  // Stamp tool defaults
  const [stampSymmetry, setStampSymmetry] = useState<SymmetryMode>('cyclic-4');
  const [stampRotation, setStampRotation] = useState<number>(0);
  const [stampScale, setStampScale] = useState<number>(1);
  const [stampFlipX, setStampFlipX] = useState<boolean>(false);
  const [stampColor, setStampColor] = useState<string>('theme');

  // Direct draw defaults
  const [drawSymmetry, setDrawSymmetry] = useState<SymmetryMode>('cyclic-4');
  const [drawColor, setDrawColor] = useState<string>('theme');
  const [drawSnapEnds, setDrawSnapEnds] = useState<boolean>(true);
  const [drawPts, setDrawPts] = useState<Point[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);

  // Canvas pointer & dragging
  const [hoverPt, setHoverPt] = useState<Point | null>(null);
  const [dragState, setDragState] = useState<{
    placementId: string;
    startPointer: Point;
    origPos: Point;
    hasMoved: boolean;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [expandedMixMatch, setExpandedMixMatch] = useState<boolean>(true);
  const [diamondPopoverOpen, setDiamondPopoverOpen] = useState<boolean>(false);
  const [linkMK, setLinkMK] = useState<boolean>(true);
  const [symOrigin, setSymOrigin] = useState<Point>({ x: 0, y: 0 });
  const [isPickingOrigin, setIsPickingOrigin] = useState<boolean>(false);
  const [mobilePanel, setMobilePanel] = useState<'components' | 'inspector'>('components');
  const diamondPopoverRef = useRef<HTMLDivElement | null>(null);
  const canvasStageRef = useRef<HTMLElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);

  const activeDiamondSpec = useMemo(
    () => normalizeDiamondSpec(design.diamondSpec, design.gridSize),
    [design.diamondSpec, design.gridSize]
  );

  const diamondRows = useMemo(
    () => getDiamondRowCounts(activeDiamondSpec),
    [activeDiamondSpec]
  );

  const cellSize = 48;
  const dots = useMemo(
    () => generateDotGrid(design.gridType, design.gridSize, design.diamondSpec),
    [design.gridType, design.gridSize, design.diamondSpec]
  );
  const gridHalf = useMemo(
    () => getDotGridRadiusFromDots(dots, design.gridType, design.gridSize),
    [dots, design.gridType, design.gridSize]
  );
  const viewHalf = (gridHalf + 1.85) * cellSize;

  // Reset transient selection/origin states when switching to a different Muggu design
  useEffect(() => {
    setSelectedPlacementId(design.placements[0]?.id ?? null);
    setSymOrigin({ x: 0, y: 0 });
    setIsPickingOrigin(false);
    setDiamondPopoverOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.id]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!diamondPopoverOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        diamondPopoverRef.current &&
        !diamondPopoverRef.current.contains(e.target as Node)
      ) {
        setDiamondPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [diamondPopoverOpen]);

  const applyDiamondSpec = (next: Partial<DiamondSpec>) => {
    const merged = normalizeDiamondSpec({ ...activeDiamondSpec, ...next }, design.gridSize);
    onChangeDesign((d) => ({
      ...d,
      gridType: 'diamond',
      gridSize: merged.n,
      diamondSpec: merged,
    }));
  };

  const handleStepN = (delta: number) => {
    const nextN = Math.max(3, Math.min(29, activeDiamondSpec.n + delta));
    const step = activeDiamondSpec.step;
    let nextK = activeDiamondSpec.k;
    if (step === 2) {
      const minK = nextN % 2 === 0 ? 2 : 1;
      if ((nextN - nextK) % 2 !== 0) {
        nextK = nextK + (delta >= 0 ? 1 : -1);
      }
      nextK = Math.max(minK, Math.min(nextN, nextK));
    } else {
      nextK = Math.max(1, Math.min(nextN, nextK));
    }
    const nextM = linkMK ? nextK : Math.max(1, Math.min(nextN, activeDiamondSpec.m));
    applyDiamondSpec({ n: nextN, m: nextM, k: nextK, step });
  };

  const handleStepM = (delta: number) => {
    const step = activeDiamondSpec.step;
    if (linkMK) {
      const inc = step === 2 ? delta * 2 : delta;
      const minK = step === 2 ? (activeDiamondSpec.n % 2 === 0 ? 2 : 1) : 1;
      const nextVal = Math.max(minK, Math.min(activeDiamondSpec.n, activeDiamondSpec.k + inc));
      applyDiamondSpec({ m: nextVal, k: nextVal });
    } else {
      const nextM = Math.max(1, Math.min(activeDiamondSpec.n, activeDiamondSpec.m + delta));
      applyDiamondSpec({ m: nextM });
    }
  };

  const handleStepK = (delta: number) => {
    const step = activeDiamondSpec.step;
    const inc = step === 2 ? delta * 2 : delta;
    const minK = step === 2 ? (activeDiamondSpec.n % 2 === 0 ? 2 : 1) : 1;
    const nextK = Math.max(minK, Math.min(activeDiamondSpec.n, activeDiamondSpec.k + inc));
    applyDiamondSpec({
      k: nextK,
      m: linkMK ? nextK : activeDiamondSpec.m,
    });
  };

  // Sync mode when activeStampComponentId changes externally (e.g., from Gallery or Builder)
  useEffect(() => {
    if (activeStampComponentId) {
      setMode('stamp');
      const comp = componentMap.get(activeStampComponentId);
      if (comp?.defaultSymmetry) {
        setStampSymmetry(comp.defaultSymmetry);
      } else {
        setStampSymmetry('cyclic-4');
      }
    }
  }, [activeStampComponentId, componentMap]);

  // Keyboard shortcuts (R = rotate, F = flip, Delete = remove selected, Esc = select mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedo();
        else onUndo();
        return;
      }

      if (e.key === 'Escape') {
        setIsPickingOrigin(false);
        setDiamondPopoverOpen(false);
        setMode('select');
        onSelectStampComponent(null);
        return;
      }

      if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        if (mode === 'stamp') {
          setStampRotation((r) => (r + 45) % 360);
        } else if (selectedPlacementId) {
          onChangeDesign((d) => ({
            ...d,
            placements: d.placements.map((p) =>
              p.id === selectedPlacementId
                ? { ...p, rotation: (p.rotation + 45) % 360 }
                : p
            ),
          }));
        }
      }

      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (mode === 'stamp') {
          setStampFlipX((f) => !f);
        } else if (selectedPlacementId) {
          onChangeDesign((d) => ({
            ...d,
            placements: d.placements.map((p) =>
              p.id === selectedPlacementId ? { ...p, flipX: !p.flipX } : p
            ),
          }));
        }
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPlacementId && mode === 'select') {
        e.preventDefault();
        onChangeDesign((d) => ({
          ...d,
          placements: d.placements.filter((p) => p.id !== selectedPlacementId),
        }));
        setSelectedPlacementId(null);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, selectedPlacementId, onUndo, onRedo, onChangeDesign, onSelectStampComponent]);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  };

  const filteredComponents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return components.filter((c) => {
      if (catFilter === 'mine' && c.builtIn) return false;
      if (catFilter !== 'all' && catFilter !== 'mine' && c.category !== catFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.indicName?.toLowerCase().includes(q) ?? false) ||
        c.tags.some((t) => t.toLowerCase().includes(q)) ||
        c.author.toLowerCase().includes(q)
      );
    });
  }, [components, catFilter, searchQuery]);

  const selectedPlacement = useMemo(
    () => design.placements.find((p) => p.id === selectedPlacementId) ?? null,
    [design.placements, selectedPlacementId]
  );

  const clientToGrid = (e: React.PointerEvent | React.MouseEvent, customSnap?: number): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    const gx = (nx * viewHalf) / cellSize;
    const gy = (ny * viewHalf) / cellSize;
    return snapPoint({ x: gx, y: gy }, customSnap ?? snapStep);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const pt = clientToGrid(e);

    if (isPickingOrigin) {
      setSymOrigin(pt);
      setIsPickingOrigin(false);
      showToast(`Symmetry origin shifted to (${pt.x}, ${pt.y})`);
      return;
    }

    if (mode === 'stamp' && activeStampComponentId) {
      const hasCustomOrigin = symOrigin.x !== 0 || symOrigin.y !== 0;
      const newPlacement: PlacedComponent = {
        id: uid('pl'),
        componentId: activeStampComponentId,
        x: pt.x,
        y: pt.y,
        originX: hasCustomOrigin ? symOrigin.x : undefined,
        originY: hasCustomOrigin ? symOrigin.y : undefined,
        rotation: stampRotation,
        scale: stampScale,
        flipX: stampFlipX,
        symmetry: stampSymmetry,
        color: stampColor,
        strokeScale: 1,
        visible: true,
      };
      onChangeDesign((d) => ({
        ...d,
        placements: [...d.placements, newPlacement],
      }));
      setSelectedPlacementId(newPlacement.id);
      return;
    }

    if (mode === 'draw') {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const startPt = drawSnapEnds ? clientToGrid(e, snapStep) : clientToGrid(e, 0);
      setIsDrawing(true);
      setDrawPts([startPt]);
      return;
    }

    // In select mode, clicking empty floor deselects
    if (e.target === svgRef.current || (e.target as SVGElement).dataset.floorBg === 'true') {
      setSelectedPlacementId(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToGrid(e);
    setHoverPt(pt);

    if (dragState && mode === 'select') {
      const dx = pt.x - dragState.startPointer.x;
      const dy = pt.y - dragState.startPointer.y;
      const nextX = snapPoint({ x: dragState.origPos.x + dx, y: 0 }, snapStep).x;
      const nextY = snapPoint({ x: 0, y: dragState.origPos.y + dy }, snapStep).y;
      if (nextX !== dragState.origPos.x || nextY !== dragState.origPos.y) {
        if (!dragState.hasMoved) {
          // Record history snapshot once at drag start
          onChangeDesign((d) => d, true);
          setDragState((prev) => (prev ? { ...prev, hasMoved: true } : null));
        }
        onChangeDesign(
          (d) => ({
            ...d,
            placements: d.placements.map((p) =>
              p.id === dragState.placementId ? { ...p, x: nextX, y: nextY } : p
            ),
          }),
          false
        );
      }
      return;
    }

    if (mode === 'draw' && isDrawing) {
      const rawPt = clientToGrid(e, 0);
      const last = drawPts[drawPts.length - 1];
      if (!last || Math.hypot(rawPt.x - last.x, rawPt.y - last.y) >= 0.08) {
        setDrawPts((prev) => [...prev, rawPt]);
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragState) {
      setDragState(null);
    }
    if (mode === 'draw' && isDrawing) {
      setIsDrawing(false);
      if (drawPts.length >= 2) {
        const endPt = drawSnapEnds ? clientToGrid(e, snapStep) : clientToGrid(e, 0);
        const ptsWithEnd = [...drawPts, endPt];
        const simplified = simplifyPoints(ptsWithEnd, 0.08);
        simplified[0] = drawPts[0];
        simplified[simplified.length - 1] = endPt;
        const hasCustomOrigin = symOrigin.x !== 0 || symOrigin.y !== 0;
        const direct: DirectStroke = {
          id: uid('ds'),
          symmetry: drawSymmetry,
          origin: hasCustomOrigin ? { ...symOrigin } : undefined,
          stroke: {
            id: uid('st'),
            kind: 'smooth',
            points: simplified,
            color: drawColor === 'theme' ? 'inherit' : drawColor,
            width: 1.05,
          },
        };
        onChangeDesign((d) => ({
          ...d,
          directStrokes: [...d.directStrokes, direct],
        }));
      }
      setDrawPts([]);
    }
  };

  const handleStartDragPlacement = (id: string, e: React.PointerEvent) => {
    if (isPickingOrigin || mode !== 'select') return;
    e.stopPropagation();
    const target = design.placements.find((p) => p.id === id);
    if (!target || target.locked) return;
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setSelectedPlacementId(id);
    const ptr = clientToGrid(e);
    setDragState({
      placementId: id,
      startPointer: ptr,
      origPos: { x: target.x, y: target.y },
      hasMoved: false,
    });
  };

  const updateSelected = (patch: Partial<PlacedComponent>) => {
    if (!selectedPlacementId) return;
    onChangeDesign((d) => ({
      ...d,
      placements: d.placements.map((p) =>
        p.id === selectedPlacementId ? { ...p, ...patch } : p
      ),
    }));
  };

  const updateSlotOverride = (slotId: string, patch: Partial<SlotOverride> | null) => {
    if (!selectedPlacement) return;
    const current = { ...(selectedPlacement.slotOverrides ?? {}) };
    if (patch === null) {
      delete current[slotId];
    } else {
      const merged: SlotOverride = { ...(current[slotId] ?? {}), ...patch };
      // Clean empty defaults
      if (!merged.componentId) delete merged.componentId;
      if (!merged.color || merged.color === 'theme') delete merged.color;
      if (!merged.hidden) delete merged.hidden;
      if (!merged.extraRotation) delete merged.extraRotation;
      if (Object.keys(merged).length === 0) {
        delete current[slotId];
      } else {
        current[slotId] = merged;
      }
    }
    updateSelected({
      slotOverrides: Object.keys(current).length > 0 ? current : undefined,
    });
  };

  /**
   * Quick helper: Alternates 90° and 270° corners with another component for instant Mix & Match!
   */
  const handleQuickAlternateCorners = () => {
    if (!selectedPlacement) return;
    const altComp =
      components.find(
        (c) => c.id !== selectedPlacement.componentId && c.category !== 'center'
      ) ?? components[0];
    if (!altComp) return;
    updateSelected({
      slotOverrides: {
        ...(selectedPlacement.slotOverrides ?? {}),
        r90: { ...(selectedPlacement.slotOverrides?.r90 ?? {}), componentId: altComp.id },
        r270: { ...(selectedPlacement.slotOverrides?.r270 ?? {}), componentId: altComp.id },
      },
    });
    showToast(`Alternated 90° & 270° corners with ${altComp.name}`);
  };

  /**
   * Splits a 4x cyclic placement into 4 independent 1x placements at their exact cyclic coordinates & rotations!
   */
  const handleSplitIntoIndependentLayers = () => {
    if (!selectedPlacement) return;
    const ops = getSymmetryOps(selectedPlacement.symmetry);
    if (ops.length <= 1) return;

    const splitOrigin: Point = {
      x: selectedPlacement.originX ?? 0,
      y: selectedPlacement.originY ?? 0,
    };
    const splitItems: PlacedComponent[] = [];
    for (const op of ops) {
      const ov = selectedPlacement.slotOverrides?.[op.id];
      if (ov?.hidden) continue;
      const pos = applySymmetryOpAroundOrigin(
        { x: selectedPlacement.x, y: selectedPlacement.y },
        op,
        splitOrigin
      );
      const isMirrored = op.scaleX * op.scaleY < 0;
      const opTheta = (op.angleDeg + (op.scaleY < 0 ? 180 : 0)) % 360;
      const effRot =
        ((((isMirrored ? -selectedPlacement.rotation : selectedPlacement.rotation) +
          opTheta +
          (ov?.extraRotation ?? 0)) %
          360) +
          360) %
        360;

      splitItems.push({
        id: uid('pl'),
        componentId: ov?.componentId ?? selectedPlacement.componentId,
        x: Number(pos.x.toFixed(2)),
        y: Number(pos.y.toFixed(2)),
        rotation: effRot,
        scale: selectedPlacement.scale,
        flipX: isMirrored ? !selectedPlacement.flipX : selectedPlacement.flipX,
        symmetry: 'none',
        color: ov?.color ?? selectedPlacement.color,
        fillOverride: ov?.fillOverride ?? selectedPlacement.fillOverride,
        strokeScale: selectedPlacement.strokeScale,
        doubleLine: selectedPlacement.doubleLine,
        visible: selectedPlacement.visible,
      });
    }

    onChangeDesign((d) => {
      const idx = d.placements.findIndex((p) => p.id === selectedPlacement.id);
      if (idx < 0) return d;
      const next = [...d.placements];
      next.splice(idx, 1, ...splitItems);
      return { ...d, placements: next };
    });
    setSelectedPlacementId(splitItems[0]?.id ?? null);
    showToast(`Split into ${splitItems.length} independent corner layers!`);
  };

  const moveLayer = (id: string, dir: -1 | 1) => {
    onChangeDesign((d) => {
      const idx = d.placements.findIndex((p) => p.id === id);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= d.placements.length) return d;
      const next = [...d.placements];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      return { ...d, placements: next };
    });
  };

  const duplicateLayer = (id: string) => {
    const src = design.placements.find((p) => p.id === id);
    if (!src) return;
    const copy: PlacedComponent = {
      ...src,
      id: uid('pl'),
      x: src.x,
      y: Number((src.y - 0.5).toFixed(2)),
      slotOverrides: src.slotOverrides ? { ...src.slotOverrides } : undefined,
    };
    onChangeDesign((d) => ({ ...d, placements: [...d.placements, copy] }));
    setSelectedPlacementId(copy.id);
  };

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    const safeName = (design.name || 'muggu').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    exportSvgElementToSvg(svgRef.current, `${safeName}.svg`);
    showToast('Downloaded SVG artwork!');
  };

  const handleExportPng = async () => {
    if (!svgRef.current) return;
    const safeName = (design.name || 'muggu').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await exportSvgElementToPng(svgRef.current, `${safeName}.png`, 1600);
    showToast('Downloaded 1600×1600 PNG!');
  };

  const stampComp = activeStampComponentId ? componentMap.get(activeStampComponentId) : null;
  const selectedSymOps = selectedPlacement ? getSymmetryOps(selectedPlacement.symmetry) : [];

  return (
    <div className="studio-layout">
      {/* MOBILE PANEL SWITCHER (hidden on desktop) */}
      <div className="mobile-panel-tabs" role="tablist" aria-label="Studio Panels">
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === 'components'}
          className={`mobile-panel-tab ${mobilePanel === 'components' ? 'active' : ''}`}
          onClick={() => setMobilePanel('components')}
        >
          <Stamp size={14} /> Components ({components.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === 'inspector'}
          className={`mobile-panel-tab ${mobilePanel === 'inspector' ? 'active' : ''}`}
          onClick={() => setMobilePanel('inspector')}
        >
          <Layers size={14} /> Inspector &amp; Layers ({design.placements.length})
        </button>
      </div>

      {/* LEFT DRAWER: Composable Component Library */}
      <aside className={`studio-panel drawer-left ${mobilePanel === 'components' ? 'mobile-active' : ''}`}>
        <div className="panel-header-row">
          <h3>Components</h3>
          <button className="btn-primary-xs" onClick={onCreateComponent}>
            <Plus size={14} /> Create
          </button>
        </div>

        <div className="search-input-wrap">
          <Search size={14} className="search-icon" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search petals, melika, lamps..."
          />
        </div>

        <div className="pill-filter-row">
          {CATEGORY_FILTERS.map((cat) => (
            <button
              key={cat.id}
              className={`filter-pill ${catFilter === cat.id ? 'active' : ''}`}
              onClick={() => setCatFilter(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="component-card-grid">
          {filteredComponents.map((comp) => {
            const isActiveStamp = mode === 'stamp' && activeStampComponentId === comp.id;
            return (
              <div
                key={comp.id}
                className={`comp-card ${isActiveStamp ? 'active' : ''}`}
                onClick={() => {
                  onSelectStampComponent(comp.id);
                  setMode('stamp');
                  setStampSymmetry(comp.defaultSymmetry ?? 'cyclic-4');
                  setStampRotation(0);
                  setStampScale(1);
                  setStampFlipX(false);
                  if (window.innerWidth <= 860) {
                    canvasStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    showToast(`Tap canvas to place ${comp.name}`);
                  }
                }}
              >
                <div className="comp-card-thumb">
                  <ComponentThumbnail
                    component={comp}
                    themeId={design.floorTheme}
                    size={92}
                  />
                  <div className="comp-card-hover-actions">
                    <button
                      title={comp.builtIn ? 'Fork & Edit in Builder' : 'Edit Component'}
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditComponent(comp);
                      }}
                    >
                      <Edit3 size={12} />
                    </button>
                    <button
                      title="Share Component Link"
                      onClick={(e) => {
                        e.stopPropagation();
                        onShareComponent(comp);
                      }}
                    >
                      <Share2 size={12} />
                    </button>
                  </div>
                  {!comp.builtIn && <span className="custom-badge">Custom</span>}
                </div>
                <div className="comp-card-meta">
                  <div className="comp-card-title" title={comp.name}>
                    {comp.name}
                  </div>
                  {comp.indicName && (
                    <div className="comp-card-indic">{comp.indicName}</div>
                  )}
                </div>
              </div>
            );
          })}
          {filteredComponents.length === 0 && (
            <div className="empty-mini">
              No components match.{' '}
              <button className="link-btn" onClick={onCreateComponent}>
                Create one!
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* CENTER STAGE: Courtyard Dot-Grid Muggu Canvas */}
      <section className="canvas-stage" ref={canvasStageRef}>
        {/* Top Controls Strip */}
        <div className="canvas-toolbar wrap">
          <div className="toolbar-group">
            <input
              type="text"
              className="design-title-input"
              value={design.name}
              onChange={(e) =>
                onChangeDesign((d) => ({ ...d, name: e.target.value }), false)
              }
              aria-label="Muggu Name"
            />
          </div>

          <div className="toolbar-group">
            <label className="compact-select" title="Dot Grid Pattern">
              <Grid3X3 size={14} />
              <select
                value={design.gridType}
                onChange={(e) => {
                  const nextType = e.target.value as GridType;
                  onChangeDesign((d) => {
                    if (nextType === 'diamond') {
                      const existing = d.diamondSpec;
                      const n = existing?.n ?? d.gridSize;
                      const defaultK = n % 2 === 0 ? 2 : 1;
                      return {
                        ...d,
                        gridType: 'diamond',
                        diamondSpec: existing ?? { n, m: defaultK, k: defaultK, step: 2 },
                      };
                    }
                    return { ...d, gridType: nextType };
                  });
                }}
              >
                <option value="straight">Sarala Chukkalu (Straight)</option>
                <option value="diamond">Diamond (n×m×k Chukkalu)</option>
                <option value="staggered">Sandi Chukkalu (Interlaced)</option>
              </select>
            </label>

            {design.gridType === 'diamond' ? (
              <div className="diamond-spec-anchor" ref={diamondPopoverRef}>
                <button
                  type="button"
                  className={`compact-select diamond-spec-trigger ${diamondPopoverOpen ? 'open' : ''}`}
                  onClick={() => setDiamondPopoverOpen((o) => !o)}
                  title="Configure Telugu (n × m × k) Diamond dot pattern"
                >
                  <span className="spec-badge-strong">
                    {activeDiamondSpec.n}×{activeDiamondSpec.m}×{activeDiamondSpec.k}
                  </span>
                  <span className="spec-sub-muted">
                    {activeDiamondSpec.step === 1 ? 'Madhya' : `${dots.length}d`}
                  </span>
                  <ChevronDown size={13} />
                </button>

                {diamondPopoverOpen && (
                  <div className="diamond-popover" role="dialog" aria-label="Telugu Diamond Spec">
                    <div className="diamond-pop-head">
                      <div>
                        <strong>Telugu Diamond Spec (n × m × k)</strong>
                        <p>
                          Middle row <b>n</b> dots repeated <b>m</b> times, tapering to <b>k</b> dots.
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn-icon-xs"
                        aria-label="Close diamond spec"
                        onClick={() => setDiamondPopoverOpen(false)}
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <div className="diamond-steppers">
                      <div className="stepper-box">
                        <span className="stepper-label">n (Middle)</span>
                        <div className="stepper-controls">
                          <button type="button" onClick={() => handleStepN(-1)}>−</button>
                          <span className="stepper-val">{activeDiamondSpec.n}</span>
                          <button type="button" onClick={() => handleStepN(1)}>+</button>
                        </div>
                        <span className="stepper-hint">
                          {activeDiamondSpec.n % 2 === 0 ? 'Even' : 'Odd'}
                        </span>
                      </div>

                      <div className="stepper-box">
                        <span className="stepper-label">m (Repeats)</span>
                        <div className="stepper-controls">
                          <button type="button" onClick={() => handleStepM(-1)}>−</button>
                          <span className="stepper-val">{activeDiamondSpec.m}</span>
                          <button type="button" onClick={() => handleStepM(1)}>+</button>
                        </div>
                        <span className="stepper-hint">Middle rows</span>
                      </div>

                      <div className="stepper-box">
                        <span className="stepper-label">k (End Row)</span>
                        <div className="stepper-controls">
                          <button type="button" onClick={() => handleStepK(-1)}>−</button>
                          <span className="stepper-val">{activeDiamondSpec.k}</span>
                          <button type="button" onClick={() => handleStepK(1)}>+</button>
                        </div>
                        <span className="stepper-hint">Top &amp; bottom</span>
                      </div>
                    </div>

                    <div className="diamond-options-row">
                      <label className="check-label">
                        <input
                          type="checkbox"
                          checked={linkMK}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setLinkMK(checked);
                            if (checked) {
                              applyDiamondSpec({ m: activeDiamondSpec.k });
                            }
                          }}
                        />
                        <Link2 size={12} />
                        <span>Keep m = k (4× symmetric)</span>
                      </label>
                    </div>

                    <div className="control-section">
                      <label className="control-label">Row Tapering Style</label>
                      <div className="segmented-row compact">
                        {([
                          [2, 'Sarala (−2 straight)'],
                          [1, 'Madhya (−1 interlaced)'],
                        ] as [DiamondStep, string][]).map(([stepVal, lbl]) => (
                          <button
                            key={stepVal}
                            type="button"
                            className={`seg-btn ${activeDiamondSpec.step === stepVal ? 'active' : ''}`}
                            onClick={() => applyDiamondSpec({ step: stepVal })}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="diamond-row-preview">
                      <div className="row-preview-top">
                        <span>Rows ({diamondRows.length}) • {dots.length} dots</span>
                        {activeDiamondSpec.m === activeDiamondSpec.k &&
                          (activeDiamondSpec.step === 2 ||
                            (activeDiamondSpec.m === 1 && activeDiamondSpec.k === 1)) && (
                            <span className="sym-ok-badge">4× Cyclic ✓</span>
                          )}
                      </div>
                      <div className="row-seq-text">{diamondRows.join(' · ')}</div>
                    </div>

                    <div className="control-section">
                      <label className="control-label">Traditional Telugu Presets</label>
                      <div className="diamond-preset-grid">
                        {TELUGU_DIAMOND_PRESETS.map((pr) => {
                          const isCurrent =
                            pr.spec.n === activeDiamondSpec.n &&
                            pr.spec.m === activeDiamondSpec.m &&
                            pr.spec.k === activeDiamondSpec.k &&
                            pr.spec.step === activeDiamondSpec.step;
                          return (
                            <button
                              key={pr.label}
                              type="button"
                              className={`preset-chip ${isCurrent ? 'active' : ''}`}
                              onClick={() => {
                                setLinkMK(pr.spec.m === pr.spec.k);
                                applyDiamondSpec(pr.spec);
                              }}
                            >
                              {pr.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <label className="compact-select" title="Number of Dots">
                <span>Dots</span>
                <select
                  value={design.gridSize}
                  onChange={(e) =>
                    onChangeDesign((d) => ({
                      ...d,
                      gridSize: parseInt(e.target.value, 10),
                    }))
                  }
                >
                  {[5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 17, 19, 21, 25].map((n) => (
                    <option key={n} value={n}>
                      {n}×{n}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Courtyard Floor Theme Dots */}
            <div className="floor-theme-dots" title="Courtyard Floor Theme">
              {(Object.keys(FLOOR_THEMES) as FloorThemeId[]).map((tid) => (
                <button
                  key={tid}
                  className={`floor-dot ${design.floorTheme === tid ? 'active' : ''}`}
                  style={{ background: FLOOR_THEMES[tid].bg }}
                  title={FLOOR_THEMES[tid].name}
                  onClick={() =>
                    onChangeDesign((d) => ({ ...d, floorTheme: tid }), false)
                  }
                />
              ))}
            </div>
          </div>

          <div className="toolbar-group">
            <button
              className={`chip-toggle ${design.chalkTexture ? 'active' : ''}`}
              onClick={() =>
                onChangeDesign((d) => ({ ...d, chalkTexture: !d.chalkTexture }), false)
              }
              title="Toggle Rice-Flour Chalk Texture"
            >
              <Sparkles size={13} /> Chalk
            </button>
            <button
              className={`chip-toggle ${design.showDots ? 'active' : ''}`}
              onClick={() =>
                onChangeDesign((d) => ({ ...d, showDots: !d.showDots }), false)
              }
              title="Show or Hide Chukkalu Dots"
            >
              Dots
            </button>
            <button
              className={`chip-toggle ${design.showAxes ? 'active' : ''}`}
              onClick={() =>
                onChangeDesign((d) => ({ ...d, showAxes: !d.showAxes }), false)
              }
              title="Show 4-Fold & 45° Diagonal Guides"
            >
              Axes
            </button>
            <button
              type="button"
              className={`chip-toggle ${isPickingOrigin ? 'active origin-picking' : ''}`}
              onClick={() => setIsPickingOrigin((v) => !v)}
              title="Click any dot on the canvas to temporarily shift the symmetry origin"
            >
              <Crosshair size={13} /> {isPickingOrigin ? 'Click canvas...' : 'Shift Origin'}
            </button>
            {(symOrigin.x !== 0 || symOrigin.y !== 0) && (
              <button
                type="button"
                className="origin-active-pill"
                onClick={() => {
                  setSymOrigin({ x: 0, y: 0 });
                  setIsPickingOrigin(false);
                  showToast('Symmetry origin reset to (0, 0)');
                }}
                title="Reset temporary symmetry origin back to center (0, 0)"
              >
                Origin ({symOrigin.x}, {symOrigin.y}) <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Mode & Symmetry Action Bar */}
        <div className="canvas-subbar">
          <div className="segmented-row compact">
            <button
              className={`seg-btn ${mode === 'select' ? 'active' : ''}`}
              onClick={() => setMode('select')}
            >
              <MousePointer2 size={14} /> Select / Move
            </button>
            <button
              className={`seg-btn ${mode === 'stamp' ? 'active' : ''}`}
              onClick={() => {
                if (!activeStampComponentId && components[0]) {
                  onSelectStampComponent(components[0].id);
                }
                setMode('stamp');
              }}
            >
              <Stamp size={14} /> Place Component
            </button>
            <button
              className={`seg-btn ${mode === 'draw' ? 'active' : ''}`}
              onClick={() => setMode('draw')}
            >
              <PenTool size={14} /> Freehand Chalk
            </button>
          </div>

          {mode === 'stamp' && (
            <div className="stamp-live-bar">
              <select
                className="mini-select"
                value={stampSymmetry}
                onChange={(e) => setStampSymmetry(e.target.value as SymmetryMode)}
                title="Placement Symmetry"
              >
                {(Object.keys(SYMMETRY_LABELS) as SymmetryMode[]).map((m) => (
                  <option key={m} value={m}>
                    {SYMMETRY_LABELS[m].short}
                  </option>
                ))}
              </select>
              <button
                className="btn-ghost-sm"
                onClick={() => setStampRotation((r) => (r + 45) % 360)}
                title="Rotate 45° (R)"
              >
                <RotateCw size={13} /> {stampRotation}°
              </button>
              <button
                className={`btn-ghost-sm ${stampFlipX ? 'active' : ''}`}
                onClick={() => setStampFlipX((f) => !f)}
                title="Flip Horizontal (F)"
              >
                <FlipHorizontal2 size={13} />
              </button>
            </div>
          )}

          {mode === 'draw' && (
            <div className="stamp-live-bar">
              <select
                className="mini-select"
                value={drawSymmetry}
                onChange={(e) => setDrawSymmetry(e.target.value as SymmetryMode)}
              >
                {(Object.keys(SYMMETRY_LABELS) as SymmetryMode[]).map((m) => (
                  <option key={m} value={m}>
                    {SYMMETRY_LABELS[m].short}
                  </option>
                ))}
              </select>
              <div className="swatch-row mini">
                {RANGOLI_PALETTE.slice(0, 6).map((c) => (
                  <button
                    key={c.id}
                    className={`color-swatch xs ${drawColor === c.hex ? 'active' : ''}`}
                    style={{ background: c.hex === 'theme' ? theme.chalk : c.hex }}
                    onClick={() => setDrawColor(c.hex)}
                    title={c.name}
                  />
                ))}
              </div>
              <button
                className={`chip-toggle ${drawSnapEnds ? 'active' : ''}`}
                onClick={() => setDrawSnapEnds((v) => !v)}
                title="Snap freehand start & end points to grid while drawing freely in between"
              >
                Snap Ends
              </button>
              {design.directStrokes.length > 0 && (
                <button
                  className="btn-ghost-sm"
                  onClick={() => onExtractDirectStrokesAsComponent(design.directStrokes)}
                  title="Promote drawn strokes into a reusable shareable component"
                >
                  Save Drawn as Component
                </button>
              )}
            </div>
          )}

          <div className="toolbar-group">
            <select
              className="mini-select"
              value={snapStep}
              onChange={(e) => setSnapStep(parseFloat(e.target.value))}
              title="Snap Resolution"
            >
              <option value={1}>Snap: Dot</option>
              <option value={0.5}>Snap: 1/2 Dot</option>
              <option value={0.25}>Snap: 1/4 Dot</option>
            </select>
            <button
              className="btn-icon"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
            >
              <Undo2 size={15} />
            </button>
            <button
              className="btn-icon"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Shift+Z)"
            >
              <Redo2 size={15} />
            </button>
          </div>
        </div>

        {/* Main SVG Muggu Canvas */}
        <div className="svg-canvas-frame">
          <svg
            ref={svgRef}
            className={`interactive-svg mode-${mode}`}
            viewBox={`${-viewHalf} ${-viewHalf} ${viewHalf * 2} ${viewHalf * 2}`}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={() => {
              setDragState(null);
              setIsDrawing(false);
              setDrawPts([]);
            }}
            onPointerLeave={() => {
              setHoverPt(null);
              if (dragState) setDragState(null);
            }}
          >
            <ChalkDefs idPrefix="muggu-main" themeId={design.floorTheme} />

            {/* Courtyard floor */}
            <rect
              data-floor-bg="true"
              x={-viewHalf}
              y={-viewHalf}
              width={viewHalf * 2}
              height={viewHalf * 2}
              fill="url(#muggu-main-floor-bg)"
            />

            {/* Subtle decorative courtyard border */}
            <rect
              x={-viewHalf + 14}
              y={-viewHalf + 14}
              width={(viewHalf - 14) * 2}
              height={(viewHalf - 14) * 2}
              rx={10}
              fill="none"
              stroke={theme.axisColor}
              strokeWidth={1.5}
              pointerEvents="none"
            />

            {/* 4-Fold & 45° Diagonal Guide Axes centered at active symmetry origin */}
            {(design.showAxes || symOrigin.x !== 0 || symOrigin.y !== 0) && (
              <g data-export-ignore="true" pointerEvents="none">
                <line
                  x1={-viewHalf}
                  y1={symOrigin.y * cellSize}
                  x2={viewHalf}
                  y2={symOrigin.y * cellSize}
                  stroke={symOrigin.x !== 0 || symOrigin.y !== 0 ? 'rgba(40, 166, 158, 0.5)' : theme.axisColor}
                  strokeWidth={1.3}
                  strokeDasharray="6 6"
                />
                <line
                  x1={symOrigin.x * cellSize}
                  y1={-viewHalf}
                  x2={symOrigin.x * cellSize}
                  y2={viewHalf}
                  stroke={symOrigin.x !== 0 || symOrigin.y !== 0 ? 'rgba(40, 166, 158, 0.5)' : theme.axisColor}
                  strokeWidth={1.3}
                  strokeDasharray="6 6"
                />
                <line
                  x1={symOrigin.x * cellSize - viewHalf * 2}
                  y1={symOrigin.y * cellSize - viewHalf * 2}
                  x2={symOrigin.x * cellSize + viewHalf * 2}
                  y2={symOrigin.y * cellSize + viewHalf * 2}
                  stroke={symOrigin.x !== 0 || symOrigin.y !== 0 ? 'rgba(40, 166, 158, 0.38)' : theme.axisColor}
                  strokeWidth={1.0}
                  strokeDasharray="4 6"
                />
                <line
                  x1={symOrigin.x * cellSize - viewHalf * 2}
                  y1={symOrigin.y * cellSize + viewHalf * 2}
                  x2={symOrigin.x * cellSize + viewHalf * 2}
                  y2={symOrigin.y * cellSize - viewHalf * 2}
                  stroke={symOrigin.x !== 0 || symOrigin.y !== 0 ? 'rgba(40, 166, 158, 0.38)' : theme.axisColor}
                  strokeWidth={1.0}
                  strokeDasharray="4 6"
                />
                {(symOrigin.x !== 0 || symOrigin.y !== 0) && (
                  <g>
                    <circle
                      cx={symOrigin.x * cellSize}
                      cy={symOrigin.y * cellSize}
                      r={10}
                      fill="rgba(40, 166, 158, 0.22)"
                      stroke="#28A69E"
                      strokeWidth={1.8}
                    />
                    <circle
                      cx={symOrigin.x * cellSize}
                      cy={symOrigin.y * cellSize}
                      r={3.2}
                      fill="#28A69E"
                    />
                  </g>
                )}
              </g>
            )}

            {/* Chukkalu Dot Grid */}
            {design.showDots && (
              <g pointerEvents="none">
                {dots.map((d, idx) => {
                  const isCenter = d.x === 0 && d.y === 0;
                  return (
                    <circle
                      key={idx}
                      cx={d.x * cellSize}
                      cy={d.y * cellSize}
                      r={isCenter ? 4.4 : 3.3}
                      fill={isCenter ? '#EAB32E' : theme.dotColor}
                      opacity={isCenter ? 0.9 : 0.72}
                    />
                  );
                })}
              </g>
            )}

            {/* Placed Composable Components + Direct Strokes */}
            <g filter={design.chalkTexture ? 'url(#muggu-main-chalk)' : undefined}>
              {design.placements.map((pl) => (
                <PlacementGroup
                  key={pl.id}
                  placement={pl}
                  componentMap={componentMap}
                  cellSize={cellSize}
                  baseStrokeWidth={3.8}
                  themeChalk={theme.chalk}
                  doubleAccent={theme.doubleAccent}
                  isSelected={!isPickingOrigin && mode === 'select' && selectedPlacementId === pl.id}
                  onSelect={(id, ev) => {
                    if (isPickingOrigin || mode !== 'select') return;
                    ev.stopPropagation();
                    setSelectedPlacementId(id);
                  }}
                  onStartDrag={handleStartDragPlacement}
                />
              ))}

              {design.directStrokes.map((ds) => {
                const ops = getSymmetryOps(ds.symmetry);
                const origin = ds.origin ?? { x: 0, y: 0 };
                return (
                  <g key={ds.id} pointerEvents="none">
                    {ops.map((op) => (
                      <g
                        key={op.id}
                        transform={symmetryOpAroundOriginSvgTransform(op, origin, cellSize)}
                      >
                        <StrokeSvg
                          stroke={ds.stroke}
                          cellSize={cellSize}
                          baseStrokeWidth={3.8}
                          chalkColor={theme.chalk}
                          doubleAccentColor={theme.doubleAccent}
                        />
                      </g>
                    ))}
                  </g>
                );
              })}
            </g>

            {/* Live Cyclic/Diagonal Ghost Preview around active symmetry origin */}
            {!isPickingOrigin && mode === 'stamp' && stampComp && hoverPt && (
              <g
                data-export-ignore="true"
                opacity={0.58}
                pointerEvents="none"
                transform={
                  symOrigin.x !== 0 || symOrigin.y !== 0
                    ? `translate(${symOrigin.x * cellSize}, ${symOrigin.y * cellSize})`
                    : undefined
                }
              >
                {getSymmetryOps(stampSymmetry).map((op) => (
                  <g key={op.id} transform={symmetryOpToSvgTransform(op)}>
                    <g
                      transform={`translate(${(hoverPt.x - symOrigin.x) * cellSize}, ${(hoverPt.y - symOrigin.y) * cellSize}) rotate(${stampRotation}) scale(${stampFlipX ? -stampScale : stampScale}, ${stampScale})`}
                    >
                      {stampComp.strokes.map((s) => (
                        <StrokeSvg
                          key={s.id}
                          stroke={s}
                          cellSize={cellSize}
                          baseStrokeWidth={3.6}
                          chalkColor={stampColor === 'theme' ? '#FDE49B' : stampColor}
                          doubleAccentColor={theme.doubleAccent}
                        />
                      ))}
                      <circle
                        cx={0}
                        cy={0}
                        r={4.5}
                        fill="#EAB32E"
                        opacity={0.85}
                      />
                    </g>
                  </g>
                ))}
              </g>
            )}

            {/* Live Freehand Chalk Draft with Symmetry around symOrigin */}
            {mode === 'draw' && drawPts.length >= 2 && (
              <g data-export-ignore="true" opacity={0.82} pointerEvents="none">
                {getSymmetryOps(drawSymmetry).map((op) => (
                  <g
                    key={op.id}
                    transform={symmetryOpAroundOriginSvgTransform(op, symOrigin, cellSize)}
                  >
                    <path
                      d={strokeToSvgPath(
                        { id: 'live', kind: 'smooth', points: drawPts },
                        cellSize
                      )}
                      fill="none"
                      stroke={drawColor === 'theme' ? theme.chalk : drawColor}
                      strokeWidth={3.8}
                      strokeLinecap="round"
                    />
                  </g>
                ))}
              </g>
            )}

            {/* Origin-pick crosshair preview */}
            {isPickingOrigin && hoverPt && (
              <g data-export-ignore="true" pointerEvents="none">
                <circle
                  cx={hoverPt.x * cellSize}
                  cy={hoverPt.y * cellSize}
                  r={11}
                  fill="rgba(40, 166, 158, 0.22)"
                  stroke="#28A69E"
                  strokeWidth={2}
                />
                <line
                  x1={hoverPt.x * cellSize - 15}
                  y1={hoverPt.y * cellSize}
                  x2={hoverPt.x * cellSize + 15}
                  y2={hoverPt.y * cellSize}
                  stroke="#28A69E"
                  strokeWidth={1.5}
                />
                <line
                  x1={hoverPt.x * cellSize}
                  y1={hoverPt.y * cellSize - 15}
                  x2={hoverPt.x * cellSize}
                  y2={hoverPt.y * cellSize + 15}
                  stroke="#28A69E"
                  strokeWidth={1.5}
                />
              </g>
            )}

            {/* Freehand endpoint snap indicators */}
            {mode === 'draw' && drawSnapEnds && hoverPt && (
              <g data-export-ignore="true" pointerEvents="none">
                {isDrawing && drawPts[0] && (
                  <circle
                    cx={drawPts[0].x * cellSize}
                    cy={drawPts[0].y * cellSize}
                    r={4.5}
                    fill="#EAB32E"
                    stroke="#2C1E18"
                    strokeWidth={1.3}
                  />
                )}
                <circle
                  cx={hoverPt.x * cellSize}
                  cy={hoverPt.y * cellSize}
                  r={5.2}
                  fill="none"
                  stroke="#EAB32E"
                  strokeWidth={1.6}
                />
              </g>
            )}
          </svg>
        </div>

        {/* Bottom Export & Share Footer */}
        <div className="canvas-footer-bar">
          <div className="footer-left-info">
            <span>
              {design.placements.length} layer{design.placements.length === 1 ? '' : 's'}
            </span>
            {hoverPt && (
              <span className="coord-pill">
                ({hoverPt.x.toFixed(1)}, {hoverPt.y.toFixed(1)})
              </span>
            )}
            {toast && <span className="toast-inline">{toast}</span>}
          </div>

          <div className="footer-actions">
            <button
              className="btn-ghost-sm"
              onClick={() => {
                onSaveMugguToGallery(design);
                showToast('Saved Muggu to My Gallery!');
              }}
            >
              <BookmarkPlus size={14} /> Save
            </button>
            <button className="btn-ghost-sm" onClick={handleExportSvg}>
              <Download size={14} /> SVG
            </button>
            <button className="btn-ghost-sm" onClick={handleExportPng}>
              <ImageIcon size={14} /> PNG
            </button>
            <button
              className="btn-primary-sm"
              onClick={() => onShareMuggu(design)}
            >
              <Share2 size={14} /> Share Muggu
            </button>
          </div>
        </div>
      </section>

      {/* RIGHT PANEL: Inspector, 4-Corner Mix & Match, and Layers */}
      <aside className={`studio-panel inspector-right ${mobilePanel === 'inspector' ? 'mobile-active' : ''}`}>
        {selectedPlacement ? (
          <div className="inspector-section">
            <div className="panel-header-row">
              <h3>
                {componentMap.get(selectedPlacement.componentId)?.name ?? 'Component'}
              </h3>
              <div className="icon-btn-group">
                <button
                  className="btn-icon-xs"
                  onClick={() => duplicateLayer(selectedPlacement.id)}
                  title="Duplicate Layer"
                >
                  <Copy size={13} />
                </button>
                <button
                  className="btn-icon-xs danger"
                  onClick={() => {
                    onChangeDesign((d) => ({
                      ...d,
                      placements: d.placements.filter(
                        (p) => p.id !== selectedPlacement.id
                      ),
                    }));
                    setSelectedPlacementId(null);
                  }}
                  title="Delete Layer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {/* Symmetry Mode */}
            <div className="control-section">
              <label className="control-label">Symmetry Pattern</label>
              <select
                className="full-select"
                value={selectedPlacement.symmetry}
                onChange={(e) =>
                  updateSelected({
                    symmetry: e.target.value as SymmetryMode,
                    slotOverrides: undefined,
                  })
                }
              >
                {(Object.keys(SYMMETRY_LABELS) as SymmetryMode[]).map((m) => (
                  <option key={m} value={m}>
                    {SYMMETRY_LABELS[m].label}
                  </option>
                ))}
              </select>
            </div>

            {/* 4-CORNER MIX & MATCH PANEL */}
            {selectedSymOps.length > 1 && (
              <div className="mixmatch-card">
                <button
                  className="mixmatch-header"
                  onClick={() => setExpandedMixMatch((v) => !v)}
                >
                  <span className="mixmatch-title">
                    <Shuffle size={14} /> Mix &amp; Match Corners ({selectedSymOps.length})
                  </span>
                  <span className="mixmatch-badge">
                    {selectedPlacement.slotOverrides
                      ? `${Object.keys(selectedPlacement.slotOverrides).length} custom`
                      : 'All cyclic'}
                  </span>
                </button>

                {expandedMixMatch && (
                  <div className="mixmatch-body">
                    <p className="mixmatch-hint">
                      Keep 4× cyclic alignment while swapping any corner to a different component or color.
                    </p>
                    <div className="mixmatch-quick-row">
                      {selectedPlacement.symmetry === 'cyclic-4' && (
                        <button
                          className="btn-ghost-xs"
                          onClick={handleQuickAlternateCorners}
                          title="Alternate 0°/180° with 90°/270°"
                        >
                          Alternate A/B
                        </button>
                      )}
                      {selectedPlacement.slotOverrides && (
                        <button
                          className="btn-ghost-xs"
                          onClick={() => updateSelected({ slotOverrides: undefined })}
                        >
                          Reset All
                        </button>
                      )}
                      <button
                        className="btn-ghost-xs"
                        onClick={handleSplitIntoIndependentLayers}
                        title="Unlink into independent layers"
                      >
                        <Unlink size={11} /> Split {selectedSymOps.length}
                      </button>
                    </div>

                    <div className="slot-list">
                      {selectedSymOps.map((op) => {
                        const ov = selectedPlacement.slotOverrides?.[op.id];
                        const isHidden = Boolean(ov?.hidden);
                        return (
                          <div
                            key={op.id}
                            className={`slot-row ${ov ? 'overridden' : ''} ${isHidden ? 'slot-hidden' : ''}`}
                          >
                            <div className="slot-row-top">
                              <span className="slot-label">
                                {SLOT_NICE_LABELS[op.id] ?? op.id}
                              </span>
                              <div className="slot-mini-actions">
                                <button
                                  className="slot-btn"
                                  title="Rotate this corner +90°"
                                  onClick={() =>
                                    updateSlotOverride(op.id, {
                                      extraRotation: ((ov?.extraRotation ?? 0) + 90) % 360,
                                    })
                                  }
                                >
                                  <RotateCw size={11} />
                                </button>
                                <button
                                  className="slot-btn"
                                  title={isHidden ? 'Show corner' : 'Hide corner'}
                                  onClick={() =>
                                    updateSlotOverride(op.id, { hidden: !isHidden })
                                  }
                                >
                                  {isHidden ? <EyeOff size={11} /> : <Eye size={11} />}
                                </button>
                              </div>
                            </div>
                            <div className="slot-row-controls">
                              <select
                                className="slot-comp-select"
                                value={ov?.componentId ?? '__primary__'}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  updateSlotOverride(op.id, {
                                    componentId: val === '__primary__' ? undefined : val,
                                  });
                                }}
                              >
                                <option value="__primary__">Same as primary</option>
                                {components.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                              <select
                                className="slot-color-select"
                                value={ov?.color ?? 'theme'}
                                onChange={(e) =>
                                  updateSlotOverride(op.id, { color: e.target.value })
                                }
                                title="Corner color override"
                              >
                                <option value="theme">Color</option>
                                {RANGOLI_PALETTE.filter((c) => c.hex !== 'theme').map((c) => (
                                  <option key={c.id} value={c.hex}>
                                    {c.name.split(' ')[0]}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Position, Symmetry Origin, Rotation, Scale */}
            <div className="control-section">
              <div className="field-row-2">
                <label className="field-label compact">
                  <span>X (dots)</span>
                  <input
                    type="number"
                    step={0.25}
                    value={selectedPlacement.x}
                    onChange={(e) =>
                      updateSelected({ x: parseFloat(e.target.value) || 0 })
                    }
                  />
                </label>
                <label className="field-label compact">
                  <span>Y (dots)</span>
                  <input
                    type="number"
                    step={0.25}
                    value={selectedPlacement.y}
                    onChange={(e) =>
                      updateSelected({ y: parseFloat(e.target.value) || 0 })
                    }
                  />
                </label>
              </div>
            </div>

            {selectedPlacement.symmetry !== 'none' && (
              <div className="control-section">
                <div className="slider-header">
                  <label className="control-label">Symmetry Origin</label>
                  <div className="origin-inline-actions">
                    {(symOrigin.x !== (selectedPlacement.originX ?? 0) ||
                      symOrigin.y !== (selectedPlacement.originY ?? 0)) && (
                      <button
                        type="button"
                        className="btn-ghost-xs"
                        onClick={() =>
                          updateSelected({
                            originX: symOrigin.x !== 0 ? symOrigin.x : undefined,
                            originY: symOrigin.y !== 0 ? symOrigin.y : undefined,
                          })
                        }
                        title="Align this layer's symmetry center to the current canvas origin"
                      >
                        Use ({symOrigin.x},{symOrigin.y})
                      </button>
                    )}
                    {((selectedPlacement.originX ?? 0) !== 0 ||
                      (selectedPlacement.originY ?? 0) !== 0) && (
                      <button
                        type="button"
                        className="btn-ghost-xs"
                        onClick={() =>
                          updateSelected({ originX: undefined, originY: undefined })
                        }
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
                <div className="field-row-2">
                  <label className="field-label compact">
                    <span>Origin X</span>
                    <input
                      type="number"
                      step={0.25}
                      value={selectedPlacement.originX ?? 0}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value) || 0;
                        updateSelected({ originX: v === 0 ? undefined : v });
                      }}
                    />
                  </label>
                  <label className="field-label compact">
                    <span>Origin Y</span>
                    <input
                      type="number"
                      step={0.25}
                      value={selectedPlacement.originY ?? 0}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value) || 0;
                        updateSelected({ originY: v === 0 ? undefined : v });
                      }}
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="control-section">
              <div className="slider-header">
                <label className="control-label">Rotation</label>
                <span className="slider-val">{selectedPlacement.rotation}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={345}
                step={15}
                value={selectedPlacement.rotation}
                onChange={(e) =>
                  updateSelected({ rotation: parseInt(e.target.value, 10) })
                }
              />
            </div>

            <div className="control-section">
              <div className="slider-header">
                <label className="control-label">Scale</label>
                <span className="slider-val">{selectedPlacement.scale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.2}
                step={0.05}
                value={selectedPlacement.scale}
                onChange={(e) =>
                  updateSelected({ scale: parseFloat(e.target.value) })
                }
              />
            </div>

            <div className="control-section inline-toggles">
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={selectedPlacement.flipX}
                  onChange={(e) => updateSelected({ flipX: e.target.checked })}
                />
                <span>Flip X</span>
              </label>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={Boolean(selectedPlacement.doubleLine)}
                  onChange={(e) => updateSelected({ doubleLine: e.target.checked })}
                />
                <span>Double chalk</span>
              </label>
            </div>

            <div className="control-section">
              <label className="control-label">Primary Chalk Color</label>
              <div className="swatch-row">
                {RANGOLI_PALETTE.map((c) => (
                  <button
                    key={c.id}
                    title={c.name}
                    className={`color-swatch ${selectedPlacement.color === c.hex ? 'active' : ''}`}
                    style={{ background: c.hex === 'theme' ? theme.chalk : c.hex }}
                    onClick={() => updateSelected({ color: c.hex })}
                  />
                ))}
              </div>
            </div>

            <div className="control-section">
              <label className="control-label">Fill Tint Override</label>
              <div className="swatch-row">
                {FILL_PALETTE.map((c) => {
                  const active = (selectedPlacement.fillOverride ?? 'none') === c.hex;
                  return (
                    <button
                      key={c.id}
                      title={c.name}
                      className={`color-swatch ${active ? 'active' : ''} ${c.hex === 'none' ? 'swatch-none' : ''}`}
                      style={{ background: c.hex === 'none' ? 'transparent' : c.hex }}
                      onClick={() =>
                        updateSelected({
                          fillOverride: c.hex === 'none' ? undefined : c.hex,
                        })
                      }
                    />
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="inspector-empty">
            <Stamp size={22} className="muted-icon" />
            <p>
              Pick a component on the left to stamp with <strong>4× Cyclic</strong> symmetry, or click any component on the canvas to adjust or <strong>Mix &amp; Match</strong> its 4 corners.
            </p>
          </div>
        )}

        <div className="divider-line" />

        {/* LAYERS LIST */}
        <div className="layers-section">
          <div className="panel-header-row">
            <h3>
              <Layers size={14} /> Layers ({design.placements.length})
            </h3>
            {design.placements.length > 0 && (
              <button
                className="btn-ghost-xs danger-text"
                onClick={() => {
                  onChangeDesign((d) => ({
                    ...d,
                    placements: [],
                    directStrokes: [],
                  }));
                  setSelectedPlacementId(null);
                }}
              >
                Clear All
              </button>
            )}
          </div>

          <div className="layer-list">
            {[...design.placements].reverse().map((pl) => {
              const comp = componentMap.get(pl.componentId);
              const isSel = selectedPlacementId === pl.id;
              const hasMix = Boolean(
                pl.slotOverrides && Object.keys(pl.slotOverrides).length > 0
              );
              return (
                <div
                  key={pl.id}
                  className={`layer-item ${isSel ? 'active' : ''} ${!pl.visible ? 'hidden-layer' : ''}`}
                  onClick={() => {
                    setMode('select');
                    setSelectedPlacementId(pl.id);
                  }}
                >
                  <div className="layer-main">
                    <span className="layer-name">{comp?.name ?? 'Unknown'}</span>
                    <span className="layer-sub">
                      {SYMMETRY_LABELS[pl.symmetry].short}
                      {hasMix ? ' • Mix & Match' : ''}
                    </span>
                  </div>
                  <div className="layer-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      title="Move Up"
                      onClick={() => moveLayer(pl.id, 1)}
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      title="Move Down"
                      onClick={() => moveLayer(pl.id, -1)}
                    >
                      <ArrowDown size={12} />
                    </button>
                    <button
                      title={pl.visible ? 'Hide' : 'Show'}
                      onClick={() =>
                        onChangeDesign((d) => ({
                          ...d,
                          placements: d.placements.map((p) =>
                            p.id === pl.id ? { ...p, visible: !p.visible } : p
                          ),
                        }))
                      }
                    >
                      {pl.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                    </button>
                  </div>
                </div>
              );
            })}

            {design.directStrokes.length > 0 && (
              <div className="layer-item direct-layer">
                <div className="layer-main">
                  <span className="layer-name">
                    Freehand Chalk ({design.directStrokes.length})
                  </span>
                  <span className="layer-sub">Direct strokes</span>
                </div>
                <div className="layer-actions">
                  <button
                    title="Clear freehand strokes"
                    onClick={() =>
                      onChangeDesign((d) => ({ ...d, directStrokes: [] }))
                    }
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};
