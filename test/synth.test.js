// Tests for js/synth.js (the sound engine) at every rate. Run: node --test test/
const test = require('node:test');
const assert = require('node:assert');
const H = require('../js/synth.js');

// the share of a sound's energy in a band (Hz), from a plain DFT over its first 4096 samples
function bandShare(x, rate, lo, hi) {
  const n = Math.min(4096, x.length);
  let inBand = 0, all = 0;
  for (let k = 1; k < n / 2; k++) {
    let re = 0, im = 0; const w = 2 * Math.PI * k / n;
    for (let i = 0; i < n; i++) { re += x[i] * Math.cos(w * i); im -= x[i] * Math.sin(w * i); }
    const e = re * re + im * im, f = k * rate / n;
    all += e; if (f >= lo && f < hi) inBand += e;
  }
  return inBand / all;
}

test('the rates and bit depths offered; an unknown rate is refused; one engine per rate, kept', () => {
  assert.deepStrictEqual(H.RATES, [44100, 48000, 96000]);
  assert.deepStrictEqual(H.BITS, [16, 24, 32]);
  assert.throws(() => H.create(32000));
  assert.strictEqual(H.create(48000), H.create(48000));
  for (const r of H.RATES) { const S = H.create(r); assert.strictEqual(S.RATE, r); assert.strictEqual(S.FS, r * S.OS); assert.ok(S.FS >= 128000); assert.strictEqual(S.MAX_FRAMES, 10 * r); }
});

test('every starting point has a sound, every engine is offered on each, and no brand or product names', () => {
  const S = H.create(48000);
  assert.strictEqual(S.STARTS.length, 12);
  for (const { id } of S.STARTS) {
    const d = S.defaultsFor(id), list = S.enginesFor(id).map(e => e.id);
    assert.ok(S.engineById(d.engine), id);
    assert.strictEqual(list[0], d.engine, id);
    assert.deepStrictEqual([...list].sort(), S.ENGINES.map(e => e.id).sort(), id);
    for (const p of S.engineById(d.engine).params) assert.ok(d.params[p.id] >= p.min && d.params[p.id] <= p.max, id + ' ' + p.id);
  }
  for (const e of S.ENGINES) {
    assert.ok(!/\d{3}|\b(TR|CR|DR|LinnDrum|Roland|Korg|Yamaha|Simmons|Syndrum|UNO)\b/i.test(e.name + ' ' + e.about), 'no product names: ' + e.name);
    for (const p of e.params) { assert.ok(p.min < p.max && p.def >= p.min && p.def <= p.max, e.id + ' ' + p.id); if (p.roll) assert.ok(p.roll[0] >= p.min && p.roll[1] <= p.max && p.roll[0] < p.roll[1], e.id + ' ' + p.id + ' roll'); }
  }
});

test('every engine at every rate (and on every starting point at 48 kHz): finite, peak -1 dB, not silent, the same every time', () => {
  for (const rate of H.RATES) {
    const S = H.create(rate);
    const starts = rate === 48000 ? S.STARTS.map(s => s.id) : ['kick1'];
    for (const id of starts) for (const e of S.enginesFor(id)) {
      const d = S.defaultsFor(id, e.id), a = S.render(d.engine, d.params, 42), b = S.render(d.engine, d.params, 42);
      const at = rate + ' ' + id + ' ' + e.id;
      assert.ok(a.length >= 32 && a.length <= S.MAX_FRAMES, at + ' length ' + a.length);
      let peak = 0, sq = 0; for (const v of a) { assert.ok(Number.isFinite(v), at); peak = Math.max(peak, Math.abs(v)); sq += v * v; }
      assert.ok(Math.abs(peak - 0.891) < 0.001, at + ' peak ' + peak);
      assert.ok(Math.sqrt(sq / a.length) > 0.005, at + ' not silent');
      assert.deepStrictEqual(a, b, at + ' same seed, same sound');
    }
  }
});

test('the same sound at each rate: about the same length, kicks low, hats and cymbals high', () => {
  for (const rate of H.RATES) {
    const S = H.create(rate), r = id => { const d = S.defaultsFor(id); return S.render(d.engine, d.params, 7); };
    assert.ok(bandShare(r('kick1'), rate, 20, 200) > 0.7, rate + ' kick mostly below 200 Hz');
    assert.ok(bandShare(r('chh'), rate, 4000, rate / 2) > 0.7, rate + ' closed hat mostly above 4 kHz');
    assert.ok(bandShare(r('cymbal'), rate, 3000, rate / 2) > 0.6, rate + ' cymbal mostly above 3 kHz');
    assert.ok(bandShare(r('tom2'), rate, 60, 400) > 0.6, rate + ' low tom mostly 60-400 Hz');
    assert.ok(r('ohh').length > 4 * r('chh').length, rate + ' open hat rings longer');
  }
  const secs = H.RATES.map(rate => { const S = H.create(rate), d = S.defaultsFor('snare'); return S.render(d.engine, d.params, 1).length / rate; });
  assert.ok(Math.max(...secs) - Math.min(...secs) < 0.01, 'the same length at every rate: ' + secs);
});

test('the decimation filter at each rate: flat to 18 kHz, at least 100 dB down from half the rate', () => {
  for (const rate of H.RATES) {
    const S = H.create(rate);
    const tone = f => { const x = new Float64Array(S.FS / 10); for (let i = 0; i < x.length; i++) x[i] = Math.sin(2 * Math.PI * f * i / S.FS); return x; };
    const rms = y => { let s = 0, n = 0; for (let i = 500; i < y.length - 500; i++) { s += y[i] * y[i]; n++; } return Math.sqrt(s / n) * Math.SQRT2; };
    const pass = rate === 96000 ? [1000, 5000, 10000, 20000, 40000] : [1000, 5000, 10000, 18000];
    for (const f of pass) { const g = rms(S.decimate(tone(f))); assert.ok(Math.abs(g - 1) < 0.01, rate + ': ' + f + ' Hz passes (' + g + ')'); }
    for (const f of [rate / 2 + 50, rate * 0.7, S.FS / 2 - 1000]) { const g = rms(S.decimate(tone(f))); assert.ok(g < 1e-5, rate + ': ' + f + ' Hz removed (' + (20 * Math.log10(g)).toFixed(1) + ' dB)'); }
  }
});

test('roll: locked settings stay, the others move inside their ranges, the same seed rolls the same', () => {
  const S = H.create(44100);
  for (const e of S.ENGINES) {
    const d = S.defaultsFor('kick1', e.id).params, locks = new Set([e.params[0].id]);
    const a = S.roll(e.id, d, locks, 99), b = S.roll(e.id, d, locks, 99);
    assert.deepStrictEqual(a, b, e.id);
    assert.strictEqual(a[e.params[0].id], d[e.params[0].id], e.id + ' locked');
    for (const p of e.params) { assert.ok(a[p.id] >= p.min && a[p.id] <= p.max, e.id + ' ' + p.id); if (p.step === 1) assert.strictEqual(a[p.id] % 1, 0); }
  }
});

test('wider than the UNO Drum: decays to 8 s, bright tones to 18 kHz, 10 s at most (faded, ending on zero)', () => {
  const S = H.create(48000);
  assert.strictEqual(S.engineById('cymbal').params.find(p => p.id === 'decay').max, 8000);
  assert.strictEqual(S.engineById('hat').params.find(p => p.id === 'tone').max, 18000);
  const long = S.render('cymbal', { decay: 8000 }, 1, { room: 1, roomTime: 800 });
  assert.ok(long.length > 5 * S.RATE && long.length <= S.MAX_FRAMES, 'long: ' + long.length / S.RATE + ' s');
  assert.ok(Math.abs(long[long.length - 1]) < 1e-3, 'and ends on zero');
  const a = S.render('kick', { pitch: 9999, decay: -5, nonsense: 3 }, 1), b = S.render('kick', { pitch: S.engineById('kick').params.find(p => p.id === 'pitch').max, decay: S.engineById('kick').params.find(p => p.id === 'decay').min }, 1);
  assert.deepStrictEqual(a, b, 'out of range comes back into range');
  assert.throws(() => S.render('nope', {}, 1));
});

test('effects at each rate: off by default, the crusher from 24 bits and the full rate, the room lengthens the sound', () => {
  for (const rate of H.RATES) {
    const S = H.create(rate), plain = S.render('tom', {}, 4);
    const bits = S.FX.find(p => p.id === 'bits'), rt = S.FX.find(p => p.id === 'rate');
    assert.deepStrictEqual([bits.min, bits.max, bits.def, rt.min, rt.max, rt.def], [1, 24, 24, 300, rate, rate]);
    assert.deepStrictEqual(S.render('tom', {}, 4, S.fxDefaults()), plain, rate + ' all effects off change nothing');
    assert.ok(!S.fxOn(S.fxDefaults()) && S.fxOn({ bits: 23 }) && S.fxOn({ rate: rate - 1 }) && S.fxOn({ room: 0.1 }) && S.fxOn({ drive: 0.2 }));
    const one = S.render('tom', {}, 4, { bits: 1 });
    assert.ok(new Set(Array.from(one, v => v.toFixed(5))).size <= 3, rate + ' 1 bit: at most 3 levels');
    const held = S.render('tom', {}, 4, { rate: 1000 });
    let runs = 0; for (let i = 1; i < held.length; i++) if (held[i] !== held[i - 1]) runs++;
    assert.ok(Math.abs(held.length / (runs + 1) - rate / 1000) < 1, rate + ' 1 kHz: each sample held ' + rate / 1000 + ' times (' + (held.length / (runs + 1)).toFixed(2) + ')');
    const wet = S.render('tom', {}, 4, { room: 0.5, roomTime: 300 });
    assert.ok(Math.abs(wet.length - plain.length - 0.3 * rate) < 2, rate + ' the room adds its decay: ' + (wet.length - plain.length));
  }
});

test('formant voice at 48 kHz: the vowels have their formants', () => {
  const S = H.create(48000);
  const level = (x, hz) => { const a = x.subarray(4800, 4800 + 24000), w = 2 * Math.PI * hz / S.RATE; let re = 0, im = 0; for (let i = 0; i < a.length; i++) { re += a[i] * Math.cos(w * i); im -= a[i] * Math.sin(w * i); } return Math.hypot(re, im); };
  const vowel = v => S.render('voice', { vowel: v, toVowel: v, pitch: 100, drop: 0, vibrato: 0, human: 0, breath: 0, decay: 2000 }, 1);
  const eee = vowel(4), ooo = vowel(0), ahh = vowel(2);
  assert.ok(level(eee, 2300) > 10 * level(ooo, 2300), 'Eee has a high second formant');
  assert.ok(level(ahh, 700) > 3 * level(eee, 700), 'Ahh has a high first formant');
});

test('Cut and Top (hat, cymbal): off at the top of their sliders (the same sound), Cut chokes the sound, Top softens it, Roll leaves them alone', () => {
  const S = H.create(48000);
  for (const id of ['hat', 'cymbal']) {
    const e = S.engineById(id), cut = e.params.find(p => p.id === 'cut'), top = e.params.find(p => p.id === 'top');
    assert.ok(cut && cut.def === cut.max && top && top.def === top.max, id + ': both off by default');
    const plain = S.render(id, { decay: 600 }, 3);
    assert.deepStrictEqual(S.render(id, { decay: 600, cut: 8000, top: 20000 }, 3), plain, id + ': off changes nothing');
    const cutAt = S.render(id, { decay: 600, cut: 200 }, 3);
    assert.ok(Math.abs(cutAt.length / S.RATE - 0.248) < 0.005, id + ': cut at 200 ms, gone 48 ms later: ' + cutAt.length / S.RATE);
    let before = 0, after = 0; for (let i = 0; i < 480; i++) { before = Math.max(before, Math.abs(cutAt[Math.round(0.19 * S.RATE) + i])); after = Math.max(after, Math.abs(cutAt[cutAt.length - 480 + i])); }
    assert.ok(after < before / 500, id + ': choked: ' + before + ' -> ' + after);
    const r = S.roll(id, Object.assign({}, S.defaultsFor('ohh', id).params, { cut: 300, top: 9000 }), null, 8);
    assert.ok(r.cut === 300 && r.top === 9000, id + ': Roll keeps Cut and Top');
  }
  const soft = S.render('hat', { decay: 300, top: 5000 }, 3), bright = S.render('hat', { decay: 300 }, 3);
  assert.ok(bandShare(soft, 48000, 10000, 24000) < bandShare(bright, 48000, 10000, 24000) / 3, 'Top at 5 kHz takes most of the top away');
});

test('the hat\'s Metal type, Darken and Air: off by default (the same sound), Many partials renders, Darken takes the top away as it decays, Air adds hiss', () => {
  const S = H.create(48000), hat = S.engineById('hat');
  for (const id of ['kind', 'darken', 'air']) { const p = hat.params.find(q => q.id === id); assert.ok(p && p.def === 0 && !p.noRoll && p.roll, id); }
  const base = { decay: 500, tone: 8000, res: 4 }, plain = S.render('hat', base, 3);
  assert.deepStrictEqual(S.render('hat', Object.assign({ kind: 0, darken: 0, air: 0 }, base), 3), plain, 'off changes nothing');
  const many = S.render('hat', Object.assign({ kind: 1 }, base), 3);
  assert.ok(many.every(Number.isFinite) && many.length === plain.length && many.some((v, i) => Math.abs(v - plain[i]) > 0.05), 'Many partials: another sound');
  const hi = (x, from) => bandShare(x.subarray(Math.round(from * 48000)), 48000, 10000, 24000);
  const dark = S.render('hat', Object.assign({ darken: 1 }, base), 3);
  assert.ok(hi(dark, 0.3) < hi(plain, 0.3) / 3, 'Darken: less top late in the sound ' + hi(dark, 0.3).toFixed(3) + ' vs ' + hi(plain, 0.3).toFixed(3));
  const low = Object.assign({ bright: 500 }, base), airy = S.render('hat', Object.assign({ air: 1 }, low), 3), dry = S.render('hat', low, 3);
  assert.ok(bandShare(airy, 48000, 1000, 5000) > 2 * bandShare(dry, 48000, 1000, 5000), 'Air: hiss outside the ring');
});

test('the Pinged resonator\'s strike: every material renders and differs, Damp and Contact take the top away, Snares add rattle, Bounce strikes again', () => {
  const S = H.create(48000), base = { pitch: 500, decay: 60, click: 0.3 };
  const sounds = [0, 1, 2, 3].map(m => S.render('rim', Object.assign({ material: m, contact: 0.05 }, base), 4));
  for (let a = 0; a < 4; a++) { assert.ok(sounds[a].every(Number.isFinite) && sounds[a].length > 100, 'material ' + a); for (let b = a + 1; b < 4; b++) assert.ok(sounds[a].length !== sounds[b].length || sounds[a].some((v, i) => Math.abs(v - sounds[b][i]) > 0.05), a + ' vs ' + b); }
  const top = x => bandShare(x, 48000, 3000, 24000), shell = Object.assign({}, base, { material: 2, pitch: 1500 });
  assert.ok(top(S.render('rim', Object.assign({ damp: 1, click: 0 }, shell), 4)) < top(S.render('rim', Object.assign({ damp: 0, click: 0 }, shell), 4)) / 1.6, 'Damp: less top');
  assert.ok(top(S.render('rim', Object.assign({ contact: 2, click: 0 }, shell), 4)) < top(S.render('rim', Object.assign({ contact: 0.03, click: 0 }, shell), 4)) / 3, 'a long Contact: a softer strike');
  const low = Object.assign({}, base, { material: 2 });
  assert.ok(bandShare(S.render('rim', Object.assign({ snare: 1 }, low), 4), 48000, 3000, 9000) > 3 * bandShare(S.render('rim', low, 4), 48000, 3000, 9000), 'Snares: rattle at 3-9 kHz');
  // Bounce: a second strike at Bounce time (a jump in level after a quiet moment)
  const b = S.render('rim', Object.assign({ bounce: 0.6, bounceTime: 30, decay: 10, click: 0 }, { pitch: 500, material: 2 }), 4);
  const lvl = (a, z) => { let m = 0; for (let i = Math.round(a * 48); i < Math.round(z * 48); i++) m = Math.max(m, Math.abs(b[i])); return m; };
  assert.ok(lvl(31, 34) > 5 * lvl(26, 29), 'a second strike at 30 ms: ' + lvl(26, 29) + ' -> ' + lvl(31, 34));
  const r = S.roll('rim', S.defaultsFor('rim').params, null, 9, 'rim');
  assert.ok(Number.isInteger(r.material), 'Roll picks a whole material');
});

test('the Envelope: off by default (the same sound), Attack moves the peak later, Curve shapes it, Hold keeps every generator at its level for longer', () => {
  const S = H.create(48000), fx = S.fxDefaults();
  assert.ok(fx.attack === 0 && fx.hold === 0 && fx.curve === 0.5 && !S.fxOn(fx), 'off by default');
  assert.ok(S.fxOn(Object.assign({}, fx, { attack: 10 })) && S.fxOn(Object.assign({}, fx, { hold: 10 })), 'Attack and Hold turn the effects on');
  const at = (x, ms) => { let s = 0; const a = Math.round(ms * 48); for (let i = a; i < a + 240; i++) s += (x[i] || 0) ** 2; return Math.sqrt(s / 240); };
  const peak = x => { let k = 0; for (let i = 1; i < x.length; i++) if (Math.abs(x[i]) > Math.abs(x[k])) k = i; return k / 48; };
  for (const e of S.ENGINES) {
    const p = S.defaultsFor('kick1', e.id).params, plain = S.render(e.id, p, 3), x = S.render(e.id, p, 3, fx);
    assert.deepStrictEqual(x, plain, e.id + ': the defaults change nothing');
    const held = S.render(e.id, p, 3, Object.assign({}, fx, { hold: 200 }));
    assert.ok(held.length >= plain.length + 199 * 48 || held.length === S.MAX_FRAMES, e.id + ': Hold makes it longer');
    const start = Math.max(at(held, 0), at(held, 5), at(held, 10));
    if (!['blips', 'clap'].includes(e.id)) assert.ok(at(held, 150) > 0.3 * start && at(held, 150) > 1.5 * at(plain, 150), e.id + ': held at 150 ms ' + (at(held, 150) / start).toFixed(2));
    if (!['blips', 'clap'].includes(e.id)) assert.ok(peak(S.render(e.id, p, 3, Object.assign({}, fx, { attack: 60 }))) > peak(plain) + 3, e.id + ': Attack moves the peak');
  }
  const p = { decay: 800 }, early = c => at(S.render('fm', p, 3, Object.assign({}, fx, { attack: 80, curve: c })), 20);
  assert.ok(early(0) > 2 * early(0.5) && early(0.5) > 2 * early(1), 'Curve: a fast start is louder early, a slow start quieter');
  const cut = S.render('hat', { decay: 500, cut: 100 }, 3, Object.assign({}, fx, { hold: 200 }));
  assert.ok(cut.length < 0.2 * 48000, 'a choked (Cut) hat still ends at the cut');
});

test('starting Envelopes and a rolled Envelope: the hats and the voice start with an attack, the drums at once; Roll keeps locks, stays short on drums, and leaves the generator roll as it was', () => {
  const S = H.create(48000);
  assert.ok(S.shapeFor('chh').attack > 0 && S.shapeFor('kick1', 'voice').attack > 0, 'a softer front on the hats and the voice');
  for (const pad of ['kick1', 'snare', 'clap', 'rim', 'tom1']) assert.deepStrictEqual(S.shapeFor(pad), { attack: 0, curve: 0.5, hold: 0 }, pad + ' starts at once');
  assert.strictEqual(S.shapeFor('chh', 'fm').attack, 0, 'a pad Envelope goes with its own generator only');
  const fx = S.fxDefaults(), p = S.defaultsFor('kick1').params;
  const a = S.rollShape('kick', p, fx, null, 7), b = S.rollShape('kick', p, fx, null, 7);
  assert.deepStrictEqual(a, b, 'the same seed, the same Envelope');
  for (let seed = 1; seed < 300; seed++) {
    const r = S.rollShape('kick', p, fx, null, seed);
    assert.ok(r.attack >= 0 && r.attack <= 5 && r.hold >= 0 && r.hold <= 150 && r.curve >= 0.15 && r.curve <= 0.85, 'kick: short attacks ' + JSON.stringify(r));
    assert.strictEqual(r.drive, 0, 'other effects untouched');
  }
  const kept = S.rollShape('fm', p, Object.assign({}, fx, { attack: 77, hold: 99 }), new Set(['fx:attack', 'fx:hold']), 3);
  assert.ok(kept.attack === 77 && kept.hold === 99, 'locked Envelope settings stay');
  assert.deepStrictEqual(S.roll('fm', S.defaultsFor('kick1', 'fm').params, new Set(['fx:attack']), 5, 'kick1'), S.roll('fm', S.defaultsFor('kick1', 'fm').params, null, 5, 'kick1'), 'the generator rolls as before');
});

test('the cymbal: Noise length, Darken and Metal type are off by default (the same sound); a short noise leaves the metal ringing, Darken takes the top away late, Many partials is another sound', () => {
  const S = H.create(48000), cym = S.engineById('cymbal');
  for (const [id, def] of [['wash', 1], ['darken', 0], ['kind', 0]]) { const p = cym.params.find(q => q.id === id); assert.ok(p && p.def === def && !p.noRoll && p.roll, id); }
  const base = { decay: 1500, tone: 7000, metal: 0.5, body: 0.3, bell: 0 }, plain = S.render('cymbal', base, 5);
  assert.deepStrictEqual(S.render('cymbal', Object.assign({ wash: 1, darken: 0, kind: 0 }, base), 5), plain, 'off changes nothing');
  const level = (x, a, b) => { let s = 0; for (let i = Math.round(a * 48000); i < Math.round(b * 48000); i++) s += x[i] * x[i]; return Math.sqrt(s / ((b - a) * 48000)); };
  // a short noise: the start much as before, later only the metal (quieter than the metal and noise together)
  const burst = S.render('cymbal', Object.assign({ wash: 0.05 }, base), 5);
  const ratio = (x) => level(x, 0.5, 0.8) / level(x, 0, 0.02);
  assert.ok(ratio(burst) < ratio(plain) / 1.5, 'Noise length: the noise is gone later ' + ratio(burst).toFixed(3) + ' vs ' + ratio(plain).toFixed(3));
  const noiseOnly = S.render('cymbal', Object.assign({}, base, { metal: 0, wash: 0.05 }), 5);
  assert.ok(level(noiseOnly, 0.5, 0.8) < level(S.render('cymbal', Object.assign({}, base, { metal: 0 }), 5), 0.5, 0.8) / 20, 'all noise, short: almost nothing late');
  const hi = (x, from) => bandShare(x.subarray(Math.round(from * 48000)), 48000, 10000, 24000);
  const dark = S.render('cymbal', Object.assign({ darken: 1 }, base), 5);
  assert.ok(hi(dark, 0.6) < hi(plain, 0.6) / 3, 'Darken: less top late ' + hi(dark, 0.6).toFixed(3) + ' vs ' + hi(plain, 0.6).toFixed(3));
  const many = S.render('cymbal', Object.assign({ kind: 1 }, base), 5);
  assert.ok(many.every(Number.isFinite) && many.some((v, i) => Math.abs(v - plain[i]) > 0.05), 'Many partials: another sound');
  assert.ok(['cut', 'top'].every(id => cym.params.find(q => q.id === id).noRoll), 'Cut and Top: not rolled');
});

test('Roll and the extras: the more drastic settings stay off most of the time, Metal type half and half, Cut and Top never; locks keep them', () => {
  const S = H.create(48000), pads = [['hat', 'ohh', ['darken', 'air'], 'kind'], ['cymbal', 'snare', ['wash', 'darken'], 'kind'], ['rim', 'rim', ['bounce'], null]];
  for (const [e, pad, drastic, kind] of pads) {
    const eng = S.engineById(e), def = id => eng.params.find(q => q.id === id).def, rolls = [];
    for (let seed = 1; seed <= 300; seed++) rolls.push(S.roll(e, S.defaultsFor(pad, e).params, null, seed, pad));
    for (const id of drastic) { const off = rolls.filter(r => r[id] === def(id)).length / rolls.length; assert.ok(off > 0.55 && off < 0.78, e + ' ' + id + ' at its start ' + off.toFixed(2)); }
    if (kind) { const many = rolls.filter(r => r[kind] === 1).length / rolls.length; assert.ok(many > 0.4 && many < 0.6, e + ' Metal type ' + many.toFixed(2)); }
    for (const id of ['cut', 'top']) if (eng.params.some(q => q.id === id)) { const start = S.defaultsFor(pad, e).params[id]; assert.ok(rolls.every(r => r[id] === start), e + ' ' + id + ' never rolled'); }
    const locked = S.roll(e, Object.assign(S.defaultsFor(pad, e).params, { [drastic[0]]: 0.33 }), new Set([drastic[0]]), 5, pad);
    assert.strictEqual(locked[drastic[0]], 0.33, e + ': a lock keeps ' + drastic[0]);
  }
});

test('the cowbell: Roll keeps Tone at 1.6-5 × Pitch and Interval near a fifth or near 2.14; Upper tone at 0.5 is the even mix', () => {
  const S = H.create(48000), d = S.defaultsFor('cowbell').params, eng = S.engineById('cowbell');
  let wide = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const r = S.roll('cowbell', d, null, seed, 'cowbell'), k = r.tone / r.pitch;
    for (const p of eng.params) assert.ok(r[p.id] >= p.min && r[p.id] <= p.max, p.id + ' in range');
    assert.ok(k >= 1.6 - 1e-9 && k <= 5 + 1e-9, 'Tone follows Pitch: ' + k);
    assert.ok((r.interval >= 1.42 && r.interval <= 1.56) || (r.interval >= 2.06 && r.interval <= 2.22), 'Interval in a cluster: ' + r.interval);
    if (r.interval > 2) wide++;
  }
  assert.ok(wide > 60 && wide < 180, 'both clusters come up: ' + wide + ' of 300 near 2.14');
  const locked = S.roll('cowbell', Object.assign({}, d, { pitch: 1000 }), new Set(['pitch']), 3, 'cowbell');
  assert.ok(locked.pitch === 1000 && locked.tone >= 1600 - 1e-6 && locked.tone <= 5000, 'a locked Pitch: Tone follows it');
  assert.strictEqual(d.mix, 0.5, 'Upper tone starts even');
  const top = x => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return m; };
  assert.ok(top(S.render('cowbell', d, 1)) > 0, 'it sounds');
});

test('the ride and the crash: Roll stays around their starting sounds (an "off" roll keeps the start), and both start with a soft attack', () => {
  const S = H.create(48000);
  for (const [pad, short] of [['ride', true], ['cymbal', false]]) {
    const d = S.defaultsFor(pad).params, rolls = [];
    for (let seed = 1; seed <= 300; seed++) rolls.push(S.roll('cymbal', d, null, seed, pad));
    const share = f => rolls.filter(f).length / rolls.length;
    assert.ok(rolls.every(r => r.cut === d.cut && r.top === d.top), pad + ': Cut and Top kept');
    assert.ok(rolls.every(r => r.decay >= 2500 && r.decay <= 7500), pad + ': long decays (the Cut chokes them)');
    if (short) assert.ok(rolls.every(r => r.wash <= 0.12 && r.metal <= 0.3), 'ride: a short burst of noise, a quiet metal');
    else assert.ok(rolls.every(r => r.wash >= 0.2 && r.metal >= 0.25), 'crash: a long wash, more metal');
    assert.ok(share(r => r.darken === d.darken) > 0.25, pad + ': Darken often kept at its start (' + d.darken + ')');
    const sh = S.shapeFor(pad);
    assert.ok(sh.attack > 0 && sh.attack <= 5, pad + ': a soft attack ' + sh.attack);
  }
});

test('the UNO profile (for the Sound Pack Builder): 32 kHz at 4 ×, 2.048 s at most, the ranges as on the unit, Bits up to 12; its own engine', () => {
  const U = H.create(32000, { profile: 'uno' });
  assert.ok(U.UNO && U.RATE === 32000 && U.OS === 4 && U.MAX_FRAMES === 0xFFFF && U.BITS_OFF === 12, 'the unit\'s rate, length and depth');
  assert.throws(() => H.create(32000), /Unsupported/, '32 kHz only with the profile');
  assert.throws(() => H.create(48000, { profile: 'uno' }), /Unsupported/, 'the profile only at 32 kHz');
  assert.notStrictEqual(U, H.create(48000), 'an engine of its own');
  assert.strictEqual(U, H.create(32000, { profile: 'uno' }), 'made once, then kept');
  for (const e of U.ENGINES) for (const p of e.params) if (p.unit === 'ms' && !['cut'].includes(p.id)) assert.ok(p.max <= 2048, e.id + ' ' + p.id + ' at most 2.048 s');
  const tone = (S, e) => S.engineById(e).params.find(p => p.id === 'tone').max;
  assert.ok(tone(U, 'hat') === 13000 && tone(H.create(48000), 'hat') === 18000, 'no wider tones on the unit');
  const bits = U.FX.find(p => p.id === 'bits');
  assert.ok(bits.max === 12 && bits.def === 12 && !U.fxOn(U.fxDefaults()) && U.fxOn(Object.assign(U.fxDefaults(), { bits: 11 })), 'Bits 12 = off');
  const d = U.defaultsFor('snare'), x = U.render(d.engine, d.params, 3);
  assert.ok(x.length > 0 && x.length <= 0xFFFF, 'a sound that fits the unit');
  const long = U.render('cymbal', Object.assign({}, U.defaultsFor('cymbal').params, { decay: 2048 }), 3, { room: 1, roomTime: 800 });
  assert.ok(long.length <= 0xFFFF, 'never longer than the unit allows, even with the room');
  // the same render as Hit Foundry's 48 kHz in shape (the engines are one): about the same length in seconds
  const a = U.render('kick', U.defaultsFor('kick1').params, 1), b = H.create(48000).render('kick', H.create(48000).defaultsFor('kick1').params, 1);
  assert.ok(Math.abs(a.length / 32000 - b.length / 48000) < 0.01, 'the same sound, at another rate');
});

test('the EQ: each shape does what it says, the sound goes through what the display draws, off (or the UNO profile) changes nothing', () => {
  const S = H.create(48000), d = S.eqDefaults();
  assert.ok(!d.on && d.adaptive && d.scale === 1 && d.bands.length === 8 && d.bands.filter(b => b.on).map(b => b.type).join() === 'lowcut12,peak,peak,highshelf', 'eight bands, four on, the EQ off');
  const one = (type, more = {}) => ({ on: true, adaptive: false, scale: 1, bands: [Object.assign({ type, on: true, freq: 1000, gain: 0, q: 0.71 }, more)] });
  const at = (eq, f) => S.eqResponse(eq, [f])[0];
  // measured: a sine through the filter, its level once it has settled
  const measure = (eq, f) => { const n = 24000, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = Math.sin(2 * Math.PI * f * i / 48000);
    const y = S.applyEq(x, eq); let a = 0, b = 0; for (let i = n / 2; i < n - 500; i++) { a += y[i] * y[i]; b += x[i] * x[i]; } return 10 * Math.log10(a / b); };
  for (const [type, more] of [['peak', { gain: 9, q: 2 }], ['lowshelf', { gain: -6 }], ['highshelf', { gain: 6 }], ['lowcut12', {}], ['lowcut48', {}], ['highcut12', {}], ['highcut48', {}], ['notch', { q: 4 }]])
    for (const f of [200, 700, 1000, 1500, 5000]) { const eq = one(type, more); if (at(eq, f) > -60) assert.ok(Math.abs(measure(eq, f) - at(eq, f)) < 0.3, type + ' at ' + f + ' Hz: measured ' + measure(eq, f).toFixed(2) + ', drawn ' + at(eq, f).toFixed(2)); }
  assert.ok(Math.abs(at(one('peak', { gain: 9, q: 2 }), 1000) - 9) < 0.01 && Math.abs(at(one('peak', { gain: 9, q: 2 }), 100)) < 0.3, 'a peak: its gain at its frequency, flat far from it');
  assert.ok(Math.abs(at(one('lowshelf', { gain: -6 }), 30) + 6) < 0.2 && Math.abs(at(one('lowshelf', { gain: -6 }), 15000)) < 0.2, 'a low shelf: its gain below, flat above');
  assert.ok(Math.abs(at(one('highshelf', { gain: 6 }), 18000) - 6) < 0.3 && Math.abs(at(one('highshelf', { gain: 6 }), 50)) < 0.2, 'a high shelf: its gain above, flat below');
  assert.ok(Math.abs(at(one('lowcut12'), 1000) + 3) < 0.1 && Math.abs(at(one('lowcut12'), 500) + 12.3) < 0.5, 'a 12 dB low cut: -3 dB at its frequency, -12 an octave below');
  assert.ok(Math.abs(at(one('lowcut48'), 1000) + 3) < 0.1 && at(one('lowcut48'), 500) < -46, 'a 48 dB low cut: -3 dB at its frequency, -48 an octave below');
  assert.ok(Math.abs(at(one('highcut48'), 1000) + 3) < 0.1 && at(one('highcut48'), 2000) < -46 && Math.abs(at(one('highcut48'), 200)) < 0.1, 'a 48 dB high cut');
  assert.ok(at(one('notch', { q: 4 }), 1000) < -60 && Math.abs(at(one('notch', { q: 4 }), 500)) < 0.5, 'a notch: deep at its frequency, narrow');
  assert.ok(at(one('lowcut12', { q: 4 }), 1000) > 10, 'Q on a cut: a resonant corner');
  // Adaptive Q narrows a boost; Scale multiplies the gains (and turns them over below 0), never the cuts
  const wide = one('peak', { gain: 12, q: 1 }), narrow = Object.assign({}, wide, { adaptive: true });
  assert.ok(at(narrow, 2000) < at(wide, 2000) - 1 && Math.abs(at(narrow, 1000) - 12) < 0.01, 'Adaptive Q: the same peak, narrower');
  assert.ok(Math.abs(at(Object.assign(one('peak', { gain: 6 }), { scale: 2 }), 1000) - 12) < 0.01 && Math.abs(at(Object.assign(one('peak', { gain: 6 }), { scale: -1 }), 1000) + 6) < 0.01, 'Scale');
  assert.ok(Math.abs(at(Object.assign(one('lowcut12'), { scale: 0 }), 1000) + 3) < 0.1, 'Scale leaves the cuts alone');
  // in a sound: off changes nothing; on, the sound changes; .before is the sound without it; recipes are clamped; the UNO profile ignores it
  const p = S.defaultsFor('snare').params, plain = S.render('snare', p, 3);
  assert.deepStrictEqual(S.render('snare', p, 3, { eq: d }), plain, 'the EQ off: the same sound');
  const on = Object.assign(S.eqDefaults(), { on: true }); on.bands[4].gain = 12; on.bands[4].freq = 4000;
  const shaped = S.render('snare', p, 3, { eq: on }, { before: true });
  assert.notDeepStrictEqual(Array.from(shaped), Array.from(plain), 'on: another sound'); assert.deepStrictEqual(shaped.before, plain, '.before: the sound before the EQ');
  assert.ok(Math.abs(shaped[shaped.length - 1]) < 1e-3 && Math.max(...shaped.map(Math.abs)) <= 0.8915, 'ends on zero, at the same peak');
  const t = S.takeEq({ on: true, scale: 9, bands: [{ type: 'nope', freq: 1e6, gain: -99, q: 0 }] });
  assert.ok(t.on && t.scale === 2 && t.bands[0].type === 'lowcut12' && t.bands[0].freq === 20000 && t.bands[0].gain === -15 && t.bands[0].q === 0.1 && t.bands.length === 8, 'a recipe is taken into range');
  const U = H.create(32000, { profile: 'uno' });
  assert.deepStrictEqual(U.render('snare', U.defaultsFor('snare').params, 3, { eq: on }), U.render('snare', U.defaultsFor('snare').params, 3), 'the UNO profile has no EQ');
});
