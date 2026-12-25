# DitherSlip

A small browser tool I made for turning photos and quick notes into 1-bit black and white strips that actually come out decent on cheap 58mm and 80mm thermal printers.

Live demo: [https://ansh-codes-dev.github.io/ditherslip/]

## Why I made this

Cheap mini thermal printers only do pure black or pure white dots. If you send them a normal photo, it usually just prints a dark, muddy smudge. DitherSlip resizes your image to fit thermal roll width, turns the grays into dot patterns, and lets you export a clean PNG or raw printer file.

## What it does

You can drag in a photo, upload a file, or paste straight from your clipboard. If you don't want a photo, skip it and type a header, note, and footer to make a plain receipt slip instead.

Stuff you can tweak:
- Paper width: 58mm or 80mm
- Dithering: Floyd-Steinberg, Atkinson, Bayer, and a few others (or pick one of the 4 presets if you don't want to mess with sliders)
- Sliders for brightness, contrast, cutoff, dot size, and sharpening
- Extra toggles: auto-level, speckle cleanup, invert, mirror, border frame, timestamp, and a fake barcode
- Hold down on the preview anytime to peek at the original image before dithering

There's also a rough paper length estimate and a warning if your image has too much solid black (cheap thermal heads hate heavy dark patches and tend to smear them). Your settings and note text stay saved in your browser until you hit Reset.

When you're done, you can save a PNG, copy the image or text art to your clipboard, or download raw ESC/POS bytes. Most actions have keyboard shortcuts too, listed at the bottom of the page.

## Running it locally

It's just plain HTML, CSS, and JS with no frameworks or build steps.

```bash
git clone https://github.com/ansh-codes-dev/ditherslip.git
cd ditherslip
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.
