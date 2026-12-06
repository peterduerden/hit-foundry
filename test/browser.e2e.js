// End-to-end test of the page in headless Chrome/Edge via the DevTools protocol (no dependencies).
// Usage: node test/browser.e2e.js      (writes a screenshot of the page to the temp folder)
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const W = require('../js/wav.js');

const ROOT = path.join(__dirname, '..');
const PORT = 8766, DEBUG = 9334;
const BROWSERS = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const browserPath = process.env.BROWSER || BROWSERS.find(p => fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const check = (ok, msg) => { console.log((ok ? '  ok   ' : '  FAIL ') + msg); if (!ok) failures++; };

async function main() {
  if (!browserPath) throw new Error('No Chrome/Edge found; set BROWSER=path');
  const server = spawn(process.execPath, [path.join(ROOT, 'serve.js'), String(PORT)], { stdio: 'ignore' });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hitfoundry-e2e-'));
  const browser = spawn(browserPath, ['--headless=new', '--mute-audio', '--remote-debugging-port=' + DEBUG, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--window-size=1440,1100', 'about:blank'], { stdio: 'ignore' });
  try {
    let targets;
    for (let i = 0; i < 50; i++) { try { targets = await (await fetch('http://127.0.0.1:' + DEBUG + '/json/list')).json(); if (targets.some(t => t.type === 'page')) break; } catch (e) { /* not up yet */ } await sleep(200); }
    const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r));
    let id = 0; const pending = new Map(), handlers = [];
    ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { const { resolve, reject } = pending.get(m.id); pending.delete(m.id); m.error ? reject(new Error(m.error.message)) : resolve(m.result); }
      else handlers.forEach(h => h(m));
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
    const evaluate = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text)); return r.result.value; };
    const errors = [];
    handlers.push(m => {
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value || a.description).join(' '));
      if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
    });
    await send('Runtime.enable'); await send('Page.enable'); await send('DOM.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://localhost:' + PORT + '/' });
    await sleep(1500);
    const hooks = `window.alert = m => console.log('ALERT: ' + m);
      window.__dl = []; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl.push({ name: this.download, href: this.href }); };`;
    await evaluate(hooks);
    const grab = async i => Buffer.from(await evaluate(`fetch(window.__dl[${i}].href).then(r => r.arrayBuffer()).then(b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); })`), 'base64');
    const $v = sel => evaluate(`document.querySelector(${JSON.stringify(sel)}).value`);
    const setSel = (sel, v) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event('change')); })()`);

    check(errors.length === 0, 'page loads without errors ' + (errors.length ? JSON.stringify(errors) : ''));
    const version = /class="version">(\d+\.\d+)</.exec(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'))[1];
    const head = await evaluate(`(() => { const bar = document.querySelector('header.topbar'), H = e => Math.round(e.getBoundingClientRect().height);
      return { text: bar.querySelector('h1').textContent.replace(/\\s+/g, ' ').trim(), page: document.title, heights: [H(bar.querySelector('.logo')), H(document.getElementById('btnWav')), H(document.getElementById('btnHelp')), H(document.getElementById('optRate'))] }; })()`);
    check(head.text === 'HIT Foundry ' + version && head.page === 'Hit Foundry ' + version && head.heights.every(h => h === 32), 'the header: HIT logo, Foundry and the version; everything 32 px high ' + JSON.stringify(head));
    const list = await evaluate(`({ groups: [...document.querySelectorAll('#engineList .group')].map(e => e.textContent), engines: document.querySelectorAll('#engineList button.eng').length, on: [...document.querySelectorAll('#engineList button.eng.on')].map(b => b.dataset.engine), starts: document.getElementById('start').options.length })`);
    check(list.groups.length === 4 && list.engines === 19 && list.on.length === 1 && list.starts === 12, '19 generators in 4 groups, one chosen, 12 starting points ' + JSON.stringify(list));
    check(await $v('#optRate') === '48000' && await $v('#optBits') === '24', 'starts at 48 kHz, 24-bit');
    const canv = await evaluate(`[...document.querySelectorAll('canvas')].map(c => [c.width, c.height, (() => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })()])`);
    check(canv.length === 2 && canv[0][0] > 900 && canv[0][1] >= 220 && canv.every(c => c[2] > 1000), 'a big waveform and a spectrum, both drawn ' + JSON.stringify(canv));
    const info0 = await evaluate(`document.getElementById('info').textContent`);
    check(/48 kHz · 24-bit/.test(info0), 'the info line: ' + info0);

    // a generator: its settings with locks
    // the Extra tweaks: the metal cymbal's Cut and Top below the others, in their own colour, without locks; none for most generators
    await evaluate(`document.querySelector('#engineList button[data-engine="cymbal"]').click()`);
    const extra = await evaluate(`(() => { const x = [...document.querySelectorAll('#params input.extra')], all = [...document.querySelectorAll('#params input[type=range]')], head = document.getElementById('extraHead'); return { head: !!head, rows: x.map(r => r.dataset.param).join(','), locks: document.querySelectorAll('#params button.lock').length, others: all.length - x.length, last: all.slice(-2).every(r => r.classList.contains('extra')), after: !!head && x.every(r => head.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING), colour: x[0] && x[0].style.accentColor }; })()`);
    check(extra.head && extra.rows === 'cut,top' && extra.locks === extra.others && extra.last && extra.after && !!extra.colour, 'the cymbal: Cut and Top under Extra tweaks, no locks, their own colour ' + JSON.stringify(extra));
    await evaluate(`document.querySelector('#engineList button[data-engine="voice"]').click()`);
    const voice = await evaluate(`({ name: document.getElementById('engName').textContent, rows: document.querySelectorAll('#params input[type=range]').length, locks: document.querySelectorAll('#params button.lock').length, extraHidden: !document.getElementById('extraHead'), title: document.getElementById('soundName').value })`);
    check(voice.extraHidden && voice.rows > 5 && voice.rows === voice.locks && /Kick - /.test(voice.title), 'choosing a generator shows its settings, each with a lock, and names the sound ' + JSON.stringify(voice));

    // download WAVs at each rate and bit depth: the header matches, the samples are what the page plays
    let n = 0;
    for (const [rate, bits] of [[48000, 24], [44100, 16], [96000, 32]]) {
      await setSel('#optRate', rate); await setSel('#optBits', bits);
      await evaluate(`document.getElementById('btnWav').click()`); await sleep(200);
      const w = W.decode(new Uint8Array(await grab(n++)));
      const page = await evaluate(`document.getElementById('info').textContent`);
      const frames = +/· ([\d,]+) samples/.exec(page)[1].replace(/,/g, '');
      check(w.rate === rate && w.bits === bits && w.float === (bits === 32) && w.samples.length === frames, 'Download WAV at ' + rate + ' Hz, ' + bits + '-bit: ' + JSON.stringify({ rate: w.rate, bits: w.bits, float: w.float, frames: w.samples.length, info: frames }));
    }
    check((await evaluate(`window.__dl.map(d => d.name)`)).every(nm => /\.wav$/.test(nm)), 'files named after the sound');

    // the crusher's rate follows the rate (off stays off)
    const crushMax = await evaluate(`document.getElementById('fx-rate').max + ' ' + document.getElementById('fx-rate').value`);
    check(crushMax === '1000 1000', 'at 96 kHz the crusher is still off, at the top of its slider: ' + crushMax);
    await evaluate(`(() => { const r = document.getElementById('fx-bits'); r.value = 4; r.dispatchEvent(new Event('input')); })()`);
    const ab = () => evaluate(`(() => { const b = document.getElementById('fxSwitch'); return document.getElementById('fx-bits').value + ' ' + document.getElementById('fxState').textContent + ' ' + b.getAttribute('aria-checked') + ' ' + b.disabled + ' ' + document.getElementById('fx').classList.contains('kept'); })()`);
    let t = await ab(); check(t === '4 On true false false', 'moving Bits turns the effects on, and the switch shows it: ' + t);
    await evaluate(`document.getElementById('fxSwitch').click()`);
    t = await ab(); check(t === '24 Off false false false', 'the (hidden) Effects switch turns them off, and keeps them: ' + t);
    await evaluate(`document.getElementById('fxSwitch').click()`);
    t = await ab(); check(t === '4 On true false false', 'and on again, as they were: ' + t);
    await evaluate(`['fx-attack', 'fx-hold'].forEach(id => { const r = document.getElementById(id); r.value = 0; r.dispatchEvent(new Event('input')); })`); // the Envelope off, for these checks
    const ped = await evaluate(`(() => { const d = document.getElementById('fx-room'), before = d.value; d.focus(); d.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      const after = d.value, txt = d.closest('.dial').querySelector('.val').textContent; d.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      return { master: document.getElementById('fxSwitchBox').offsetParent === null, pedals: document.querySelectorAll('#fx .pedal').length, dials: document.querySelectorAll('#fx .dial').length, turned: +after > +before, txt, back: d.value === before }; })()`);
    check(ped.master && ped.pedals === 4 && ped.dials === 9 && ped.turned && ped.back && /0\.\d/.test(ped.txt), 'the effects: four pedals, nine knobs (an arrow key turns one), the Effects switch hidden: ' + JSON.stringify(ped));
    // a switch for each group: Bits and Drive on, the crusher's switch off keeps Bits, the overdrive plays on
    await evaluate(`(() => { const r = document.getElementById('fx-drive'); r.value = 0.5; r.dispatchEvent(new Event('input')); })()`);
    const grp = () => evaluate(`['shape', 'drive', 'crush', 'room'].map(g => { const b = document.getElementById('fxSw-' + g); return g + ':' + b.dataset.state + (b.disabled ? '-' : '') + (document.getElementById('fxCol-' + g).classList.contains('kept') ? 'K' : ''); }).join(' ')`);
    t = await grp(); check(t === 'shape:off- drive:on crush:on room:off-', 'each group shows its own state: ' + t);
    await evaluate(`document.getElementById('fxSw-crush').click()`);
    t = await grp() + ' | ' + await ab(); check(t === 'shape:off- drive:on crush:offK room:off- | 24 On true false false', 'the crusher alone off, kept and dimmed; the others play: ' + t);
    await evaluate(`document.getElementById('fxSwitch').click()`);
    t = await grp() + ' | ' + await ab(); check(t === 'shape:off- drive:offK crush:offK room:off- | 24 Off false false false', 'the Effects switch keeps the rest too (each kept one dims; it is hidden for now): ' + t);
    await evaluate(`document.getElementById('fxSwitch').click()`);
    t = await grp() + ' | ' + await ab(); check(t === 'shape:off- drive:on crush:on room:off- | 4 On true false false', 'and brings every kept group back: ' + t);
    await evaluate(`document.getElementById('fxSw-crush').click()`);
    await evaluate(`(() => { const r = document.getElementById('fx-bits'); r.value = 24; r.dispatchEvent(new Event('input')); })()`);
    t = await grp(); check(t === 'shape:off- drive:on crush:off- room:off-', 'moving a setting of a kept group forgets it: ' + t);
    await evaluate(`(() => { const r = document.getElementById('fx-drive'); r.value = 0; r.dispatchEvent(new Event('input')); })()`);
    t = await ab(); check(t === '24 Off false true false', 'every effect off and nothing kept: nothing to switch: ' + t);

    // roll: locks hold, the seed moves
    const before = await evaluate(`(() => { document.querySelector('#params button.lock').click(); return { v: document.querySelector('#params input[type=range]').value, info: document.getElementById('info').textContent }; })()`);
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true }))`);
    const after = await evaluate(`({ v: document.querySelector('#params input[type=range]').value, info: document.getElementById('info').textContent })`);
    check(before.v === after.v && before.info !== after.info, 'R rolls: the locked setting stays, the sound changes');
    // the Envelope: locks of its own; Roll gives it a new shape, except what is locked
    const env = await evaluate(`(() => { const ids = ['fx-attack', 'fx-curve', 'fx-hold'], vals = () => ids.map(id => document.getElementById(id).value).join(' ');
      const locks = document.querySelectorAll('#fx button.lock').length, seen = new Set();
      for (let i = 0; i < 8; i++) { document.getElementById('btnRoll').click(); seen.add(vals()); }
      document.querySelector('#fx button.lock').click(); const a = document.getElementById('fx-attack').value; let same = true;
      for (let i = 0; i < 5; i++) { document.getElementById('btnRoll').click(); same = same && document.getElementById('fx-attack').value === a; }
      document.querySelector('#fx button.lock').click();
      return { locks, shapes: seen.size, same }; })()`);
    check(env.locks === 3 && env.shapes > 3 && env.same, 'Roll shapes the Envelope, and its locks keep it: ' + JSON.stringify(env));

    // the EQ: off at the start (its controls hidden); on: eight bands, four of them on; a band's knobs and shape; kept in the recipe
    const eq = await evaluate(`(() => { const sw = document.getElementById('eqSwitch'), r = {};
      r.off = sw.getAttribute('aria-checked') === 'false' && document.getElementById('eq').hidden;
      const h0 = document.getElementById('spectrum').clientHeight; sw.click();
      const sw2 = document.getElementById('eqSwitch');
      r.on = sw2.getAttribute('aria-checked') === 'true' && !document.getElementById('eq').hidden && document.getElementById('spectrum').clientHeight > h0;
      r.bands = document.querySelectorAll('#eqBands .eq-band').length; r.bandsOn = document.querySelectorAll('#eqBands .eq-band.on').length;
      document.querySelectorAll('#eqBands .eq-band')[2].click();
      const g = document.getElementById('eq-gain'), v0 = g.value;
      g.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      r.gain = g.value !== v0 && /Band 3/.test(document.getElementById('eqKnobs').textContent);
      const sel = document.querySelectorAll('#eqBands select')[2]; sel.value = 'notch'; sel.dispatchEvent(new Event('change'));
      r.notch = document.getElementById('eq-gain').disabled; sel.value = 'peak'; sel.dispatchEvent(new Event('change'));
      r.scale = !!document.getElementById('eq-scale') && !!document.getElementById('eqAdaptive');
      return r; })()`);
    check(eq.off && eq.on && eq.bands === 8 && eq.bandsOn === 4 && eq.gain && eq.notch && eq.scale, 'EQ: off at the start, on shows 8 bands (4 on), a band\u2019s knobs and shape work: ' + JSON.stringify(eq));

    const rs = await evaluate(`(() => { const b = document.querySelectorAll('#eqBands .eq-num'); b[1].click(); b[3].click();
      const busy = document.querySelectorAll('#eqBands .eq-band.on').length; document.getElementById('eqReset').click();
      return { busy, on: document.querySelectorAll('#eqBands .eq-band.on').length, eq: document.getElementById('eqSwitch').getAttribute('aria-checked') }; })()`);
    check(rs.busy === 6 && rs.on === 4 && rs.eq === 'true', 'Reset EQ brings back the four starting bands and leaves the EQ on: ' + JSON.stringify(rs));

    // recipe: save, change everything, open it again: the same sound
    await evaluate(`document.getElementById('btnSave').click()`); await sleep(200);
    const recipeText = (await grab(n++)).toString('utf8'), recipe = JSON.parse(recipeText);
    check(recipe.eq && recipe.eq.on === true && recipe.eq.bands.length === 8 && recipe.app === 'Hit Foundry' && recipe.engine === 'voice' && recipe.rate === 96000 && recipe.bits === 32 && recipe.locks.length === 1, 'Save recipe: ' + recipeText.slice(0, 120).replace(/\s+/g, ' '));
    const sound = await evaluate(`document.getElementById('info').textContent`);
    await setSel('#start', 'cymbal'); await setSel('#optRate', 44100);
    const file = path.join(os.tmpdir(), 'hitfoundry-e2e.recipe.json'); fs.writeFileSync(file, recipeText);
    const doc = await send('DOM.getDocument');
    await send('DOM.setFileInputFiles', { nodeId: (await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileOpen' })).nodeId, files: [file] });
    await evaluate(`document.getElementById('fileOpen').dispatchEvent(new Event('change'))`); await sleep(500);
    check(await evaluate(`document.getElementById('info').textContent`) === sound && await $v('#optRate') === '96000' && await evaluate(`document.querySelector('#engineList .on').dataset.engine`) === 'voice', 'Open recipe makes the same sound again');
    check(await evaluate(`document.getElementById('eqSwitch').getAttribute('aria-checked')`) === 'true', 'Open recipe brings the EQ back on');

    // kept between visits
    await send('Page.reload'); await sleep(1500); await evaluate(hooks);
    check(await evaluate(`document.getElementById('info').textContent`) === sound, 'after a reload the sound is still there');

    // theme and Help (with the change history)
    const t0 = await evaluate(`document.documentElement.dataset.theme`);
    await evaluate(`document.getElementById('btnTheme').click()`);
    check(await evaluate(`document.documentElement.dataset.theme`) !== t0 && await evaluate(`localStorage.getItem('uno-theme')`) !== t0, 'the theme switches and is kept');
    await evaluate(`document.getElementById('btnHelp').click()`); await sleep(600);
    const help = await evaluate(`({ open: document.getElementById('helpDialog').open, gens: document.querySelectorAll('#helpEngines dt').length, fx: document.querySelectorAll('#helpFx dt').length, rel: document.querySelectorAll('#changesBody h4.release').length, links: [...document.querySelectorAll('.help-toc a')].every(a => document.getElementById(a.dataset.target)) })`);
    await sleep(800);
    const pics = await evaluate(`(() => { const shown = [...document.querySelectorAll('#helpDialog img[data-src]')].filter(i => i.offsetParent !== null); return { shown: shown.length, loaded: shown.filter(i => i.complete && i.naturalWidth > 0).length, other: [...document.querySelectorAll('#helpDialog img[data-src]')].filter(i => i.offsetParent === null && i.getAttribute('src')).length }; })()`);
    check(pics.shown === 5 && pics.loaded === 5 && pics.other === 0, 'Help: the 5 pictures of the theme shown load, the others not: ' + JSON.stringify(pics));
    check(help.open && help.gens === 19 && help.fx === 4 && help.rel >= 1 && help.links, 'Help: the 19 generators, 4 effect groups, the change history, every contents link has its section ' + JSON.stringify(help));
    await evaluate(`document.getElementById('helpClose').click()`);
    await evaluate(`document.getElementById('btnTheme').click()`);

    check(errors.length === 0, 'no runtime errors during the session ' + (errors.length ? JSON.stringify(errors) : ''));
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    const shotPath = path.join(os.tmpdir(), 'hitfoundry-e2e.png');
    fs.writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
    console.log('screenshot: ' + shotPath);
    ws.close();
  } finally {
    const exited = new Promise(r => { if (browser.exitCode !== null) r(); else browser.once('exit', r); });
    browser.kill(); server.kill();
    await Promise.race([exited, sleep(5000)]);
    await sleep(500);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
    catch (e) { console.warn('note: could not delete temporary browser profile ' + profile + ' (' + e.code + ')'); }
  }
  console.log(failures ? failures + ' check(s) FAILED' : 'all browser checks passed');
  process.exit(failures ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
