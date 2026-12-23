import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crop,
  Crosshair,
  Eye,
  EyeOff,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { FloorThemeId, Point, ReferenceUnderlay } from '../types/muggu';
import { uid } from '../utils/geometry';
import {
  buildCroppedAndWarpedUnderlay,
  getWarpKindForPinCount,
  getWarpLabel,
  loadImageElement,
  renderCroppedImageCanvas,
  type DotPinPair,
  type NormalizedCropRect,
} from '../utils/photoWarp';
import { FLOOR_THEMES } from '../utils/themes';
import { getDefaultUnderlayBlend } from '../utils/traceAssist';

interface PhotoTracePrepModalProps {
  sourceDataUrl: string;
  dots: Point[];
  baseSpanDots: number;
  floorTheme: FloorThemeId;
  initialStep?: 'crop' | 'dots';
  /** Optional editable patch grid dimensions (Cols × Rows) during the Pin Dots stage */
  patchCols?: number;
  patchRows?: number;
  onChangePatchSize?: (cols: number, rows: number) => void;
  onCancel: () => void;
  onApply: (underlay: ReferenceUnderlay) => void;
}

type CropDragKind = 'move' | 'draw' | 'nw' | 'ne' | 'sw' | 'se';

const FULL_CROP: NormalizedCropRect = { x: 0, y: 0, w: 1, h: 1 };

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function sameDot(a: Point, b: Point): boolean {
  return Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;
}

/**
 * Picks a smart suggested order of target Chukkalu dots (4 outer corners first for instant
 * perspective/stretch alignment, then center, then cardinal edges, then remaining dots).
 */
function buildSuggestedDotOrder(dots: Point[]): Point[] {
  if (dots.length === 0) return [];
  const used = new Set<number>();
  const ordered: Point[] = [];

  const pickClosest = (targetX: number, targetY: number) => {
    let bestIdx = -1;
    let bestD = Infinity;
    for (let i = 0; i < dots.length; i++) {
      if (used.has(i)) continue;
      const d = (dots[i].x - targetX) ** 2 + (dots[i].y - targetY) ** 2;
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      used.add(bestIdx);
      ordered.push(dots[bestIdx]);
    }
  };

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const d of dots) {
    if (d.x < minX) minX = d.x;
    if (d.x > maxX) maxX = d.x;
    if (d.y < minY) minY = d.y;
    if (d.y > maxY) maxY = d.y;
  }

  // 4 outer corners (or diamond tips) -> center -> cardinal midpoints
  pickClosest(minX, minY);
  pickClosest(maxX, minY);
  pickClosest(maxX, maxY);
  pickClosest(minX, maxY);
  pickClosest(0, 0);
  pickClosest(0, minY);
  pickClosest(maxX, 0);
  pickClosest(0, maxY);
  pickClosest(minX, 0);

  for (let i = 0; i < dots.length; i++) {
    if (!used.has(i)) ordered.push(dots[i]);
  }
  return ordered;
}

export const PhotoTracePrepModal: React.FC<PhotoTracePrepModalProps> = ({
  sourceDataUrl,
  dots,
  baseSpanDots,
  floorTheme,
  initialStep = 'crop',
  patchCols,
  patchRows,
  onChangePatchSize,
  onCancel,
  onApply,
}) => {
  const theme = FLOOR_THEMES[floorTheme] ?? FLOOR_THEMES.sandstone;
  const [step, setStep] = useState<'crop' | 'dots'>(initialStep);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<NormalizedCropRect>(FULL_CROP);
  const [cropDrag, setCropDrag] = useState<{
    kind: CropDragKind;
    startNorm: Point;
    origCrop: NormalizedCropRect;
  } | null>(null);

  const canEditGrid = Boolean(patchCols && patchRows && onChangePatchSize);
  const [localCols, setLocalCols] = useState<number>(patchCols ?? 5);
  const [localRows, setLocalRows] = useState<number>(patchRows ?? 5);

  const effectiveDots = useMemo(() => {
    if (!canEditGrid) return dots;
    const arr: Point[] = [];
    const xHalf = (localCols - 1) / 2;
    const yHalf = (localRows - 1) / 2;
    for (let r = 0; r < localRows; r++) {
      for (let c = 0; c < localCols; c++) {
        arr.push({
          x: Number((c - xHalf).toFixed(3)),
          y: Number((r - yHalf).toFixed(3)),
        });
      }
    }
    return arr;
  }, [canEditGrid, dots, localCols, localRows]);

  const effectiveSpanDots = canEditGrid
    ? Math.max(2, Math.max(localCols - 1, localRows - 1))
    : baseSpanDots;

  const suggestedDots = useMemo(() => buildSuggestedDotOrder(effectiveDots), [effectiveDots]);
  const [pins, setPins] = useState<DotPinPair[]>([]);
  const [activeGridDot, setActiveGridDot] = useState<Point | null>(
    () => suggestedDots[0] ?? effectiveDots[0] ?? null
  );
  const [draggingPinId, setDraggingPinId] = useState<string | null>(null);
  const [showLivePreview, setShowLivePreview] = useState<boolean>(true);
  const [croppedPreviewUrl, setCroppedPreviewUrl] = useState<string>(sourceDataUrl);

  const cropFrameRef = useRef<HTMLDivElement | null>(null);
  const photoPinFrameRef = useRef<HTMLDivElement | null>(null);

  const updateLocalGridSize = (nextCols: number, nextRows: number) => {
    const c = Math.max(2, Math.min(19, Math.round(nextCols)));
    const r = Math.max(2, Math.min(19, Math.round(nextRows)));
    setLocalCols(c);
    setLocalRows(r);
    const xHalf = (c - 1) / 2;
    const yHalf = (r - 1) / 2;
    const nextDots: Point[] = [];
    for (let row = 0; row < r; row++) {
      for (let col = 0; col < c; col++) {
        nextDots.push({
          x: Number((col - xHalf).toFixed(3)),
          y: Number((row - yHalf).toFixed(3)),
        });
      }
    }
    const keptPins = pins.filter((p) => nextDots.some((d) => sameDot(d, p.gridPt)));
    setPins(keptPins);
    const nextSuggested = buildSuggestedDotOrder(nextDots);
    const nextActive =
      nextSuggested.find((d) => !keptPins.some((p) => sameDot(p.gridPt, d))) ??
      nextSuggested[0] ??
      null;
    setActiveGridDot(nextActive);
  };

  // Escape key dismisses modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  // Decode source image
  useEffect(() => {
    let cancelled = false;
    void loadImageElement(sourceDataUrl)
      .then((img) => {
        if (cancelled) return;
        setImgEl(img);
      })
      .catch(() => {
        if (!cancelled) setImgEl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceDataUrl]);

  // Refresh cropped image preview when entering Step 2 or changing crop
  useEffect(() => {
    if (!imgEl || step !== 'dots') return;
    const c = renderCroppedImageCanvas(imgEl, crop, 900);
    setCroppedPreviewUrl(c.toDataURL('image/png'));
  }, [imgEl, crop, step]);

  // Ensure activeGridDot stays valid if dots array updates
  useEffect(() => {
    if (!activeGridDot && suggestedDots[0]) {
      setActiveGridDot(suggestedDots[0]);
    }
  }, [activeGridDot, suggestedDots]);

  // Fast live stretched preview (360×360 -> ~6ms) whenever 2+ pins exist
  const liveWarpedPreview = useMemo(() => {
    if (!imgEl || step !== 'dots' || !showLivePreview || pins.length < 2) return null;
    return buildCroppedAndWarpedUnderlay(imgEl, crop, pins, effectiveSpanDots, 360);
  }, [imgEl, step, showLivePreview, pins, crop, effectiveSpanDots]);

  const getNormPoint = (el: HTMLElement | null, e: React.PointerEvent): Point => {
    if (!el) return { x: 0.5, y: 0.5 };
    const rect = el.getBoundingClientRect();
    return {
      x: clamp01((e.clientX - rect.left) / Math.max(1, rect.width)),
      y: clamp01((e.clientY - rect.top) / Math.max(1, rect.height)),
    };
  };

  // --- Step 1: Crop Box Interactions ---
  const startCropDrag = (kind: CropDragKind, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const norm = getNormPoint(cropFrameRef.current, e);
    setCropDrag({ kind, startNorm: norm, origCrop: { ...crop } });
    if (kind === 'draw') {
      setCrop({ x: norm.x, y: norm.y, w: 0.02, h: 0.02 });
    }
  };

  const handleCropPointerMove = (e: React.PointerEvent) => {
    if (!cropDrag) return;
    const cur = getNormPoint(cropFrameRef.current, e);
    const o = cropDrag.origCrop;
    const minSize = 0.06;

    if (cropDrag.kind === 'draw') {
      const x0 = Math.min(cropDrag.startNorm.x, cur.x);
      const y0 = Math.min(cropDrag.startNorm.y, cur.y);
      const x1 = Math.max(cropDrag.startNorm.x, cur.x);
      const y1 = Math.max(cropDrag.startNorm.y, cur.y);
      setCrop({
        x: x0,
        y: y0,
        w: Math.max(minSize, Math.min(1 - x0, x1 - x0)),
        h: Math.max(minSize, Math.min(1 - y0, y1 - y0)),
      });
      return;
    }

    if (cropDrag.kind === 'move') {
      const dx = cur.x - cropDrag.startNorm.x;
      const dy = cur.y - cropDrag.startNorm.y;
      setCrop({
        x: Math.max(0, Math.min(1 - o.w, o.x + dx)),
        y: Math.max(0, Math.min(1 - o.h, o.y + dy)),
        w: o.w,
        h: o.h,
      });
      return;
    }

    let left = o.x;
    let right = o.x + o.w;
    let top = o.y;
    let bottom = o.y + o.h;
    if (cropDrag.kind === 'nw' || cropDrag.kind === 'sw') {
      left = Math.min(right - minSize, Math.max(0, cur.x));
    }
    if (cropDrag.kind === 'ne' || cropDrag.kind === 'se') {
      right = Math.max(left + minSize, Math.min(1, cur.x));
    }
    if (cropDrag.kind === 'nw' || cropDrag.kind === 'ne') {
      top = Math.min(bottom - minSize, Math.max(0, cur.y));
    }
    if (cropDrag.kind === 'sw' || cropDrag.kind === 'se') {
      bottom = Math.max(top + minSize, Math.min(1, cur.y));
    }
    setCrop({ x: left, y: top, w: right - left, h: bottom - top });
  };

  const handleCropPointerUp = () => {
    if (!cropDrag) return;
    setCropDrag(null);
    // Changing crop invalidates previous normalized photo pins
    if (pins.length > 0) setPins([]);
  };

  // --- Step 2: Pin Dots Interactions ---
  const advanceToNextUnpinnedDot = (nextPins: DotPinPair[]) => {
    const nextDot = suggestedDots.find((d) => !nextPins.some((p) => sameDot(p.gridPt, d))) ?? null;
    setActiveGridDot(nextDot);
  };

  const handlePhotoStagePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || !activeGridDot) return;
    const norm = getNormPoint(photoPinFrameRef.current, e);

    // Update existing pin if this target grid dot was already pinned, otherwise add new pin
    const existingIdx = pins.findIndex((p) => sameDot(p.gridPt, activeGridDot));
    let nextPins: DotPinPair[];
    if (existingIdx >= 0) {
      nextPins = pins.map((p, i) => (i === existingIdx ? { ...p, photoNorm: norm } : p));
    } else {
      nextPins = [
        ...pins,
        {
          id: uid('pin'),
          gridPt: { x: activeGridDot.x, y: activeGridDot.y },
          photoNorm: norm,
        },
      ];
    }
    setPins(nextPins);
    advanceToNextUnpinnedDot(nextPins);
  };

  const handlePinPointerDown = (pinId: string, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setDraggingPinId(pinId);
    const pin = pins.find((p) => p.id === pinId);
    if (pin) setActiveGridDot(pin.gridPt);
  };

  const handlePhotoStagePointerMove = (e: React.PointerEvent) => {
    if (!draggingPinId) return;
    const norm = getNormPoint(photoPinFrameRef.current, e);
    setPins((prev) => prev.map((p) => (p.id === draggingPinId ? { ...p, photoNorm: norm } : p)));
  };

  const handlePhotoStagePointerUp = () => {
    if (draggingPinId) setDraggingPinId(null);
  };

  const handleApplyToCanvas = (usePins: boolean) => {
    if (!imgEl) {
      onCancel();
      return;
    }
    if (canEditGrid && (localCols !== patchCols || localRows !== patchRows)) {
      onChangePatchSize?.(localCols, localRows);
    }
    const effectivePins = usePins ? pins : [];
    const res = buildCroppedAndWarpedUnderlay(imgEl, crop, effectivePins, effectiveSpanDots, 800);
    onApply({
      dataUrl: res.dataUrl,
      sourceDataUrl,
      visible: true,
      opacity: 0.48,
      scale: res.scale,
      offsetX: res.offsetX,
      offsetY: res.offsetY,
      rotation: res.rotation,
      blendMode: getDefaultUnderlayBlend(floorTheme),
    });
  };

  // Target Dot Grid SVG framing
  const gridCell = 34;
  const halfExtent = Math.max(effectiveSpanDots / 2, 1.5);
  const gridViewHalf = (halfExtent + 1.15) * gridCell;
  const warpKind = liveWarpedPreview?.warpKind ?? getWarpKindForPinCount(pins.length);
  const activeBlend = getDefaultUnderlayBlend(floorTheme);
  const previewBlendStyle: React.CSSProperties =
    activeBlend === 'multiply'
      ? { mixBlendMode: 'multiply' }
      : activeBlend === 'invert-screen'
      ? { mixBlendMode: 'screen', filter: 'invert(1) contrast(1.15)' }
      : {};

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Crop & Align Reference Photo"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="modal-card prep-photo-modal">
        <div className="modal-header">
          <div>
            <h3>Prepare Trace Photo</h3>
            <p className="modal-sub">
              Crop to your motif, then optionally pin 2 or more dots to stretch the photo straight onto the Chukkalu dot grid.
            </p>
          </div>
          <button
            type="button"
            className="btn-icon-xs"
            onClick={onCancel}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* 2-Step Switcher */}
        <div className="prep-step-bar">
          <button
            type="button"
            className={`prep-step-tab ${step === 'crop' ? 'active' : ''}`}
            onClick={() => setStep('crop')}
          >
            <Crop size={14} /> 1. Crop Photo
          </button>
          <button
            type="button"
            className={`prep-step-tab ${step === 'dots' ? 'active' : ''}`}
            onClick={() => setStep('dots')}
          >
            <Crosshair size={14} /> 2. Pin Dots &amp; Stretch ({pins.length})
          </button>
        </div>

        {/* STEP 1: CROP */}
        {step === 'crop' && (
          <div className="prep-crop-body">
            <div className="prep-crop-stage-wrap">
              <div
                ref={cropFrameRef}
                className="prep-crop-stage"
                onPointerDown={(e) => startCropDrag('draw', e)}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
              >
                <img src={sourceDataUrl} alt="Uploaded notebook photo" draggable={false} />
                {/* Shaded outer mask */}
                <div
                  className="prep-crop-mask"
                  style={{
                    clipPath: `polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% ${crop.y * 100}%, ${crop.x * 100}% ${crop.y * 100}%, ${crop.x * 100}% ${(crop.y + crop.h) * 100}%, ${(crop.x + crop.w) * 100}% ${(crop.y + crop.h) * 100}%, ${(crop.x + crop.w) * 100}% ${crop.y * 100}%, 0% ${crop.y * 100}%)`,
                  }}
                />
                {/* Interactive crop selection box */}
                <div
                  className="prep-crop-box"
                  style={{
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`,
                    height: `${crop.h * 100}%`,
                  }}
                  onPointerDown={(e) => startCropDrag('move', e)}
                >
                  <span className="crop-handle nw" onPointerDown={(e) => startCropDrag('nw', e)} />
                  <span className="crop-handle ne" onPointerDown={(e) => startCropDrag('ne', e)} />
                  <span className="crop-handle sw" onPointerDown={(e) => startCropDrag('sw', e)} />
                  <span className="crop-handle se" onPointerDown={(e) => startCropDrag('se', e)} />
                </div>
              </div>
            </div>
            <div className="prep-crop-hint-row">
              <span className="control-micro-hint">
                Drag corners to crop, drag inside to move, or drag anywhere to draw a fresh box.
              </span>
              <button
                type="button"
                className="btn-ghost-xs"
                onClick={() => {
                  setCrop(FULL_CROP);
                  setPins([]);
                }}
              >
                <RotateCcw size={12} /> Reset Full Photo
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: PIN DOTS & STRETCH */}
        {step === 'dots' && (
          <div className="prep-dots-grid">
            {/* LEFT: Cropped Photo Pinning */}
            <div className="prep-pane">
              <div className="prep-pane-header">
                <strong>
                  {activeGridDot
                    ? `Click photo dot for (${activeGridDot.x}, ${activeGridDot.y})`
                    : 'All dots pinned — drag any pin to refine'}
                </strong>
                <div className="panel-header-actions">
                  <button
                    type="button"
                    className="btn-ghost-xs"
                    disabled={pins.length === 0}
                    onClick={() => {
                      const next = pins.slice(0, -1);
                      setPins(next);
                      advanceToNextUnpinnedDot(next);
                    }}
                    title="Undo last dot pin"
                  >
                    <Undo2 size={12} /> Undo
                  </button>
                  <button
                    type="button"
                    className="btn-ghost-xs"
                    disabled={pins.length === 0}
                    onClick={() => {
                      setPins([]);
                      setActiveGridDot(suggestedDots[0] ?? effectiveDots[0] ?? null);
                    }}
                    title="Clear all dot pins"
                  >
                    <Trash2 size={12} /> Clear
                  </button>
                </div>
              </div>

              <div className="prep-photo-pin-wrap">
                <div
                  ref={photoPinFrameRef}
                  className="prep-photo-pin-stage"
                  onPointerDown={handlePhotoStagePointerDown}
                  onPointerMove={handlePhotoStagePointerMove}
                  onPointerUp={handlePhotoStagePointerUp}
                  onPointerCancel={handlePhotoStagePointerUp}
                >
                  <img src={croppedPreviewUrl} alt="Cropped motif for dot pinning" draggable={false} />
                  {pins.map((pin, idx) => {
                    const isActive = activeGridDot ? sameDot(pin.gridPt, activeGridDot) : false;
                    return (
                      <span
                        key={pin.id}
                        className={`prep-pin-badge ${isActive ? 'active' : ''}`}
                        style={{
                          left: `${pin.photoNorm.x * 100}%`,
                          top: `${pin.photoNorm.y * 100}%`,
                        }}
                        onPointerDown={(e) => handlePinPointerDown(pin.id, e)}
                        title={`Pin #${idx + 1} → Dot (${pin.gridPt.x}, ${pin.gridPt.y}) · Drag to adjust`}
                      >
                        {idx + 1}
                      </span>
                    );
                  })}
                </div>
              </div>
              <span className="control-micro-hint">
                Pin <strong>2</strong> dots to scale/rotate, <strong>3</strong> to stretch, <strong>4</strong> corners to flatten tilt, or <strong>5+</strong> (up to all dots) for smooth rubber-sheet stretching. Drag any numbered badge to fine-tune.
              </span>
            </div>

            {/* RIGHT: Target Canvas Dots + Live Stretched Preview */}
            <div className="prep-pane">
              <div className="prep-pane-header">
                <strong>
                  Target Canvas Dots ({canEditGrid ? `${localCols}×${localRows}` : effectiveDots.length})
                </strong>
                <button
                  type="button"
                  className={`chip-toggle ${showLivePreview ? 'active' : ''}`}
                  onClick={() => setShowLivePreview((v) => !v)}
                  title="Toggle live stretched photo preview behind the canvas dots"
                >
                  {showLivePreview ? <Eye size={12} /> : <EyeOff size={12} />}
                  <span>Live Stretch</span>
                </button>
              </div>

              {canEditGrid && (
                <div className="prep-grid-size-bar">
                  <div className="prep-grid-steppers">
                    <span className="prep-grid-dim-label">Cols</span>
                    <div className="stepper-controls">
                      <button
                        type="button"
                        aria-label="Decrease grid columns"
                        onClick={() => updateLocalGridSize(localCols - 1, localRows)}
                      >
                        −
                      </button>
                      <span className="prep-grid-dim-val">{localCols}</span>
                      <button
                        type="button"
                        aria-label="Increase grid columns"
                        onClick={() => updateLocalGridSize(localCols + 1, localRows)}
                      >
                        +
                      </button>
                    </div>
                    <span className="prep-grid-dim-label">Rows</span>
                    <div className="stepper-controls">
                      <button
                        type="button"
                        aria-label="Decrease grid rows"
                        onClick={() => updateLocalGridSize(localCols, localRows - 1)}
                      >
                        −
                      </button>
                      <span className="prep-grid-dim-val">{localRows}</span>
                      <button
                        type="button"
                        aria-label="Increase grid rows"
                        onClick={() => updateLocalGridSize(localCols, localRows + 1)}
                      >
                        +
                      </button>
                    </div>
                  </div>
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
                        className={`preset-chip ${localCols === c && localRows === r ? 'active' : ''}`}
                        onClick={() => updateLocalGridSize(c, r)}
                      >
                        {c}×{r}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="prep-dots-svg-wrap">
                <svg
                  className="prep-dots-svg"
                  viewBox={`${-gridViewHalf} ${-gridViewHalf} ${gridViewHalf * 2} ${gridViewHalf * 2}`}
                >
                  <rect
                    x={-gridViewHalf}
                    y={-gridViewHalf}
                    width={gridViewHalf * 2}
                    height={gridViewHalf * 2}
                    fill={theme.bg}
                  />

                  {/* Live stretched underlay preview right behind the Chukkalu dots */}
                  {liveWarpedPreview && (
                    <g
                      pointerEvents="none"
                      opacity={0.58}
                      transform={`scale(${liveWarpedPreview.scale})`}
                      style={previewBlendStyle}
                    >
                      <image
                        href={liveWarpedPreview.dataUrl}
                        x={-(effectiveSpanDots * gridCell) / 2}
                        y={-(effectiveSpanDots * gridCell) / 2}
                        width={effectiveSpanDots * gridCell}
                        height={effectiveSpanDots * gridCell}
                        preserveAspectRatio="xMidYMid meet"
                      />
                    </g>
                  )}

                  {/* Subtle center crosshairs */}
                  <line
                    x1={-gridViewHalf}
                    y1={0}
                    x2={gridViewHalf}
                    y2={0}
                    stroke={theme.axisColor}
                    strokeWidth={1}
                    strokeDasharray="4 4"
                    pointerEvents="none"
                  />
                  <line
                    x1={0}
                    y1={-gridViewHalf}
                    x2={0}
                    y2={gridViewHalf}
                    stroke={theme.axisColor}
                    strokeWidth={1}
                    strokeDasharray="4 4"
                    pointerEvents="none"
                  />

                  {/* Interactive Chukkalu target dots */}
                  {effectiveDots.map((d, idx) => {
                    const pinIdx = pins.findIndex((p) => sameDot(p.gridPt, d));
                    const isPinned = pinIdx >= 0;
                    const isTarget = activeGridDot ? sameDot(activeGridDot, d) : false;
                    const cx = d.x * gridCell;
                    const cy = d.y * gridCell;
                    const dotR = effectiveDots.length > 100 ? 4.2 : 6.2;
                    return (
                      <g
                        key={idx}
                        className="prep-grid-dot-hit"
                        onClick={() => setActiveGridDot(d)}
                      >
                        <circle cx={cx} cy={cy} r={Math.max(10, dotR + 5)} fill="transparent" />
                        {isTarget && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={dotR + 5.5}
                            fill="rgba(234, 179, 46, 0.28)"
                            stroke="#EAB32E"
                            strokeWidth={2}
                          />
                        )}
                        <circle
                          cx={cx}
                          cy={cy}
                          r={isPinned ? Math.max(8.5, dotR + 2) : dotR}
                          fill={isPinned ? '#28A69E' : isTarget ? '#EAB32E' : theme.dotColor}
                          stroke={isPinned || isTarget ? '#2C1E18' : 'none'}
                          strokeWidth={1.4}
                        />
                        {isPinned && (
                          <text
                            x={cx}
                            y={cy + 3.4}
                            textAnchor="middle"
                            fontSize={9.5}
                            fontWeight={700}
                            fill="#FCF8F0"
                            pointerEvents="none"
                          >
                            {pinIdx + 1}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
              <span className="control-micro-hint">
                Click any dot above to select it as your next target, then click its match on the photo.
              </span>
            </div>
          </div>
        )}

        <div className="modal-footer prep-modal-footer">
          <div className="prep-warp-badge">
            <Sparkles size={13} />
            <span>{getWarpLabel(warpKind, pins.length)}</span>
          </div>
          <div className="prep-footer-actions">
            {step === 'crop' ? (
              <>
                <button type="button" className="btn-ghost-sm" onClick={onCancel}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-secondary-sm"
                  disabled={!imgEl}
                  onClick={() => handleApplyToCanvas(false)}
                >
                  Place Cropped
                </button>
                <button
                  type="button"
                  className="btn-primary-sm"
                  disabled={!imgEl}
                  onClick={() => setStep('dots')}
                >
                  Next: Pin Dots →
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn-ghost-sm"
                  onClick={() => setStep('crop')}
                >
                  ← Back to Crop
                </button>
                <button
                  type="button"
                  className="btn-primary-sm"
                  disabled={!imgEl}
                  onClick={() => handleApplyToCanvas(true)}
                >
                  <Check size={14} /> Place on Canvas
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
