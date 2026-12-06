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
  const EQ_COLOUR = '#38bdf8'; // the EQ's curve, dots and knobs
  const EXTRA_COLOUR = '#a78bfa'; // the Extra tweaks (settings 🎲 Roll never changes)
  const FX_COLOURS = { shape: '#e0b43a', drive: '#f0607a', crush: '#4cc38a', room: '#4f8ef7' };
  const STORE = 'hit-foundry-sound';

  // ------------------------------------------------------------ the sound's state (kept in the browser between visits)
  let S = H.create(48000);
  const MASTER_SWITCH = false; // the Effects switch over all four, hidden for now (the user, 2026-12-02: to get a feel for the page without it)
  let fxKept = {}; // an effect group's settings (by group id) while its switch is off, to compare without it (see fxState)
  const groupIds = g => S.FX.filter(p => p.fx === g).map(p => p.id);
  const keptAny = () => Object.keys(fxKept).length > 0;
  /** a group's switch off: its settings kept, the group back to off */
  const keepGroup = g => { const d = S.fxDefaults(), k = {}; for (const id of groupIds(g)) { k[id] = st.fx[id]; st.fx[id] = d[id]; } fxKept[g] = k; };
  /** and on: the kept settings back */
  const bringBack = g => { Object.assign(st.fx, fxKept[g]); delete fxKept[g]; };
  const st = { rate: 48000, bits: 24, start: 'kick1', engine: 'kick', params: {}, fx: S.fxDefaults(), seed: S.newSeed(), locks: new Set(), name: '' };
  let out = null; // the sound as the file holds it (Float32Array, -1..1)
  let before = null; // the sound before the EQ (what the EQ display shows the spectrum of)
  st.eq = S.eqDefaults(); // the EQ: off, its eight bands kept while it is off
  let eqSel = 0; // the band whose knobs are shown

  const startName = id => (S.STARTS.find(s => s.id === id) || { name: id }).name;
  /** the Envelope the generator and starting point begin with, except locked settings */
  const startShape = () => { const sh = S.shapeFor(st.start, st.engine), into = fxKept.shape || st.fx; for (const id of S.SHAPE_IDS) if (!st.locks.has('fx:' + id)) into[id] = sh[id]; };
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
    fx: Object.assign({}, st.fx), eq: S.takeEq(st.eq), seed: st.seed, rate: st.rate, bits: st.bits, locks: [...st.locks] });
  /** take a recipe (or the saved state): unknown generators are refused, unknown settings left out, values kept in range */
  function apply(r, quiet) {
    if (!r || typeof r !== 'object' || !S.engineById(r.engine)) { if (!quiet) alert('This is not a Hit Foundry recipe (no generator it knows).'); return false; }
    if (H.RATES.includes(+r.rate)) { st.rate = +r.rate; S = H.create(st.rate); $('optRate').value = String(st.rate); }
    if (H.BITS.includes(+r.bits)) { st.bits = +r.bits; $('optBits').value = String(st.bits); }
    st.start = S.STARTS.some(s => s.id === r.start) ? r.start : 'kick1';
    st.engine = r.engine;
    const e = S.engineById(st.engine), d = S.defaultsFor(st.start, st.engine).params;
    st.params = {}; for (const p of e.params) st.params[p.id] = S.clampParam(p, r.params && isFinite(r.params[p.id]) ? +r.params[p.id] : d[p.id]);
    st.fx = S.fxDefaults(); fxKept = {}; for (const p of S.FX) if (r.fx && isFinite(r.fx[p.id])) st.fx[p.id] = S.clampParam(p, +r.fx[p.id]);
    st.eq = S.takeEq(r.eq); eqSel = Math.max(0, st.eq.bands.findIndex(b => b.on));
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
    if (p.unit === '%') return Math.round(v * 100) + ' %';
    if (p.unit === 'curve') return (v < 0.4 ? 'fast ' : v > 0.6 ? 'slow ' : 'even ') + v.toFixed(2);
    if (p.step === 1) return String(Math.round(v)) + (p.unit === 'bits' ? (v >= 24 ? ' (off)' : ' bits') : '');
    return v.toFixed(p.max - p.min <= 2 ? 3 : 2) + (p.unit ? ' ' + p.unit : '');
  }
  function sliderRow(box, p, values, idPrefix, withLock, colour, isFx, fixed) {
    const key = (isFx ? 'fx:' : '') + p.id; // the lock's name (an effect's apart from a generator setting of the same name)
    const name = el('label', 'syn-name', p.name), range = document.createElement('input'), outp = document.createElement('output');
    range.type = 'range'; range.id = idPrefix + p.id; range.dataset.param = p.id;
    const whole = p.labels || p.step === 1; // named choices and whole numbers move one at a time
    if (whole) { range.min = p.min; range.max = p.max; range.step = 1; range.value = values[p.id]; } else { range.min = 0; range.max = 1000; range.step = 1; range.value = sliderPos(p, values[p.id]); }
    if (colour) range.style.accentColor = colour;
    name.htmlFor = range.id; if (p.about) name.title = range.title = p.about + (fixed ? '. 🎲 Roll never changes it' : '');
    outp.textContent = paramText(p, values[p.id]);
    range.oninput = () => { values[p.id] = whole ? +range.value : sliderValue(p, +range.value); outp.textContent = paramText(p, values[p.id]); update(); if (isFx) { delete fxKept[p.fx]; fxState(); } };
    range.onchange = () => { if ($('optAuto').checked) play(); };
    box.append(name, range, outp);
    if (fixed) { range.classList.add('extra'); box.appendChild(el('span', 'lock-gap')); } // no lock: the column kept
    if (withLock) box.appendChild(makeLock(p, key));
  }
  function makeLock(p, key) {
    const lock = el('button', 'lock', '🔒');
    lock.type = 'button'; lock.dataset.param = p.id;
    const lockUi = () => { const on = st.locks.has(key); lock.classList.toggle('on', on); lock.title = on ? p.name + ' is locked: 🎲 Roll keeps it. Click to unlock.' : 'Lock ' + p.name + ' so 🎲 Roll keeps it'; lock.setAttribute('aria-pressed', on); };
    lock.onclick = () => { st.locks.has(key) ? st.locks.delete(key) : st.locks.add(key); lockUi(); save(); };
    lockUi();
    return lock;
  }
  /**
   * An effect setting as a knob, as in the UNO Drum Editor: a ring in the effect's colour with the name and value inside. A range
   * input (hidden, inside the ring) holds the value, so the keyboard and screen readers work as with a slider. Drag up or down
   * (Shift: finer), the wheel once it has focus, or the arrow keys (Shift: finer; Page Up / Down: bigger)
   */
  function dialCtl(box, p, values, colour, withLock) {
    const whole = p.labels || p.step === 1, ctl = el('div', 'fx-ctl'), dial = el('div', 'dial'), range = document.createElement('input');
    range.type = 'range'; range.id = (p.idPrefix || 'fx-') + p.id; range.dataset.param = p.id; range.className = 'dial-input'; range.setAttribute('aria-label', p.name);
    if (whole) { range.min = p.min; range.max = p.max; range.step = 1; range.value = values[p.id]; } else { range.min = 0; range.max = 1000; range.step = 1; range.value = sliderPos(p, values[p.id]); }
    const C = 2 * Math.PI * 24, A = C * 0.75;
    dial.innerHTML = '<svg viewBox="0 0 60 60" aria-hidden="true"><circle class="track" cx="30" cy="30" r="24" stroke-dasharray="' + A + ' ' + C + '"/>' +
      '<circle class="arc" cx="30" cy="30" r="24" stroke-dasharray="0 ' + C + '"/><circle class="dotp" cx="30" cy="30" r="3"/></svg>';
    const name = el('div', 'name', p.name), val = el('div', 'val'), word = el('div', 'word'), inner = el('div', 'inner');
    inner.append(name, val, word); dial.append(range, inner); dial.style.setProperty('--arc', colour);
    if (p.about) ctl.title = p.about;
    const arc = dial.querySelector('.arc'), dot = dial.querySelector('.dotp'), lo = +range.min, hi = +range.max;
    const draw = () => {
      const f = (+range.value - lo) / (hi - lo), ang = (135 + 270 * f) * Math.PI / 180;
      arc.setAttribute('stroke-dasharray', A * f + ' ' + C); dot.setAttribute('cx', 30 + 24 * Math.cos(ang)); dot.setAttribute('cy', 30 + 24 * Math.sin(ang));
      // the number in the ring, and its unit (or the Curve's word: fast, even, slow) on a small line under it, so it fits
      const t = paramText(p, values[p.id]).replace(' (off)', ''), m = p.unit === 'curve' ? /^([a-z]+) (.*)$/.exec(t) : /^(.*\d) (\D+)$/.exec(t);
      val.textContent = m ? (p.unit === 'curve' ? m[2] : m[1]) : t; word.textContent = m ? (p.unit === 'curve' ? m[1] : m[2]) : '';
    };
    range.oninput = () => { values[p.id] = whole ? +range.value : sliderValue(p, +range.value); draw(); update(); if (p.fx) { delete fxKept[p.fx]; fxState(); } };
    range.onchange = () => { if ($('optAuto').checked) play(); };
    const set = pos => { pos = Math.min(hi, Math.max(lo, Math.round(pos))); if (pos !== +range.value) { range.value = pos; range.dispatchEvent(new Event('input')); } };
    const stepOf = (fine, big) => whole ? (big ? Math.max(1, Math.round((hi - lo) / 8)) : 1) : big ? 100 : fine ? 2 : 20;
    let drag = null;
    dial.addEventListener('pointerdown', e => { dial.setPointerCapture(e.pointerId); drag = { y: e.clientY, pos: +range.value, moved: false }; e.preventDefault(); range.focus(); });
    dial.addEventListener('pointermove', e => { if (!drag) return; drag.moved = true; set(drag.pos + (drag.y - e.clientY) * (e.shiftKey ? 0.2 : 1) * (hi - lo) / 160); });
    const end = () => { if (drag && drag.moved) range.dispatchEvent(new Event('change')); drag = null; };
    dial.addEventListener('pointerup', end); dial.addEventListener('pointercancel', end);
    // only a knob that has focus takes the wheel, so scrolling the page past it changes nothing
    dial.addEventListener('wheel', e => { if (document.activeElement !== range) return; e.preventDefault(); set(+range.value + (e.deltaY < 0 ? 1 : -1) * stepOf(e.shiftKey)); range.dispatchEvent(new Event('change')); }, { passive: false });
    range.addEventListener('keydown', e => {
      const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 1, PageDown: -1 }[e.key];
      if (dir) { e.preventDefault(); set(+range.value + dir * stepOf(e.shiftKey, e.key.startsWith('Page'))); range.dispatchEvent(new Event('change')); }
    });
    draw();
    ctl.appendChild(dial);
    if (withLock) ctl.appendChild(makeLock(p, 'fx:' + p.id));
    box.appendChild(ctl);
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
  // the settings 🎲 Roll changes, each with a lock; then, under "Extra tweaks", the ones it never changes (no lock, their own colour)
  function paramsUi() {
    const e = S.engineById(st.engine), box = $('params');
    $('engName').textContent = e.name; $('engAbout').textContent = e.about;
    box.innerHTML = '';
    for (const p of e.params.filter(q => !q.noRoll)) sliderRow(box, p, st.params, 'p-', true);
    const fixed = e.params.filter(q => q.noRoll);
    if (!fixed.length) return;
    const head = el('div', 'extra-head'); head.id = 'extraHead'; // in the same grid, across it, so the columns stay in line
    head.append(el('h4', '', 'Extra tweaks'), el('span', 'muted small', '🎲 Roll leaves these alone'));
    box.appendChild(head);
    for (const p of fixed) sliderRow(box, p, st.params, 'p-', false, EXTRA_COLOUR, false, true);
  }
  function fxUi() {
    const box = $('fx'); box.innerHTML = '';
    // one panel for each effect, in the order they work, like a row of pedals: the knobs, then the name and its switch at the foot
    for (const g of S.FX_GROUPS) {
      const col = el('div', 'panel pedal'), knobs = el('div', 'pedal-knobs'), foot = el('div', 'pedal-foot');
      const sw = el('button', 'toggle'), name = el('label', 'pedal-name', g.name), led = el('span', 'led');
      sw.type = 'button'; sw.id = 'fxSw-' + g.id; sw.dataset.group = g.id; sw.setAttribute('role', 'switch'); sw.appendChild(el('span', 'knob'));
      name.htmlFor = sw.id; name.id = 'fxName-' + g.id; sw.setAttribute('aria-labelledby', name.id);
      sw.onclick = () => { if (fxKept[g.id]) bringBack(g.id); else keepGroup(g.id); fxUi(); update(); if ($('optAuto').checked) play(); };
      col.id = 'fxCol-' + g.id; col.style.setProperty('--fx', FX_COLOURS[g.id]);
      foot.append(led, name, sw); col.append(knobs, foot); box.appendChild(col);
      for (const p of S.FX.filter(q => q.fx === g.id)) dialCtl(knobs, p, st.fx, FX_COLOURS[g.id], g.id === 'shape');
    }
    fxState();
  }
  // The switches: A/B. Each group's switch off keeps its settings (fxKept) and on brings them back; moving one of its settings
  // while it is off starts again from there. The Effects switch does it for every group: off keeps all those that are on, on brings
  // back all that are kept (the whole panel dims while every effect is off and some are kept)
  const fxState = () => {
    const on = S.fxOn(st.fx), b = $('fxSwitch'), s = $('fxState'), allKept = !on && keptAny();
    b.dataset.state = on ? 'on' : 'off'; b.setAttribute('aria-checked', String(on)); b.disabled = !on && !keptAny();
    b.title = on ? 'The effects are on. Switch off to hear the sound without them (they are kept)' : allKept ? 'The effects are off (kept, dimmed). Switch on to hear them again' : 'No effect is set: move one to turn the effects on';
    s.textContent = on ? 'On' : 'Off'; s.classList.toggle('on', on);
    $('fx').classList.toggle('kept', allKept && MASTER_SWITCH);
    for (const g of S.FX_GROUPS) {
      const sw = $('fxSw-' + g.id), gOn = S.fxGroupOn(st.fx, g.id), kept = !!fxKept[g.id];
      if (!sw) continue;
      sw.dataset.state = gOn ? 'on' : 'off'; sw.setAttribute('aria-checked', String(gOn)); sw.disabled = !gOn && !kept;
      sw.title = gOn ? g.name + ' is on. Switch off to hear the sound without it (its settings are kept)' : kept ? g.name + ' is off (kept, dimmed). Switch on to hear it again' : g.name + ' is off: move one of its settings to turn it on';
      $('fxCol-' + g.id).classList.toggle('kept', kept && !(allKept && MASTER_SWITCH)); $('fxCol-' + g.id).classList.toggle('on', gOn);
    }
  };
  // the shapes, drawn small (0 dB along the middle)
  const EQ_ICONS = { lowcut48: 'M7 15 L10 5 L26 5', lowcut12: 'M2 15 Q7 5 13 5 L26 5', lowshelf: 'M2 3 L8 3 Q13 3 15 8 L26 8', peak: 'M2 10 L9 10 Q14 0 19 10 L26 10',
    notch: 'M2 5 L11 5 L14 15 L17 5 L26 5', highshelf: 'M2 8 L13 8 Q15 3 20 3 L26 3', highcut12: 'M2 5 L15 5 Q21 5 26 15', highcut48: 'M2 5 L18 5 L21 15' };
  const EQ_SHORT = { lowcut48: 'Low cut 48', lowcut12: 'Low cut 12', lowshelf: 'Low shelf', peak: 'Peak', notch: 'Notch', highshelf: 'High shelf', highcut12: 'High cut 12', highcut48: 'High cut 48' };
  const eqIcon = type => '<svg viewBox="0 0 28 16" aria-hidden="true"><path d="' + EQ_ICONS[type] + '"/></svg>';
  function eqUi() {
    const box = $('eq'); box.innerHTML = '';
    const head = $('eqToggle'); head.innerHTML = ''; head.classList.toggle('on', st.eq.on);
    const sw = el('button', 'toggle'), name = el('label', 'pedal-name', 'EQ'), led = el('span', 'led');
    sw.type = 'button'; sw.id = 'eqSwitch'; sw.setAttribute('role', 'switch'); sw.appendChild(el('span', 'knob'));
    name.htmlFor = sw.id; name.id = 'eqName'; sw.setAttribute('aria-labelledby', name.id);
    sw.dataset.state = st.eq.on ? 'on' : 'off'; sw.setAttribute('aria-checked', String(st.eq.on));
    sw.title = st.eq.on ? 'The EQ is on. Switch off to hear the sound without it (its bands are kept)' : 'The EQ is off. Switch on to shape the sound: drag the dots over the spectrum';
    sw.onclick = () => { st.eq.on = !st.eq.on; eqUi(); update(); if ($('optAuto').checked) play(); };
    // Reset EQ: the starting bands (four on, four off, all flat), Adaptive Q on, Scale 100 %; the switch stays as it is
    const reset = el('button', 'eq-reset', 'Reset EQ'); reset.type = 'button'; reset.id = 'eqReset';
    reset.title = 'Back to the EQ’s starting bands: four on and four off, all flat (the EQ stays on or off as it is)';
    reset.onclick = () => { const on = st.eq.on; st.eq = S.eqDefaults(); st.eq.on = on; eqSel = 0; eqUi(); update(); if (on && $('optAuto').checked) play(); };
    head.append(led, name, sw, reset); head.title = 'EQ: eight bands at the very end of the chain. Switch on to see its curve over the spectrum and drag the dots';
    box.classList.toggle('on', st.eq.on); box.hidden = !st.eq.on;
    $('spectrum').classList.toggle('eq-on', st.eq.on); $('wave').classList.toggle('eq-on', st.eq.on);
    $('spectrum').title = st.eq.on ? 'Drag a dot: sideways the frequency, up and down the gain (Alt, or the wheel over it: Q). Double-click a dot: its band on or off' : '';
    if (!st.eq.on) return;
    const body = el('div', 'eq-body'), bands = el('div', 'eq-bands'); bands.id = 'eqBands';
    const knobs = el('div', 'eq-knobs'); knobs.id = 'eqKnobs';
    const glob = el('div', 'eq-global'), ad = el('button', 'toggle'), adName = el('label', 'eq-label', 'Adaptive Q'), adBox = el('div', 'eq-adaptive');
    ad.type = 'button'; ad.id = 'eqAdaptive'; ad.setAttribute('role', 'switch'); ad.appendChild(el('span', 'knob')); adName.htmlFor = ad.id;
    ad.title = 'Adaptive Q: a band gets narrower as its boost or cut grows, for a steadier level (as classic analog EQs do)';
    const adState = () => { ad.dataset.state = st.eq.adaptive ? 'on' : 'off'; ad.setAttribute('aria-checked', String(st.eq.adaptive)); };
    ad.onclick = () => { st.eq.adaptive = !st.eq.adaptive; adState(); update(); if ($('optAuto').checked) play(); }; adState();
    adBox.append(adName, ad);
    const scale = el('div', 'eq-scale'); scale.id = 'eqScale';
    glob.append(adBox, scale);
    body.append(bands, knobs, glob); box.appendChild(body);
    eqBandsUi(); eqKnobs();
    dialCtl(scale, { id: 'scale', name: 'Scale', min: S.EQ_LIMITS.scale[0], max: S.EQ_LIMITS.scale[1], def: 1, unit: '%', idPrefix: 'eq-', about: 'Scales the gain of every shelf and peak (100 % = as set, 0 = flat, below 0 turned over); the cuts and the notch stay as they are' }, st.eq, EQ_COLOUR, false);
  }
  function eqBandsUi() {
    const box = $('eqBands'); if (!box) return; box.innerHTML = '';
    st.eq.bands.forEach((b, i) => {
      const cell = el('div', 'eq-band' + (i === eqSel ? ' sel' : '') + (b.on ? ' on' : '')), num = el('button', 'eq-num', String(i + 1)), icon = el('span', 'eq-icon'), sel = document.createElement('select');
      num.type = 'button'; num.setAttribute('aria-pressed', String(b.on)); num.title = 'Band ' + (i + 1) + (b.on ? ' is on: click to turn it off' : ' is off: click to turn it on');
      num.onclick = e => { e.stopPropagation(); b.on = !b.on; eqSel = i; eqBandsUi(); eqKnobs(); update(); if ($('optAuto').checked) play(); };
      icon.innerHTML = eqIcon(b.type);
      for (const t of S.EQ_TYPES) sel.appendChild(new Option(EQ_SHORT[t.id] || t.name, t.id));
      sel.value = b.type; sel.title = (S.EQ_TYPES.find(t => t.id === b.type) || {}).name || ''; sel.setAttribute('aria-label', 'Band ' + (i + 1) + ' shape');
      sel.onchange = () => { b.type = sel.value; eqSel = i; eqBandsUi(); eqKnobs(); update(); if ($('optAuto').checked) play(); };
      cell.onclick = e => { if (e.target === sel) return; eqSel = i; eqBandsUi(); eqKnobs(); drawSpectrum(); };
      cell.append(num, icon, sel); box.appendChild(cell);
    });
  }
  function eqKnobs() {
    const box = $('eqKnobs'); if (!box) return; box.innerHTML = '';
    const b = st.eq.bands[eqSel], L = S.EQ_LIMITS, gain = S.eqTypeHasGain(b.type);
    box.appendChild(el('div', 'eq-label', 'Band ' + (eqSel + 1)));
    dialCtl(box, { id: 'freq', name: 'Freq', min: L.freq[0], max: L.freq[1], def: 1000, unit: 'Hz', log: true, idPrefix: 'eq-', about: 'The band\'s frequency' }, b, EQ_COLOUR, false);
    dialCtl(box, { id: 'gain', name: 'Gain', min: L.gain[0], max: L.gain[1], def: 0, unit: 'dB', idPrefix: 'eq-', about: gain ? 'How much the band boosts or cuts' : 'This shape has no gain: its Q sets how sharp it is' }, b, EQ_COLOUR, false);
    if (!gain) { const g = box.lastChild; g.classList.add('disabled'); g.querySelector('input').disabled = true; }
    dialCtl(box, { id: 'q', name: 'Q', min: L.q[0], max: L.q[1], def: 0.71, unit: '', log: true, idPrefix: 'eq-', about: 'How narrow the band is (on a cut, how resonant its corner)' }, b, EQ_COLOUR, false);
  }

  /** the whole page from the state (after a new generator, starting point, rate or recipe) */
  $('fxSwitchBox').hidden = !MASTER_SWITCH;
  function all() { startList(); engineList(); paramsUi(); fxUi(); eqUi(); $('soundName').value = st.name; update(); }

  // ------------------------------------------------------------ making, drawing and playing the sound
  function update() {
    const raw = S.render(st.engine, st.params, st.seed, Object.assign({}, st.fx, { eq: st.eq }), { before: true });
    before = raw.before;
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
  // the spectrum, 20 Hz to the top of the band on a scale of octaves, the loudest bin under each pixel. With the EQ on: the sound
  // before the EQ (filled), the result (a faint line), the EQ's curve and its band dots, on a ±15 dB scale (the EQ's)
  const EQ_DB = 15;
  let eqDots = []; // where the dots are drawn (CSS pixels), for the pointer
  function spectrumPath(g, src, w, h, X, Y, top) {
    const { mag, hz } = spectrum(src, st.rate), f0 = 20, f1 = st.rate / 2;
    let peak = 0; for (const v of mag) peak = Math.max(peak, v);
    const db = v => 10 * Math.log10(v / (top || peak) + 1e-12);
    g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x < w; x++) {
      const fa = f0 * Math.pow(f1 / f0, x / w), fb = f0 * Math.pow(f1 / f0, (x + 1) / w);
      let v = 0; for (let k = Math.max(1, Math.floor(fa / hz)); k <= Math.max(Math.floor(fa / hz), Math.ceil(fb / hz)) && k < mag.length; k++) v = Math.max(v, mag[k]);
      g.lineTo(x, Y(db(v)));
    }
    g.lineTo(w, h);
    return peak;
  }
  function drawSpectrum() {
    const c = $('spectrum'); if (!out || !c.clientWidth) return;
    const { g, w, h, dpr } = canvasFor(c), f0 = 20, f1 = st.rate / 2, X = f => Math.log(f / f0) / Math.log(f1 / f0) * w, eqView = st.eq.on;
    const floor = -96, Y = d => Math.min(h, Math.max(0, -d / -floor * h));
    g.strokeStyle = css('--grid'); g.fillStyle = css('--muted'); g.font = (10 * dpr) + 'px system-ui'; g.lineWidth = 1;
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 40000]) if (f < f1) { const x = Math.round(X(f)) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), x + 3 * dpr, h - 4 * dpr); }
    const E = d => h / 2 - d / EQ_DB * h / 2 * 0.86; // the EQ's scale: ±15 dB, a little room at the top and bottom
    if (eqView) for (const d of [12, 6, 0, -6, -12]) { const y = Math.round(E(d)) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.fillText((d > 0 ? '+' : '') + d + ' dB', 3 * dpr, y - 3 * dpr); }
    else for (const d of [-24, -48, -72]) { const y = Math.round(Y(d)) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); g.fillText(d + ' dB', 3 * dpr, y - 3 * dpr); }
    const src = eqView && before ? before : out;
    const top = spectrumPath(g, src, w, h, X, Y); g.closePath();
    g.fillStyle = css('--wave'); g.globalAlpha = eqView ? 0.22 : 0.35; g.fill(); g.globalAlpha = eqView ? 0.5 : 1;
    g.strokeStyle = css('--wave'); g.stroke(); g.globalAlpha = 1;
    eqDots = [];
    if (!eqView) return;
    // the result, faint (on the same level scale as the sound before, so a cut shows as a dip)
    if (before && before !== out) { spectrumPath(g, out, w, h, X, Y, top); g.strokeStyle = EQ_COLOUR; g.globalAlpha = 0.45; g.lineWidth = Math.max(1, dpr); g.stroke(); g.globalAlpha = 1; }
    // the curve: the bands that are on, as the sound goes through them
    const fs = Array.from({ length: w }, (_, x) => f0 * Math.pow(f1 / f0, x / w)), resp = S.eqResponse(st.eq, fs);
    g.beginPath(); resp.forEach((d, x) => { const y = E(Math.max(-EQ_DB * 1.1, Math.min(EQ_DB * 1.1, d))); x ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.strokeStyle = EQ_COLOUR; g.lineWidth = 2.5 * dpr; g.lineJoin = 'round'; g.stroke(); g.lineWidth = 1;
    // the dots: a band with a gain at its gain, the others on their own curve at their frequency
    st.eq.bands.forEach((b, i) => {
      const own = S.eqTypeHasGain(b.type) ? b.gain * st.eq.scale : S.eqResponse(Object.assign({}, st.eq, { bands: st.eq.bands.map((q, j) => Object.assign({}, q, { on: j === i })) }), [b.freq])[0];
      const x = X(b.freq), y = E(Math.max(-EQ_DB, Math.min(EQ_DB, own))), r = 8 * dpr;
      g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI);
      g.fillStyle = b.on ? EQ_COLOUR : css('--panel'); g.fill();
      g.strokeStyle = i === eqSel ? css('--text') : EQ_COLOUR; g.lineWidth = (i === eqSel ? 2 : 1.5) * dpr; g.stroke(); g.lineWidth = 1;
      g.fillStyle = b.on ? '#0b1a22' : EQ_COLOUR; g.font = '600 ' + (10 * dpr) + 'px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(i + 1), x, y + 0.5 * dpr); g.textAlign = 'start'; g.textBaseline = 'alphabetic';
      eqDots.push({ i, x: x / dpr, y: y / dpr });
    });
  }
  // dragging a dot: sideways the frequency, up and down the gain (the Q on the cuts and the notch, or with Alt); the wheel over a dot
  // sets its Q; a double-click turns its band on or off. The sound is made again at most once a frame.
  (function eqPointer() {
    const c = $('spectrum'), f0 = 20;
    const near = e => { const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, dist = 14;
      for (const d of eqDots) { const k = Math.hypot(d.x - x, d.y - y); if (k < dist) { dist = k; best = d; } } return best; };
    let drag = null, pending = false;
    const redraw = () => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; update(); eqKnobs(); }); };
    c.addEventListener('pointerdown', e => {
      if (!st.eq.on) return; const d = near(e); if (!d) return;
      const b = st.eq.bands[d.i]; eqSel = d.i; eqBandsUi(); eqKnobs(); drawSpectrum();
      c.setPointerCapture(e.pointerId); e.preventDefault();
      drag = { i: d.i, x: e.clientX, y: e.clientY, f: b.freq, g: b.gain, q: b.q, moved: false };
    });
    c.addEventListener('pointermove', e => {
      if (!drag) { c.style.cursor = st.eq.on && near(e) ? 'grab' : ''; return; }
      const b = st.eq.bands[drag.i], wCss = c.clientWidth, hCss = c.clientHeight, L = S.EQ_LIMITS, dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved = true; c.style.cursor = 'grabbing';
      b.freq = Math.min(L.freq[1], Math.max(L.freq[0], drag.f * Math.pow(st.rate / 2 / f0, dx / wCss)));
      if (S.eqTypeHasGain(b.type) && !e.altKey) b.gain = Math.round(Math.min(L.gain[1], Math.max(L.gain[0], drag.g - dy / (hCss / 2 * 0.86) * EQ_DB)) * 10) / 10;
      else b.q = Math.min(L.q[1], Math.max(L.q[0], drag.q * Math.pow(2, -dy / 40)));
      redraw();
    });
    const end = () => { if (drag && drag.moved && $('optAuto').checked) play(); drag = null; c.style.cursor = ''; };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', e => {
      if (!st.eq.on) return; const d = near(e); if (!d) return; e.preventDefault();
      const b = st.eq.bands[d.i], L = S.EQ_LIMITS; eqSel = d.i;
      b.q = Math.min(L.q[1], Math.max(L.q[0], b.q * Math.pow(2, (e.deltaY < 0 ? 1 : -1) / 8))); eqBandsUi(); redraw();
    }, { passive: false });
    c.addEventListener('dblclick', e => { if (!st.eq.on) return; const d = near(e); if (!d) return; st.eq.bands[d.i].on = !st.eq.bands[d.i].on; eqSel = d.i; eqBandsUi(); update(); if ($('optAuto').checked) play(); });
  })();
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
    for (const f of [st.fx, fxKept.crush].filter(Boolean)) {
      if (f.rate >= was) f.rate = st.rate; // the crusher off stays off
      f.rate = S.clampParam(S.FX.find(p => p.id === 'rate'), f.rate);
    }
    st.eq = S.takeEq(st.eq);
    fxUi(); eqUi(); update();
  };
  $('optBits').onchange = () => { st.bits = +$('optBits').value; update(); };
  $('soundName').oninput = () => { st.name = $('soundName').value; save(); };
  const roll = () => {
    st.seed = S.newSeed(); st.params = S.roll(st.engine, st.params, st.locks, st.seed, st.start);
    // the new Envelope goes where the Envelope is: kept while its switch is off, or while every effect is off and kept
    if (fxKept.shape || (!S.fxOn(st.fx) && keptAny())) {
      const cur = fxKept.shape || Object.fromEntries(groupIds('shape').map(id => [id, st.fx[id]])), r = S.rollShape(st.engine, st.params, cur, st.locks, st.seed);
      fxKept.shape = Object.fromEntries(groupIds('shape').map(id => [id, r[id]]));
    } else st.fx = S.rollShape(st.engine, st.params, st.fx, st.locks, st.seed);
    paramsUi(); fxUi(); update(); if ($('optAuto').checked) play(); };
  $('btnRoll').onclick = roll;
  $('btnReset').onclick = () => {
    const d = S.defaultsFor(st.start, st.engine).params;
    for (const id of Object.keys(d)) if (!st.locks.has(id)) st.params[id] = d[id];
    startShape(); paramsUi(); fxUi(); update(); if ($('optAuto').checked) play();
  };
  $('btnPlay').onclick = play;
  $('fxSwitch').onclick = () => {
    if (S.fxOn(st.fx)) { for (const g of S.FX_GROUPS) if (S.fxGroupOn(st.fx, g.id)) keepGroup(g.id); } else for (const g of Object.keys(fxKept)) bringBack(g);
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
