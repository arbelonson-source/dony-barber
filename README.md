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

## Performance on weaker devices

The page picks a quality tier at load (`src/tier.js`) from device memory, CPU cores, screen size, data-saver / slow network, and whether WebGL is software-emulated. A **governor** watches real frame times while scrolling and steps quality down live (high → mid → low) if a device struggles.

| | high (desktop GPU) | mid (phones, ≤4 cores/GB) | low (weak / no GPU / data saver) |
|---|---|---|---|
| Scroll-video frames | 1080 px, WebGL presenter | 640 px, 2D canvas | 640 px, every 2nd frame + blending |
| 3D scissors | physical chrome, AA, 1.5× res | standard chrome, 1.25× | 1×, no flying hair on software GL |
| Grain | animated overlay | baked into section paint | baked |
| Extras | depth parallax, paper shadows, RGB split | parallax | static depth words |

Key techniques:
- **Scroll video:** frames are kept as compressed blobs; only a window around the playhead is decoded (`createImageBitmap`, off the main thread) and released behind it, so memory stays bounded. Neighbouring frames are blended for smooth sub-frame scrubbing. On high tier each frame is uploaded to the GPU once and drawn as a quad (`src/herogl.js`).
- **Cuts:** pure transforms — each paper piece is an overflow window sliding one way while its content slides the other; no `clip-path`/`filter` animation, nothing repaints.
- **3D scissors:** lazy-loaded after the intro (Three.js is a separate chunk), staged init in idle time, shaders precompiled, render-on-demand, and the canvas is only as big as needed (a small box around the scissors; full-screen only while hair is falling; `display:none` when hidden).
- Inline style writes are cached (`src/css.js`); off-screen sections do no work; nothing reads layout inside the frame loop.
- Loading is two-phase: the intro waits only for the opening frames + a coarse skeleton; the rest of the video, then the 3D, stream in after the reveal. Startup JS is split into short tasks; decorative textures are generated at idle time; the outline words are SVG (no font-swap layout shift).

Lighthouse (mobile, slow-4G + 4× CPU emulation, no GPU): Accessibility / Best practices / SEO 100, CLS 0, LCP ≈ 4 s, performance ≈ 80 when its own injected script doesn't add blocking time.

QA overrides: `?q=low|mid|high`, `?fs=640|1080`, `?gl=0|1`. Benchmarks: `scripts/perf.mjs` (CPU-throttled wheel-scroll frame stats), `scripts/trace.mjs`.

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
