# DitherSlip

Made this because cheap mini thermal printers (the little 58mm cat printers) only print pure black or pure white dots. If you send them a regular photo directly, shadows turn into a solid black smudge.

This runs right in the browser, resizes your image to thermal paper width, turns the grays into dot patterns, and lets you export a crisp PNG you can actually print.

Try it here: https://ansh-codes-dev.github.io/ditherslip/

## How it works

Drop a photo in, pick a file, or hit `Ctrl+V` to paste a screenshot straight from your clipboard. You can also clear the image and just use it to make plain text receipt notes. Transparent PNGs flatten onto white instead of turning black, and big photos get resized down to 1200px on load so dragging sliders doesn't lag.

Pick `384px` for normal 58mm mini printers or `576px` for wider 80mm receipt rolls. From there you can tweak brightness, contrast, cutoff, dot size, sharpen, and auto-level until it looks right. Your slider settings stick around in `localStorage` between reloads (Reset clears them).

A few things inside:

- **Dithering:** Floyd-Steinberg, Atkinson, Sierra Lite, Bayer 4x4, Bayer 2x2, or plain threshold. The error-diffusion ones scan alternating rows (serpentine) to avoid diagonal banding. Floyd works better for most photos, Atkinson keeps text and memes sharp.
- **Presets:** Photo, Meme / Text, Retro Dots, and Light Ink if you just want a starting point fast.
- **Receipt formatting:** Uppercase header, wrapped note text, custom footer, timestamp, optional border frame, and a faux barcode generated from your text. (The barcode is just for looks, don't expect a scanner to read it.)
- **Note tricks:** Start a line with `[ ] ` or `[x] ` to draw checkboxes, or put `---` on a line by itself for a dashed divider.
- **Print sanity check:** Bottom readout estimates paper length in mm (~203 dpi, about 8 dots/mm) and shows ink %. Above 65% black it warns you because budget thermal heads love to smear dark strips.
- **Compare:** Hold left-click on the slip preview to peek at the undithered image.

## Keys

- `R` rotate 90 degrees
- `I` invert black/white
- `C` copy PNG to clipboard
- `1`-`4` switch presets
- `Ctrl+S` download PNG
- `Ctrl+V` paste an image

## Run it locally

No build step, no npm packages, just plain HTML, CSS, and vanilla JS.

```bash
git clone [https://github.com/ansh-codes-dev/ditherslip.git](https://github.com/ansh-codes-dev/ditherslip.git)
cd ditherslip
python3 -m http.server 8000
```

Open `http://localhost:8000`. You can double-click `index.html` too, though `Copy PNG` usually only works over `localhost` or `https`.

## Files

- `index.html` layout and controls
- `style.css` receipt card and torn zig-zag edges
- `dither.js` grayscale, auto-level, sharpen, dithering, and ink % math
- `app.js` canvas rendering, drag/drop, presets, hotkeys, and export
