// ordered dither patterns
var bayer4 = [
   0,  8,  2, 10,
  12,  4, 14,  6,
   3, 11,  1,  9,
  15,  7, 13,  5
];

var bayer2 = [
  0, 2,
  3, 1
];

function clamp255(n) {
  if (n < 0) return 0;
  if (n > 255) return 255;
  return n;
}

//adjust midtones before dithering (below 1 lifts shadows, above 1 darkens)
function applyGamma(gray, gamma) {
  var lut = new Float32Array(256);
  for (var i = 0; i < 256; i++) {
    lut[i] = clamp255(Math.pow(i / 255, gamma) * 255);
  }
  for (var j = 0; j < gray.length; j++){
    gray[j] = lut[Math.round(gray[j])];
  }
  return gray;
}

//snap faint off-white scan backgrounds to pure paper white
function cleanNearWhite(gray, floorVal) {
  for (var i = 0; i < gray.length; i++) {
    if (gray[i] >= floorVal) gray[i] = 255;
  }
  return gray;
}

function addErr(buf, w, h, x, y, val) {
  if (x < 0 || x >= w || y < 0 || y >= h) return;
  buf[y * w + x] += val;
}

// stretch washed-out photos to use full 0..255 range
function stretchLevels(gray) {
  var lo = 255;
  var hi = 0;
  for (var i = 0; i < gray.length; i++) {
    if (gray[i] < lo) lo = gray[i];
    if (gray[i] > hi) hi = gray[i];
  }
  if (hi - lo < 10) return gray;

  var scale = 255 / (hi - lo);
  for (var j = 0; j < gray.length; j++) {
    gray[j] = clamp255((gray[j] - lo) * scale);
  }
  return gray;
}

// light 3x3 edge boost so text/faces stay crisp at 384px
function sharpenGray(gray, w, h, strength) {
  if (!strength || strength <= 0) return gray;
  var out = new Float32Array(gray.length);

  for (var y = 0; y < h; y++) {
    for (var x = 0; x < w; x++) {
      var idx = y * w + x;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        out[idx] = gray[idx];
        continue;
      }
      var avg = (
        gray[idx - 1] +
        gray[idx + 1] +
        gray[idx - w] +
        gray[idx + w]
      ) * 0.25;
      out[idx] = clamp255(gray[idx] + (gray[idx] - avg) * strength);
    }
  }
  return out;
}

function makeGray(imgData, bright, contrast) {
  var px = imgData.data;
  var total = imgData.width * imgData.height;
  var gray = new Float32Array(total);

  // -80..80 slider -> 0.2x to 1.8x contrast
  var factor = (100 + contrast) / 100;

  var p = 0;
  for (var i = 0; i < px.length; i += 4) {
    // flatten transparent pngs onto white paper
    var alpha = px[i + 3] / 255;
    var lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    lum = lum * alpha + 255 * (1 - alpha);

    lum = factor * (lum - 128) + 128 + bright;
    gray[p] = clamp255(lum);
    p++;
  }

  return gray;
}

function ditherImageData(imgData, opts) {
  opts = opts || {};
  var w = imgData.width;
  var h = imgData.height;
  var px = imgData.data;

  var mode = opts.mode || 'floyd';
  var cutoff = typeof opts.threshold === 'number' ? opts.threshold : 128;
  var invert = !!opts.invert;
  var bright = opts.brightness || 0;
  var contrast = opts.contrast || 0;

  var gray = makeGray(imgData, bright, contrast);
  if (opts.autoLevel) gray = stretchLevels(gray);
  if (opts.gamma && opts.gamma !== 1) gray = applyGamma(gray, opts.gamma);
  if (opts.cleanWhite) gray = cleanNearWhite(gray, opts.cleanWhite);
  if (opts.sharpen) gray = sharpenGray(gray, w, h, opts.sharpen);

  for (var y = 0; y < h; y++) {
    // flip direction every other row to cut down diagonal streaks
    var dir = (y % 2 === 0) ? 1 : -1;
    var startX = dir === 1 ? 0 : w - 1;
    var endX = dir === 1 ? w : -1;

    for (var x = startX; x !== endX; x += dir) {
      var idx = y * w + x;
      var oldVal = gray[idx];
      var bit;

      if (mode === 'bayer') {
        var b4 = bayer4[(y % 4) * 4 + (x % 4)];
        var off4 = ((b4 + 0.5) / 16 - 0.5) * 255;
        bit = (oldVal + off4) < cutoff ? 0 : 255;
      } else if (mode === 'bayer2') {
        var b2 = bayer2[(y % 2) * 2 + (x % 2)];
        var off2 = ((b2 + 0.5) / 4 - 0.5) * 255;
        bit = (oldVal + off2) < cutoff ? 0 : 255;
      } else {
        bit = oldVal < cutoff ? 0 : 255;
      }

      if (mode === 'floyd') {
        var err = oldVal - bit;
        addErr(gray, w, h, x + dir, y, err * (7 / 16));
        addErr(gray, w, h, x - dir, y + 1, err * (3 / 16));
        addErr(gray, w, h, x, y + 1, err * (5 / 16));
        addErr(gray, w, h, x + dir, y + 1, err * (1 / 16));
      } else if (mode === 'atkinson') {
        // drops 2/8 of the error so thermal prints stay cleaner
        var share = (oldVal - bit) / 8;
        addErr(gray, w, h, x + dir, y, share);
        addErr(gray, w, h, x + dir * 2, y, share);
        addErr(gray, w, h, x - dir, y + 1, share);
        addErr(gray, w, h, x, y + 1, share);
        addErr(gray, w, h, x + dir, y + 1, share);
        addErr(gray, w, h, x, y + 2, share);
      } else if (mode === 'sierra') {
        // fast 3-neighbor diffusion, softer than floyd
        var sErr = oldVal - bit;
        addErr(gray, w, h, x + dir, y, sErr * 0.5);
        addErr(gray, w, h, x - dir, y + 1, sErr * 0.25);
        addErr(gray, w, h, x, y + 1, sErr * 0.25);
      }

      var out = invert ? 255 - bit : bit;
      var k = idx * 4;
      px[k] = out;
      px[k + 1] = out;
      px[k + 2] = out;
      px[k + 3] = 255;
    }
  }

  if (opts.despeckle) despeckle1Bit(imgData);

    return imgData;
  }

  function getInkPercent(imgData) {
  var px = imgData.data;
  var total = imgData.width * imgData.height;
  if (!total) return 0;

  var dark = 0;
  for (var i = 0; i < px.length; i += 4) {
    if (px[i] < 128) dark++;
  }
  return Math.round((dark / total) * 100);
}

// cheap mini printers overheat/smudge above ~65% solid black
function getPrintNote(inkPct) {
  if (inkPct > 65) return 'heavy ink (try raising cutoff)';
  if (inkPct < 5) return 'very light';
  return 'print ok';
}

// drop lone isolated black dots and tiny white pinholes after dithering
function despeckle1Bit(imgData) {
  var w = imgData.width;
  var h = imgData.height;
  var px = imgData.data;
  var copy = new Uint8ClampedArray(px);

  for (var y = 1; y < h - 1; y++) {
    for (var x = 1; x < w - 1; x++) {
      var darkNeighbors = 0;
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          var nIdx = ((y + dy) * w + (x + dx)) * 4;
          if (copy[nIdx] < 128) darkNeighbors++;
        }
      }

      var idx = (y * w + x) * 4;
      var isDark = copy[idx] < 128;
      var nextVal = null;

      if (isDark && darkNeighbors === 0) nextVal = 255;
      if (!isDark && darkNeighbors === 8) nextVal = 0;

      if (nextVal !== null) {
        px[idx] = nextVal;
        px[idx + 1] = nextVal;
        px[idx + 2] = nextVal;
      }
    }
  }
  return imgData;
}

// detect dense horizontal black bands that make cheap print heads fade
function findHotRows(imgData, maxRatio) {
  var w = imgData.width;
  var h = imgData.height;
  var px = imgData.data;
  var limit = typeof maxRatio === 'number' ? maxRatio : 0.85;
  var hot = 0;
  var peak = 0;

  for (var y = 0; y < h; y++) {
    var dark = 0;
    var rowOff = y * w * 4;
    for (var x = 0; x < w; x++) {
      if (px[rowOff + x * 4] < 128) dark++;
    }
    var ratio = w ? dark / w : 0;
    if (ratio >= limit) hot++;
    if (ratio > peak) peak = ratio;
  }

  return { count: hot, peak: Math.round(peak * 100) };
}

// pack 1-bit canvas into raw ESC/POS raster bytes (GS v 0)
function packThermalBytes(imgData) {
  var w = imgData.width;
  var h = imgData.height;
  var px = imgData.data;
  var xBytes = Math.ceil(w / 8);
  var out = new Uint8Array(8 + xBytes * h);
  var masks = [128, 64, 32, 16, 8, 4, 2, 1];

  out[0] = 29; // GS
  out[1] = 118; // v
  out[2] = 48; // 0
  out[3] = 0; // normal density
  out[4] = xBytes % 256;
  out[5] = Math.floor(xBytes / 256);
  out[6] = h % 256;
  out[7] = Math.floor(h / 256);

  var pos = 8;
  for (var y = 0; y < h; y++) {
    for (var bx = 0; bx < xBytes; bx++) {
      var val = 0;
      for (var bit = 0; bit < 8; bit++) {
        var x = bx * 8 + bit;
        if (x < w && px[(y * w + x) * 4] < 128) {
          val += masks[bit];
        }
      }
      out[pos] = val;
      pos++;
    }
  }
  return out;
}

// turn a 1-bit slip into half-block unicode text for quick terminal/chat paste
function toTextArt(imgData, maxCols) {
  var w = imgData.width;
  var h = imgData.height;
  var px = imgData.data;
  if (!w || !h) return '';

  var cols = maxCols || 48;
  var stepX = w / cols;
  var rows = Math.max(1, Math.round((h / w) * cols / 2));
  var stepY = h / (rows * 2);
  var lines = [];

  for (var r = 0; r < rows; r++) {
    var line = '';
    var syTop = Math.min(h - 1, Math.floor(r * 2 * stepY));
    var syBot = Math.min(h - 1, Math.floor((r * 2 + 1) * stepY));

    for (var c = 0; c < cols; c++) {
      var sx = Math.min(w - 1, Math.floor(c * stepX));
      var topDark = px[(syTop * w + sx) * 4] < 128;
      var botDark = px[(syBot * w + sx) * 4] < 128;

      if (topDark && botDark) {
        line += '\u2588';
      } else if (topDark) {
        line += '\u2580';
      } else if (botDark) {
        line += '\u2584';
      } else {
        line += ' ';
      }
    }
    lines.push(line.replace(/\s+$/, ''));
  }

  return lines.join('\n');
}
