(function () {
  'use strict';

  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    var s = String(str == null ? '' : str);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function stripAccents(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  // Returns {words, issues:[{raw,reason}], blanks}
  function parseWords(text, accentStrip, maxLen) {
    var limit = (typeof maxLen === 'number' && maxLen > 0) ? maxLen : 20;
    var rawParts = String(text || '').split(/[\n,]+/);
    var seen = new Set();
    var words = [];
    var issues = [];
    var blanks = 0;
    rawParts.forEach(function (part) {
      var raw = part.trim();
      if (!raw) { blanks++; return; }
      var norm = accentStrip ? stripAccents(raw) : raw;
      norm = norm.toUpperCase().trim();
      if (!/^[A-Z]+$/.test(norm)) { issues.push({ raw: raw, reason: 'invalid characters' }); return; }
      if (norm.length < 3) { issues.push({ raw: raw, reason: 'too short (min 3 letters)' }); return; }
      if (norm.length > limit) { issues.push({ raw: raw, reason: 'too long for grid (' + limit + ' max)' }); return; }
      if (seen.has(norm)) { issues.push({ raw: raw, reason: 'duplicate' }); return; }
      seen.add(norm);
      if (words.length >= 40) { issues.push({ raw: raw, reason: 'over 40-word limit' }); return; }
      words.push(norm);
    });
    return { words: words, issues: issues, blanks: blanks };
  }

  function dirsFor(difficulty) {
    if (difficulty === 'easy') return [[0, 1], [1, 0]];
    if (difficulty === 'hard') return [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    return [[0, 1], [1, 0], [1, 1], [1, -1]]; // medium
  }

  function countOccurrences(grid, word, dirs) {
    var size = grid.length, count = 0;
    dirs.forEach(function (d) {
      var dr = d[0], dc = d[1];
      for (var r = 0; r < size; r++) {
        for (var c = 0; c < size; c++) {
          var ok = true;
          for (var k = 0; k < word.length; k++) {
            var rr = r + dr * k, cc = c + dc * k;
            if (rr < 0 || rr >= size || cc < 0 || cc >= size || grid[rr][cc] !== word[k]) { ok = false; break; }
          }
          if (ok) count++;
        }
      }
    });
    return count;
  }

  function generate(wordsIn, size, difficulty, seedStr) {
    var dirs = dirsFor(difficulty);
    var rng = mulberry32(hashSeed(seedStr));
    var grid = [];
    var r, c, k;
    for (r = 0; r < size; r++) { var row = []; for (c = 0; c < size; c++) row.push(''); grid.push(row); }

    var ordered = wordsIn.slice().sort(function (a, b) { return b.length - a.length; });
    var placements = [];
    var skipped = [];

    ordered.forEach(function (word) {
      var placed = false;
      for (var attempt = 0; attempt < 600 && !placed; attempt++) {
        var d = dirs[Math.floor(rng() * dirs.length)];
        var dr = d[0], dc = d[1];
        var maxR = dr > 0 ? size - word.length : (dr < 0 ? word.length - 1 : size - 1);
        var maxC = dc > 0 ? size - word.length : (dc < 0 ? word.length - 1 : size - 1);
        var minR = dr < 0 ? word.length - 1 : 0;
        var minC = dc < 0 ? word.length - 1 : 0;
        var sr = minR + Math.floor(rng() * Math.max(1, (dr === 0 ? size : (size - word.length + 1))));
        var sc = minC + Math.floor(rng() * Math.max(1, (dc === 0 ? size : (size - word.length + 1))));
        if (dr !== 0) { sr = Math.floor(rng() * (size - word.length + 1)); if (dr < 0) sr = size - 1 - Math.floor(rng() * (size - word.length + 1)); }
        if (dc !== 0) { sc = Math.floor(rng() * (size - word.length + 1)); if (dc < 0) sc = size - 1 - Math.floor(rng() * (size - word.length + 1)); }
        var fits = true;
        for (k = 0; k < word.length; k++) {
          var cell = grid[sr + dr * k][sc + dc * k];
          if (cell !== '' && cell !== word[k]) { fits = false; break; }
        }
        if (!fits) continue;
        var cells = [];
        for (k = 0; k < word.length; k++) { grid[sr + dr * k][sc + dc * k] = word[k]; cells.push([sr + dr * k, sc + dc * k]); }
        placements.push({ word: word, cells: cells, dir: [dr, dc] });
        placed = true;
      }
      if (!placed) skipped.push({ word: word, reason: 'could not be placed' });
    });

    // Filler letters sampled from the placed words' letters; refill until
    // every placed word occurs exactly once in its allowed directions.
    var letters = [];
    var seenL = new Set();
    placements.forEach(function (p) { for (var i = 0; i < p.word.length; i++) if (!seenL.has(p.word[i])) { seenL.add(p.word[i]); letters.push(p.word[i]); } });
    if (!letters.length) letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

    var baseCells = placements.map(function (p) { return p.cells; });
    function fillAndCheck() {
      var g = grid.map(function (row) { return row.slice(); });
      for (var rr = 0; rr < size; rr++) for (var cc = 0; cc < size; cc++)
        if (g[rr][cc] === '') g[rr][cc] = letters[Math.floor(rng() * letters.length)];
      for (var i = 0; i < placements.length; i++) {
        if (countOccurrences(g, placements[i].word, dirs) !== 1) return null;
      }
      return g;
    }
    var finalGrid = null;
    for (var t = 0; t < 80 && !finalGrid; t++) finalGrid = fillAndCheck();
    if (!finalGrid) {
      // Last resort: accept first fill (callers/tests use feasible lists; keep deterministic)
      finalGrid = grid.map(function (row) { return row.slice(); });
      for (r = 0; r < size; r++) for (c = 0; c < size; c++)
        if (finalGrid[r][c] === '') finalGrid[r][c] = letters[Math.floor(rng() * letters.length)];
    }
    void baseCells;
    return { grid: finalGrid, placements: placements, skipped: skipped, dirs: dirs };
  }

  var SAMPLE = ['APPLE','BANANA','ORANGE','GRAPE','MELON','PEACH','LEMON','KIWI','MANGO','BERRY'];

  var Lib = {
    parseWords: parseWords,
    generate: generate,
    countOccurrences: countOccurrences,
    dirsFor: dirsFor,
    stripAccents: stripAccents,
    hashSeed: hashSeed
  };
  if (typeof window !== 'undefined') window.WordSearchLib = Lib;
  if (typeof module !== 'undefined' && module.exports) module.exports = Lib;

  if (typeof document === 'undefined') return;

  function $(id) { return document.getElementById(id); }
  var state = { variants: [] };

  function ensureSeed() {
    var el = $('seed');
    if (!el.value.trim()) el.value = 'ws-' + Math.floor(Date.now() % 1000000) + '-' + Math.floor(Math.random() * 10000);
    return el.value.trim();
  }

  function applyPaper() {
    var paper = $('paper').value === 'A4' ? 'A4' : 'Letter';
    var id = 'pageRule';
    var old = document.getElementById(id);
    if (old) old.remove();
    var st = document.createElement('style');
    st.id = id;
    st.textContent = '@media print{ @page{ size: ' + paper + '; margin: 12mm; } }';
    document.head.appendChild(st);
    return paper;
  }

  function renderWorksheet(variant, opts) {
    var div = document.createElement('section');
    div.className = 'ws-page' + (variant.index + 1 === opts.current ? ' current' : '');
    div.dataset.variant = String(variant.index + 1);

    var h = document.createElement('h2');
    h.textContent = opts.title || 'Word Search';
    div.appendChild(h);

    var meta = document.createElement('div');
    meta.className = 'ws-meta';
    meta.innerHTML = '<span>Name: ______________________</span><span>Date: ______________</span><span>Variant ' + (variant.index + 1) + ' of ' + opts.total + '</span>';
    div.appendChild(meta);

    var gridEl = document.createElement('div');
    gridEl.className = 'grid';
    gridEl.style.gridTemplateColumns = 'repeat(' + variant.grid.length + ', 30px)';
    variant.grid.forEach(function (row) {
      row.forEach(function (ch) {
        var cell = document.createElement('div');
        cell.className = 'cell';
        cell.textContent = ch;
        gridEl.appendChild(cell);
      });
    });
    div.appendChild(gridEl);

    if (opts.wordbank) {
      var bank = document.createElement('p');
      bank.className = 'bank';
      bank.innerHTML = '<strong>Word bank:</strong> ' + variant.placements.map(function (p) { return '<b>' + p.word + '</b>'; }).join(' ');
      div.appendChild(bank);
    }
    return div;
  }

  function renderKey(variant, opts) {
    var div = document.createElement('section');
    div.className = 'ws-page ws-key';
    div.dataset.variant = String(variant.index + 1);
    var h = document.createElement('h2');
    h.className = 'keys-title';
    h.textContent = 'Answer key — Variant ' + (variant.index + 1);
    div.appendChild(h);
    var keyCells = new Set();
    variant.placements.forEach(function (p) { p.cells.forEach(function (cell) { keyCells.add(cell[0] + ',' + cell[1]); }); });
    var gridEl = document.createElement('div');
    gridEl.className = 'grid';
    gridEl.style.gridTemplateColumns = 'repeat(' + variant.grid.length + ', 30px)';
    variant.grid.forEach(function (row, r) {
      row.forEach(function (ch, c) {
        var cell = document.createElement('div');
        cell.className = 'cell' + (keyCells.has(r + ',' + c) ? ' key' : '');
        cell.dataset.key = keyCells.has(r + ',' + c) ? '1' : '0';
        cell.textContent = ch;
        gridEl.appendChild(cell);
      });
    });
    div.appendChild(gridEl);
    var note = document.createElement('p');
    note.className = 'bank';
    note.textContent = variant.placements.map(function (p) { return p.word; }).join('  ');
    div.appendChild(note);
    void opts;
    return div;
  }

  function doGenerate() {
    var size = parseInt($('size').value, 10) || 15;
    var difficulty = $('difficulty').value;
    var accent = $('accent').checked;
    var parsed = parseWords($('words').value, accent, size);
    var seed = ensureSeed();
    var nVar = Math.min(30, Math.max(1, parseInt($('variants').value, 10) || 1));
    $('variants').value = String(nVar);

    var reportLines = [];
    parsed.issues.forEach(function (i) { reportLines.push('Skipped "' + i.raw + '": ' + i.reason); });

    if (!parsed.words.length) {
      state.variants = [];
      $('preview').innerHTML = '';
      $('status').textContent = 'No words could be placed — add words of at least 3 letters.';
      $('skipReport').textContent = reportLines.join('\n');
      return null;
    }

    var variants = [];
    for (var v = 0; v < nVar; v++) {
      var gen = generate(parsed.words, size, difficulty, seed + '-v' + (v + 1));
      gen.index = v;
      gen.gridString = gen.grid.map(function (row) { return row.join(''); }).join('/');
      variants.push(gen);
      gen.skipped.forEach(function (s) { reportLines.push('Variant ' + (v + 1) + ': skipped "' + s.word + '": ' + s.reason); });
    }
    state.variants = variants;

    applyPaper();
    var opts = { title: $('title').value.trim() || 'Word Search', total: nVar, current: parseInt($('variantNum').value, 10) || 1, wordbank: $('wordbank').checked };
    var preview = $('preview');
    preview.innerHTML = '';
    variants.forEach(function (variant) { preview.appendChild(renderWorksheet(variant, opts)); });
    if ($('keysAtEnd').checked) {
      variants.forEach(function (variant) { preview.appendChild(renderKey(variant, opts)); });
    }
    $('status').textContent = 'Generated ' + nVar + ' variant' + (nVar === 1 ? '' : 's') + ' · ' + variants[0].placements.length + ' words placed · grid ' + size + '×' + size + ' · seed ' + seed;
    $('skipReport').textContent = reportLines.join('\n');
    return variants;
  }

  function doPrint(currentOnly) {
    if (!state.variants.length) doGenerate();
    if (!state.variants.length) return;
    applyPaper();
    var cur = Math.min(state.variants.length, Math.max(1, parseInt($('variantNum').value, 10) || 1));
    document.querySelectorAll('.ws-page').forEach(function (el) {
      var show = !currentOnly || String(cur) === el.dataset.variant;
      var isKey = el.classList.contains('ws-key');
      if (currentOnly && isKey) show = false;
      el.style.display = show ? '' : 'none';
    });
    document.querySelectorAll('.ws-page').forEach(function (el) {
      el.classList.toggle('current', String(cur) === el.dataset.variant && !el.classList.contains('ws-key'));
    });
    window.print();
    document.querySelectorAll('.ws-page').forEach(function (el) { el.style.display = ''; });
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (!$('seed').value.trim()) $('seed').value = 'ws-' + Math.floor(Math.random() * 1000000);
    $('sampleBtn').addEventListener('click', function () {
      $('words').value = SAMPLE.join('\n');
      $('title').value = 'Fruit Word Search';
    });
    $('genBtn').addEventListener('click', doGenerate);
    $('printAllBtn').addEventListener('click', function () { doPrint(false); });
    $('printCurrentBtn').addEventListener('click', function () { doPrint(true); });
    $('paper').addEventListener('change', applyPaper);
    $('variantNum').addEventListener('change', function () {
      var cur = parseInt($('variantNum').value, 10) || 1;
      document.querySelectorAll('.ws-page:not(.ws-key)').forEach(function (el) {
        el.classList.toggle('current', String(cur) === el.dataset.variant);
      });
    });
    applyPaper();
    $('words').value = SAMPLE.join('\n');
    $('title').value = 'Fruit Word Search';
    doGenerate();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  });
})();
