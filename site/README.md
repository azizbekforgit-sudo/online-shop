# NYXRA — 3D sneaker landing (experiment)

Plain three.js + GSAP ScrollTrigger + Lenis. No build step, no frameworks, all libraries and fonts are vendored in `vendor/` and `fonts/`.
Languages: RU / UZ / EN (`js/i18n.js`). Style: **Night Drop** (`css/style.css`). Plan: `../docs/PLAN-3D-LANDING.md`.

## Run

```bash
cd site
python3 -m http.server 8000
```

Open http://localhost:8000 (a static server is required: ES modules and the GLB do not load from `file://`).

## Structure

| Path | What |
|---|---|
| `index.html` | markup: 3D story sections + plain HTML sections (catalog, drop, size, buy, FAQ) |
| `js/scene.js` | the whole 3D scene: model, light, scan beam, exploded layers (the GLB is split into its 6 shells at load), camera keyframes per scroll beat, callouts, thumbnails |
| `js/main.js` | UI: colour/size state, catalog, countdown, marquee, size finder, demo cart |
| `js/i18n.js` | RU / UZ / EN dictionaries (Uzbek in Latin, `o'` → `oʻ` converted automatically) |
| `js/scroll.js` | one clock for Lenis + ScrollTrigger + render |
| `models/` | optimised shoe (`shoe.json` = glTF with embedded data, ~0.74 MB; some static hosts do not serve `.glb`) + 3 colourway textures |

## 3D model licence

"Materials Variants Shoe" © 2021 Shopify, **CC BY 4.0** — https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/MaterialsVariantsShoe

Changes made: the three colour textures were split out of the glTF `KHR_materials_variants` data into separate WebP files (1024 px),
the remaining textures were re-encoded to WebP, and the geometry was Meshopt-compressed. The attribution is shown in the page footer and FAQ.

## Notes

- NYXRA is a fictional brand; nothing is sold, "Buy" opens a demo summary. Specs, prices and delivery terms are placeholders.
- Tested here with headless Chromium (software GL) on desktop and a 390 px phone viewport; not yet tested on a real phone or GPU.
