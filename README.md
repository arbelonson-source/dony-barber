# Dony Barber — דוני ברבר 💈💫

Scroll-driven advertising site for **@dan_barbershop_23** (Tel Aviv / Ramat Gan border). Hebrew, RTL.

## What's in it

| Section | What happens on scroll |
|---|---|
| **Preloader** | DB monogram + barber-pole progress bar; when loaded, a red line cuts the screen and the two halves split apart. |
| **Hero — "כל חתך הוא חתימה"** | A 150-frame Blender/Cycles render scrubbed by scroll (a "scroll video"): macro on the gold pivot screw → camera pulls back → blades open around a lock of hair → **צ'יק** — the snip → hair falls. Kinetic type is locked to frames. |
| **The cuts** | Every section ends with a strip of its own paper marked *✂ גזרו כאן*. Real-time 3D chrome scissors (same Blender model, exported to GLB) fly in and cut along the dashed line as you scroll; the cut part droops from the blades, hair clippings fall, and when the cut is through the strip drops off the page revealing the next section. Between cuts the scissors ride along the screen edge with you, snipping with scroll speed. |
| **01 הגישה** | Word-by-word statement reveal, taped polaroids with parallax, facts from the bio. |
| **02 התפריט** | Style menu; hover a row → the photo of that cut follows the cursor (thumbnails on mobile). Rows link to booking. |
| **03 העבודות** | Pinned horizontal gallery on the blue camo of the cape; the centred cut turns from B&W to colour. |
| **04 הפייד** | A clipper line sweeps down a hair column turning hard "steps" into a smooth "shadow" — the difference between a bad and a good fade. |
| **05 קובעים תור** | Three steps + a "ticket to the chair". |
| **06 הבא בתור?** | Big booking CTA (opens an Instagram DM), marquees, blackletter footer. |

Extras: Lenis smooth scrolling, custom cursor, magnetic CTA, film grain, barber-pole scroll progress bar, optional synthesized snip sounds (off by default, `צליל` button), `prefers-reduced-motion` support (no flaps / 3D, plain page), no-JS fallback.

## Run / build / deploy

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/
npm run preview    # serve dist/ locally
```

`dist/` is fully static with relative paths — drop it on Netlify Drop, Vercel, Cloudflare Pages or GitHub Pages. (Opening `dist/index.html` straight from disk won't work; browsers block module scripts on `file://`.)

## Editing

- **Price, links, style menu, gallery captions** → `src/content.js` (`PRICE`, `BOOK_URL`, `STYLES`, `WORK`).
- **All other copy** → `index.html`.
- **Photos** → `public/img/cuts/*.webp` (cropped from the Instagram stories by `scripts/crop_photos.py`, UI/stickers/handles removed).

## 3D pipeline (re-runnable)

```
scripts/scissors_profile.py   # 2D scissor outlines from smooth-union signed distance fields (numpy/scikit-image)
scripts/blender_scene.py      # Blender 4.5: builds the scissors, hair lock, barber-pole light wall, camera; renders frames or exports GLB
scripts/encode_frames.py      # raw RGBA PNG → mirrored, edge-feathered alpha WebP at 1080 & 640 px
scripts/make_camo.py          # seamless blue camo pattern
scripts/make_icons.mjs        # favicon / touch icon from the DB monogram
scripts/shoot.mjs             # Playwright QA screenshots
```

```bash
blender -b -P scripts/blender_scene.py -- blender/scissors_profile.json <studio.hdr> blender/frames_raw render 1-150 1080 40
blender -b -P scripts/blender_scene.py -- blender/scissors_profile.json <studio.hdr> public/models glb
python scripts/encode_frames.py blender/frames_raw public/frames
```

HDRI used for reflections: *Studio Small 09* from Poly Haven (CC0).
