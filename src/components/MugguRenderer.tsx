import React from 'react';
import type {
  FloorThemeId,
  MugguComponent,
  MugguDesign,
  PlacedComponent,
  Stroke,
} from '../types/muggu';
import {
  generateDotGrid,
  getDotGridRadiusFromDots,
  getStrokesBounds,
  getSymmetryOps,
  strokeToSvgPath,
  symmetryOpAroundOriginSvgTransform,
  symmetryOpToSvgTransform,
} from '../utils/geometry';
import { FLOOR_THEMES } from '../utils/themes';

interface StrokeSvgProps {
  stroke: Stroke;
  cellSize: number;
  baseStrokeWidth: number;
  chalkColor: string;
  doubleAccentColor: string;
  fillOverride?: string;
  doubleLineOverride?: boolean;
}

export const StrokeSvg: React.FC<StrokeSvgProps> = ({
  stroke,
  cellSize,
  baseStrokeWidth,
  chalkColor,
  doubleAccentColor,
  fillOverride,
  doubleLineOverride,
}) => {
  const strokeColor =
    !stroke.color || stroke.color === 'inherit' || stroke.color === 'theme'
      ? chalkColor
      : stroke.color;

  if (stroke.kind === 'dot') {
    const p = stroke.points[0];
    if (!p) return null;
    const r = (stroke.radius ?? 0.14) * cellSize;
    return (
      <circle
        cx={p.x * cellSize}
        cy={p.y * cellSize}
        r={r}
        fill={strokeColor}
      />
    );
  }

  const d = strokeToSvgPath(stroke, cellSize);
  if (!d) return null;

  const sw = baseStrokeWidth * (stroke.width ?? 1);
  const resolvedFill =
    fillOverride && fillOverride !== 'none'
      ? fillOverride
      : stroke.fill && stroke.fill !== 'none'
      ? stroke.fill
      : 'none';

  const hasStrokeOutline = stroke.color !== 'none';
  const useDouble = hasStrokeOutline && Boolean(stroke.doubleLine || doubleLineOverride);

  return (
    <g>
      {resolvedFill !== 'none' && (
        <path d={d} fill={resolvedFill} stroke="none" />
      )}
      {hasStrokeOutline &&
        (useDouble ? (
          <>
            <path
              d={d}
              fill="none"
              stroke={doubleAccentColor}
              strokeWidth={sw * 2.15}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.78}
            />
            <path
              d={d}
              fill="none"
              stroke={strokeColor}
              strokeWidth={sw * 0.95}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : (
          <path
            d={d}
            fill="none"
            stroke={strokeColor}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
    </g>
  );
};

interface ChalkDefsProps {
  idPrefix: string;
  themeId: FloorThemeId;
}

export const ChalkDefs: React.FC<ChalkDefsProps> = ({ idPrefix, themeId }) => {
  const theme = FLOOR_THEMES[themeId] ?? FLOOR_THEMES.kavi;
  return (
    <defs>
      <radialGradient id={`${idPrefix}-floor-bg`} cx="50%" cy="46%" r="65%">
        <stop offset="0%" stopColor={theme.bgRadial} />
        <stop offset="100%" stopColor={theme.bg} />
      </radialGradient>
      <filter id={`${idPrefix}-chalk`} x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.65"
          numOctaves="2"
          seed="7"
          result="noise"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="noise"
          scale="1.65"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </defs>
  );
};

interface PlacementGroupProps {
  placement: PlacedComponent;
  componentMap: Map<string, MugguComponent>;
  cellSize: number;
  baseStrokeWidth: number;
  themeChalk: string;
  doubleAccent: string;
  isSelected?: boolean;
  onSelect?: (id: string, e: React.MouseEvent) => void;
  onStartDrag?: (id: string, e: React.PointerEvent) => void;
}

export const PlacementGroup: React.FC<PlacementGroupProps> = ({
  placement,
  componentMap,
  cellSize,
  baseStrokeWidth,
  themeChalk,
  doubleAccent,
  isSelected,
  onSelect,
  onStartDrag,
}) => {
  if (!placement.visible) return null;

  const primaryComp = componentMap.get(placement.componentId);
  const ops = getSymmetryOps(placement.symmetry);
  const primaryColor =
    placement.color === 'theme' || !placement.color ? themeChalk : placement.color;
  const ox = placement.originX ?? 0;
  const oy = placement.originY ?? 0;
  const relX = placement.x - ox;
  const relY = placement.y - oy;

  return (
    <g
      className={isSelected ? 'placement-selected' : undefined}
      style={{ cursor: onStartDrag ? 'grab' : undefined }}
      onClick={onSelect ? (e) => onSelect(placement.id, e) : undefined}
      onPointerDown={onStartDrag ? (e) => onStartDrag(placement.id, e) : undefined}
    >
      <g transform={ox !== 0 || oy !== 0 ? `translate(${ox * cellSize}, ${oy * cellSize})` : undefined}>
        {ops.map((op) => {
          const override = placement.slotOverrides?.[op.id];
          if (override?.hidden) return null;

          const comp = override?.componentId
            ? componentMap.get(override.componentId) ?? primaryComp
            : primaryComp;
          if (!comp) return null;

          const slotColor =
            override?.color && override.color !== 'theme'
              ? override.color
              : primaryColor;

          const slotFill =
            override?.fillOverride !== undefined
              ? override.fillOverride
              : placement.fillOverride;

          const symTransform = symmetryOpToSvgTransform(op);
          const totalRot = placement.rotation + (override?.extraRotation ?? 0);
          const sx = placement.flipX ? -placement.scale : placement.scale;
          const sy = placement.scale;
          const localTransform = `translate(${relX * cellSize}, ${relY * cellSize}) rotate(${totalRot}) scale(${sx}, ${sy})`;

          return (
            <g key={op.id} transform={symTransform}>
              <g transform={localTransform}>
                {comp.strokes.map((stroke) => (
                  <StrokeSvg
                    key={stroke.id}
                    stroke={stroke}
                    cellSize={cellSize}
                    baseStrokeWidth={baseStrokeWidth * placement.strokeScale}
                    chalkColor={slotColor}
                    doubleAccentColor={doubleAccent}
                    fillOverride={slotFill}
                    doubleLineOverride={placement.doubleLine}
                  />
                ))}
                {isSelected && (
                  <circle
                    data-export-ignore="true"
                    cx={0}
                    cy={0}
                    r={cellSize * 0.2}
                    fill="rgba(234, 179, 46, 0.35)"
                    stroke="#EAB32E"
                    strokeWidth={1.6 / Math.max(0.4, placement.scale)}
                  />
                )}
              </g>
            </g>
          );
        })}
        {isSelected && (ox !== 0 || oy !== 0) && (
          <g data-export-ignore="true" pointerEvents="none">
            <circle
              cx={0}
              cy={0}
              r={7}
              fill="rgba(40, 166, 158, 0.25)"
              stroke="#28A69E"
              strokeWidth={1.6}
            />
            <line x1={-10} y1={0} x2={10} y2={0} stroke="#28A69E" strokeWidth={1.2} />
            <line x1={0} y1={-10} x2={0} y2={10} stroke="#28A69E" strokeWidth={1.2} />
          </g>
        )}
      </g>
    </g>
  );
};

interface ComponentThumbnailProps {
  component: MugguComponent;
  themeId?: FloorThemeId;
  size?: number;
  showDots?: boolean;
}

export const ComponentThumbnail: React.FC<ComponentThumbnailProps> = ({
  component,
  themeId = 'kavi',
  size = 96,
  showDots = true,
}) => {
  const theme = FLOOR_THEMES[themeId] ?? FLOOR_THEMES.kavi;
  const bounds = getStrokesBounds(component.strokes);
  const maxHalf = Math.max(
    component.gridRadius * 0.85,
    Math.abs(bounds.minX),
    Math.abs(bounds.maxX),
    Math.abs(bounds.minY),
    Math.abs(bounds.maxY),
    1.1
  );
  const pad = maxHalf + 0.55;
  const cell = 32;
  const viewHalf = pad * cell;
  const dots: Array<{ x: number; y: number }> = [];
  if (showDots) {
    if (component.gridCols && component.gridRows) {
      const cols = Math.min(11, Math.max(1, component.gridCols));
      const rows = Math.min(11, Math.max(1, component.gridRows));
      const xHalf = (cols - 1) / 2;
      const yHalf = (rows - 1) / 2;
      for (let rIdx = 0; rIdx < rows; rIdx++) {
        for (let cIdx = 0; cIdx < cols; cIdx++) {
          dots.push({ x: cIdx - xHalf, y: rIdx - yHalf });
        }
      }
    } else {
      const r = Math.min(3, Math.ceil(maxHalf));
      for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) {
          dots.push({ x, y });
        }
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`${-viewHalf} ${-viewHalf} ${viewHalf * 2} ${viewHalf * 2}`}
      className="component-thumb-svg"
      style={{ background: theme.bg, borderRadius: 10 }}
    >
      {dots.map((d, i) => (
        <circle
          key={i}
          cx={d.x * cell}
          cy={d.y * cell}
          r={1.9}
          fill={theme.dotColor}
          opacity={0.45}
        />
      ))}
      {component.strokes.map((s) => (
        <StrokeSvg
          key={s.id}
          stroke={s}
          cellSize={cell}
          baseStrokeWidth={3.1}
          chalkColor={theme.chalk}
          doubleAccentColor={theme.doubleAccent}
        />
      ))}
    </svg>
  );
};

interface MugguPreviewSvgProps {
  design: MugguDesign;
  components: MugguComponent[];
  size?: number | string;
  idPrefix: string;
}

export const MugguPreviewSvg: React.FC<MugguPreviewSvgProps> = ({
  design,
  components,
  size = 220,
  idPrefix,
}) => {
  const theme = FLOOR_THEMES[design.floorTheme] ?? FLOOR_THEMES.kavi;
  const componentMap = React.useMemo(
    () => new Map(components.map((c) => [c.id, c])),
    [components]
  );

  const cellSize = 42;
  const dots = React.useMemo(
    () => generateDotGrid(design.gridType, design.gridSize, design.diamondSpec),
    [design.gridType, design.gridSize, design.diamondSpec]
  );
  const gridHalf = React.useMemo(
    () => getDotGridRadiusFromDots(dots, design.gridType, design.gridSize),
    [dots, design.gridType, design.gridSize]
  );
  const viewHalf = (gridHalf + 1.85) * cellSize;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`${-viewHalf} ${-viewHalf} ${viewHalf * 2} ${viewHalf * 2}`}
      style={{ display: 'block', borderRadius: 12 }}
    >
      <ChalkDefs idPrefix={idPrefix} themeId={design.floorTheme} />
      <rect
        x={-viewHalf}
        y={-viewHalf}
        width={viewHalf * 2}
        height={viewHalf * 2}
        fill={`url(#${idPrefix}-floor-bg)`}
      />
      {design.showDots &&
        dots.map((d, idx) => (
          <circle
            key={idx}
            cx={d.x * cellSize}
            cy={d.y * cellSize}
            r={3.2}
            fill={theme.dotColor}
            opacity={0.7}
          />
        ))}
      <g filter={design.chalkTexture ? `url(#${idPrefix}-chalk)` : undefined}>
        {design.placements.map((p) => (
          <PlacementGroup
            key={p.id}
            placement={p}
            componentMap={componentMap}
            cellSize={cellSize}
            baseStrokeWidth={3.6}
            themeChalk={theme.chalk}
            doubleAccent={theme.doubleAccent}
          />
        ))}
        {design.directStrokes.map((ds) => {
          const ops = getSymmetryOps(ds.symmetry);
          const origin = ds.origin ?? { x: 0, y: 0 };
          return (
            <g key={ds.id}>
              {ops.map((op) => (
                <g
                  key={op.id}
                  transform={symmetryOpAroundOriginSvgTransform(op, origin, cellSize)}
                >
                  <StrokeSvg
                    stroke={ds.stroke}
                    cellSize={cellSize}
                    baseStrokeWidth={3.6}
                    chalkColor={theme.chalk}
                    doubleAccentColor={theme.doubleAccent}
                  />
                </g>
              ))}
            </g>
          );
        })}
      </g>
    </svg>
  );
};
