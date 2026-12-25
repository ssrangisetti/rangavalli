import React, { useEffect, useRef, useState } from 'react';
import {
  Crop,
  Eye,
  EyeOff,
  Image as ImageIcon,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { FloorThemeId, Point, ReferenceUnderlay, UnderlayBlendMode } from '../types/muggu';
import { getDefaultUnderlayBlend } from '../utils/traceAssist';
import { PhotoTracePrepModal } from './PhotoTracePrepModal';

interface ReferenceUnderlayControlProps {
  underlay: ReferenceUnderlay | null;
  onChange: (next: ReferenceUnderlay | null) => void;
  floorTheme?: FloorThemeId;
  dots?: Point[];
  baseSpanDots?: number;
  patchCols?: number;
  patchRows?: number;
  onChangePatchSize?: (cols: number, rows: number) => void;
  maxOffset?: number;
}

export const ReferenceUnderlayControl: React.FC<ReferenceUnderlayControlProps> = ({
  underlay,
  onChange,
  floorTheme = 'sandstone',
  dots,
  baseSpanDots,
  patchCols,
  patchRows,
  onChangePatchSize,
  maxOffset = 10,
}) => {
  const [open, setOpen] = useState(false);
  const [prepModal, setPrepModal] = useState<{
    sourceDataUrl: string;
    initialStep: 'crop' | 'dots';
  } | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const canUsePrepModal = Boolean(dots && dots.length > 0 && baseSpanDots && baseSpanDots > 0);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      if (canUsePrepModal) {
        setOpen(false);
        setPrepModal({ sourceDataUrl: dataUrl, initialStep: 'crop' });
      } else {
        onChange({
          dataUrl,
          sourceDataUrl: dataUrl,
          visible: true,
          opacity: 0.45,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
          rotation: 0,
          blendMode: getDefaultUnderlayBlend(floorTheme),
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const isActive = Boolean(underlay?.visible);
  const activeBlend: UnderlayBlendMode = underlay?.blendMode ?? getDefaultUnderlayBlend(floorTheme);
  const effectiveMaxOffset = Math.max(
    maxOffset,
    Math.ceil(Math.abs(underlay?.offsetX ?? 0) + 4),
    Math.ceil(Math.abs(underlay?.offsetY ?? 0) + 4)
  );

  return (
    <div className="underlay-popover-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`btn-ghost-xs ${isActive ? 'active-pill' : ''}`}
        onClick={() => setOpen((v) => !v)}
        title="Load, crop, & dot-align a notebook photo behind the dot grid for tracing"
      >
        <ImageIcon size={13} />
        <span>{underlay ? (underlay.visible ? 'Trace Photo' : 'Photo (Hidden)') : 'Trace Photo'}</span>
      </button>

      {open && (
        <div
          className="underlay-popover"
          role="dialog"
          aria-label="Trace Reference Photo Underlay"
        >
          <div className="underlay-popover-header">
            <strong>Trace Reference Photo</strong>
            <button
              type="button"
              className="btn-icon-xs"
              onClick={() => setOpen(false)}
              aria-label="Close"
            >
              <X size={14} />
            </button>
          </div>

          <div className="underlay-upload-row">
            <label className="btn-secondary-sm file-btn" style={{ flex: 1 }}>
              <Upload size={13} /> {underlay ? 'Replace Photo' : 'Load Notebook Photo'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                hidden
              />
            </label>
            {underlay && (
              <>
                <button
                  type="button"
                  className="btn-ghost-xs"
                  onClick={() => onChange({ ...underlay, visible: !underlay.visible })}
                  title={underlay.visible ? 'Hide reference photo' : 'Show reference photo'}
                >
                  {underlay.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <button
                  type="button"
                  className="btn-icon-xs danger"
                  onClick={() => onChange(null)}
                  title="Remove reference photo"
                  aria-label="Remove reference photo"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>

          {underlay ? (
            <div className="underlay-sliders">
              {canUsePrepModal && (
                <button
                  type="button"
                  className="btn-secondary-sm"
                  onClick={() => {
                    setOpen(false);
                    setPrepModal({
                      sourceDataUrl: underlay.sourceDataUrl ?? underlay.dataUrl,
                      initialStep: 'crop',
                    });
                  }}
                >
                  <Crop size={13} /> Crop &amp; Stretch Dots
                </button>
              )}

              <div className="underlay-section-mini">
                <span className="underlay-mini-label">Photo Blend Mode</span>
                <div className="segmented-row compact">
                  {([
                    ['normal', 'Normal'],
                    ['multiply', 'Paper Off'],
                    ['invert-screen', 'Invert Ink'],
                  ] as [UnderlayBlendMode, string][]).map(([bm, lbl]) => (
                    <button
                      key={bm}
                      type="button"
                      className={`seg-btn ${activeBlend === bm ? 'active' : ''}`}
                      onClick={() => onChange({ ...underlay, blendMode: bm, visible: true })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <label className="underlay-slider-row">
                <span>Opacity</span>
                <input
                  type="range"
                  min={0.08}
                  max={0.92}
                  step={0.02}
                  value={underlay.opacity}
                  onChange={(e) =>
                    onChange({ ...underlay, opacity: Number(e.target.value), visible: true })
                  }
                />
                <em>{Math.round(underlay.opacity * 100)}%</em>
              </label>

              <label className="underlay-slider-row">
                <span>Scale</span>
                <input
                  type="range"
                  min={0.25}
                  max={Math.max(4, Math.ceil(underlay.scale + 1))}
                  step={0.02}
                  value={underlay.scale}
                  onChange={(e) =>
                    onChange({ ...underlay, scale: Number(e.target.value), visible: true })
                  }
                />
                <em>{underlay.scale.toFixed(2)}×</em>
              </label>

              <label className="underlay-slider-row">
                <span>Rotate</span>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={0.5}
                  value={underlay.rotation}
                  onChange={(e) =>
                    onChange({ ...underlay, rotation: Number(e.target.value), visible: true })
                  }
                />
                <em>{underlay.rotation.toFixed(1)}°</em>
              </label>

              <label className="underlay-slider-row">
                <span>Shift X</span>
                <input
                  type="range"
                  min={-effectiveMaxOffset}
                  max={effectiveMaxOffset}
                  step={0.05}
                  value={underlay.offsetX}
                  onChange={(e) =>
                    onChange({ ...underlay, offsetX: Number(e.target.value), visible: true })
                  }
                />
                <em>{underlay.offsetX.toFixed(1)}</em>
              </label>

              <label className="underlay-slider-row">
                <span>Shift Y</span>
                <input
                  type="range"
                  min={-effectiveMaxOffset}
                  max={effectiveMaxOffset}
                  step={0.05}
                  value={underlay.offsetY}
                  onChange={(e) =>
                    onChange({ ...underlay, offsetY: Number(e.target.value), visible: true })
                  }
                />
                <em>{underlay.offsetY.toFixed(1)}</em>
              </label>

              <div className="underlay-footer-row">
                <span className="control-micro-hint">
                  Hidden automatically in SVG/PNG exports.
                </span>
                <button
                  type="button"
                  className="btn-ghost-xs"
                  onClick={() =>
                    onChange({
                      ...underlay,
                      opacity: 0.45,
                      scale: 1,
                      offsetX: 0,
                      offsetY: 0,
                      rotation: 0,
                      blendMode: getDefaultUnderlayBlend(floorTheme),
                      visible: true,
                    })
                  }
                >
                  <RotateCcw size={11} /> Reset
                </button>
              </div>
            </div>
          ) : (
            <p className="underlay-empty-hint">
              Load any notebook JPG/PNG, crop to your motif, pin 2 or more dots to stretch it cleanly onto the Chukkalu dot grid, and trace with symmetry.
            </p>
          )}
        </div>
      )}

      {prepModal && dots && baseSpanDots && (
        <PhotoTracePrepModal
          sourceDataUrl={prepModal.sourceDataUrl}
          dots={dots}
          baseSpanDots={baseSpanDots}
          floorTheme={floorTheme}
          initialStep={prepModal.initialStep}
          patchCols={patchCols}
          patchRows={patchRows}
          onChangePatchSize={onChangePatchSize}
          onCancel={() => setPrepModal(null)}
          onApply={(preparedUnderlay) => {
            onChange(preparedUnderlay);
            setPrepModal(null);
          }}
        />
      )}
    </div>
  );
};

interface ReferenceUnderlaySvgLayerProps {
  underlay: ReferenceUnderlay | null;
  spanPx: number;
  cellSize: number;
  floorTheme?: FloorThemeId;
  peeking?: boolean;
}

export const ReferenceUnderlaySvgLayer: React.FC<ReferenceUnderlaySvgLayerProps> = ({
  underlay,
  spanPx,
  cellSize,
  floorTheme = 'sandstone',
  peeking = false,
}) => {
  if (!underlay || !underlay.dataUrl) return null;
  if (!underlay.visible && !peeking) return null;

  const half = spanPx / 2;
  const tx = underlay.offsetX * cellSize;
  const ty = underlay.offsetY * cellSize;
  const transform = `translate(${tx}, ${ty}) rotate(${underlay.rotation}) scale(${underlay.scale})`;
  const blend = underlay.blendMode ?? getDefaultUnderlayBlend(floorTheme);
  const effectiveOpacity = peeking ? Math.max(0.85, underlay.opacity) : underlay.opacity;

  const groupStyle: React.CSSProperties = peeking
    ? {}
    : blend === 'multiply'
    ? { mixBlendMode: 'multiply' }
    : blend === 'invert-screen'
    ? { mixBlendMode: 'screen', filter: 'invert(1) contrast(1.18)' }
    : {};

  return (
    <g
      data-export-ignore="true"
      pointerEvents="none"
      transform={transform}
      opacity={effectiveOpacity}
      style={groupStyle}
    >
      <image
        href={underlay.dataUrl}
        x={-half}
        y={-half}
        width={spanPx}
        height={spanPx}
        preserveAspectRatio="xMidYMid meet"
      />
    </g>
  );
};
