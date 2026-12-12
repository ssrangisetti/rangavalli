# Chukkala Muggulu Studio (చుక్కల ముగ్గులు • రంగవల్లి)

A **100% stateless**, GitHub Pages–ready web application for designing traditional Telugu **Chukkala Muggulu / Rangavalli** patterns from reusable, shareable dot-grid components with **4-fold cyclic symmetry** and **per-corner Mix & Match**.

## Features

- **Muggu Studio (Composer)**:
  - Traditional **Sarala Chukkalu (Straight)**, **`(n × m × k)` Diamond (*Chukkala*)** — supporting odd & even middle rows (`n`), repeated middle rows (`m`), non-1 end rows (`k`), plus *Sarala* (`−2` straight) and *Madhya* (`−1` interlaced) tapering (e.g. `7×1×1`, `8×2×2`, `9×3×3`, `10×2×2`, `11×3×3`, `12×4×4`) — and **Sandi Chukkalu (Interlaced)** dot grids.
  - **4× Cyclic (`C4`) symmetry by default**, plus `8× Mandala (D4)`, `2× Spin (C2)`, `4× Mirror`, and `1× Single`.
  - **Per-Corner Mix & Match**: Override any of the 4 cyclic corners (`0°`, `90°`, `180°`, `270°`) with a different component or color, alternate A/B corners in one click, or split into 4 independent layers.
  - 5 traditional courtyard floor themes (*Kavi Red Oxide*, *Morning Vaakili*, *Temple Sandstone*, *Festive Indigo*, *Banana Leaf*) with optional rice-flour chalk texture.
  - Direct freehand symmetric chalk drawing (extractable into a reusable component) + SVG & 1600px PNG export.
- **Component Builder**:
  - Draw reusable components on any `W × H` dot-grid patch (`1×1` up to `19×19` — odd, even, square, rectangular, or dot-free open canvas) with quarter-dot snapping (*Melika* smooth curves, *Geetha* lines, Lotus Petals, Dot Loops, Freehand Chalk, Kumkum Dots).
  - Live **4× Cyclic Preview** widget showing how your motif interlocks around a Muggu center before saving.
- **Stateless Sharing (GitHub Pages Ready)**:
  - Share any component or complete Muggu via compressed `#share=z....` URL links (auto-bundling custom components inside Muggu links), compact Share Codes, or `.json` files.
  - Personal components, drafts, and saved Muggulu persist automatically in browser `localStorage`.

## Local Development

```bash
npm install
npm run dev
```

## Deploy to GitHub Pages

1. Push this repository to GitHub (on `main`).
2. In your repository settings, go to **Settings → Pages → Build and deployment** and select **GitHub Actions**.
3. The included `.github/workflows/deploy.yml` builds the static `dist/` bundle (`base: './'`) and deploys automatically.
