// Generates favicon.ico (16, 32 and 48 px, PNG-compressed) for Hit Foundry, in the style of the UNO Drum Sound Pack Builder's, with light and dark swapped: a dark
// tile with light blocky "HIT" lettering, and above it, in orange, a small decaying waveform (a hit, as the page draws it).
// The 16 px design is drawn on a pixel grid; 32 and 48 px are it at 2x and 3x, so every pixel stays crisp.
// Usage: node tools/make-favicon.js [out.ico]
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const GLYPH = { // 5 rows; every stroke 1 block wide (odd widths for I and T, so their stems sit in the middle)
  H: ['1001', '1001', '1111', '1001', '1001'],
  I: ['111', '010', '010', '010', '111'],
  T: ['11111', '00100', '00100', '00100', '00100'],
};
const BG = [0x14, 0x14, 0x14], INK = [0xF2, 0xF0, 0xEA], ORANGE = [0xF2, 0x6B, 0x1D]; // the builder's colours, light and dark swapped (so the two tabs tell apart)

// 16 x 16 design grid: "HIT" in rows 8-12 (4 + 1 + 3 + 1 + 5 = 14 blocks wide, from column 1)
const grid = Array.from({ length: 16 }, () => Array(16).fill('bg'));
let x0 = 1;
for (const ch of 'HIT') { GLYPH[ch].forEach((row, y) => [...row].forEach((c, x) => { if (c === '1') grid[8 + y][x0 + x] = 'ink'; })); x0 += GLYPH[ch][0].length + 1; }
// the wave: bars on every other column, centred on row 4 (rows 2-6), dying away from left to right
const BARS = [5, 5, 3, 3, 3, 1, 1];
BARS.forEach((h, k) => { for (let y = 4 - (h - 1) / 2; y <= 4 + (h - 1) / 2; y++) grid[y][1 + 2 * k] = 'orange'; });
// round the tile corners
for (const [y, x] of [[0, 0], [0, 15], [15, 0], [15, 15]]) grid[y][x] = 'none';

function png(size) {
  const s = size / 16;
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    raw[y * (1 + size * 4)] = 0;
    for (let x = 0; x < size; x++) {
      const cell = grid[Math.floor(y / s)][Math.floor(x / s)];
      const c = cell === 'ink' ? INK : cell === 'orange' ? ORANGE : BG;
      const o = y * (1 + size * 4) + 1 + x * 4;
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2]; raw[o + 3] = cell === 'none' ? 0 : 255;
    }
  }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xFFFFFFFF; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const chunk = (type, data) => {
    const t = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(t));
    return Buffer.concat([len, t, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const sizes = [16, 32, 48];
const images = sizes.map(png);
const pngAt = process.argv.indexOf('--png'); // --png <dir>: also write the PNGs, to look at
if (pngAt >= 0) sizes.forEach((sz, i) => fs.writeFileSync(path.join(process.argv[pngAt + 1], 'favicon-' + sz + '.png'), images[i]));
const head = Buffer.alloc(6); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const dir = sizes.map((sz, i) => {
  const e = Buffer.alloc(16);
  e[0] = sz; e[1] = sz; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
  e.writeUInt32LE(images[i].length, 8); e.writeUInt32LE(offset, 12);
  offset += images[i].length;
  return e;
});
const out = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(__dirname, '..', 'favicon.ico');
fs.writeFileSync(out, Buffer.concat([head, ...dir, ...images]));
console.log('wrote', out, offset, 'bytes');
