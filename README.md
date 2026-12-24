# DitherSlip

Made this becuase cheap mini thermal printers (the little 58mm cat printers) only print pure black or pure white dots. If u send them a regular photo directly, shadows turn into a solid block smudge.

This runs right in the browser, resizes your image to thermal paper width, turns the grays into dot patterns, and lets you export a crisp PNG (or raw ESC/POS `.bin`) you can actually print.

Try it here: https://ansh-codes-dev.github.io/ditherslip/

## How it works

Drop a photo in, pick a file, or hit `Ctrl+V` to paste a screenshot straight from your clipboard. You can also clear the image and just use it to make plain text receipt notes. Transparent PNGs flatten onto white instead of turning black, and big photos get resized down to 1200px on load so dragging sliders doesn't lag.

Pick `384px` for normal 58mm mini printers or `576px` for wider 80mm receipt rolls. From there you can tweak brightness, contrast, cutoff, dot size, sharpen, and auto-level until it looks right. Your settings and text drafts (header, note, footer) stay in `localStorage` between reloads—Reset clears them.

A few things inside:

- **Dithering:** Floyd-Steinberg, Atkinson, Sierra Lite, Bayer 4x4, Bayer 2x2, or plain threshold. The error-diffusion ones scan alternating rows (serpentine) to cut down diagonal banding. Floyd usually looks better for photos; Atkinson keeps text and memes sharp.
- **Presets:** Photo, Meme / Text, Retro Dots, and Light Ink if you just want a starting point fast.
- **Gamma curve:** Tap `G` to cycle midtone gamma between `1`, `0.75` (lifts shadows), and `1.35` (darkens midtones) before dithering runs.
- **Speckle cleanup:** Tap `D` to snap faint off-white backgrounds (248 and up) to pure white, then wipe lone isolated black dots and tiny white pinholes after dithering.
- **Receipt formatting:** Uppercase header, wrapped note text, custom footer, timestamp, optional border frame, and a faux barcode generated from your text. (The barcode is just for looks, don't expect a scanner to read it.)
- **Note tricks:** Start a line with `[ ] ` or `[x] ` to draw checkboxes, or put `---` on a line by itself for a dashed divider.
- **Print sanity check:** The readout estimates paper length in mm (~203 dpi, about 8 dots/mm) and shows ink %. Above 65% black it warns you because budget thermal heads tend to smear dark strips. It also runs a dark-row check and flags strips with 10 or more horizontal rows hitting 85%+ solid black.
- **Exports:** Download a PNG, copy a PNG to your clipboard, grab raw ESC/POS raster bytes (`GS v 0`) as a `.bin` file with `E`, or copy a 48-column Unicode half-block text preview with `T` for terminal or chat pasting.
- **Compare & undo:** Hold left-click (or press and hold on touch screens) on the slip preview to peek at the undithered image. Up to 30 undo/redo steps keep you safe while tweaking settings.

## Keys

Single-key shortcuts pause while you're typing inside any text box or dropdown.

- `R` rotate 90 degrees
- `I` invert black/white
- `F` mirror horizontal
- `B` toggle receipt border frame
- `D` toggle speckle cleanup + near-white snap
- `G` cycle gamma (`1`, `0.75`, `1.35`)
- `M` cycle dither mode
- `[` / `]` nudge cutoff down or up by 4
- `1`-`4` switch presets
- `C` copy PNG to clipboard
- `T` copy Unicode half-block text art
- `E` download raw ESC/POS `.bin`
- `Ctrl+Z` undo (`Ctrl+Y` or `Ctrl+Shift+Z` to redo)
- `Ctrl+S` download PNG
- `Ctrl+V` paste an image

## Run it locally

No build step, no npm packages, just plain HTML, CSS, and vanilla JS.

```bash
git clone (https://github.com/ansh-codes-dev/ditherslip.git)
cd ditherslip
python3 -m http.server 8000
```

Open `http://localhost:8000`. You can double-click `index.html` too, though clipboard buttons (`Copy PNG` and text art) usually only work over `localhost` or `https`.

## Files

- `index.html` layout and controls
- `style.css` receipt card and torn zig-zag edges
- `dither.js` grayscale, auto-level, gamma, sharpen, dithering, speckle cleanup, ink % and dark-row checks, ESC/POS packing, and text art
- `app.js` canvas rendering, drag/drop, presets, undo/redo, draft saving, hotkeys, touch compare, and exports

Thank You for Read it out.
