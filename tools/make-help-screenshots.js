// Regenerates the screenshots used by the in-app Help (img/help/*.png), in light and dark themes, as the UNO Drum Sound Pack Builder's
// tool does. It opens a made-up demo recipe (a "Bright open hat": the Metal hat's many partials, a little Envelope and room, one lock),
// drives the real page in headless Chrome/Edge via the DevTools protocol, and captures each part of the page.
// Usage: node tools/make-help-screenshots.js        (BROWSER=path to override the browser)
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'img', 'help');
const HTTP_PORT = 8767, CDP_PORT = 9335, SCALE = 1.25, WIDTH = 1440;
const BROWSERS = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
const browserPath = process.env.BROWSER || BROWSERS.find(p => fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));

// the demo sound: a made-up name, fixed settings and seed, so the pictures are the same each time
const DEMO = {
  app: 'Hit Foundry', recipe: 1, name: 'Bright open hat', start: 'ohh', engine: 'hat',
  params: { decay: 520, tone: 8000, res: 3, kind: 1, darken: 0.45, air: 0.3 },
  fx: { attack: 3, curve: 0.4, hold: 0, room: 0.15 }, seed: 20261130, rate: 48000, bits: 24, locks: ['tone'],
  // the EQ: off for the other pictures, switched on for its own
  eq: { on: false, adaptive: true, scale: 1, bands: [{ type: 'lowcut12', on: true, freq: 180, q: 0.71 }, { type: 'lowshelf', on: false, freq: 100, gain: 0, q: 0.71 },
    { type: 'peak', on: true, freq: 900, gain: -6, q: 1.5 }, { type: 'peak', on: false, freq: 700, gain: 0, q: 1 }, { type: 'peak', on: true, freq: 3500, gain: 5, q: 1 },
    { type: 'notch', on: true, freq: 6000, q: 4 }, { type: 'highshelf', on: true, freq: 10000, gain: -4, q: 0.71 }, { type: 'highcut48', on: false, freq: 16000, q: 0.71 }] },
};

// Writes width/height (PNG pixels / SCALE) on the <img> tags so the Help layout does not jump as images load.
function updateImageSizes() {
  const file = path.join(ROOT, 'index.html');
  let n = 0;
  const html = fs.readFileSync(file, 'utf8').replace(/<img class="(help-(?:light|dark))" data-src="(img\/help\/[\w-]+\.png)"(?: width="\d+" height="\d+")? alt=/g, (m, cls, src) => {
    const b = fs.readFileSync(path.join(ROOT, src));
    n++;
    return '<img class="' + cls + '" data-src="' + src + '" width="' + Math.round(b.readUInt32BE(16) / SCALE) + '" height="' + Math.round(b.readUInt32BE(20) / SCALE) + '" alt=';
  });
  fs.writeFileSync(file, html);
  console.log('updated width/height on', n, 'images in index.html');
}

async function main() {
  if (!browserPath) throw new Error('No Chrome/Edge found; set BROWSER=path');
  fs.mkdirSync(OUT, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'hitfoundry-help-'));
  const demoPath = path.join(work, 'Bright open hat.recipe.json');
  fs.writeFileSync(demoPath, JSON.stringify(DEMO));
  const server = spawn(process.execPath, [path.join(ROOT, 'serve.js'), String(HTTP_PORT)], { stdio: 'ignore' });
  const browser = spawn(browserPath, ['--headless=new', '--mute-audio', '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + path.join(work, 'profile'), '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
  try {
    let targets;
    for (let i = 0; i < 50; i++) { try { targets = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json(); if (targets.some(t => t.type === 'page')) break; } catch (e) { /* not up yet */ } await sleep(200); }
    const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r));
    let id = 0; const pending = new Map();
    ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } });
    const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
    const evaluate = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text)); return r.result.value; };

    await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 1300, deviceScaleFactor: SCALE, mobile: false });
    for (let i = 0; i < 50; i++) { try { await fetch('http://127.0.0.1:' + HTTP_PORT + '/'); break; } catch (e) { await sleep(100); } }
    await send('Page.navigate', { url: 'http://localhost:' + HTTP_PORT + '/' });
    await sleep(1500);
    await evaluate(`window.alert = () => {}; document.getElementById('optAuto').checked = false;`);
    const doc = await send('DOM.getDocument');
    const input = (await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileOpen' })).nodeId;
    await send('DOM.setFileInputFiles', { nodeId: input, files: [demoPath] });
    await evaluate(`document.getElementById('fileOpen').dispatchEvent(new Event('change'))`);
    await sleep(1500);
    const name = await evaluate(`document.getElementById('soundName').value`);
    if (name !== DEMO.name) throw new Error('the demo recipe did not open (the name is ' + JSON.stringify(name) + ')');

    const shoot = async selector => {
      const r = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x + scrollX, y: b.y + scrollY, w: b.width, h: b.height }; })()`);
      await sleep(200);
      const png = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: 1 } });
      return Buffer.from(png.data, 'base64');
    };
    for (const theme of ['light', 'dark']) {
      if (await evaluate(`document.documentElement.getAttribute('data-theme')`) !== theme) { await evaluate(`document.getElementById('btnTheme').click()`); await sleep(600); }
      const save = async (name, selector) => { const buf = await shoot(selector); fs.writeFileSync(path.join(OUT, name + '-' + theme + '.png'), buf); console.log('wrote', name + '-' + theme + '.png', buf.length, 'bytes'); };
      await save('topbar', 'header.topbar');
      await save('sound', 'section.view');
      await save('settings', 'section[aria-labelledby="paramsTitle"]');
      await save('effects', 'section[aria-labelledby="fxTitle"]');
      await evaluate(`document.getElementById('eqSwitch').click()`); await sleep(400);
      await save('eq', 'section.view');
      await evaluate(`document.getElementById('eqSwitch').click()`); await sleep(300);
      await evaluate(`scrollTo(0, 0)`);
    }
    updateImageSizes();
  } finally {
    browser.kill(); server.kill();
    await sleep(500);
    try { fs.rmSync(work, { recursive: true, force: true }); } catch (e) { /* profile may still be locked; the OS temp cleaner will remove it */ }
  }
}
main().catch(e => { console.error(e); process.exit(1); });
