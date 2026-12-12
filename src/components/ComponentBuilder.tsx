import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Circle,
  Crosshair,
  Download,
  Flower2,
  MousePointer2,
  PenTool,
  RotateCcw,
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
  Stroke,
  SymmetryMode,
} from '../types/muggu';
import {
  applySymmetryOpAroundOrigin,
  createDotLoopPoints,
  createPetalPoints,
  getSymmetryOps,
  simplifyPoints,
  snapPoint,
  strokeToSvgPath,
  symmetryOpAroundOriginSvgTransform,
  symmetryOpToSvgTransform,
  uid,
} from '../utils/geometry';
import { FILL_PALETTE, FLOOR_THEMES, RANGOLI_PALETTE } from '../utils/themes';
import { ChalkDefs, StrokeSvg } from './MugguRenderer';

type BuilderTool = 'smooth' | 'polyline' | 'petal' | 'loop' | 'freehand' | 'dot';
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
  const [snapStep, setSnapStep] = useState<number>(0.25);
  const [freehandSnapEndpointsOnly, setFreehandSnapEndpointsOnly] = useState<boolean>(true);
  const [localMirror, setLocalMirror] = useState<LocalMirror>('mirror-x');
  const [symOrigin, setSymOrigin] = useState<Point>({ x: 0, y: 0 });
  const [isPickingOrigin, setIsPickingOrigin] = useState<boolean>(false);
  const [strokeColor, setStrokeColor] = useState<string>('inherit');
  const [fillColor, setFillColor] = useState<string>('none');
  const [strokeWidth, setStrokeWidth] = useState<number>(1.1);
  const [closePath, setClosePath] = useState<boolean>(false);
  const [doubleLine, setDoubleLine] = useState<boolean>(false);

  // Interactive draft states
  const [draftPoints, setDraftPoints] = useState<Point[]>([]);
  const [hoverPt, setHoverPt] = useState<Point | null>(null);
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

  React.useEffect(() => {
    return () => {
      if (savedToastTimerRef.current !== null) {
        window.clearTimeout(savedToastTimerRef.current);
      }
    };
  }, []);
  const cellSize = 64;
  const maxHalfDim = Math.max((patchCols - 1) / 2, (patchRows - 1) / 2, 1.5);
  const viewHalf = (maxHalfDim + 0.95) * cellSize;

  // Reset editor when user selects a different component to edit/fork
  React.useEffect(() => {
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

  const dots = useMemo(() => {
    if (!showPatchDots) return [];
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
  }, [patchCols, patchRows, showPatchDots]);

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

  const pushStrokes = (newStrokes: Stroke[]) => {
    setUndoStack((prev) => [...prev.slice(-24), strokes]);
    setStrokes((prev) => [...prev, ...newStrokes]);
  };

  const commitWithMirror = (baseStroke: Stroke) => {
    const ops = getLocalMirrorOps(localMirror);
    const created: Stroke[] = ops.map((op, idx) => ({
      ...baseStroke,
      id: idx === 0 ? baseStroke.id : uid('st'),
      points: baseStroke.points.map((p) => {
        const tp = applySymmetryOpAroundOrigin(p, op, symOrigin);
        return { x: Number(tp.x.toFixed(3)), y: Number(tp.y.toFixed(3)) };
      }),
    }));
    pushStrokes(created);
  };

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

  const freehandEndSnapStep = snapStep > 0 ? snapStep : 0.5;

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

  // Keyboard shortcuts for Melika Curve & Geetha Line drafting (Enter/Space finish, C close loop, Esc cancel, Backspace/Ctrl+Z undo)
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

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      handleUndo();
      return;
    }

    if (e.key === 'Escape' && isPickingOrigin) {
      e.preventDefault();
      setIsPickingOrigin(false);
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
      if (e.key === 'Escape' && draftPoints.length > 0) {
        e.preventDefault();
        setDraftPoints([]);
        return;
      }
      if (e.key === 'Backspace' && draftPoints.length > 0) {
        e.preventDefault();
        setDraftPoints((prev) => prev.slice(0, -1));
        return;
      }
    }
  };

  React.useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', listener, true);
    return () => window.removeEventListener('keydown', listener, true);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const pt = clientToGrid(e);

    if (isPickingOrigin) {
      setSymOrigin(pt);
      setIsPickingOrigin(false);
      return;
    }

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

    if (tool === 'petal' || tool === 'loop') {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDragOrigin(pt);
      setHoverPt(pt);
      return;
    }

    if (tool === 'freehand') {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const startPt = freehandSnapEndpointsOnly
        ? clientToGrid(e, freehandEndSnapStep)
        : pt;
      setIsDrawingFreehand(true);
      setFreehandPts([startPt]);
      setHoverPt(startPt);
      return;
    }

    // smooth or polyline: click to add vertices
    if (draftPoints.length >= 2) {
      const first = draftPoints[0];
      if (Math.hypot(pt.x - first.x, pt.y - first.y) < 0.22) {
        finishMultiPointDraft(true);
        return;
      }
    }
    setDraftPoints((prev) => [...prev, pt]);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt =
      tool === 'freehand' && freehandSnapEndpointsOnly
        ? clientToGrid(e, freehandEndSnapStep)
        : clientToGrid(e);
    setHoverPt(pt);

    if (tool === 'freehand' && isDrawingFreehand) {
      const movePt = freehandSnapEndpointsOnly ? clientToGrid(e, 0) : pt;
      const last = freehandPts[freehandPts.length - 1];
      if (!last || Math.hypot(movePt.x - last.x, movePt.y - last.y) >= 0.06) {
        setFreehandPts((prev) => [...prev, movePt]);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToGrid(e);

    if (tool === 'petal' && dragOrigin) {
      const dist = Math.hypot(pt.x - dragOrigin.x, pt.y - dragOrigin.y);
      if (dist >= 0.25) {
        const petalPts = createPetalPoints(dragOrigin, pt, 0.4);
        commitWithMirror({
          id: uid('pet'),
          kind: 'polygon',
          smooth: true,
          closed: true,
          points: petalPts,
          color: strokeColor,
          fill: fillColor,
          width: strokeWidth,
          doubleLine,
        });
      }
      setDragOrigin(null);
      return;
    }

    if (tool === 'loop' && dragOrigin) {
      const dist = Math.max(0.38, Math.hypot(pt.x - dragOrigin.x, pt.y - dragOrigin.y));
      const loopPts = createDotLoopPoints(dragOrigin, Number(dist.toFixed(2)), 10);
      commitWithMirror({
        id: uid('lp'),
        kind: 'polygon',
        smooth: true,
        closed: true,
        points: loopPts,
        color: strokeColor,
        fill: fillColor,
        width: strokeWidth,
        doubleLine,
      });
      setDragOrigin(null);
      return;
    }

    if (tool === 'freehand' && isDrawingFreehand) {
      setIsDrawingFreehand(false);
      if (freehandPts.length >= 2) {
        const endPt = freehandSnapEndpointsOnly
          ? clientToGrid(e, freehandEndSnapStep)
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
    if (strokes.length === 0 && draftPoints.length === 0) return;
    setUndoStack((prev) => [...prev.slice(-24), strokes]);
    setStrokes([]);
    setDraftPoints([]);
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
    setSavedToast(openInStudio ? 'Saved! Switching to Muggu Studio...' : 'Saved to your Component Library!');
    if (savedToastTimerRef.current !== null) {
      window.clearTimeout(savedToastTimerRef.current);
    }
    savedToastTimerRef.current = window.setTimeout(() => setSavedToast(null), 2600);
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
  };

  // Preview of in-progress drag shape
  const livePreviewStroke: Stroke | null = useMemo(() => {
    if (tool === 'petal' && dragOrigin && hoverPt) {
      if (Math.hypot(hoverPt.x - dragOrigin.x, hoverPt.y - dragOrigin.y) < 0.2) return null;
      return {
        id: 'preview',
        kind: 'polygon',
        smooth: true,
        closed: true,
        points: createPetalPoints(dragOrigin, hoverPt, 0.4),
        color: strokeColor,
        fill: fillColor,
        width: strokeWidth,
      };
    }
    if (tool === 'loop' && dragOrigin && hoverPt) {
      const r = Math.max(0.38, Math.hypot(hoverPt.x - dragOrigin.x, hoverPt.y - dragOrigin.y));
      return {
        id: 'preview',
        kind: 'polygon',
        smooth: true,
        closed: true,
        points: createDotLoopPoints(dragOrigin, r, 10),
        color: strokeColor,
        fill: fillColor,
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
  }, [tool, dragOrigin, hoverPt, draftPoints, freehandPts, strokeColor, fillColor, strokeWidth, closePath]);

  const previewOps = getSymmetryOps(previewSym);
  const previewCell = 22;
  const previewSpan = Math.max(5.4, maxHalfDim + previewOffset + 1.4);
  const previewViewHalf = previewSpan * previewCell;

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
          <Sparkles size={14} /> 4× Preview &amp; Save
        </button>
      </div>

      {/* LEFT PANEL: Drawing Tools & Style */}
      <aside className={`studio-panel builder-left ${mobilePanel === 'tools' ? 'mobile-active' : ''}`}>
        <div className="panel-header-row">
          <h3>Drawing Tools</h3>
          <button className="btn-ghost-sm" onClick={handleNewBlank} title="Start a fresh blank component">
            + Blank
          </button>
        </div>

        <div className="tool-grid">
          <button
            className={`tool-tile ${tool === 'smooth' ? 'active' : ''}`}
            onClick={() => {
              finishMultiPointDraft();
              setTool('smooth');
            }}
          >
            <Spline size={17} />
            <span>Melika Curve</span>
          </button>
          <button
            className={`tool-tile ${tool === 'polyline' ? 'active' : ''}`}
            onClick={() => {
              finishMultiPointDraft();
              setTool('polyline');
            }}
          >
            <Waypoints size={17} />
            <span>Geetha Line</span>
          </button>
          <button
            className={`tool-tile ${tool === 'petal' ? 'active' : ''}`}
            onClick={() => {
              finishMultiPointDraft();
              setTool('petal');
            }}
          >
            <Flower2 size={17} />
            <span>Lotus Petal</span>
          </button>
          <button
            className={`tool-tile ${tool === 'loop' ? 'active' : ''}`}
            onClick={() => {
              finishMultiPointDraft();
              setTool('loop');
            }}
          >
            <Circle size={17} />
            <span>Dot Loop</span>
          </button>
          <button
            className={`tool-tile ${tool === 'freehand' ? 'active' : ''}`}
            onClick={() => {
              finishMultiPointDraft();
              setTool('freehand');
            }}
          >
            <PenTool size={17} />
            <span>Freehand</span>
          </button>
          <button
            className={`tool-tile ${tool === 'dot' ? 'active' : ''}`}
            onClick={() => {
              finishMultiPointDraft();
              setTool('dot');
            }}
          >
            <Sparkles size={17} />
            <span>Accent Dot</span>
          </button>
        </div>

        <div className="hint-callout">
          {tool === 'smooth' && 'Click points around dots for flowing melika muggu curves. Press Enter or Space (or double-click) to finish; press C or click start point to close loop; Esc cancels.'}
          {tool === 'polyline' && 'Click grid points for crisp straight Geetha Muggu lines. Press Enter or Space (or double-click) to finish; C closes loop; Esc cancels.'}
          {tool === 'petal' && 'Press at petal base and drag to the tip to craft a symmetric lotus petal.'}
          {tool === 'loop' && 'Click a dot (or drag outward) to wrap a smooth halo loop around that dot.'}
          {tool === 'freehand' &&
            (freehandSnapEndpointsOnly
              ? 'Hold and draw freely — start & end points snap to the dot grid while the curve flows smoothly unsnapped in between.'
              : 'Hold and draw freely — strokes automatically smooth into flowing chalk lines.')}
          {tool === 'dot' && 'Click anywhere to add a Kumkum or Pasupu decorative bindu dot.'}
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
          <label className="control-label">Dot-Grid Snap</label>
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
                [6, 4],
                [8, 8],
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
          <label className="control-label">Chalk Line Color</label>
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
                  onClick={() => setStrokeColor(val)}
                />
              );
            })}
          </div>
        </div>

        <div className="control-section">
          <label className="control-label">Rangoli Powder Fill (Petals/Loops)</label>
          <div className="swatch-row">
            {FILL_PALETTE.map((c) => (
              <button
                key={c.id}
                title={c.name}
                className={`color-swatch ${fillColor === c.hex ? 'active' : ''} ${c.hex === 'none' ? 'swatch-none' : ''}`}
                style={{
                  background: c.hex === 'none' ? 'transparent' : c.hex,
                }}
                onClick={() => setFillColor(c.hex)}
              />
            ))}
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
            onChange={(e) => setStrokeWidth(parseFloat(e.target.value))}
          />
        </div>
      </aside>

      {/* CENTER: Dot-Grid Component Canvas */}
      <section className="canvas-stage builder-stage">
        <div className="canvas-toolbar">
          <div className="toolbar-group">
            <span className="badge-pill">
              <MousePointer2 size={13} /> Anchor (0, 0) • Tip ↑
            </span>
            <button
              type="button"
              className={`chip-toggle ${isPickingOrigin ? 'active origin-picking' : ''}`}
              onClick={() => setIsPickingOrigin((v) => !v)}
              title="Click any point on the patch to temporarily shift the symmetry center"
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
                <Check size={14} /> Finish Curve ({draftPoints.length}) · Enter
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
            className="interactive-svg"
            viewBox={`${-viewHalf} ${-viewHalf} ${viewHalf * 2} ${viewHalf * 2}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => {
              setDragOrigin(null);
              setIsDrawingFreehand(false);
              setFreehandPts([]);
            }}
            onDoubleClick={() => finishMultiPointDraft(false)}
          >
            <ChalkDefs idPrefix="builder" themeId={floorTheme} />
            <rect
              x={-viewHalf}
              y={-viewHalf}
              width={viewHalf * 2}
              height={viewHalf * 2}
              fill="url(#builder-floor-bg)"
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

            {/* Always mark the (0, 0) component anchor (works for both odd & even patches) */}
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

            {/* Draft control nodes */}
            {draftPoints.map((p, idx) => (
              <circle
                key={idx}
                cx={p.x * cellSize}
                cy={p.y * cellSize}
                r={idx === 0 ? 5.5 : 4}
                fill={idx === 0 ? '#EAB32E' : '#FCF8F0'}
                stroke="#2C1E18"
                strokeWidth={1.5}
              />
            ))}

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

            {/* Snapped cursor crosshair */}
            {hoverPt && (
              <circle
                cx={hoverPt.x * cellSize}
                cy={hoverPt.y * cellSize}
                r={5.5}
                fill="none"
                stroke="#EAB32E"
                strokeWidth={1.8}
                pointerEvents="none"
              />
            )}
          </svg>
        </div>

        <div className="canvas-footer-bar">
          <span>{strokes.length} stroke{strokes.length === 1 ? '' : 's'}</span>
          {hoverPt && (
            <span className="coord-pill">
              Dot ({hoverPt.x.toFixed(2)}, {hoverPt.y.toFixed(2)})
            </span>
          )}
          {savedToast && <span className="toast-inline">{savedToast}</span>}
        </div>
      </section>

      {/* RIGHT PANEL: Live 4x Cyclic Preview + Component Metadata & Sharing */}
      <aside className={`studio-panel builder-right ${mobilePanel === 'preview' ? 'mobile-active' : ''}`}>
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
