import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Crosshair,
  Download,
  Eye,
  Layers,
  Magnet,
  MousePointer2,
  Move,
  PaintBucket,
  PenTool,
  Pipette,
  RotateCcw,
  Shapes,
  Share2,
  Sparkles,
  Spline,
  Trash2,
  Undo2,
  Waypoints,
  X,
} from 'lucide-react';
import type {
  ComponentCategory,
  FloorThemeId,
  MugguComponent,
  Point,
  ReferenceUnderlay,
  Stroke,
  SymmetryMode,
} from '../types/muggu';
import {
  applySymmetryOpAroundOrigin,
  getMinorSnapTileDots,
  getSymmetryOps,
  simplifyPoints,
  snapPoint,
  strokeToSvgPath,
  symmetryOpAroundOriginSvgTransform,
  symmetryOpToSvgTransform,
  uid,
} from '../utils/geometry';
import {
  applyBucketFillToStrokes,
  computeBucketFillPolygon,
  createShapePoints,
  hitTestStroke,
  loadUnderlayPixelCache,
  sampleUnderlayColor,
  snapGridPointToInkRidge,
  type BuilderShapeKind,
  type UnderlayPixelCache,
} from '../utils/traceAssist';
import { FILL_PALETTE, FLOOR_THEMES, RANGOLI_PALETTE } from '../utils/themes';
import { ChalkDefs, StrokeSvg } from './MugguRenderer';
import {
  ReferenceUnderlayControl,
  ReferenceUnderlaySvgLayer,
} from './ReferenceUnderlayControl';

type BuilderTool =
  | 'select'
  | 'smooth'
  | 'polyline'
  | 'shape'
  | 'bucket'
  | 'freehand'
  | 'dot'
  | 'eyedropper';

type LocalMirror =
  | 'none'
  | 'mirror-x'
  | 'mirror-y'
  | 'diag-1'
  | 'diag-2'
  | 'diag-xy'
  | 'cyclic-4'
  | 'cyclic-8';

interface ComponentBuilderProps {
  initialComponent: MugguComponent | null;
  floorTheme: FloorThemeId;
  underlay: ReferenceUnderlay | null;
  onChangeUnderlay: (next: ReferenceUnderlay | null) => void;
  onSaveComponent: (component: MugguComponent, openInStudio: boolean) => void;
  onShareComponent: (component: MugguComponent) => void;
  onDownloadComponentJson: (component: MugguComponent) => void;
}

const CATEGORIES: { id: ComponentCategory; label: string }[] = [
  { id: 'petal', label: 'Petal (రేకు)' },
  { id: 'melika', label: 'Melika Loop (మెలిక)' },
  { id: 'motif', label: 'Motif' },
  { id: 'corner', label: 'Corner (మూల)' },
  { id: 'border', label: 'Border (అంచు)' },
  { id: 'center', label: 'Center (పీట)' },
  { id: 'custom', label: 'Custom' },
];

export const ComponentBuilder: React.FC<ComponentBuilderProps> = ({
  initialComponent,
  floorTheme,
  underlay,
  onChangeUnderlay,
  onSaveComponent,
  onShareComponent,
  onDownloadComponentJson,
}) => {
  const theme = FLOOR_THEMES[floorTheme] ?? FLOOR_THEMES.kavi;

  const [editingId, setEditingId] = useState<string>(
    initialComponent && !initialComponent.builtIn ? initialComponent.id : uid('comp')
  );
  const [name, setName] = useState(
    initialComponent
      ? initialComponent.builtIn
        ? `${initialComponent.name} (Remix)`
        : initialComponent.name
      : 'My Muggu Motif'
  );
  const [indicName, setIndicName] = useState(initialComponent?.indicName ?? '');
  const [category, setCategory] = useState<ComponentCategory>(
    initialComponent?.category ?? 'petal'
  );
  const [author, setAuthor] = useState(
    initialComponent && !initialComponent.builtIn ? initialComponent.author : 'Artist'
  );
  const [description, setDescription] = useState(
    initialComponent?.description ?? 'Custom composable Chukkala Muggu component.'
  );
  const [tagsText, setTagsText] = useState(
    initialComponent?.tags.join(', ') ?? 'custom, muggu'
  );
  const initialCols =
    initialComponent?.gridCols ?? (initialComponent ? initialComponent.gridRadius * 2 + 1 : 5);
  const initialRows =
    initialComponent?.gridRows ?? (initialComponent ? initialComponent.gridRadius * 2 + 1 : 5);
  const [patchCols, setPatchCols] = useState<number>(initialCols);
  const [patchRows, setPatchRows] = useState<number>(initialRows);
  const [linkSquarePatch, setLinkSquarePatch] = useState<boolean>(initialCols === initialRows);
  const [showPatchDots, setShowPatchDots] = useState<boolean>(true);
  const [strokes, setStrokes] = useState<Stroke[]>(
    initialComponent ? initialComponent.strokes.map((s) => ({ ...s, points: [...s.points] })) : []
  );
  const [undoStack, setUndoStack] = useState<Stroke[][]>([]);

  // Drawing controls
  const [tool, setTool] = useState<BuilderTool>('smooth');
  const [prevToolBeforeEyedropper, setPrevToolBeforeEyedropper] = useState<BuilderTool>('smooth');
  const [shapeKind, setShapeKind] = useState<BuilderShapeKind>('oval');
  const [eyedropperTarget, setEyedropperTarget] = useState<'fill' | 'stroke'>('fill');
  const [snapStep, setSnapStep] = useState<number>(0.25);
  const [showSnapDots, setShowSnapDots] = useState<boolean>(true);
  const [magneticInkSnap, setMagneticInkSnap] = useState<boolean>(false);
  const [freehandSnapEndpointsOnly, setFreehandSnapEndpointsOnly] = useState<boolean>(true);
  const [localMirror, setLocalMirror] = useState<LocalMirror>('mirror-x');
  const [symOrigin, setSymOrigin] = useState<Point>({ x: 0, y: 0 });
  const [isPickingOrigin, setIsPickingOrigin] = useState<boolean>(false);
  const [strokeColor, setStrokeColor] = useState<string>('inherit');
  const [fillColor, setFillColor] = useState<string>('none');
  const [strokeWidth, setStrokeWidth] = useState<number>(1.1);
  const [closePath, setClosePath] = useState<boolean>(false);
  const [doubleLine, setDoubleLine] = useState<boolean>(false);

  // Underlay interactive alignment & pixel cache
  const [isMovingPhoto, setIsMovingPhoto] = useState<boolean>(false);
  const [photoDrag, setPhotoDrag] = useState<{
    startPt: Point;
    origOffsetX: number;
    origOffsetY: number;
    origRotation: number;
    rotateMode: boolean;
  } | null>(null);
  const [isPeekingPhoto, setIsPeekingPhoto] = useState<boolean>(false);
  const [pixelCache, setPixelCache] = useState<UnderlayPixelCache | null>(null);

  // Selection & point editing state
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [selectedVertexIdx, setSelectedVertexIdx] = useState<number | null>(null);
  const [vertexDrag, setVertexDrag] = useState<{
    strokeId: string;
    vertexIdx: number;
    snapshotPushed: boolean;
  } | null>(null);
  const [bodyDrag, setBodyDrag] = useState<{
    strokeId: string;
    startPt: Point;
    origPoints: Point[];
    snapshotPushed: boolean;
  } | null>(null);

  // Interactive draft states
  const [draftPoints, setDraftPoints] = useState<Point[]>([]);
  const [hoverPt, setHoverPt] = useState<Point | null>(null);
  const [hoverInkSnapped, setHoverInkSnapped] = useState<boolean>(false);
  const [dragOrigin, setDragOrigin] = useState<Point | null>(null);
  const [freehandPts, setFreehandPts] = useState<Point[]>([]);
  const [isDrawingFreehand, setIsDrawingFreehand] = useState(false);

  // Live 4x cyclic preview controls
  const [previewSym, setPreviewSym] = useState<SymmetryMode>('cyclic-4');
  const [previewOffset, setPreviewOffset] = useState<number>(2.0);
  const [previewRot, setPreviewRot] = useState<number>(0);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [mobilePanel, setMobilePanel] = useState<'tools' | 'preview'>('tools');
  const savedToastTimerRef = useRef<number | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);

  const showToast = (msg: string) => {
    setSavedToast(msg);
    if (savedToastTimerRef.current !== null) {
      window.clearTimeout(savedToastTimerRef.current);
    }
    savedToastTimerRef.current = window.setTimeout(() => setSavedToast(null), 2600);
  };

  useEffect(() => {
    return () => {
      if (savedToastTimerRef.current !== null) {
        window.clearTimeout(savedToastTimerRef.current);
      }
    };
  }, []);

  // Load offscreen pixel cache whenever reference photo changes (for Eyedropper & Magnetic Ink Snap)
  useEffect(() => {
    let cancelled = false;
    if (!underlay?.dataUrl) {
      setPixelCache(null);
      setIsMovingPhoto(false);
      return;
    }
    void loadUnderlayPixelCache(underlay.dataUrl).then((cache) => {
      if (!cancelled) setPixelCache(cache);
    });
    return () => {
      cancelled = true;
    };
  }, [underlay?.dataUrl]);

  const cellSize = 64;
  const patchSpanDots = Math.max(2, Math.max(patchCols - 1, patchRows - 1));
  const maxHalfDim = Math.max((patchCols - 1) / 2, (patchRows - 1) / 2, 1.5);
  const viewHalf = (maxHalfDim + 0.95) * cellSize;

  // Reset editor when user selects a different component to edit/fork
  useEffect(() => {
    if (!initialComponent) return;
    setEditingId(initialComponent.builtIn ? uid('comp') : initialComponent.id);
    setName(
      initialComponent.builtIn
        ? `${initialComponent.name} (Remix)`
        : initialComponent.name
    );
    setIndicName(initialComponent.indicName ?? '');
    setCategory(initialComponent.category);
    setAuthor(initialComponent.builtIn ? 'Artist' : initialComponent.author);
    setDescription(initialComponent.description);
    setTagsText(initialComponent.tags.join(', '));
    const nextCols = initialComponent.gridCols ?? initialComponent.gridRadius * 2 + 1;
    const nextRows = initialComponent.gridRows ?? initialComponent.gridRadius * 2 + 1;
    setPatchCols(nextCols);
    setPatchRows(nextRows);
    setLinkSquarePatch(nextCols === nextRows);
    setStrokes(initialComponent.strokes.map((s) => ({ ...s, points: [...s.points] })));
    setUndoStack([]);
    setDraftPoints([]);
    setDragOrigin(null);
    setFreehandPts([]);
    setIsDrawingFreehand(false);
    setSymOrigin({ x: 0, y: 0 });
    setIsPickingOrigin(false);
    setSelectedStrokeId(null);
    setSelectedVertexIdx(null);
  }, [initialComponent]);

  const clampPatchDim = (val: number) => Math.max(1, Math.min(19, Math.round(val)));

  const updatePatchCols = (next: number) => {
    const c = clampPatchDim(next);
    setPatchCols(c);
    if (linkSquarePatch) setPatchRows(c);
  };

  const updatePatchRows = (next: number) => {
    const r = clampPatchDim(next);
    setPatchRows(r);
    if (linkSquarePatch) setPatchCols(r);
  };

  const allPatchDots = useMemo(() => {
    const arr: Point[] = [];
    const xHalf = (patchCols - 1) / 2;
    const yHalf = (patchRows - 1) / 2;
    for (let r = 0; r < patchRows; r++) {
      for (let c = 0; c < patchCols; c++) {
        arr.push({
          x: Number((c - xHalf).toFixed(3)),
          y: Number((r - yHalf).toFixed(3)),
        });
      }
    }
    return arr;
  }, [patchCols, patchRows]);

  const dots = useMemo(
    () => (showPatchDots ? allPatchDots : []),
    [showPatchDots, allPatchDots]
  );

  const selectedStroke = useMemo(
    () => strokes.find((s) => s.id === selectedStrokeId) ?? null,
    [strokes, selectedStrokeId]
  );

  const getLocalMirrorOps = (mode: LocalMirror) => {
    switch (mode) {
      case 'mirror-x':
        return [
          { id: 'id', angleDeg: 0, scaleX: 1, scaleY: 1 },
          { id: 'mx', angleDeg: 0, scaleX: -1, scaleY: 1 },
        ];
      case 'mirror-y':
        return [
          { id: 'id', angleDeg: 0, scaleX: 1, scaleY: 1 },
          { id: 'my', angleDeg: 0, scaleX: 1, scaleY: -1 },
        ];
      case 'diag-1':
        return getSymmetryOps('mirror-diag-1');
      case 'diag-2':
        return getSymmetryOps('mirror-diag-2');
      case 'diag-xy':
        return getSymmetryOps('mirror-diag-xy');
      case 'cyclic-4':
        return getSymmetryOps('cyclic-4');
      case 'cyclic-8':
        return getSymmetryOps('cyclic-8');
      default:
        return [{ id: 'id', angleDeg: 0, scaleX: 1, scaleY: 1 }];
    }
  };

  const recordUndoSnapshot = () => {
    setUndoStack((prev) => [
      ...prev.slice(-24),
      strokes.map((s) => ({ ...s, points: s.points.map((p) => ({ ...p })) })),
    ]);
  };

  const pushStrokes = (newStrokes: Stroke[]) => {
    recordUndoSnapshot();
    setStrokes((prev) => [...prev, ...newStrokes]);
  };

  const commitWithMirror = (baseStroke: Stroke) => {
    const ops = getLocalMirrorOps(localMirror);
    const created: Stroke[] = ops.map((op, idx) => ({
      ...baseStroke,
      id: idx === 0 ? baseStroke.id : uid('st'),
      points: baseStroke.points.map((p) => {
        const tp = applySymmetryOpAroundOrigin(p, op, symOrigin);
        const out: Point = { x: Number(tp.x.toFixed(3)), y: Number(tp.y.toFixed(3)) };
        if (p.corner) out.corner = true;
        return out;
      }),
    }));
    pushStrokes(created);
  };

  const updateSelectedStroke = (patch: Partial<Stroke>, recordUndo = true) => {
    if (!selectedStrokeId) return;
    if (recordUndo) recordUndoSnapshot();
    setStrokes((prev) =>
      prev.map((s) => (s.id === selectedStrokeId ? { ...s, ...patch } : s))
    );
  };

  const moveStrokeOrder = (id: string, dir: -1 | 1) => {
    const idx = strokes.findIndex((s) => s.id === id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= strokes.length) return;
    recordUndoSnapshot();
    const next = [...strokes];
    const [item] = next.splice(idx, 1);
    next.splice(targetIdx, 0, item);
    setStrokes(next);
  };

  const deleteStroke = (id: string) => {
    recordUndoSnapshot();
    setStrokes((prev) => prev.filter((s) => s.id !== id));
    if (selectedStrokeId === id) {
      setSelectedStrokeId(null);
      setSelectedVertexIdx(null);
    }
  };

  const duplicateSelectedStroke = () => {
    if (!selectedStroke) return;
    const copy: Stroke = {
      ...selectedStroke,
      id: uid('st'),
      points: selectedStroke.points.map((p) => ({
        x: Number((p.x + 0.25).toFixed(3)),
        y: Number((p.y + 0.25).toFixed(3)),
      })),
    };
    pushStrokes([copy]);
    setSelectedStrokeId(copy.id);
    setSelectedVertexIdx(null);
  };

  const clientToRawGrid = (e: React.PointerEvent | React.MouseEvent): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    return {
      x: (nx * viewHalf) / cellSize,
      y: (ny * viewHalf) / cellSize,
    };
  };

  const clientToGridWithAssist = (
    e: React.PointerEvent | React.MouseEvent,
    customSnap?: number,
    allowInkSnap = true
  ): { pt: Point; inkSnapped: boolean } => {
    const raw = clientToRawGrid(e);
    if (allowInkSnap && magneticInkSnap && pixelCache && underlay?.visible) {
      const inkPt = snapGridPointToInkRidge(pixelCache, raw, underlay, patchSpanDots, 0.26);
      if (inkPt.x !== raw.x || inkPt.y !== raw.y) {
        return { pt: inkPt, inkSnapped: true };
      }
    }
    return { pt: snapPoint(raw, customSnap ?? snapStep), inkSnapped: false };
  };

  const freehandEndSnapStep = snapStep > 0 ? snapStep : 0.5;
  const activeSnapGridStep =
    snapStep > 0
      ? snapStep
      : tool === 'freehand' && freehandSnapEndpointsOnly
      ? freehandEndSnapStep
      : 0;
  const minorSnapPatternId = `builder-snap-${String(activeSnapGridStep).replace('.', '_')}-${floorTheme}`;
  const minorSnapTileDots = useMemo(
    () =>
      showSnapDots && activeSnapGridStep > 0
        ? getMinorSnapTileDots(activeSnapGridStep, cellSize)
        : [],
    [showSnapDots, activeSnapGridStep, cellSize]
  );
  const minorGridHalfPx =
    activeSnapGridStep > 0
      ? Math.floor((viewHalf / cellSize - 0.12) / activeSnapGridStep) *
          activeSnapGridStep *
          cellSize +
        4
      : 0;

  const finishMultiPointDraft = (forceClose = false) => {
    if (draftPoints.length < 2) {
      setDraftPoints([]);
      return;
    }
    const isClosed = forceClose || closePath;
    const stroke: Stroke = {
      id: uid('st'),
      kind: isClosed && fillColor !== 'none' ? 'polygon' : tool === 'polyline' ? 'polyline' : 'smooth',
      smooth: tool !== 'polyline',
      closed: isClosed,
      points: draftPoints,
      color: strokeColor,
      fill: isClosed ? fillColor : 'none',
      width: strokeWidth,
      doubleLine,
    };
    commitWithMirror(stroke);
    setDraftPoints([]);
  };

  // Keyboard shortcuts
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT')
    ) {
      return;
    }

    if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey && underlay) {
      setIsPeekingPhoto(true);
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      handleUndo();
      return;
    }

    if (e.key === 'Escape') {
      if (isPickingOrigin) {
        e.preventDefault();
        setIsPickingOrigin(false);
        return;
      }
      if (isMovingPhoto) {
        e.preventDefault();
        setIsMovingPhoto(false);
        return;
      }
      if (draftPoints.length > 0) {
        e.preventDefault();
        setDraftPoints([]);
        return;
      }
      if (tool === 'eyedropper') {
        e.preventDefault();
        setTool(prevToolBeforeEyedropper);
        return;
      }
      if (selectedStrokeId) {
        setSelectedStrokeId(null);
        setSelectedVertexIdx(null);
      }
      return;
    }

    if (tool === 'select' && selectedStroke && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      if (
        selectedVertexIdx !== null &&
        selectedStroke.kind !== 'dot' &&
        selectedStroke.points.length > 2
      ) {
        recordUndoSnapshot();
        setStrokes((prev) =>
          prev.map((s) =>
            s.id === selectedStroke.id
              ? { ...s, points: s.points.filter((_, i) => i !== selectedVertexIdx) }
              : s
          )
        );
        setSelectedVertexIdx(null);
      } else {
        deleteStroke(selectedStroke.id);
      }
      return;
    }

    if (tool === 'smooth' || tool === 'polyline') {
      if ((e.key === 'Enter' || e.key === ' ') && draftPoints.length >= 2) {
        e.preventDefault();
        finishMultiPointDraft(false);
        return;
      }
      if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey && draftPoints.length >= 2) {
        e.preventDefault();
        finishMultiPointDraft(true);
        return;
      }
      if (e.key === 'Backspace' && draftPoints.length > 0) {
        e.preventDefault();
        setDraftPoints((prev) => prev.slice(0, -1));
        return;
      }
    }
  };

  useEffect(() => {
    const downListener = (e: KeyboardEvent) => keyHandlerRef.current(e);
    const upListener = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h') {
        setIsPeekingPhoto(false);
      }
    };
    window.addEventListener('keydown', downListener, true);
    window.addEventListener('keyup', upListener, true);
    return () => {
      window.removeEventListener('keydown', downListener, true);
      window.removeEventListener('keyup', upListener, true);
    };
  }, []);

  const handleSvgWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (!isMovingPhoto || !underlay) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.07 : 1 / 1.07;
    const nextScale = Number(Math.max(0.25, Math.min(12, underlay.scale * factor)).toFixed(3));
    onChangeUnderlay({ ...underlay, scale: nextScale, visible: true });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const rawPt = clientToRawGrid(e);

    // 1. Direct canvas photo pan / Shift-rotate
    if (isMovingPhoto && underlay) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setPhotoDrag({
        startPt: rawPt,
        origOffsetX: underlay.offsetX,
        origOffsetY: underlay.offsetY,
        origRotation: underlay.rotation,
        rotateMode: e.shiftKey,
      });
      return;
    }

    const { pt } = clientToGridWithAssist(e);

    // 3. Shift temporary symmetry origin
    if (isPickingOrigin) {
      setSymOrigin(pt);
      setIsPickingOrigin(false);
      return;
    }

    // 4. Photo Eyedropper color sampling
    if (tool === 'eyedropper') {
      if (!pixelCache || !underlay) {
        showToast('Load a Trace Photo first to sample colors.');
        setTool(prevToolBeforeEyedropper);
        return;
      }
      const sampled = sampleUnderlayColor(pixelCache, rawPt, underlay, patchSpanDots);
      if (sampled) {
        if (eyedropperTarget === 'fill') {
          setFillColor(sampled.fillRgba);
          if (selectedStrokeId) {
            updateSelectedStroke({ fill: sampled.fillRgba });
          }
          showToast(`Sampled fill ${sampled.hex}`);
        } else {
          setStrokeColor(sampled.hex);
          if (selectedStrokeId) {
            updateSelectedStroke({ color: sampled.hex });
          }
          showToast(`Sampled line ${sampled.hex}`);
        }
        setTool(prevToolBeforeEyedropper);
      } else {
        showToast('Click directly inside the reference photo to sample color.');
      }
      return;
    }

    // 5. Select & Edit Points tool
    if (tool === 'select') {
      if (selectedStroke) {
        // First hit-test existing vertices (Shift+Click toggles Sharp Corner <-> Smooth)
        for (let i = 0; i < selectedStroke.points.length; i++) {
          const vp = selectedStroke.points[i];
          if (Math.hypot(rawPt.x - vp.x, rawPt.y - vp.y) <= 0.24) {
            setSelectedVertexIdx(i);
            if (e.shiftKey && selectedStroke.kind !== 'dot') {
              recordUndoSnapshot();
              setStrokes((prev) =>
                prev.map((s) =>
                  s.id === selectedStroke.id
                    ? {
                        ...s,
                        points: s.points.map((p, idx) =>
                          idx === i
                            ? p.corner
                              ? { x: p.x, y: p.y }
                              : { x: p.x, y: p.y, corner: true }
                            : p
                        ),
                      }
                    : s
                )
              );
              return;
            }
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setVertexDrag({ strokeId: selectedStroke.id, vertexIdx: i, snapshotPushed: false });
            return;
          }
        }
        // Next hit-test segment midpoints to insert a vertex
        if (selectedStroke.kind !== 'dot' && selectedStroke.points.length >= 2) {
          const n = selectedStroke.points.length;
          const segCount = selectedStroke.closed || selectedStroke.kind === 'polygon' ? n : n - 1;
          for (let i = 0; i < segCount; i++) {
            const a = selectedStroke.points[i];
            const b = selectedStroke.points[(i + 1) % n];
            const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            if (Math.hypot(rawPt.x - mid.x, rawPt.y - mid.y) <= 0.18) {
              recordUndoSnapshot();
              const insertAt = i + 1;
              const newPt = { x: Number(mid.x.toFixed(3)), y: Number(mid.y.toFixed(3)) };
              setStrokes((prev) =>
                prev.map((s) => {
                  if (s.id !== selectedStroke.id) return s;
                  const pts = [...s.points];
                  pts.splice(insertAt, 0, newPt);
                  return { ...s, points: pts };
                })
              );
              e.currentTarget.setPointerCapture?.(e.pointerId);
              setSelectedVertexIdx(insertAt);
              setVertexDrag({
                strokeId: selectedStroke.id,
                vertexIdx: insertAt,
                snapshotPushed: true,
              });
              return;
            }
          }
        }
      }

      // Hit-test strokes top-to-bottom
      for (let i = strokes.length - 1; i >= 0; i--) {
        if (hitTestStroke(rawPt, strokes[i], 0.24)) {
          const hit = strokes[i];
          setSelectedStrokeId(hit.id);
          setSelectedVertexIdx(null);
          e.currentTarget.setPointerCapture?.(e.pointerId);
          setBodyDrag({
            strokeId: hit.id,
            startPt: pt,
            origPoints: hit.points.map((p) => ({ ...p })),
            snapshotPushed: false,
          });
          return;
        }
      }

      setSelectedStrokeId(null);
      setSelectedVertexIdx(null);
      return;
    }

    // 5b. Paint Bucket (Fill enclosed region formed by any strokes)
    if (tool === 'bucket') {
      const res = computeBucketFillPolygon(strokes, rawPt, viewHalf, cellSize, 4.2);
      if (!res.ok) {
        showToast(
          res.reason === 'empty'
            ? 'Draw enclosing lines or curves first, then click inside to fill.'
            : res.reason === 'on-line'
            ? 'Click inside the open area rather than directly on a line.'
            : 'Area is open — close any gap between strokes to fill.'
        );
        return;
      }
      recordUndoSnapshot();
      setStrokes((prev) =>
        applyBucketFillToStrokes(prev, res, fillColor, getLocalMirrorOps(localMirror), symOrigin)
      );
      showToast(fillColor === 'none' ? 'Cleared fill from region' : 'Filled enclosed region!');
      return;
    }

    // 6. Accent Dot
    if (tool === 'dot') {
      commitWithMirror({
        id: uid('dot'),
        kind: 'dot',
        points: [pt],
        color: strokeColor === 'inherit' ? '#EAB32E' : strokeColor,
        radius: 0.14,
      });
      return;
    }

    // 7. One-drag shape primitives (oval, circle, spiral)
    if (tool === 'shape') {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDragOrigin(pt);
      setHoverPt(pt);
      return;
    }

    // 9. Freehand
    if (tool === 'freehand') {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const startPt = freehandSnapEndpointsOnly
        ? clientToGridWithAssist(e, freehandEndSnapStep).pt
        : pt;
      setIsDrawingFreehand(true);
      setFreehandPts([startPt]);
      setHoverPt(startPt);
      return;
    }

    // 10. smooth or polyline: click to add vertices (Shift+Click in Melika Curve adds a sharp corner cusp)
    if (draftPoints.length >= 2) {
      const first = draftPoints[0];
      if (Math.hypot(pt.x - first.x, pt.y - first.y) < 0.22) {
        finishMultiPointDraft(true);
        return;
      }
    }
    const nextPt: Point = tool === 'smooth' && e.shiftKey ? { ...pt, corner: true } : pt;
    setDraftPoints((prev) => [...prev, nextPt]);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rawPt = clientToRawGrid(e);

    if (photoDrag && underlay) {
      if (photoDrag.rotateMode) {
        const a0 = Math.atan2(photoDrag.startPt.y - underlay.offsetY, photoDrag.startPt.x - underlay.offsetX);
        const a1 = Math.atan2(rawPt.y - underlay.offsetY, rawPt.x - underlay.offsetX);
        const deltaDeg = ((a1 - a0) * 180) / Math.PI;
        let nextRot = ((photoDrag.origRotation + deltaDeg + 180) % 360 + 360) % 360 - 180;
        if (nextRot === -180) nextRot = 180;
        onChangeUnderlay({
          ...underlay,
          rotation: Number(nextRot.toFixed(1)),
          visible: true,
        });
      } else {
        const dx = rawPt.x - photoDrag.startPt.x;
        const dy = rawPt.y - photoDrag.startPt.y;
        onChangeUnderlay({
          ...underlay,
          offsetX: Number((photoDrag.origOffsetX + dx).toFixed(3)),
          offsetY: Number((photoDrag.origOffsetY + dy).toFixed(3)),
          visible: true,
        });
      }
      return;
    }

    const allowInk = tool !== 'eyedropper' && tool !== 'bucket' && !isMovingPhoto;
    const { pt, inkSnapped } =
      tool === 'freehand' && freehandSnapEndpointsOnly
        ? clientToGridWithAssist(e, freehandEndSnapStep, allowInk)
        : clientToGridWithAssist(e, undefined, allowInk);
    setHoverPt(
      isMovingPhoto || tool === 'eyedropper' || tool === 'bucket'
        ? rawPt
        : pt
    );
    setHoverInkSnapped(inkSnapped);

    if (vertexDrag) {
      if (!vertexDrag.snapshotPushed) {
        recordUndoSnapshot();
        setVertexDrag((prev) => (prev ? { ...prev, snapshotPushed: true } : null));
      }
      setStrokes((prev) =>
        prev.map((s) => {
          if (s.id !== vertexDrag.strokeId) return s;
          const nextPts = s.points.map((p, i) =>
            i === vertexDrag.vertexIdx
              ? p.corner
                ? { x: Number(pt.x.toFixed(3)), y: Number(pt.y.toFixed(3)), corner: true }
                : { x: Number(pt.x.toFixed(3)), y: Number(pt.y.toFixed(3)) }
              : p
          );
          return { ...s, points: nextPts };
        })
      );
      return;
    }

    if (bodyDrag) {
      const dx = pt.x - bodyDrag.startPt.x;
      const dy = pt.y - bodyDrag.startPt.y;
      if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) {
        if (!bodyDrag.snapshotPushed) {
          recordUndoSnapshot();
          setBodyDrag((prev) => (prev ? { ...prev, snapshotPushed: true } : null));
        }
        setStrokes((prev) =>
          prev.map((s) =>
            s.id === bodyDrag.strokeId
              ? {
                  ...s,
                  points: bodyDrag.origPoints.map((p) => {
                    const moved: Point = {
                      x: Number((p.x + dx).toFixed(3)),
                      y: Number((p.y + dy).toFixed(3)),
                    };
                    if (p.corner) moved.corner = true;
                    return moved;
                  }),
                }
              : s
          )
        );
      }
      return;
    }

    if (tool === 'freehand' && isDrawingFreehand) {
      const movePt = freehandSnapEndpointsOnly ? rawPt : pt;
      const last = freehandPts[freehandPts.length - 1];
      if (!last || Math.hypot(movePt.x - last.x, movePt.y - last.y) >= 0.06) {
        setFreehandPts((prev) => [...prev, movePt]);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (photoDrag) {
      setPhotoDrag(null);
      return;
    }
    if (vertexDrag) {
      setVertexDrag(null);
      return;
    }
    if (bodyDrag) {
      setBodyDrag(null);
      return;
    }

    const { pt } = clientToGridWithAssist(e);

    if (tool === 'shape' && dragOrigin) {
      const dist = Math.hypot(pt.x - dragOrigin.x, pt.y - dragOrigin.y);
      if (dist >= 0.16) {
        const { points: shapePts, smooth, closed } = createShapePoints(shapeKind, dragOrigin, pt);
        commitWithMirror({
          id: uid('sh'),
          kind: closed ? 'polygon' : 'smooth',
          smooth,
          closed,
          points: shapePts,
          color: strokeColor,
          fill: closed ? fillColor : 'none',
          width: strokeWidth,
          doubleLine,
        });
      }
      setDragOrigin(null);
      return;
    }

    if (tool === 'freehand' && isDrawingFreehand) {
      setIsDrawingFreehand(false);
      if (freehandPts.length >= 2) {
        const endPt = freehandSnapEndpointsOnly
          ? clientToGridWithAssist(e, freehandEndSnapStep).pt
          : pt;
        const ptsWithEnd = [...freehandPts, endPt];
        const simplified = simplifyPoints(ptsWithEnd, 0.07);
        simplified[0] = freehandPts[0];
        simplified[simplified.length - 1] = endPt;
        commitWithMirror({
          id: uid('fh'),
          kind: 'smooth',
          closed: closePath,
          points: simplified,
          color: strokeColor,
          fill: closePath ? fillColor : 'none',
          width: strokeWidth,
          doubleLine,
        });
      }
      setFreehandPts([]);
    }
  };

  const handleSvgDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool === 'select' && selectedStroke && selectedStroke.kind !== 'dot' && selectedStroke.points.length > 2) {
      const rawPt = clientToRawGrid(e);
      for (let i = 0; i < selectedStroke.points.length; i++) {
        const vp = selectedStroke.points[i];
        if (Math.hypot(rawPt.x - vp.x, rawPt.y - vp.y) <= 0.24) {
          recordUndoSnapshot();
          setStrokes((prev) =>
            prev.map((s) =>
              s.id === selectedStroke.id
                ? { ...s, points: s.points.filter((_, idx) => idx !== i) }
                : s
            )
          );
          setSelectedVertexIdx(null);
          return;
        }
      }
      return;
    }
    finishMultiPointDraft(false);
  };

  const handleUndo = () => {
    if (draftPoints.length > 0) {
      setDraftPoints((prev) => prev.slice(0, -1));
      return;
    }
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setStrokes(last);
  };

  const handleClear = () => {
    if (strokes.length === 0 && draftPoints.length === 0) {
      return;
    }
    recordUndoSnapshot();
    setStrokes([]);
    setDraftPoints([]);
    setSelectedStrokeId(null);
    setSelectedVertexIdx(null);
  };

  const buildComponentObject = (): MugguComponent => ({
    id: editingId,
    name: name.trim() || 'Untitled Component',
    indicName: indicName.trim() || undefined,
    category,
    description: description.trim() || 'Custom Chukkala Muggu component.',
    author: author.trim() || 'Artist',
    tags: tagsText
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
    gridRadius: Math.max(1, Math.ceil(Math.max((patchCols - 1) / 2, (patchRows - 1) / 2))),
    gridCols: patchCols,
    gridRows: patchRows,
    defaultSymmetry: category === 'center' ? 'none' : 'cyclic-4',
    strokes,
    builtIn: false,
    createdAt: Date.now(),
  });

  const handleSave = (openInStudio: boolean) => {
    if (strokes.length === 0) return;
    const comp = buildComponentObject();
    onSaveComponent(comp, openInStudio);
    showToast(
      openInStudio
        ? 'Saved! Switching to Muggu Studio...'
        : 'Saved to your Component Library!'
    );
  };

  const handleNewBlank = () => {
    setEditingId(uid('comp'));
    setName('New Muggu Motif');
    setIndicName('');
    setCategory('petal');
    setDescription('Custom composable Chukkala Muggu component.');
    setTagsText('custom, muggu');
    setStrokes([]);
    setUndoStack([]);
    setDraftPoints([]);
    setDragOrigin(null);
    setFreehandPts([]);
    setIsDrawingFreehand(false);
    setSymOrigin({ x: 0, y: 0 });
    setIsPickingOrigin(false);
    setSelectedStrokeId(null);
    setSelectedVertexIdx(null);
  };

  const switchTool = (next: BuilderTool) => {
    finishMultiPointDraft();
    setIsMovingPhoto(false);
    if (next === 'eyedropper' && tool !== 'eyedropper') {
      setPrevToolBeforeEyedropper(tool);
    }
    if (next === 'bucket' && fillColor === 'none') {
      setFillColor(FILL_PALETTE[2]?.hex ?? 'rgba(246, 214, 42, 0.72)');
    }
    setTool(next);
  };

  // Preview of in-progress drag shape
  const livePreviewStroke: Stroke | null = useMemo(() => {
    if (tool === 'shape' && dragOrigin && hoverPt) {
      if (Math.hypot(hoverPt.x - dragOrigin.x, hoverPt.y - dragOrigin.y) < 0.14) return null;
      const { points: shapePts, smooth, closed } = createShapePoints(shapeKind, dragOrigin, hoverPt);
      return {
        id: 'preview',
        kind: closed ? 'polygon' : 'smooth',
        smooth,
        closed,
        points: shapePts,
        color: strokeColor,
        fill: closed ? fillColor : 'none',
        width: strokeWidth,
      };
    }
    if ((tool === 'smooth' || tool === 'polyline') && draftPoints.length > 0) {
      const pts = hoverPt ? [...draftPoints, hoverPt] : draftPoints;
      return {
        id: 'preview',
        kind: tool === 'polyline' ? 'polyline' : 'smooth',
        closed: closePath,
        points: pts,
        color: strokeColor,
        fill: 'none',
        width: strokeWidth,
      };
    }
    if (tool === 'freehand' && freehandPts.length >= 2) {
      return {
        id: 'preview',
        kind: 'smooth',
        points: freehandPts,
        color: strokeColor,
        width: strokeWidth,
      };
    }
    return null;
  }, [
    tool,
    shapeKind,
    dragOrigin,
    hoverPt,
    draftPoints,
    freehandPts,
    strokeColor,
    fillColor,
    strokeWidth,
    closePath,
  ]);

  const previewOps = getSymmetryOps(previewSym);
  const previewCell = 22;
  const previewSpan = Math.max(5.4, maxHalfDim + previewOffset + 1.4);
  const previewViewHalf = previewSpan * previewCell;

  const isCustomFillSelected =
    fillColor !== 'none' && !FILL_PALETTE.some((c) => c.hex === fillColor);
  const isCustomStrokeSelected =
    strokeColor !== 'inherit' && !RANGOLI_PALETTE.some((c) => c.hex === strokeColor);

  return (
    <div className="builder-layout">
      {/* MOBILE PANEL SWITCHER (hidden on desktop) */}
      <div className="mobile-panel-tabs" role="tablist" aria-label="Builder Panels">
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === 'tools'}
          className={`mobile-panel-tab ${mobilePanel === 'tools' ? 'active' : ''}`}
          onClick={() => setMobilePanel('tools')}
        >
          <PenTool size={14} /> Drawing Tools
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePanel === 'preview'}
          className={`mobile-panel-tab ${mobilePanel === 'preview' ? 'active' : ''}`}
          onClick={() => setMobilePanel('preview')}
        >
          <Sparkles size={14} /> Preview &amp; Layers
        </button>
      </div>

      {/* LEFT PANEL: Drawing Tools & Style */}
      <aside className={`studio-panel builder-left ${mobilePanel === 'tools' ? 'mobile-active' : ''}`}>
        <div className="panel-header-row">
          <h3>Drawing Tools</h3>
          <div className="panel-header-actions">
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={handleNewBlank}
              title="Start a fresh blank component"
            >
              + Blank
            </button>
          </div>
        </div>

        <div className="tool-grid tool-grid-dense">
          <button
            className={`tool-tile ${tool === 'select' ? 'active' : ''}`}
            onClick={() => switchTool('select')}
            title="Select strokes, drag control points, insert midpoints, or reorder layers"
          >
            <MousePointer2 size={16} />
            <span>Edit Points</span>
          </button>
          <button
            className={`tool-tile ${tool === 'smooth' ? 'active' : ''}`}
            onClick={() => switchTool('smooth')}
          >
            <Spline size={16} />
            <span>Melika Curve</span>
          </button>
          <button
            className={`tool-tile ${tool === 'polyline' ? 'active' : ''}`}
            onClick={() => switchTool('polyline')}
          >
            <Waypoints size={16} />
            <span>Geetha Line</span>
          </button>
          <button
            className={`tool-tile ${tool === 'shape' ? 'active' : ''}`}
            onClick={() => switchTool('shape')}
            title="Drag an Oval, Circle, or Melika Spiral curl"
          >
            <Shapes size={16} />
            <span>Shape</span>
          </button>
          <button
            className={`tool-tile ${tool === 'bucket' ? 'active' : ''}`}
            onClick={() => switchTool('bucket')}
            title="Click inside any area enclosed by lines or arcs to fill it cleanly behind outlines"
          >
            <PaintBucket size={16} />
            <span>Fill Bucket</span>
          </button>
          <button
            className={`tool-tile ${tool === 'freehand' ? 'active' : ''}`}
            onClick={() => switchTool('freehand')}
          >
            <PenTool size={16} />
            <span>Freehand</span>
          </button>
          <button
            className={`tool-tile ${tool === 'dot' ? 'active' : ''}`}
            onClick={() => switchTool('dot')}
          >
            <Sparkles size={16} />
            <span>Accent Dot</span>
          </button>
          {underlay && (
            <button
              className={`tool-tile ${tool === 'eyedropper' ? 'active' : ''}`}
              onClick={() => switchTool('eyedropper')}
              title="Sample a Rangoli fill or line color directly from the reference photo"
            >
              <Pipette size={16} />
              <span>Pick Color</span>
            </button>
          )}
        </div>

        {/* Sub-selector for Shape primitive */}
        {tool === 'shape' && (
          <div className="control-section compact-sub">
            <label className="control-label">Shape Type</label>
            <div className="segmented-row compact">
              {([
                ['oval', 'Oval'],
                ['circle', 'Circle'],
                ['spiral', 'Spiral'],
              ] as [BuilderShapeKind, string][]).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`seg-btn ${shapeKind === k ? 'active' : ''}`}
                  onClick={() => setShapeKind(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Sub-selector for Photo Eyedropper */}
        {tool === 'eyedropper' && (
          <div className="control-section compact-sub">
            <label className="control-label">Apply Sampled Photo Color To</label>
            <div className="segmented-row compact">
              <button
                type="button"
                className={`seg-btn ${eyedropperTarget === 'fill' ? 'active' : ''}`}
                onClick={() => setEyedropperTarget('fill')}
              >
                Rangoli Fill
              </button>
              <button
                type="button"
                className={`seg-btn ${eyedropperTarget === 'stroke' ? 'active' : ''}`}
                onClick={() => setEyedropperTarget('stroke')}
              >
                Line Color
              </button>
            </div>
          </div>
        )}

        <div className="hint-callout">
          {tool === 'select' &&
            'Click any stroke to edit. Drag handles to reshape, Shift+Click a handle to toggle Sharp Corner ↔ Smooth, click small + midpoints to add a vertex, or double-click a vertex to remove.'}
          {tool === 'smooth' &&
            'Click points in order for overshoot-free S-curves & melika loops (Shift+Click drops a sharp corner/tip). Enter/Space or double-click finishes; C or click start closes loop.'}
          {tool === 'polyline' &&
            'Click grid points for crisp straight Geetha lines. Enter/Space finishes; C closes loop; Esc cancels.'}
          {tool === 'bucket' &&
            (fillColor === 'none'
              ? 'No Fill selected — click any filled region to clear its color, or pick a Rangoli fill swatch below.'
              : 'Click inside any area enclosed by lines or curves to fill it neatly behind your outlines (mirrors with Local Symmetry).')}
          {tool === 'shape' &&
            (shapeKind === 'spiral'
              ? 'Press at the spiral center and drag outward to set radius and curl angle.'
              : `Press at the ${shapeKind} center and drag outward to set size.`)}
          {tool === 'freehand' &&
            (freehandSnapEndpointsOnly
              ? 'Hold and draw freely — start & end points snap to the dot grid while the curve flows smoothly in between.'
              : 'Hold and draw freely — strokes automatically smooth into flowing chalk lines.')}
          {tool === 'dot' && 'Click anywhere to add a Kumkum or Pasupu decorative bindu dot.'}
          {tool === 'eyedropper' &&
            'Click any colored area on the reference photo to sample its exact color.'}
        </div>

        <div className="control-section">
          <label className="control-label">Local Symmetry While Drawing</label>
          <div className="symmetry-mini-grid">
            {([
              ['none', 'Off'],
              ['mirror-x', '| X'],
              ['mirror-y', '— Y'],
              ['diag-1', '↘ 45°'],
              ['diag-2', '↗ 135°'],
              ['diag-xy', '✕ Diag'],
              ['cyclic-4', '4× Spin'],
              ['cyclic-8', '8× 45°'],
            ] as [LocalMirror, string][]).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                className={`seg-btn ${localMirror === id ? 'active' : ''}`}
                onClick={() => setLocalMirror(id)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="control-section">
          <div className="slider-header">
            <label className="control-label">Dot-Grid Snap</label>
            {activeSnapGridStep > 0 && (
              <label
                className="mini-check-inline"
                title="Show minor snap guide dots on the canvas"
              >
                <input
                  type="checkbox"
                  checked={showSnapDots}
                  onChange={(e) => setShowSnapDots(e.target.checked)}
                />
                <span>Minor dots</span>
              </label>
            )}
          </div>
          <div className="segmented-row">
            {([
              [1, 'Dot'],
              [0.5, '1/2'],
              [0.25, '1/4'],
              [0, 'Free'],
            ] as [number, string][]).map(([step, lbl]) => (
              <button
                key={step}
                className={`seg-btn ${snapStep === step ? 'active' : ''}`}
                onClick={() => setSnapStep(step)}
              >
                {lbl}
              </button>
            ))}
          </div>
          {tool === 'freehand' && (
            <label className="check-label freehand-snap-toggle">
              <input
                type="checkbox"
                checked={freehandSnapEndpointsOnly}
                onChange={(e) => setFreehandSnapEndpointsOnly(e.target.checked)}
              />
              <span>Snap start &amp; end only (free body)</span>
            </label>
          )}
        </div>

        <div className="control-section">
          <div className="slider-header">
            <label className="control-label">Patch Size (Any W × H)</label>
            <label className="mini-check-inline">
              <input
                type="checkbox"
                checked={showPatchDots}
                onChange={(e) => setShowPatchDots(e.target.checked)}
              />
              <span>Dots</span>
            </label>
          </div>
          <div className="patch-dim-grid">
            <div className="patch-stepper">
              <span>Cols</span>
              <div className="stepper-controls">
                <button type="button" onClick={() => updatePatchCols(patchCols - 1)}>−</button>
                <input
                  type="number"
                  min={1}
                  max={19}
                  value={patchCols}
                  aria-label="Patch columns"
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (!Number.isNaN(v)) updatePatchCols(v);
                  }}
                />
                <button type="button" onClick={() => updatePatchCols(patchCols + 1)}>+</button>
              </div>
            </div>
            <div className="patch-stepper">
              <span>Rows</span>
              <div className="stepper-controls">
                <button type="button" onClick={() => updatePatchRows(patchRows - 1)}>−</button>
                <input
                  type="number"
                  min={1}
                  max={19}
                  value={patchRows}
                  aria-label="Patch rows"
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (!Number.isNaN(v)) updatePatchRows(v);
                  }}
                />
                <button type="button" onClick={() => updatePatchRows(patchRows + 1)}>+</button>
              </div>
            </div>
          </div>
          <div className="patch-presets-row">
            <label className="mini-check-inline" title="Keep width and height equal">
              <input
                type="checkbox"
                checked={linkSquarePatch}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setLinkSquarePatch(checked);
                  if (checked) setPatchRows(patchCols);
                }}
              />
              <span>Square</span>
            </label>
            <div className="patch-quick-chips">
              {([
                [3, 3],
                [4, 4],
                [5, 5],
                [7, 7],
                [9, 9],
              ] as [number, number][]).map(([c, r]) => (
                <button
                  key={`${c}x${r}`}
                  type="button"
                  className={`preset-chip ${patchCols === c && patchRows === r ? 'active' : ''}`}
                  onClick={() => {
                    setLinkSquarePatch(c === r);
                    setPatchCols(c);
                    setPatchRows(r);
                  }}
                >
                  {c}×{r}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="control-section">
          <div className="slider-header">
            <label className="control-label">Chalk Line Color</label>
            {underlay && (
              <button
                type="button"
                className="btn-ghost-xs"
                onClick={() => {
                  setEyedropperTarget('stroke');
                  switchTool('eyedropper');
                }}
                title="Pick line color from reference photo"
              >
                <Pipette size={11} /> Pick
              </button>
            )}
          </div>
          <div className="swatch-row">
            {RANGOLI_PALETTE.map((c) => {
              const val = c.hex === 'theme' ? 'inherit' : c.hex;
              return (
                <button
                  key={c.id}
                  title={c.name}
                  className={`color-swatch ${strokeColor === val ? 'active' : ''}`}
                  style={{
                    background: c.hex === 'theme' ? theme.chalk : c.hex,
                  }}
                  onClick={() => {
                    setStrokeColor(val);
                    if (tool === 'select' && selectedStrokeId) {
                      updateSelectedStroke({ color: val });
                    }
                  }}
                />
              );
            })}
            {isCustomStrokeSelected && (
              <button
                title={`Sampled ${strokeColor}`}
                className="color-swatch active"
                style={{ background: strokeColor }}
                onClick={() => setStrokeColor(strokeColor)}
              />
            )}
          </div>
        </div>

        <div className="control-section">
          <div className="slider-header">
            <label className="control-label">Rangoli Powder Fill</label>
            {underlay && (
              <button
                type="button"
                className="btn-ghost-xs"
                onClick={() => {
                  setEyedropperTarget('fill');
                  switchTool('eyedropper');
                }}
                title="Sample fill color directly from reference photo"
              >
                <Pipette size={11} /> Pick from Photo
              </button>
            )}
          </div>
          <div className="swatch-row">
            {FILL_PALETTE.map((c) => (
              <button
                key={c.id}
                title={c.name}
                className={`color-swatch ${fillColor === c.hex ? 'active' : ''} ${c.hex === 'none' ? 'swatch-none' : ''}`}
                style={{
                  background: c.hex === 'none' ? 'transparent' : c.hex,
                }}
                onClick={() => {
                  setFillColor(c.hex);
                  if (tool === 'select' && selectedStrokeId) {
                    updateSelectedStroke({ fill: c.hex, closed: c.hex !== 'none' ? true : selectedStroke?.closed });
                  }
                }}
              />
            ))}
            {isCustomFillSelected && (
              <button
                title={`Sampled ${fillColor}`}
                className="color-swatch active"
                style={{ background: fillColor }}
                onClick={() => setFillColor(fillColor)}
              />
            )}
            <label
              className="color-swatch swatch-custom-picker"
              title="Choose any custom Rangoli fill color"
            >
              <span>+</span>
              <input
                type="color"
                defaultValue="#EAB32E"
                onChange={(e) => {
                  const hex = e.target.value;
                  const r = parseInt(hex.slice(1, 3), 16);
                  const g = parseInt(hex.slice(3, 5), 16);
                  const b = parseInt(hex.slice(5, 7), 16);
                  const nextFill = `rgba(${r}, ${g}, ${b}, 0.8)`;
                  setFillColor(nextFill);
                  if (tool === 'select' && selectedStrokeId) {
                    updateSelectedStroke({ fill: nextFill, closed: true });
                  }
                }}
              />
            </label>
          </div>
        </div>

        <div className="control-section inline-toggles">
          <label className="check-label">
            <input
              type="checkbox"
              checked={closePath}
              onChange={(e) => setClosePath(e.target.checked)}
            />
            <span>Close curve loop</span>
          </label>
          <label className="check-label">
            <input
              type="checkbox"
              checked={doubleLine}
              onChange={(e) => setDoubleLine(e.target.checked)}
            />
            <span>Double-line chalk</span>
          </label>
        </div>

        <div className="control-section">
          <div className="slider-header">
            <label className="control-label">Stroke Thickness</label>
            <span className="slider-val">{strokeWidth.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min="0.6"
            max="2.0"
            step="0.1"
            value={strokeWidth}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setStrokeWidth(v);
              if (tool === 'select' && selectedStrokeId) {
                updateSelectedStroke({ width: v }, false);
              }
            }}
          />
        </div>
      </aside>

      {/* CENTER: Dot-Grid Component Canvas */}
      <section className="canvas-stage builder-stage">
        <div className="canvas-toolbar wrap">
          <div className="toolbar-group">
            <span className="badge-pill">
              <MousePointer2 size={13} /> Anchor (0, 0) • Tip ↑
            </span>
            <button
              type="button"
              className={`chip-toggle ${isPickingOrigin ? 'active origin-picking' : ''}`}
              onClick={() => {
                setIsMovingPhoto(false);
                setIsPickingOrigin((v) => !v);
              }}
              title="Click any point on the patch to temporarily shift the symmetry center"
            >
              <Crosshair size={13} /> {isPickingOrigin ? 'Click canvas...' : 'Shift Origin'}
            </button>
            <ReferenceUnderlayControl
              underlay={underlay}
              onChange={onChangeUnderlay}
              floorTheme={floorTheme}
              dots={allPatchDots}
              baseSpanDots={patchSpanDots}
              patchCols={patchCols}
              patchRows={patchRows}
              onChangePatchSize={(c, r) => {
                setLinkSquarePatch(c === r);
                setPatchCols(clampPatchDim(c));
                setPatchRows(clampPatchDim(r));
              }}
              maxOffset={Math.max(6, Math.ceil(maxHalfDim + 2))}
            />
            {underlay && (
              <>
                <button
                  type="button"
                  className={`chip-toggle ${isMovingPhoto ? 'active' : ''}`}
                  onClick={() => {
                    setIsMovingPhoto((v) => !v);
                  }}
                  title="Drag canvas to pan photo · Scroll to zoom · Shift+Drag to rotate"
                >
                  <Move size={13} /> {isMovingPhoto ? 'Done Moving' : 'Move Photo'}
                </button>
                <button
                  type="button"
                  className={`chip-toggle ${magneticInkSnap ? 'active' : ''}`}
                  onClick={() => setMagneticInkSnap((v) => !v)}
                  title="Gently snap curve points onto dark ink outlines in the reference photo"
                >
                  <Magnet size={13} /> Ink Snap
                </button>
                <button
                  type="button"
                  className={`chip-toggle ${isPeekingPhoto ? 'active' : ''}`}
                  onPointerDown={() => setIsPeekingPhoto(true)}
                  onPointerUp={() => setIsPeekingPhoto(false)}
                  onPointerLeave={() => setIsPeekingPhoto(false)}
                  title="Hold (or hold H key) to peek clearly at the reference photo"
                >
                  <Eye size={13} /> Peek
                </button>
              </>
            )}
            {(symOrigin.x !== 0 || symOrigin.y !== 0) && (
              <button
                type="button"
                className="origin-active-pill"
                onClick={() => {
                  setSymOrigin({ x: 0, y: 0 });
                  setIsPickingOrigin(false);
                }}
                title="Reset temporary symmetry origin to (0, 0)"
              >
                Origin ({symOrigin.x}, {symOrigin.y}) <X size={12} />
              </button>
            )}
          </div>
          <div className="toolbar-group">
            {draftPoints.length >= 2 && (
              <button
                className="btn-primary-sm"
                onClick={() => finishMultiPointDraft(false)}
                title="Press Enter or Space to finish, C to close loop, Esc to cancel"
              >
                <Check size={14} /> Finish ({draftPoints.length}) · Enter
              </button>
            )}
            <button
              className="btn-icon"
              onClick={handleUndo}
              disabled={undoStack.length === 0 && draftPoints.length === 0}
              title="Undo"
            >
              <Undo2 size={16} />
            </button>
            <button
              className="btn-icon"
              onClick={handleClear}
              disabled={strokes.length === 0 && draftPoints.length === 0}
              title="Clear all strokes"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>

        <div className="svg-canvas-frame">
          <svg
            ref={svgRef}
            className={`interactive-svg ${isMovingPhoto ? 'cursor-move-photo' : tool === 'eyedropper' || tool === 'bucket' ? 'cursor-eyedropper' : ''}`}
            viewBox={`${-viewHalf} ${-viewHalf} ${viewHalf * 2} ${viewHalf * 2}`}
            onWheel={handleSvgWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => {
              setPhotoDrag(null);
              setVertexDrag(null);
              setBodyDrag(null);
              setDragOrigin(null);
              setIsDrawingFreehand(false);
              setFreehandPts([]);
            }}
            onDoubleClick={handleSvgDoubleClick}
          >
            <ChalkDefs idPrefix="builder" themeId={floorTheme} />
            {minorSnapTileDots.length > 0 && (
              <defs data-export-ignore="true">
                <pattern
                  id={minorSnapPatternId}
                  width={cellSize}
                  height={cellSize}
                  x={-cellSize / 8}
                  y={-cellSize / 8}
                  patternUnits="userSpaceOnUse"
                >
                  {minorSnapTileDots.map((d, idx) => (
                    <circle
                      key={idx}
                      cx={d.cx}
                      cy={d.cy}
                      r={d.isHalfStep ? 2.0 : 1.3}
                      fill={theme.dotColor}
                      opacity={d.isHalfStep ? 0.62 : 0.45}
                    />
                  ))}
                </pattern>
              </defs>
            )}
            <rect
              x={-viewHalf}
              y={-viewHalf}
              width={viewHalf * 2}
              height={viewHalf * 2}
              fill="url(#builder-floor-bg)"
            />

            <ReferenceUnderlaySvgLayer
              underlay={underlay}
              spanPx={patchSpanDots * cellSize}
              cellSize={cellSize}
              floorTheme={floorTheme}
              peeking={isPeekingPhoto}
            />

            {/* Subtle center axes */}
            <line
              x1={-viewHalf}
              y1={0}
              x2={viewHalf}
              y2={0}
              stroke={theme.axisColor}
              strokeWidth={1.2}
              strokeDasharray="6 6"
            />
            <line
              x1={0}
              y1={-viewHalf}
              x2={0}
              y2={viewHalf}
              stroke={theme.axisColor}
              strokeWidth={1.2}
              strokeDasharray="6 6"
            />

            {/* Minor dot-grid snap targets */}
            {minorSnapTileDots.length > 0 && minorGridHalfPx > 0 && (
              <rect
                data-export-ignore="true"
                x={-minorGridHalfPx}
                y={-minorGridHalfPx}
                width={minorGridHalfPx * 2}
                height={minorGridHalfPx * 2}
                fill={`url(#${minorSnapPatternId})`}
                opacity={isPeekingPhoto ? 0.18 : 1}
                pointerEvents="none"
              />
            )}

            {/* Chukkalu dots */}
            {dots.map((d, i) => {
              const isOrigin = d.x === 0 && d.y === 0;
              return (
                <circle
                  key={i}
                  cx={d.x * cellSize}
                  cy={d.y * cellSize}
                  r={isOrigin ? 5.2 : 4}
                  fill={isOrigin ? '#EAB32E' : theme.dotColor}
                />
              );
            })}

            {/* Always mark the (0, 0) component anchor */}
            <circle
              cx={0}
              cy={0}
              r={10}
              fill="none"
              stroke="#EAB32E"
              strokeWidth={1.3}
              opacity={0.65}
              pointerEvents="none"
            />

            {/* Active symmetry guide lines centered at symOrigin */}
            {localMirror !== 'none' && (
              <g pointerEvents="none" opacity={0.78}>
                {(localMirror === 'mirror-x' || localMirror === 'cyclic-4' || localMirror === 'cyclic-8') && (
                  <line
                    x1={symOrigin.x * cellSize}
                    y1={-viewHalf}
                    x2={symOrigin.x * cellSize}
                    y2={viewHalf}
                    stroke="#28A69E"
                    strokeWidth={1.3}
                    strokeDasharray="5 5"
                  />
                )}
                {(localMirror === 'mirror-y' || localMirror === 'cyclic-4' || localMirror === 'cyclic-8') && (
                  <line
                    x1={-viewHalf}
                    y1={symOrigin.y * cellSize}
                    x2={viewHalf}
                    y2={symOrigin.y * cellSize}
                    stroke="#28A69E"
                    strokeWidth={1.3}
                    strokeDasharray="5 5"
                  />
                )}
                {(localMirror === 'diag-1' || localMirror === 'diag-xy' || localMirror === 'cyclic-8') && (
                  <line
                    x1={symOrigin.x * cellSize - viewHalf * 2}
                    y1={symOrigin.y * cellSize - viewHalf * 2}
                    x2={symOrigin.x * cellSize + viewHalf * 2}
                    y2={symOrigin.y * cellSize + viewHalf * 2}
                    stroke="#28A69E"
                    strokeWidth={1.4}
                    strokeDasharray="5 5"
                  />
                )}
                {(localMirror === 'diag-2' || localMirror === 'diag-xy' || localMirror === 'cyclic-8') && (
                  <line
                    x1={symOrigin.x * cellSize - viewHalf * 2}
                    y1={symOrigin.y * cellSize + viewHalf * 2}
                    x2={symOrigin.x * cellSize + viewHalf * 2}
                    y2={symOrigin.y * cellSize - viewHalf * 2}
                    stroke="#28A69E"
                    strokeWidth={1.4}
                    strokeDasharray="5 5"
                  />
                )}
              </g>
            )}

            {/* Shifted symmetry origin reticle */}
            {(symOrigin.x !== 0 || symOrigin.y !== 0) && (
              <g pointerEvents="none">
                <circle
                  cx={symOrigin.x * cellSize}
                  cy={symOrigin.y * cellSize}
                  r={11}
                  fill="rgba(40, 166, 158, 0.2)"
                  stroke="#28A69E"
                  strokeWidth={1.8}
                />
                <circle
                  cx={symOrigin.x * cellSize}
                  cy={symOrigin.y * cellSize}
                  r={3.5}
                  fill="#28A69E"
                />
              </g>
            )}

            {/* Committed strokes */}
            <g filter="url(#builder-chalk)">
              {strokes.map((s) => (
                <StrokeSvg
                  key={s.id}
                  stroke={s}
                  cellSize={cellSize}
                  baseStrokeWidth={4.2}
                  chalkColor={theme.chalk}
                  doubleAccentColor={theme.doubleAccent}
                />
              ))}
            </g>

            {/* Selected stroke edit overlay (control handles + midpoint insertion nodes) */}
            {tool === 'select' && selectedStroke && (
              <g data-export-ignore="true">
                {selectedStroke.kind !== 'dot' && (
                  <path
                    d={strokeToSvgPath(selectedStroke, cellSize)}
                    fill="none"
                    stroke="#EAB32E"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    pointerEvents="none"
                  />
                )}
                {/* Midpoint insert handles */}
                {selectedStroke.kind !== 'dot' &&
                  selectedStroke.points.length >= 2 &&
                  Array.from({
                    length:
                      selectedStroke.closed || selectedStroke.kind === 'polygon'
                        ? selectedStroke.points.length
                        : selectedStroke.points.length - 1,
                  }).map((_, i) => {
                    const a = selectedStroke.points[i];
                    const b = selectedStroke.points[(i + 1) % selectedStroke.points.length];
                    const mx = ((a.x + b.x) / 2) * cellSize;
                    const my = ((a.y + b.y) / 2) * cellSize;
                    return (
                      <circle
                        key={`mid-${i}`}
                        cx={mx}
                        cy={my}
                        r={4.2}
                        fill="rgba(234, 179, 46, 0.28)"
                        stroke="#EAB32E"
                        strokeWidth={1.3}
                      />
                    );
                  })}
                {/* Draggable vertex handles (diamonds = sharp corners, circles = smooth) */}
                {selectedStroke.points.map((p, idx) =>
                  p.corner ? (
                    <rect
                      key={`v-${idx}`}
                      x={p.x * cellSize - (selectedVertexIdx === idx ? 6 : 4.8)}
                      y={p.y * cellSize - (selectedVertexIdx === idx ? 6 : 4.8)}
                      width={selectedVertexIdx === idx ? 12 : 9.6}
                      height={selectedVertexIdx === idx ? 12 : 9.6}
                      transform={`rotate(45 ${p.x * cellSize} ${p.y * cellSize})`}
                      fill={selectedVertexIdx === idx ? '#EAB32E' : '#28A69E'}
                      stroke="#2C1E18"
                      strokeWidth={1.8}
                    />
                  ) : (
                    <circle
                      key={`v-${idx}`}
                      cx={p.x * cellSize}
                      cy={p.y * cellSize}
                      r={selectedVertexIdx === idx ? 7 : 5.5}
                      fill={selectedVertexIdx === idx ? '#EAB32E' : '#FCF8F0'}
                      stroke="#2C1E18"
                      strokeWidth={1.8}
                    />
                  )
                )}
              </g>
            )}

            {/* In-progress draft + mirror preview around symOrigin */}
            {livePreviewStroke &&
              getLocalMirrorOps(localMirror).map((op, idx) => (
                <g
                  key={op.id}
                  transform={symmetryOpAroundOriginSvgTransform(op, symOrigin, cellSize)}
                  opacity={idx === 0 ? 0.9 : 0.48}
                >
                  <path
                    d={strokeToSvgPath(livePreviewStroke, cellSize)}
                    fill={livePreviewStroke.fill && livePreviewStroke.fill !== 'none' ? livePreviewStroke.fill : 'none'}
                    stroke={
                      livePreviewStroke.color && livePreviewStroke.color !== 'inherit'
                        ? livePreviewStroke.color
                        : theme.chalk
                    }
                    strokeWidth={3.6}
                    strokeDasharray="6 4"
                    strokeLinecap="round"
                  />
                </g>
              ))}

            {/* Draft control nodes (diamonds = sharp corners, circles = smooth) */}
            {draftPoints.map((p, idx) =>
              p.corner ? (
                <rect
                  key={idx}
                  x={p.x * cellSize - 4.5}
                  y={p.y * cellSize - 4.5}
                  width={9}
                  height={9}
                  transform={`rotate(45 ${p.x * cellSize} ${p.y * cellSize})`}
                  fill={idx === 0 ? '#EAB32E' : '#28A69E'}
                  stroke="#2C1E18"
                  strokeWidth={1.5}
                />
              ) : (
                <circle
                  key={idx}
                  cx={p.x * cellSize}
                  cy={p.y * cellSize}
                  r={idx === 0 ? 5.5 : 4}
                  fill={idx === 0 ? '#EAB32E' : '#FCF8F0'}
                  stroke="#2C1E18"
                  strokeWidth={1.5}
                />
              )
            )}

            {/* Freehand snapped start marker */}
            {tool === 'freehand' &&
              isDrawingFreehand &&
              freehandSnapEndpointsOnly &&
              freehandPts[0] && (
                <circle
                  cx={freehandPts[0].x * cellSize}
                  cy={freehandPts[0].y * cellSize}
                  r={5}
                  fill="#EAB32E"
                  stroke="#2C1E18"
                  strokeWidth={1.4}
                  pointerEvents="none"
                />
              )}

            {/* Snapped cursor crosshair (teal glow when magnetically locked to ink ridge) */}
            {hoverPt && !isMovingPhoto && (
              <circle
                cx={hoverPt.x * cellSize}
                cy={hoverPt.y * cellSize}
                r={hoverInkSnapped ? 7 : 5.5}
                fill={hoverInkSnapped ? 'rgba(40, 166, 158, 0.25)' : 'none'}
                stroke={hoverInkSnapped ? '#28A69E' : '#EAB32E'}
                strokeWidth={hoverInkSnapped ? 2.2 : 1.8}
                pointerEvents="none"
              />
            )}
          </svg>
        </div>

        <div className="canvas-footer-bar">
          <span>
            {strokes.length} stroke{strokes.length === 1 ? '' : 's'}
            {isMovingPhoto && ' · Drag to pan · Scroll to zoom · Shift+Drag to rotate'}
          </span>
          {hoverPt && (
            <span className="coord-pill">
              Dot ({hoverPt.x.toFixed(2)}, {hoverPt.y.toFixed(2)})
              {hoverInkSnapped ? ' · Ink' : ''}
            </span>
          )}
          {savedToast && <span className="toast-inline">{savedToast}</span>}
        </div>
      </section>

      {/* RIGHT PANEL: Selected Stroke Inspector + Layers + Live 4x Preview + Metadata */}
      <aside className={`studio-panel builder-right ${mobilePanel === 'preview' ? 'mobile-active' : ''}`}>
        {/* Selected Stroke Quick Editor */}
        {selectedStroke && (
          <div className="selected-stroke-card">
            <div className="panel-header-row">
              <h4>Selected Stroke ({selectedStroke.kind})</h4>
              <div className="panel-header-actions">
                <button
                  type="button"
                  className="btn-icon-xs"
                  onClick={duplicateSelectedStroke}
                  title="Duplicate stroke"
                >
                  <Copy size={13} />
                </button>
                <button
                  type="button"
                  className="btn-icon-xs danger"
                  onClick={() => deleteStroke(selectedStroke.id)}
                  title="Delete stroke"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
            {selectedStroke.kind !== 'dot' && (
              <div className="inline-toggles compact">
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedStroke.closed || selectedStroke.kind === 'polygon')}
                    onChange={(e) =>
                      updateSelectedStroke({
                        closed: e.target.checked,
                        kind: e.target.checked && selectedStroke.fill && selectedStroke.fill !== 'none'
                          ? 'polygon'
                          : selectedStroke.smooth === false
                          ? 'polyline'
                          : 'smooth',
                      })
                    }
                  />
                  <span>Closed</span>
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={selectedStroke.kind === 'smooth' || (selectedStroke.kind === 'polygon' && selectedStroke.smooth !== false)}
                    onChange={(e) =>
                      updateSelectedStroke({
                        smooth: e.target.checked,
                        kind:
                          selectedStroke.kind === 'polygon'
                            ? 'polygon'
                            : e.target.checked
                            ? 'smooth'
                            : 'polyline',
                      })
                    }
                  />
                  <span>Smooth</span>
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedStroke.doubleLine)}
                    onChange={(e) => updateSelectedStroke({ doubleLine: e.target.checked })}
                  />
                  <span>Double</span>
                </label>
                {selectedVertexIdx !== null && selectedStroke.points[selectedVertexIdx] && (
                  <button
                    type="button"
                    className={`preset-chip ${selectedStroke.points[selectedVertexIdx].corner ? 'active' : ''}`}
                    onClick={() => {
                      const vIdx = selectedVertexIdx;
                      recordUndoSnapshot();
                      setStrokes((prev) =>
                        prev.map((s) =>
                          s.id === selectedStroke.id
                            ? {
                                ...s,
                                points: s.points.map((p, idx) =>
                                  idx === vIdx
                                    ? p.corner
                                      ? { x: p.x, y: p.y }
                                      : { x: p.x, y: p.y, corner: true }
                                    : p
                                ),
                              }
                            : s
                        )
                      );
                    }}
                    title="Toggle selected control point between Sharp Corner and Smooth Curve"
                  >
                    {selectedStroke.points[selectedVertexIdx].corner ? '◆ Sharp Tip' : '● Smooth Pt'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Compact Stroke Layer Stack (for Painter's Order: behind/front) */}
        {strokes.length > 0 && (
          <div className="builder-layers-box">
            <div className="panel-header-row">
              <span className="control-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Layers size={12} /> Stroke Layers ({strokes.length})
              </span>
              <span className="control-micro-hint">Top renders in front</span>
            </div>
            <div className="builder-layers-list">
              {[...strokes].reverse().map((s, revIdx) => {
                const realIdx = strokes.length - 1 - revIdx;
                const isSel = s.id === selectedStrokeId;
                return (
                  <div
                    key={s.id}
                    className={`builder-layer-row ${isSel ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedStrokeId(s.id);
                      setSelectedVertexIdx(null);
                      setTool('select');
                    }}
                  >
                    <span
                      className="layer-swatch-dot"
                      style={{
                        background:
                          s.fill && s.fill !== 'none'
                            ? s.fill
                            : s.color && s.color !== 'inherit'
                            ? s.color
                            : theme.chalk,
                      }}
                    />
                    <span className="builder-layer-label">
                      #{realIdx + 1} {s.color === 'none' ? 'fill' : s.kind} ({s.points.length}pt)
                    </span>
                    <div className="layer-row-actions">
                      <button
                        type="button"
                        className="btn-icon-xs"
                        disabled={realIdx === strokes.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveStrokeOrder(s.id, 1);
                        }}
                        title="Bring forward (draw on top)"
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon-xs"
                        disabled={realIdx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          moveStrokeOrder(s.id, -1);
                        }}
                        title="Send backward (draw behind)"
                      >
                        <ArrowDown size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon-xs danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteStroke(s.id);
                        }}
                        title="Delete stroke"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="panel-header-row">
          <h3>Live 4× Cyclic Preview</h3>
          <button
            className="btn-ghost-sm"
            onClick={() => {
              setPreviewOffset(2.0);
              setPreviewRot(0);
              setPreviewSym('cyclic-4');
            }}
            title="Reset preview"
          >
            <RotateCcw size={13} />
          </button>
        </div>

        <div className="cyclic-preview-card">
          <svg
            viewBox={`${-previewViewHalf} ${-previewViewHalf} ${previewViewHalf * 2} ${previewViewHalf * 2}`}
            className="cyclic-preview-svg"
          >
            <ChalkDefs idPrefix="cycprev" themeId={floorTheme} />
            <rect
              x={-previewViewHalf}
              y={-previewViewHalf}
              width={previewViewHalf * 2}
              height={previewViewHalf * 2}
              fill="url(#cycprev-floor-bg)"
            />
            {(() => {
              const half = Math.min(7, Math.max(4, Math.floor(previewSpan - 0.8)));
              const count = half * 2 + 1;
              return Array.from({ length: count }).map((_, r) =>
                Array.from({ length: count }).map((__, c) => (
                  <circle
                    key={`${r}-${c}`}
                    cx={(c - half) * previewCell}
                    cy={(r - half) * previewCell}
                    r={1.7}
                    fill={theme.dotColor}
                    opacity={0.45}
                  />
                ))
              );
            })()}
            <circle cx={0} cy={0} r={3.2} fill="#EAB32E" opacity={0.8} />
            {previewOps.map((op) => (
              <g key={op.id} transform={symmetryOpToSvgTransform(op)}>
                <g
                  transform={`translate(0, ${-previewOffset * previewCell}) rotate(${previewRot})`}
                >
                  {strokes.map((s) => (
                    <StrokeSvg
                      key={s.id}
                      stroke={s}
                      cellSize={previewCell}
                      baseStrokeWidth={2.2}
                      chalkColor={theme.chalk}
                      doubleAccentColor={theme.doubleAccent}
                    />
                  ))}
                </g>
              </g>
            ))}
          </svg>

          <div className="preview-mini-controls">
            <div className="segmented-row compact">
              {([
                ['cyclic-4', '4× C4'],
                ['dihedral-4', '8× D4'],
                ['none', '1× Center'],
              ] as [SymmetryMode, string][]).map(([m, lbl]) => (
                <button
                  key={m}
                  className={`seg-btn ${previewSym === m ? 'active' : ''}`}
                  onClick={() => {
                    setPreviewSym(m);
                    if (m === 'none') setPreviewOffset(0);
                    else if (previewOffset === 0) setPreviewOffset(2.0);
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="slider-row-mini">
              <span>Radius</span>
              <input
                type="range"
                min="0"
                max="3.5"
                step="0.25"
                value={previewOffset}
                onChange={(e) => setPreviewOffset(parseFloat(e.target.value))}
              />
              <span>{previewOffset.toFixed(1)}</span>
            </div>
            <div className="slider-row-mini">
              <span>Angle</span>
              <input
                type="range"
                min="0"
                max="315"
                step="45"
                value={previewRot}
                onChange={(e) => setPreviewRot(parseInt(e.target.value, 10))}
              />
              <span>{previewRot}°</span>
            </div>
          </div>
        </div>

        <div className="divider-line" />

        <div className="meta-form">
          <h3>Component Details</h3>
          <label className="field-label">
            <span>Name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sankranti Lotus"
            />
          </label>
          <div className="field-row-2">
            <label className="field-label">
              <span>Telugu Name</span>
              <input
                type="text"
                value={indicName}
                onChange={(e) => setIndicName(e.target.value)}
                placeholder="కమలం / మెలిక"
              />
            </label>
            <label className="field-label">
              <span>Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ComponentCategory)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="field-row-2">
            <label className="field-label">
              <span>Author</span>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Your name"
              />
            </label>
            <label className="field-label">
              <span>Tags</span>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="petal, festive"
              />
            </label>
          </div>
          <label className="field-label">
            <span>Description</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>

          <div className="action-stack">
            <button
              className="btn-primary"
              disabled={strokes.length === 0}
              onClick={() => handleSave(true)}
            >
              Save &amp; Use in Muggu
            </button>
            <div className="action-row-2">
              <button
                className="btn-secondary"
                disabled={strokes.length === 0}
                onClick={() => handleSave(false)}
              >
                Save to Library
              </button>
              <button
                className="btn-secondary"
                disabled={strokes.length === 0}
                onClick={() => onShareComponent(buildComponentObject())}
              >
                <Share2 size={14} /> Share Link
              </button>
            </div>
            <button
              className="btn-ghost-full"
              disabled={strokes.length === 0}
              onClick={() => onDownloadComponentJson(buildComponentObject())}
            >
              <Download size={14} /> Export Component JSON
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
