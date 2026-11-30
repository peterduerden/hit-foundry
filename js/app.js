/*
 * Hit Foundry: the page. The sound engine is js/synth.js (HitSynth), the files js/wav.js (HitWav), the change history in the Help
 * js/changes.js (UnoChanges, the same file as in the UNO Drum apps).
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const H = window.HitSynth, W = window.HitWav;
  // the effects' colours: the UNO apps' Clap red (overdrive), Cymbal green (crusher), Kick 2 blue (room)
  const FX_COLOURS = { shape: '#e0b43a', drive: '#f0607a', crush: '#4cc38a', room: '#4f8ef7' };
  const STORE = 'hit-foundry-sound';

  // ------------------------------------------------------------ the sound's state (kept in the browser between visits)
  let S = H.create(48000);
  let fxKept = null; // the effects, while the Effects switch is off, to compare without them (see fxState)
  const st = { rate: 48000, bits: 24, start: 'kick1', engine: 'kick', params: {}, fx: S.fxDefaults(), seed: S.newSeed(), locks: new Set(), name: '' };
  let out = null; // the sound as the file holds it (Float32Array, -1..1)

  const startName = id => (S.STARTS.find(s => s.id === id) || { name: id }).name;
  /** the Envelope the generator and starting point begin with, except locked settings */
  const startShape = () => { const sh = S.shapeFor(st.start, st.engine), into = fxKept || st.fx; for (const id of S.SHAPE_IDS) if (!st.locks.has('fx:' + id)) into[id] = sh[id]; };
  const defaultName = () => startName(st.start) + ' - ' + S.engineById(st.engine).name;
  function restore() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { /* storage blocked or spoilt: start afresh */ }
    if (saved) apply(saved, true);
    else { st.params = S.defaultsFor(st.start).params; startShape(); st.name = defaultName(); }
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(recipe())); } catch (e) { /* storage blocked: kept for this visit only */ }
  }
  /** the sound as a recipe: everything that makes it (and the file settings) */
  const recipe = () => ({ app: 'Hit Foundry', recipe: 1, name: st.name, start: st.start, engine: st.engine, params: Object.assign({}, st.params),
    fx: Object.assign({}, st.fx), seed: st.seed, rate: st.rate, bits: st.bits, locks: [...st.locks] });
  /** take a recipe (or the saved state): unknown generators are refused, unknown settings left out, values kept in range */
  function apply(r, quiet) {
    if (!r || typeof r !== 'object' || !S.engineById(r.engine)) { if (!quiet) alert('This is not a Hit Foundry recipe (no generator it knows).'); return false; }
    if (H.RATES.includes(+r.rate)) { st.rate = +r.rate; S = H.create(st.rate); $('optRate').value = String(st.rate); }
    if (H.BITS.includes(+r.bits)) { st.bits = +r.bits; $('optBits').value = String(st.bits); }
    st.start = S.STARTS.some(s => s.id === r.start) ? r.start : 'kick1';
    st.engine = r.engine;
    const e = S.engineById(st.engine), d = S.defaultsFor(st.start, st.engine).params;
    st.params = {}; for (const p of e.params) st.params[p.id] = S.clampParam(p, r.params && isFinite(r.params[p.id]) ? +r.params[p.id] : d[p.id]);
    st.fx = S.fxDefaults(); fxKept = null; for (const p of S.FX) if (r.fx && isFinite(r.fx[p.id])) st.fx[p.id] = S.clampParam(p, +r.fx[p.id]);
    st.seed = Number.isInteger(r.seed) ? r.seed >>> 0 : S.newSeed();
    st.locks = new Set(Array.isArray(r.locks) ? r.locks.filter(id => e.params.some(p => p.id === id) || S.SHAPE_IDS.some(s => 'fx:' + s === id)) : []);
    st.name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 80) : defaultName();
    return true;
  }

  // ------------------------------------------------------------ sliders (as the builder's generator)
  const sliderPos = (p, v) => Math.round(1000 * (p.log ? Math.log(v / p.min) / Math.log(p.max / p.min) : (v - p.min) / (p.max - p.min)));
  const sliderValue = (p, pos) => S.clampParam(p, p.log ? p.min * Math.pow(p.max / p.min, pos / 1000) : p.min + (p.max - p.min) * pos / 1000);
  function paramText(p, v) {
    if (p.labels) return p.labels[Math.round(v) - p.min] || String(v);
    if (p.off != null && v >= p.off) return 'off';
    if (p.unit === 'Hz') { const t = v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + ' kHz' : Math.round(v) + ' Hz'; return p.note ? t + ' · ' + S.noteName(v).name : t; }
    if (p.unit === 'ms') return v === 0 ? '0 ms' : v >= 1000 ? (v / 1000).toFixed(2) + ' s' : v < 10 ? v.toFixed(v < 1 ? 2 : 1) + ' ms' : Math.round(v) + ' ms';
    if (p.unit === 'curve') return (v < 0.4 ? 'fast ' : v > 0.6 ? 'slow ' : 'even ') + v.toFixed(2);
    if (p.step === 1) return String(Math.round(v)) + (p.unit === 'bits' ? (v >= 24 ? ' (off)' : ' bits') : '');
    return v.toFixed(p.max - p.min <= 2 ? 3 : 2) + (p.unit ? ' ' + p.unit : '');
  }
  function sliderRow(box, p, values, idPrefix, withLock, colour, isFx) {
    const key = (isFx ? 'fx:' : '') + p.id; // the lock's name (an effect's apart from a generator setting of the same name)
    const name = el('label', 'syn-name', p.name), range = document.createElement('input'), outp = document.createElement('output');
    range.type = 'range'; range.id = idPrefix + p.id; range.dataset.param = p.id;
    const whole = p.labels || p.step === 1; // named choices and whole numbers move one at a time
    if (whole) { range.min = p.min; range.max = p.max; range.step = 1; range.value = values[p.id]; } else { range.min = 0; range.max = 1000; range.step = 1; range.value = sliderPos(p, values[p.id]); }
    if (colour) range.style.accentColor = colour;
    name.htmlFor = range.id; if (p.about) name.title = range.title = p.about;
    outp.textContent = paramText(p, values[p.id]);
    range.oninput = () => { values[p.id] = whole ? +range.value : sliderValue(p, +range.value); outp.textContent = paramText(p, values[p.id]); update(); if (isFx) { fxKept = null; fxState(); } };
    range.onchange = () => { if ($('optAuto').checked) play(); };
    box.append(name, range, outp);
    if (!withLock) return;
    const lock = el('button', 'lock', '🔒');
    lock.type = 'button'; lock.dataset.param = p.id;
    const lockUi = () => { const on = st.locks.has(key); lock.classList.toggle('on', on); lock.title = on ? p.name + ' is locked: 🎲 Roll keeps it. Click to unlock.' : 'Lock ' + p.name + ' so 🎲 Roll keeps it'; lock.setAttribute('aria-pressed', on); };
    lock.onclick = () => { st.locks.has(key) ? st.locks.delete(key) : st.locks.add(key); lockUi(); save(); };
    lockUi();
    box.appendChild(lock);
  }

  // ------------------------------------------------------------ the parts of the page
  function engineList() {
    const nav = $('engineList'); nav.innerHTML = '';
    for (const g of S.GROUPS) {
      nav.appendChild(el('div', 'group', g));
      for (const e of S.ENGINES.filter(x => x.group === g)) {
        const b = el('button', 'eng' + (e.id === st.engine ? ' on' : ''), e.name);
        b.type = 'button'; b.dataset.engine = e.id; b.title = e.about; b.setAttribute('aria-pressed', e.id === st.engine);
        b.onclick = () => { if (st.engine === e.id) return; st.engine = e.id; st.params = S.defaultsFor(st.start, e.id).params; st.locks.clear(); startShape(); st.name = defaultName(); all(); if ($('optAuto').checked) play(); };
        nav.appendChild(b);
      }
    }
  }
  function startList() {
    const sel = $('start'); sel.innerHTML = '';
    for (const s of S.STARTS) sel.appendChild(new Option(s.name, s.id));
    sel.value = st.start;
  }
  function paramsUi() {
    const e = S.engineById(st.engine), box = $('params');
    $('engName').textContent = e.name; $('engAbout').textContent = e.about;
    box.innerHTML = '';
    for (const p of e.params) sliderRow(box, p, st.params, 'p-', true);
  }
  function fxUi() {
    const box = $('fx'); box.innerHTML = '';
    for (const g of S.FX_GROUPS) {
      const col = el('div', 'fx-col'), rows = el('div', 'syn-params' + (g.id === 'shape' ? ' with-locks' : '')), t = el('div', 'syn-fx-title', g.name);
      t.style.borderLeftColor = FX_COLOURS[g.id]; col.append(t, rows); box.appendChild(col);
      for (const p of S.FX.filter(q => q.fx === g.id)) sliderRow(rows, p, st.fx, 'fx-', g.id === 'shape', FX_COLOURS[g.id], true);
    }
    fxState();
  }
  // The Effects switch: A/B. Off keeps the settings (fxKept) and switching on brings them back; moving an effect while they are
  // off starts again from there
  const fxState = () => {
    const on = S.fxOn(st.fx), b = $('fxSwitch'), s = $('fxState'); if (on) fxKept = null;
    b.dataset.state = on ? 'on' : 'off'; b.setAttribute('aria-checked', String(on)); b.disabled = !on && !fxKept;
    b.title = on ? 'The effects are on. Switch off to hear the sound without them (they are kept)' : fxKept ? 'The effects are off (kept, dimmed). Switch on to hear them again' : 'No effect is set: move one to turn the effects on';
    s.textContent = on ? 'On' : 'Off'; s.classList.toggle('on', on);
    $('fx').classList.toggle('kept', !!fxKept);
  };
  /** the whole page from the state (after a new generator, starting point, rate or recipe) */
  function all() { startList(); engineList(); paramsUi(); fxUi(); $('soundName').value = st.name; update(); }

  // ------------------------------------------------------------ making, drawing and playing the sound
  function update() {
    const raw = S.render(st.engine, st.params, st.seed, st.fx);
    out = W.quantize(raw, st.bits, st.seed);
    const bytes = 44 + out.length * st.bits / 8;
    $('info').textContent = (out.length / st.rate).toFixed(3) + ' s · ' + out.length.toLocaleString('en-GB') + ' samples · ' + st.rate / 1000 + ' kHz · ' +
      (st.bits === 32 ? '32-bit float' : st.bits + '-bit') + ' · ' + (bytes / 1024).toFixed(1) + ' KB · seed ' + st.seed;
    drawWave(); drawSpectrum(); save();
  }
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  function canvasFor(c) {
    const dpr = window.devicePixelRatio || 1, w = Math.max(1, Math.round(c.clientWidth * dpr)), h = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
    return { g, w, h, dpr };
  }
  function drawWave() {
    const c = $('wave'); if (!out || !c.clientWidth) return;
    const { g, w, h, dpr } = canvasFor(c), n = out.length, mid = h / 2;
    // time grid: lines every 10, 50, 100, 500 ms … so there are 4 to 12 of them
    const secs = n / st.rate, steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2], step = steps.find(s => secs / s <= 12) || 2;
    g.strokeStyle = css('--grid'); g.lineWidth = 1; g.fillStyle = css('--muted'); g.font = (10 * dpr) + 'px system-ui';
    for (let t = step; t < secs; t += step) { const x = Math.round(t / secs * w) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.fillText(step < 1 ? Math.round(t * 1000) + ' ms' : t.toFixed(0) + ' s', x + 3 * dpr, 12 * dpr); }
    g.beginPath(); g.moveTo(0, mid + 0.5); g.lineTo(w, mid + 0.5); g.stroke();
    const Y = v => mid - v * mid * 0.95;
    if (n < w * 2) {
      // fewer than 2 samples a pixel: a line through the samples, so the steps and jumps are joined up
      g.strokeStyle = css('--wave'); g.lineWidth = Math.max(1, dpr); g.lineJoin = 'round';
      g.beginPath();
      for (let i = 0; i < n; i++) { const x = (i + 0.5) * w / n; i ? g.lineTo(x, Y(out[i])) : g.moveTo(x, Y(out[i])); }
      g.stroke();
      return;
    }
    // many samples a pixel: the lowest to the highest in each column, which also reaches the last sample of the column before,
    // so neighbouring columns always meet (no gaps where the wave moves fast)
    g.fillStyle = css('--wave');
    for (let x = 0; x < w; x++) {
      const a = Math.floor(x * n / w), b = Math.max(a + 1, Math.floor((x + 1) * n / w));
      let lo = 1, hi = -1; for (let i = Math.max(0, a - 1); i < b && i < n; i++) { const v = out[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi < lo) continue;
      g.fillRect(x, Y(hi), 1, Math.max(1, (hi - lo) * mid * 0.95));
    }
  }
  // the spectrum: Hann-windowed FFTs over the sound (up to 48 of them, averaged), level in dB on an octave scale
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } }
    }
  }
  function spectrum(x, rate) {
    const N = rate > 50000 ? 8192 : 4096, hop = N / 2, mag = new Float64Array(N / 2), win = new Float64Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    const count = Math.max(1, Math.min(48, Math.floor((x.length - N) / hop) + 1));
    const every = Math.max(1, Math.floor(Math.max(0, x.length - N) / hop / count));
    let used = 0;
    for (let s = 0; s < count; s++) {
      const off = s * every * hop, re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < N; i++) re[i] = (x[off + i] || 0) * win[i];
      fft(re, im); used++;
      for (let k = 0; k < N / 2; k++) mag[k] += re[k] * re[k] + im[k] * im[k];
    }
    for (let k = 0; k < N / 2; k++) mag[k] /= used;
    return { mag, hz: rate / N };
  }
  function drawSpectrum() {
    const c = $('spectrum'); if (!out || !c.clientWidth) return;
    const { g, w, h, dpr } = canvasFor(c), { mag, hz } = spectrum(out, st.rate);
    const f0 = 20, f1 = st.rate / 2, X = f => Math.log(f / f0) / Math.log(f1 / f0) * w;
    let top = 0; for (const v of mag) top = Math.max(top, v);
    const db = v => 10 * Math.log10(v / top + 1e-12), floor = -96, Y = d => Math.min(h, Math.max(0, -d / -floor * h));
    g.strokeStyle = css('--grid'); g.fillStyle = css('--muted'); g.font = (10 * dpr) + 'px system-ui'; g.lineWidth = 1;
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 40000]) if (f < f1) { const x = Math.round(X(f)) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), x + 3 * dpr, h - 4 * dpr); }
    for (const d of [-24, -48, -72]) { const y = Math.round(Y(d)) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.fillText(d + ' dB', 3 * dpr, y - 3 * dpr); }
    // one point per pixel: the loudest bin under it
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x < w; x++) {
      const fa = f0 * Math.pow(f1 / f0, x / w), fb = f0 * Math.pow(f1 / f0, (x + 1) / w);
      let v = 0; for (let k = Math.max(1, Math.floor(fa / hz)); k <= Math.max(Math.floor(fa / hz), Math.ceil(fb / hz)) && k < mag.length; k++) v = Math.max(v, mag[k]);
      g.lineTo(x, Y(db(v)));
    }
    g.lineTo(w, h); g.closePath();
    g.fillStyle = css('--wave'); g.globalAlpha = 0.35; g.fill(); g.globalAlpha = 1;
    g.strokeStyle = css('--wave'); g.stroke();
  }
  let ctx = null, playing = null;
  function play() {
    if (!out) return;
    if (!ctx) { const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return; ctx = new Ctx(); }
    if (ctx.state === 'suspended') ctx.resume();
    if (playing) { try { playing.stop(); } catch (e) { /* already ended */ } }
    const buf = ctx.createBuffer(1, out.length, st.rate); buf.copyToChannel(out, 0);
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start();
    playing = src; src.onended = () => { if (playing === src) playing = null; };
  }

  // ------------------------------------------------------------ files
  const safeName = t => (t || 'sound').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'sound';
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  $('btnWav').onclick = () => download(new Blob([W.encode(out, st.rate, st.bits)], { type: 'audio/wav' }), safeName(st.name) + '.wav');
  $('btnSave').onclick = () => download(new Blob([JSON.stringify(recipe(), null, 2) + '\n'], { type: 'application/json' }), safeName(st.name) + '.recipe.json');
  $('btnOpen').onclick = () => { $('fileOpen').value = ''; $('fileOpen').click(); };
  $('fileOpen').onchange = async () => {
    const f = $('fileOpen').files[0]; if (!f) return;
    let r = null;
    try { r = JSON.parse(await f.text()); } catch (e) { alert(f.name + ' is not a recipe (not JSON).'); return; }
    if (apply(r)) { all(); if ($('optAuto').checked) play(); }
  };

  // ------------------------------------------------------------ controls
  $('start').onchange = () => {
    st.start = $('start').value; const d = S.defaultsFor(st.start);
    st.engine = d.engine; st.params = d.params; st.locks.clear(); startShape(); st.seed = S.newSeed(); st.name = defaultName();
    all(); if ($('optAuto').checked) play();
  };
  $('optRate').onchange = () => {
    const was = S.RATE; st.rate = +$('optRate').value; S = H.create(st.rate);
    for (const f of fxKept ? [st.fx, fxKept] : [st.fx]) {
      if (f.rate >= was) f.rate = st.rate; // the crusher off stays off
      f.rate = S.clampParam(S.FX.find(p => p.id === 'rate'), f.rate);
    }
    fxUi(); update();
  };
  $('optBits').onchange = () => { st.bits = +$('optBits').value; update(); };
  $('soundName').oninput = () => { st.name = $('soundName').value; save(); };
  const roll = () => {
    st.seed = S.newSeed(); st.params = S.roll(st.engine, st.params, st.locks, st.seed, st.start);
    if (fxKept) fxKept = S.rollShape(st.engine, st.params, fxKept, st.locks, st.seed); else st.fx = S.rollShape(st.engine, st.params, st.fx, st.locks, st.seed);
    paramsUi(); fxUi(); update(); if ($('optAuto').checked) play(); };
  $('btnRoll').onclick = roll;
  $('btnReset').onclick = () => {
    const d = S.defaultsFor(st.start, st.engine).params;
    for (const id of Object.keys(d)) if (!st.locks.has(id)) st.params[id] = d[id];
    startShape(); paramsUi(); fxUi(); update(); if ($('optAuto').checked) play();
  };
  $('btnPlay').onclick = play;
  $('fxSwitch').onclick = () => {
    if (fxKept) { st.fx = fxKept; fxKept = null; } else { fxKept = Object.assign({}, st.fx); st.fx = S.fxDefaults(); }
    fxUi(); update(); if ($('optAuto').checked) play();
  };
  // Space plays, R rolls (not while typing, or on a button or menu that has its own use of the key)
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    const t = e.target, typing = t.matches && t.matches('input[type=text], textarea, select, button');
    if (e.code === 'Space' && !typing) { e.preventDefault(); play(); }
    if (e.key === 'r' || e.key === 'R') { if (!(t.matches && t.matches('input[type=text], textarea'))) { e.preventDefault(); roll(); } }
  });
  let resizeT = 0;
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { drawWave(); drawSpectrum(); }, 100); });

  // ------------------------------------------------------------ theme (light / dark) and Help
  function applyTheme(theme, keep) {
    document.documentElement.setAttribute('data-theme', theme);
    if (keep) { try { localStorage.setItem('uno-theme', theme); } catch (e) { /* storage blocked */ } }
    const b = $('btnTheme'); b.textContent = theme === 'dark' ? '☀' : '☾';
    b.title = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'; b.setAttribute('aria-label', b.title);
    drawWave(); drawSpectrum(); // canvas drawings: redraw with the new colours
  }
  $('btnTheme').onclick = () => applyTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
  const helpDlg = $('helpDialog');
  function helpLists() { // the generators and effects, from the engine itself
    const g = $('helpEngines'); g.innerHTML = '';
    for (const grp of S.GROUPS) {
      g.appendChild(el('h4', '', grp));
      const dl = el('dl');
      for (const e of S.ENGINES.filter(x => x.group === grp)) { dl.appendChild(el('dt', '', e.name)); const dd = el('dd', '', e.about + ' '); dd.appendChild(el('span', 'muted', 'Settings: ' + e.params.map(p => p.name).join(', ') + '.')); dl.appendChild(dd); }
      g.appendChild(dl);
    }
    const f = $('helpFx'); f.innerHTML = '';
    const dl = el('dl');
    for (const grp of S.FX_GROUPS) { dl.appendChild(el('dt', '', grp.name)); dl.appendChild(el('dd', '', S.FX.filter(p => p.fx === grp.id).map(p => p.name + ': ' + p.about + '.').join(' '))); }
    f.appendChild(dl);
  }
  // the screenshots load when the Help opens, only those of the theme shown
  const helpImages = () => helpDlg.querySelectorAll('img[data-src]').forEach(img => { if (img.offsetParent !== null && !img.getAttribute('src')) img.src = img.dataset.src; });
  $('btnHelp').onclick = () => { helpLists(); helpDlg.showModal(); helpImages(); $('helpBody').scrollTop = 0; window.UnoChanges.load($('changesBody')); };
  $('helpClose').onclick = () => helpDlg.close();
  helpDlg.addEventListener('click', e => { if (e.target === helpDlg) helpDlg.close(); });
  helpDlg.querySelectorAll('.help-toc a').forEach(a => { a.onclick = e => { e.preventDefault(); $(a.dataset.target).scrollIntoView({ block: 'start' }); }; });

  // ------------------------------------------------------------ start
  restore();
  $('optRate').value = String(st.rate); $('optBits').value = String(st.bits);
  applyTheme(document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark', false);
  all();
})();
