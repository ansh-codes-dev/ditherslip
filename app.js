function $(id) {
  return document.getElementById(id);
}

var canvas = $('out');
var ctx = canvas.getContext('2d', { willReadFrequently: true });

var dropZone = $('dropZone');
var fileInput = $('fileInput');
var dropLabel = $('dropLabel');
var dimsEl = $('dims');

var headerInput = $('headerText');
var noteInput = $('noteText');
var footerInput = $('footerText');

var paperWidthEl = $('paperWidth');
var ditherModeEl = $('ditherMode');

var brightEl = $('brightness');
var contrastEl = $('contrast');
var threshEl = $('threshold');
var dotScaleEl = $('dotScale');
var sharpenEl = $('sharpen');

var autoLevelEl = $('autoLevel');
var flipHEl = $('flipH');
var showBorderEl = $('showBorder');
var invertEl = $('invert');
var showStampEl = $('showStamp');
var showBarcodeEl = $('showBarcode');

var sampleBtn = $('sampleBtn');
var rotateBtn = $('rotateBtn');
var clearImgBtn = $('clearImgBtn');
var resetBtn = $('resetBtn');
var copyBtn = $('copyBtn');
var downloadBtn = $('downloadBtn');
var despeckleEl = $('despeckleChk');
var gammaEl = $('gammaSel');
var binBtn = $('binBtn');
var artBtn = $('artBtn');

var presetBtns = document.querySelectorAll('[data-preset]');
var STORAGE_KEY = 'ditherslip_prefs_v1';

var presets = {
  photo: { mode: 'floyd', bright: 0, contrast: 15, cutoff: 128, dot: 1, sharpen: 2, autoLevel: true },
  meme:  { mode: 'atkinson', bright: 5, contrast: 35, cutoff: 136, dot: 1, sharpen: 5, autoLevel: false },
  retro: { mode: 'bayer', bright: 0, contrast: 20, cutoff: 128, dot: 2, sharpen: 0, autoLevel: false },
  light: { mode: 'atkinson', bright: 20, contrast: 15, cutoff: 108, dot: 1, sharpen: 3, autoLevel: false }
};

var sourceImg = null;
var rotation = 0;
var previewRaw = false;
var rafId = 0;

var despeckle = false;
var gammaVal = 1;
var gammaSteps = [1, 0.75, 1.35];

var undoStack = [];
var redoStack = [];
var lastSnap = '';
var restoringState = false;
var MAX_UNDO = 30;

var lastDimsText = '';
var statusMsg = '';
var toastTimer = 0;

function syncDimsText() {
  dimsEl.textContent = statusMsg ? lastDimsText + ' | ' + statusMsg : lastDimsText;
}

function flashNote(msg) {
  statusMsg = msg;
  syncDimsText();
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    statusMsg = '';
    syncDimsText();
  }, 1800);
}

function syncExtraControls() {
  despeckleEl.checked = despeckle;
  gammaEl.value = '' + gammaVal;
}

function readState() {
  return {
    header: headerInput.value,
    note: noteInput.value,
    footer: footerInput.value,
    width: paperWidthEl.value,
    mode: ditherModeEl.value,
    bright: brightEl.value,
    contrast: contrastEl.value,
    cutoff: threshEl.value,
    dot: dotScaleEl.value,
    sharpen: sharpenEl.value,
    autoLevel: autoLevelEl.checked,
    flipH: flipHEl.checked,
    showBorder: showBorderEl.checked,
    invert: invertEl.checked,
    showStamp: showStampEl.checked,
    showBarcode: showBarcodeEl.checked,
    rotation: rotation,
    despeckle: despeckle,
    gamma: gammaVal
  };
}

function applyState(s) {
  restoringState = true;
  headerInput.value = s.header || '';
  noteInput.value = s.note || '';
  footerInput.value = s.footer || '';
  paperWidthEl.value = s.width || '384';
  ditherModeEl.value = s.mode || 'floyd';
  brightEl.value = s.bright;
  contrastEl.value = s.contrast;
  threshEl.value = s.cutoff;
  dotScaleEl.value = s.dot;
  sharpenEl.value = s.sharpen;
  autoLevelEl.checked = !!s.autoLevel;
  flipHEl.checked = !!s.flipH;
  showBorderEl.checked = !!s.showBorder;
  invertEl.checked = !!s.invert;
  showStampEl.checked = !!s.showStamp;
  showBarcodeEl.checked = !!s.showBarcode;
  rotation = s.rotation || 0;
  despeckle = !!s.despeckle;
    gammaVal = typeof s.gamma === 'number' ? s.gamma : 1;
    syncExtraControls();
    clearPresetActive();
  savePrefs();
  render();
  restoringState = false;
}

function commitHistory() {
  if (restoringState) return;
  var snap = JSON.stringify(readState());
  if (!lastSnap) {
    lastSnap = snap;
    return;
  }
  if (snap === lastSnap) return;
  undoStack.push(lastSnap);
  if (undoStack.length > MAX_UNDO) undoStack.shift();
  redoStack = [];
  lastSnap = snap;
}

function stepUndo() {
  if (!undoStack.length) {
    flashNote('nothing to undo');
    return;
  }
  redoStack.push(lastSnap);
  lastSnap = undoStack.pop();
  applyState(JSON.parse(lastSnap));
  flashNote('undo');
}

function stepRedo() {
  if (!redoStack.length) {
    flashNote('nothing to redo');
    return;
  }
  undoStack.push(lastSnap);
  lastSnap = redoStack.pop();
  applyState(JSON.parse(lastSnap));
  flashNote('redo');
}

function queueRender() {
  if (rafId) return;
  rafId = window.requestAnimationFrame(function () {
    rafId = 0;
    render();
  });
}

function pad2(n) {
  return n < 10 ? '0' + n : '' + n;
}

function getTimestamp() {
  var d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
    ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function breakLongWord(c, word, maxW) {
  var parts = [];
  var cur = '';
  for (var i = 0; i < word.length; i++) {
    if (cur && c.measureText(cur + word[i]).width > maxW) {
      parts.push(cur);
      cur = word[i];
    } else {
      cur += word[i];
    }
  }
  if (cur) parts.push(cur);
  return parts;
}

// word wrap with support for "---" dividers and "[ ] " / "[x] " checklists
function wrapLines(c, text, maxW) {
  var out = [];
  var paras = text.split('\n');

  for (var p = 0; p < paras.length; p++) {
    var raw = paras[p].trim();
    if (!raw) {
      out.push({ kind: 'text', text: '', indent: false });
      continue;
    }
    if (raw === '---') {
      out.push({ kind: 'rule', text: '', indent: false });
      continue;
    }

    var itemKind = 'text';
    var limit = maxW;
    if (raw.indexOf('[ ] ') === 0 || raw === '[ ]') {
      itemKind = 'box';
      raw = raw.slice(3).trim();
      limit = maxW - 18;
    } else if (raw.indexOf('[x] ') === 0 || raw.indexOf('[X] ') === 0 || raw === '[x]' || raw === '[X]') {
      itemKind = 'check';
      raw = raw.slice(3).trim();
      limit = maxW - 18;
    }

    if (!raw) {
      out.push({ kind: itemKind, text: '', indent: false });
      continue;
    }

    var words = raw.split(/\s+/);
    var line = '';
    var first = true;

    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (c.measureText(w).width > limit) {
        if (line) {
          out.push({ kind: first ? itemKind : 'text', text: line, indent: !first && itemKind !== 'text' });
          line = '';
          first = false;
        }
        var chunks = breakLongWord(c, w, limit);
        for (var k = 0; k < chunks.length; k++) {
          if (k === chunks.length - 1) {
            line = chunks[k];
          } else {
            out.push({ kind: first ? itemKind : 'text', text: chunks[k], indent: !first && itemKind !== 'text' });
            first = false;
          }
        }
        continue;
      }

      var test = line ? line + ' ' + w : w;
      if (c.measureText(test).width <= limit) {
        line = test;
      } else {
        out.push({ kind: first ? itemKind : 'text', text: line, indent: !first && itemKind !== 'text' });
        line = w;
        first = false;
      }
    }

    if (line) {
      out.push({ kind: first ? itemKind : 'text', text: line, indent: !first && itemKind !== 'text' });
    }
  }
  return out;
}

// build a quick test image so the preview isnt blank on first load
function makeTestPattern() {
  var c = document.createElement('canvas');
  c.width = 360;
  c.height = 220;
  var g = c.getContext('2d');

  // grayscale gradient band
  var grad = g.createLinearGradient(0, 0, 360, 0);
  grad.addColorStop(0, '#000');
  grad.addColorStop(0.5, '#888');
  grad.addColorStop(1, '#fff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 360, 70);

  // light lower backdrop
  g.fillStyle = '#e6e6e6';
  g.fillRect(0, 70, 360, 150);

  // shaded sphere to test halftone dots
  var rad = g.createRadialGradient(85, 130, 8, 95, 145, 58);
  rad.addColorStop(0, '#fff');
  rad.addColorStop(0.65, '#777');
  rad.addColorStop(1, '#111');
  g.fillStyle = rad;
  g.beginPath();
  g.arc(95, 145, 54, 0, Math.PI * 2);
  g.fill();

  // simple cat head doodle
  g.fillStyle = '#222';
  g.beginPath();
  g.moveTo(215, 128); g.lineTo(228, 92); g.lineTo(255, 118);
  g.lineTo(295, 118); g.lineTo(322, 92); g.lineTo(335, 128);
  g.arc(275, 150, 52, -0.35, Math.PI + 0.35);
  g.fill();

  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(256, 144, 7, 0, Math.PI * 2);
  g.arc(294, 144, 7, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = '#fff';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(266, 165);
  g.lineTo(275, 173);
  g.lineTo(284, 165);
  g.stroke();

  sourceImg = c;
  rotation = 0;
  dropLabel.textContent = 'Test pattern loaded (drop a pic to replace)';
  render();
}

function capSourceSize(img, maxSide) {
  var biggest = Math.max(img.width, img.height);
  if (biggest <= maxSide) return img;

  var scale = maxSide / biggest;
  var c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  var g = c.getContext('2d');
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

function loadImageFile(file) {
  if (!file || file.type.indexOf('image/') !== 0) return;
  var reader = new FileReader();
  reader.onload = function (ev) {
    var img = new Image();
    img.onload = function () {
      sourceImg = capSourceSize(img, 1200);
      rotation = 0;
      dropLabel.textContent = file.name || 'Pasted image';
      render();
    };
    img.onerror = function () {
          flashNote('could not read image');
        };
        img.src = ev.target.result;
      };
      reader.onerror = function () {
        flashNote('file read failed');
      };
      reader.readAsDataURL(file);
}

function buildDitheredCanvas(targetW, opts) {
  var srcW = sourceImg.width;
  var srcH = sourceImg.height;
  var swapped = (rotation === 90 || rotation === 270);
  var rotW = swapped ? srcH : srcW;
  var rotH = swapped ? srcW : srcH;

  var drawW = targetW;
  var drawH = Math.max(1, Math.round(rotH * (targetW / rotW)));

  var dot = opts.dotScale || 1;
  var sw = Math.max(1, Math.round(drawW / dot));
  var sh = Math.max(1, Math.round(drawH / dot));

  var tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  var tctx = tmp.getContext('2d');

  // white fill first so transparent areas stay paper-white
  tctx.fillStyle = '#fff';
  tctx.fillRect(0, 0, sw, sh);

  tctx.save();
  tctx.translate(sw / 2, sh / 2);
  if (opts.flipH) tctx.scale(-1, 1);
  tctx.rotate((rotation * Math.PI) / 180);
  if (swapped) {
    tctx.drawImage(sourceImg, -sh / 2, -sw / 2, sh, sw);
  } else {
    tctx.drawImage(sourceImg, -sw / 2, -sh / 2, sw, sh);
  }
  tctx.restore();

  if (!opts.skipDither) {
    var imgData = tctx.getImageData(0, 0, sw, sh);
    ditherImageData(imgData, opts);
    tctx.putImageData(imgData, 0, 0);
  }

  return { canvas: tmp, w: drawW, h: drawH };
}

function drawDashedLine(c, x1, x2, y, color) {
  c.fillStyle = color;
  for (var x = x1; x < x2; x += 8) {
    c.fillRect(x, y, 4, 1);
  }
}

// deterministic faux barcode from text
function drawBarcode(c, x, y, w, h, seed, color) {
  var hash = 2166136261;
  for (var i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  c.fillStyle = color;
  var curX = x + 6;
  var endX = x + w - 6;

  // start guard bars
  c.fillRect(curX, y, 2, h);
  c.fillRect(curX + 4, y, 2, h);
  curX += 10;

  while (curX < endX - 12) {
    hash = (hash * 1664525 + 1013904223) | 0;
    var bits = Math.abs(hash);
    var barW = (bits % 3) + 1;
    var gapW = ((bits >> 3) % 3) + 2;
    if (curX + barW < endX - 10) {
      c.fillRect(curX, y, barW, h - 4);
    }
    curX += barW + gapW;
  }

  // end guard bars
  c.fillRect(endX - 6, y, 2, h);
  c.fillRect(endX - 2, y, 2, h);
}

function render() {
  var W = parseInt(paperWidthEl.value, 10) || 384;
  var pad = 12;
  var innerW = W - pad * 2;

  var bright = parseInt(brightEl.value, 10);
  var contrast = parseInt(contrastEl.value, 10);
  var cutoff = parseInt(threshEl.value, 10);
  var dotScale = parseInt(dotScaleEl.value, 10);
  var sharpen = parseInt(sharpenEl.value, 10);
  var invert = invertEl.checked;

  $('brightnessVal').textContent = bright;
  $('contrastVal').textContent = contrast;
  $('thresholdVal').textContent = cutoff;
  $('dotScaleVal').textContent = dotScale;
  $('sharpenVal').textContent = sharpen;

  var header = headerInput.value.trim();
  var note = noteInput.value.trim();
  var footer = footerInput.value.trim();
  var showStamp = showStampEl.checked;
  var showBarcode = showBarcodeEl.checked;

  var bg = invert ? '#000' : '#fff';
  var fg = invert ? '#fff' : '#000';

  // measure note lines using final font before sizing canvas
  ctx.font = '14px monospace';
  var noteLines = note ? wrapLines(ctx, note, innerW) : [];

  var imgBlock = null;
  if (sourceImg) {
    imgBlock = buildDitheredCanvas(innerW, {
      mode: ditherModeEl.value,
      brightness: bright,
      contrast: contrast,
      threshold: cutoff,
      dotScale: dotScale,
      sharpen: sharpen * 0.15,
      autoLevel: autoLevelEl.checked,
      gamma: gammaVal,
      cleanWhite: despeckle ? 248 : 0,
      despeckle: despeckle,
      flipH: flipHEl.checked,
      invert: invert,
      skipDither: previewRaw
    });
  }

  // calculate total strip height
  var totalH = pad;
  if (header) totalH += 34;
  if (imgBlock) totalH += imgBlock.h + 12;
  if (noteLines.length) totalH += noteLines.length * 19 + 10;
  if (!header && !imgBlock && !noteLines.length) totalH += 90;

  var hasFooter = footer || showStamp || showBarcode;
  if (hasFooter) {
    totalH += 10;
    if (footer) totalH += 18;
    if (showStamp) totalH += 18;
    if (showBarcode) totalH += 46;
  }
  totalH += pad;

  canvas.width = W;
  canvas.height = totalH;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, totalH);

  var y = pad;

  if (header) {
    ctx.fillStyle = fg;
    ctx.font = 'bold 18px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(header.toUpperCase(), W / 2, y + 2, innerW);
    y += 26;
    drawDashedLine(ctx, pad, W - pad, y, fg);
    y += 8;
  }

  if (imgBlock) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(imgBlock.canvas, pad, y, imgBlock.w, imgBlock.h);
    y += imgBlock.h + 12;
  }

  if (noteLines.length) {
    ctx.fillStyle = fg;
    ctx.strokeStyle = fg;
    ctx.lineWidth = 1.5;
    ctx.font = '14px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    for (var i = 0; i < noteLines.length; i++) {
      var item = noteLines[i];
      if (item.kind === 'rule') {
        drawDashedLine(ctx, pad, W - pad, y + 8, fg);
      } else if (item.kind === 'box' || item.kind === 'check') {
        ctx.strokeRect(pad + 1, y + 2, 10, 10);
        if (item.kind === 'check') {
          ctx.fillRect(pad + 4, y + 5, 4, 4);
        }
        ctx.fillText(item.text, pad + 18, y);
      } else {
        ctx.fillText(item.text, item.indent ? pad + 18 : pad, y);
      }
      y += 19;
    }
    y += 10;
  }

  if (!header && !imgBlock && !noteLines.length) {
    ctx.fillStyle = fg;
    ctx.font = '13px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('drop a pic or type a note', W / 2, y + 45);
    y += 90;
  }

  if (hasFooter) {
    drawDashedLine(ctx, pad, W - pad, y, fg);
    y += 10;

    ctx.fillStyle = fg;
    ctx.font = '12px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    if (footer) {
      ctx.fillText(footer, W / 2, y, innerW);
      y += 18;
    }
    if (showStamp) {
      ctx.fillText(getTimestamp(), W / 2, y);
      y += 18;
    }
    if (showBarcode) {
      var seed = (header || footer || 'DITHERSLIP') + W;
      drawBarcode(ctx, pad, y + 4, innerW, 38, seed, fg);
      y += 46;
    }
  }

  if (showBorderEl.checked) {
    ctx.strokeStyle = fg;
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, W - 8, totalH - 8);
  }

  // 203 dpi thermal printers run roughly 8 dots per mm
  var mm = Math.round(totalH / 8);
  if (previewRaw) {
    lastDimsText = W + ' x ' + totalH + ' px (~' + mm + 'mm) | original preview (release to dither)';
  } else {
    var finalData = ctx.getImageData(0, 0, W, totalH);
    var ink = getInkPercent(finalData);
    var hot = findHotRows(finalData, 0.85);
    var line = W + ' x ' + totalH + ' px (~' + mm + 'mm) | ' + ink + '% ink (' + getPrintNote(ink) + ')';
    if (hot.count >= 10) line += ' | ' + hot.count + ' dark rows';
    if (despeckle) line += ' | clean';
    if (gammaVal !== 1) line += ' | g=' + gammaVal;
    lastDimsText = line;
  }
  syncDimsText();
}

function clearPresetActive() {
  for (var i = 0; i < presetBtns.length; i++) {
    presetBtns[i].classList.remove('active');
  }
}

function savePrefs() {
  try {
    var data = {
      width: paperWidthEl.value,
      mode: ditherModeEl.value,
      bright: brightEl.value,
      contrast: contrastEl.value,
      cutoff: threshEl.value,
      dot: dotScaleEl.value,
      sharpen: sharpenEl.value,
      autoLevel: autoLevelEl.checked,
      flipH: flipHEl.checked,
      showBorder: showBorderEl.checked,
      invert: invertEl.checked,
      showStamp: showStampEl.checked,
      showBarcode: showBarcodeEl.checked,
      header: headerInput.value,
      note: noteInput.value,
      footer: footerInput.value,
      despeckle: despeckle,
      gamma: gammaVal
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {}
}

function loadPrefs() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    var p = JSON.parse(raw);
    if (p.width) paperWidthEl.value = p.width;
    if (p.mode) ditherModeEl.value = p.mode;
    if (p.bright !== undefined) brightEl.value = p.bright;
    if (p.contrast !== undefined) contrastEl.value = p.contrast;
    if (p.cutoff !== undefined) threshEl.value = p.cutoff;
    if (p.dot !== undefined) dotScaleEl.value = p.dot;
    if (p.sharpen !== undefined) sharpenEl.value = p.sharpen;
    autoLevelEl.checked = !!p.autoLevel;
    flipHEl.checked = !!p.flipH;
    showBorderEl.checked = !!p.showBorder;
    invertEl.checked = !!p.invert;
    if (p.showStamp !== undefined) showStampEl.checked = !!p.showStamp;
    showBarcodeEl.checked = !!p.showBarcode;
    if (typeof p.header === 'string') headerInput.value = p.header;
    if (typeof p.note === 'string') noteInput.value = p.note;
    if (typeof p.footer === 'string') footerInput.value = p.footer;
    despeckle = !!p.despeckle;
        if (typeof p.gamma === 'number' && p.gamma > 0) gammaVal = p.gamma;
      } catch (e) {}
      syncExtraControls();
    }

function applyPreset(name, btn) {
  var p = presets[name];
  if (!p) return;
  ditherModeEl.value = p.mode;
  brightEl.value = p.bright;
  contrastEl.value = p.contrast;
  threshEl.value = p.cutoff;
  dotScaleEl.value = p.dot;
  sharpenEl.value = p.sharpen;
  autoLevelEl.checked = p.autoLevel;
  clearPresetActive();
  if (btn) btn.classList.add('active');
  savePrefs();
  render();
  commitHistory();
}

for (var b = 0; b < presetBtns.length; b++) {
  presetBtns[b].addEventListener('click', function () {
    applyPreset(this.getAttribute('data-preset'), this);
  });
}

// file picker + drag and drop
fileInput.addEventListener('change', function () {
  if (fileInput.files && fileInput.files[0]) {
    loadImageFile(fileInput.files[0]);
  }
});

dropZone.addEventListener('dragover', function (e) {
  e.preventDefault();
  dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', function () {
  dropZone.classList.remove('dragover');
});

dropZone.addEventListener('drop', function (e) {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer && e.dataTransfer.files[0]) {
    loadImageFile(e.dataTransfer.files[0]);
  }
});

// allow dropping an image anywhere on the page
window.addEventListener('dragover', function (e) {
  e.preventDefault();
});
window.addEventListener('drop', function (e) {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer && e.dataTransfer.files[0]) {
    loadImageFile(e.dataTransfer.files[0]);
  }
});

// paste screenshots directly with Ctrl+V
window.addEventListener('paste', function (e) {
  var items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  for (var i = 0; i < items.length; i++) {
    if (items[i].type.indexOf('image/') === 0) {
      loadImageFile(items[i].getAsFile());
      break;
    }
  }
});

// hold click or touch on the strip to compare against the undithered image
function stopPeek() {
  if (!previewRaw) return;
  previewRaw = false;
  render();
}

canvas.addEventListener('mousedown', function () {
  if (!sourceImg) return;
  previewRaw = true;
  render();
});
window.addEventListener('mouseup', stopPeek);
canvas.addEventListener('mouseleave', stopPeek);

canvas.addEventListener('touchstart', function () {
  if (!sourceImg) return;
  previewRaw = true;
  render();
}, { passive: true });
canvas.addEventListener('touchend', stopPeek);
canvas.addEventListener('touchcancel', stopPeek);

// live controls
var liveInputs = [
  headerInput, noteInput, footerInput,
  paperWidthEl, ditherModeEl,
  brightEl, contrastEl, threshEl, dotScaleEl, sharpenEl,
  autoLevelEl, flipHEl, showBorderEl, invertEl, showStampEl, showBarcodeEl
];

for (var i = 0; i < liveInputs.length; i++) {
  liveInputs[i].addEventListener('input', function () {
    clearPresetActive();
    savePrefs();
    queueRender();
  });
  liveInputs[i].addEventListener('change', function () {
    clearPresetActive();
    savePrefs();
    queueRender();
    commitHistory();
  });
}

sampleBtn.addEventListener('click', makeTestPattern);

rotateBtn.addEventListener('click', function () {
  if (!sourceImg) return;
  rotation = (rotation + 90) % 360;
  render();
  commitHistory();
});

clearImgBtn.addEventListener('click', function () {
  sourceImg = null;
  rotation = 0;
  fileInput.value = '';
  dropLabel.textContent = 'Drop a pic or click here';
  render();
  commitHistory();
});

despeckleEl.addEventListener('change', function () {
  despeckle = despeckleEl.checked;
  savePrefs();
  render();
  commitHistory();
  flashNote(despeckle ? 'speckle clean on' : 'speckle clean off');
});

gammaEl.addEventListener('change', function () {
  gammaVal = parseFloat(gammaEl.value) || 1;
  savePrefs();
  render();
  commitHistory();
  flashNote('gamma ' + gammaVal);
});

resetBtn.addEventListener('click', function () {
  headerInput.value = '';
  noteInput.value = '';
  footerInput.value = '';
  paperWidthEl.value = '384';
  ditherModeEl.value = 'floyd';
  brightEl.value = '0';
  contrastEl.value = '10';
  threshEl.value = '128';
  dotScaleEl.value = '1';
  sharpenEl.value = '0';
  autoLevelEl.checked = false;
  flipHEl.checked = false;
  showBorderEl.checked = false;
  invertEl.checked = false;
  showStampEl.checked = true;
  showBarcodeEl.checked = false;
  rotation = 0;
  despeckle = false;
    gammaVal = 1;
    syncExtraControls();
    clearPresetActive();
  try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  render();
  commitHistory();
  flashNote('reset');
});

function exportThermalBin() {
  var data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  var bytes = packThermalBytes(data);
  var blob = new Blob([bytes], { type: 'application/octet-stream' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  var stamp = getTimestamp().replace(/[: ]/g, '-');
  var prefix = slugify(headerInput.value) || 'ditherslip';
  a.download = prefix + '-' + stamp + '.bin';
  a.href = url;
  a.click();
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  flashNote('saved ' + bytes.length + 'b .bin');
}

binBtn.addEventListener('click', exportThermalBin);

function copyTextArt() {
  if (!navigator.clipboard || !navigator.clipboard.writeText) {
    flashNote('clipboard blocked');
    return;
  }
  var data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  var art = toTextArt(data, 48);
  navigator.clipboard.writeText(art).then(function () {
      flashNote('copied text art');
    }).catch(function () {
      flashNote('copy blocked');
    });
  }

  artBtn.addEventListener('click', copyTextArt);

window.addEventListener('keydown', function (e) {
  var tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  var key = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey) {
    if (key === 's') {
      e.preventDefault();
      downloadBtn.click();
    } else if (key === 'z' && e.shiftKey) {
      e.preventDefault();
      stepRedo();
    } else if (key === 'z') {
      e.preventDefault();
      stepUndo();
    } else if (key === 'y') {
      e.preventDefault();
      stepRedo();
    }
    return;
  }
  if (e.altKey) return;

  if (key === 'r') {
    rotateBtn.click();
  } else if (key === 'i') {
    invertEl.checked = !invertEl.checked;
    savePrefs();
    render();
    commitHistory();
  } else if (key === 'f') {
    flipHEl.checked = !flipHEl.checked;
    savePrefs();
    render();
    commitHistory();
  } else if (key === 'b') {
    showBorderEl.checked = !showBorderEl.checked;
    savePrefs();
    render();
    commitHistory();
  } else if (key === 'd') {
      despeckle = !despeckle;
      syncExtraControls();
      savePrefs();
      render();
      commitHistory();
      flashNote(despeckle ? 'speckle clean on' : 'speckle clean off');
    } else if (key === 'g') {
      var gi = gammaSteps.indexOf(gammaVal);
      gammaVal = gammaSteps[(gi + 1) % gammaSteps.length];
      syncExtraControls();
      savePrefs();
      render();
      commitHistory();
      flashNote('gamma ' + gammaVal);
  } else if (key === 'm') {
    var nextIdx = (ditherModeEl.selectedIndex + 1) % ditherModeEl.options.length;
    ditherModeEl.selectedIndex = nextIdx;
    clearPresetActive();
    savePrefs();
    render();
    commitHistory();
    flashNote(ditherModeEl.value);
  } else if (key === '[' || key === ']') {
    var cur = parseInt(threshEl.value, 10) || 128;
    var delta = key === ']' ? 4 : -4;
    threshEl.value = '' + clamp255(cur + delta);
    clearPresetActive();
    savePrefs();
    render();
    commitHistory();
    flashNote('cutoff ' + threshEl.value);
  } else if (key === 'e') {
    exportThermalBin();
  } else if (key === 't') {
    copyTextArt();
  } else if (key === 'c') {
    copyBtn.click();
  } else if (key >= '1' && key <= '4') {
    var idx = parseInt(key, 10) - 1;
    if (presetBtns[idx]) presetBtns[idx].click();
  }
});

copyBtn.addEventListener('click', function () {
  if (!navigator.clipboard || !window.ClipboardItem) {
    copyBtn.textContent = 'Use Download';
    setTimeout(function () { copyBtn.textContent = 'Copy PNG'; }, 1500);
    return;
  }

  canvas.toBlob(function (blob) {
    if (!blob) return;
    navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(function () {
      copyBtn.textContent = 'Copied!';
      copyBtn.classList.add('done');
      setTimeout(function () {
        copyBtn.textContent = 'Copy PNG';
        copyBtn.classList.remove('done');
      }, 1400);
    }).catch(function () {
      copyBtn.textContent = 'Copy blocked';
      setTimeout(function () { copyBtn.textContent = 'Copy PNG'; }, 1500);
    });
  }, 'image/png');
});

function slugify(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
}

downloadBtn.addEventListener('click', function () {
  var a = document.createElement('a');
  var stamp = getTimestamp().replace(/[: ]/g, '-');
  var prefix = slugify(headerInput.value) || 'ditherslip';
  a.download = prefix + '-' + stamp + '.png';
  a.href = canvas.toDataURL('image/png');
    a.click();
    flashNote('saved png');
  });

// restore saved settings and load the test pattern on open
loadPrefs();
makeTestPattern();
lastSnap = JSON.stringify(readState());
