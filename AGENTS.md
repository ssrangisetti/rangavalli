# AGENTS.md — Chukkala Muggulu Studio

Guidance for AI coding agents and contributors working in this repository. Keep changes **concise, readable, modular, and strictly stateless**.

## 1. Product Purpose & Non-Negotiable Constraints

- **Domain**: Interactive web studio for designing traditional Telugu **Chukkala Muggulu / Rangavalli** (`చుక్కల ముగ్గులు • రంగవల్లి`) from reusable, dot-grid-aligned components with **4-fold cyclic symmetry** (`C4` default), **per-corner Mix & Match**, **45° diagonal / 8-fold symmetry**, and **shiftable symmetry origins**.
- **100% Stateless (GitHub Pages)**:
  - Never add a backend server, database, or external API dependency.
  - Keep `base: './'` in `vite.config.ts` so static assets resolve under any GitHub Pages subpath.
  - Persist personal drafts/library only in `localStorage` (`src/utils/storage.ts`).
  - Sharing must stay URL/file-based (`#share=z....`, compact share codes, `.json`, SVG/PNG).
- **Telugu Terminology Everywhere**:
  - Use authentic **Telugu** terms in all user-facing UI, labels, presets, and docs: *Muggulu*, *Rangavalli*, *Chukkalu*, *Sarala Chukkalu* (straight), *Sandi Chukkalu* (interlaced), *Madhya* (`−1` interlaced diamond), *Melika* (looping curve), *Allika* (braid), *Vaakili*, *Sankranti*, *Bhogi*, *Deepavali*.
  - Do **not** introduce Tamil terms (*Kolam*, *Pulli*, *Sikku*, *Idukku*, *Kambi*, *Pongal*) in UI copy or docs.

## 2. Codebase Map

```text
index.html                         # Entry HTML, Google Fonts, inline SVG favicon
vite.config.ts                     # Static build config (base: './', host: 0.0.0.0)
.github/workflows/deploy.yml       # Automated GitHub Pages build & deploy
src/
├── main.tsx                       # React StrictMode bootstrap
├── App.tsx                        # Top nav, workspace routing, atomic undo/redo history, #share= hash listener
├── types/
│   └── muggu.ts                   # Core data contracts: MugguComponent, PlacedComponent, MugguDesign, DiamondSpec, SharePayloadV1
├── data/
│   └── builtInLibrary.ts          # 16 traditional components & 6 showcase Muggulu (built-in starter catalog)
├── utils/
│   ├── geometry.ts                # Dot-grid generators (Sarala, Sandi, Telugu n×m×k diamond), symmetry group ops, Catmull-Rom SVG paths, RDP simplification
│   ├── themes.ts                  # 5 courtyard floor themes & traditional rangoli color/fill palettes
│   ├── validate.ts                # Runtime schema sanitization & clamping for untrusted imports and localStorage
│   ├── shareCodec.ts              # Stateless deflate-raw + base64url URL/code encoder & zip-bomb-guarded decoder
│   ├── storage.ts                 # Safe localStorage persistence using validate.ts
│   └── exportArtwork.ts           # Clean SVG (1200px) & PNG (1600px, canvas.toBlob) export stripping editor guides
├── components/
│   ├── MugguRenderer.tsx          # Shared SVG primitives: StrokeSvg, ChalkDefs, PlacementGroup, ComponentThumbnail, MugguPreviewSvg
│   ├── MugguStudio.tsx            # Main composer: component drawer, interactive dot-grid canvas, Mix & Match corners, Telugu n×m×k popover, Shift Origin, layers
│   ├── ComponentBuilder.tsx       # Component workbench: Melika/Geetha/Petal/Loop/Freehand/Dot tools, free W×H patch, Shift Origin, Live 4× Cyclic Preview
│   ├── GalleryView.tsx            # Showcase & saved Muggulu / reusable component browser
│   └── ShareModal.tsx             # Stateless share URL/code modal (with non-HTTPS clipboard fallback) & JSON/link importer
└── styles/
    └── app.css                    # Warm sandstone/kavi craft design tokens & responsive desktop/mobile rules (<=860px, <=560px)
```

## 3. Core Mathematical & Architectural Invariants

Respect these invariants whenever modifying geometry, rendering, or state:

1. **Dot-Grid Coordinate System**:
   - All strokes, placements, and origins are stored in **dot-grid units** (`1.0` = spacing between adjacent dots), centered around `(0, 0)`.
   - Even grids (e.g., `8×2×2` diamond or `4×4` patch) place dots on half-integers (`±0.5, ±1.5, ...`) while `(0, 0)` remains the exact geometric center.
2. **Symmetry Group Order (`rotate` then `scale` in SVG = scale first, then rotate)**:
   - Both SVG (`rotate(angleDeg) scale(scaleX, scaleY)`) and `applySymmetryOpToPoint` apply scaling **first**, then rotation.
   - When splitting a symmetric placement into independent `1×` layers (`handleSplitIntoIndependentLayers`), any reflection with `scaleY < 0` requires adding `180°` (`opTheta = (op.angleDeg + (op.scaleY < 0 ? 180 : 0)) % 360`) because `PlacedComponent` only stores `flipX` + `rotation`.
3. **Custom Symmetry Origin (`originX`, `originY`, `DirectStroke.origin`)**:
   - Omitted when `(0, 0)` to keep serialized `#share=` URLs compact.
   - Keep `PlacementGroup`, `MugguPreviewSvg`, ghost previews, and `Split` consistent via `applySymmetryOpAroundOrigin` / `symmetryOpAroundOriginSvgTransform`.
4. **Telugu `(n × m × k)` Diamond Grids**:
   - `n` = middle row dots (odd **or** even), `m` = middle row repeats, `k` = first/last row dots.
   - For *Sarala* (`step = 2`), `k` shares parity with `n`, yielding exact 4-fold symmetry whenever `m === k`.
5. **Untrusted Data & StrictMode Safety**:
   - Always sanitize decoded share payloads and `localStorage` reads through `src/utils/validate.ts`.
   - Keep `deflate-raw` / `inflate-raw` streaming via `Blob.stream().pipeThrough(...)` (never `await writer.write()` before reading `readable`, which deadlocks on backpressure).
   - Never call `setState` inside another `setState` updater (keep Undo/Redo history in one atomic state object in `App.tsx`).
   - Add `data-export-ignore="true"` to any editor-only SVG overlays (selection rings, axes, crosshairs, ghost previews) so SVG/PNG exports stay spotless.

## 4. Coding & Change Guidelines

- **Keep changes minimal and readable**:
  - Prefer small, single-purpose helper functions in `src/utils/` over duplicating math inside React components.
  - Avoid adding heavy npm dependencies when standard browser APIs (SVG, Canvas, `CompressionStream`, CSS Grid) suffice.
  - Keep TypeScript strict (`strict: true`); never introduce `any` or suppress errors without a clear reason.
- **UI & Mobile Discipline**:
  - Preserve the warm sandstone/kavi craft aesthetic defined by CSS variables in `src/styles/app.css`.
  - Verify changes don't cause horizontal overflow on desktop (`1280×800`) or mobile (`390×844`), and keep touch actions (`setPointerCapture`, `onPointerCancel`, `touch-action: none`) intact.
  - Keep keyboard accessibility (`:focus-visible`, `Escape` dismissal for modals/popovers, ignoring shortcuts while typing in inputs).
- **Before Finishing Any Change**:
  - Run `npm run build` (`tsc -b && vite build`) and confirm zero TypeScript or bundler errors.
  - For UI, layout, or canvas interaction changes, verify visually in a browser across both desktop and mobile viewports with zero console errors.
