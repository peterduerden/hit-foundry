/*
 * WAV files for Hit Foundry: mono, 16-bit or 24-bit PCM (with TPDF dither: triangular noise of one step, so quiet tails fade into a
 * soft hiss instead of turning gritty) or 32-bit float (no dither needed). quantize() gives the samples exactly as the file will hold
 * them, so what plays in the page is what is saved.
 *
 * Works in the browser (window.HitWav) and in Node (require('./wav.js')).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HitWav = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /** the samples as the file holds them (-1..1): rounded to 16 or 24 bits with TPDF dither (from the seed), or as 32-bit floats */
  function quantize(x, bits, seed = 1) {
    if (bits === 32) return Float32Array.from(x);
    const q = Math.pow(2, bits - 1), r = rng(seed), out = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) {
      const v = Math.round(x[i] * q + (r() - r())); // dither: the difference of two uniform values, ±1 step
      out[i] = Math.max(-q, Math.min(q - 1, v)) / q;
    }
    return out;
  }

  /** a mono WAV file (Uint8Array) of the samples (-1..1) at the rate, 16 or 24 bits (PCM) or 32 (IEEE float) */
  function encode(x, rate, bits) {
    if (![16, 24, 32].includes(bits)) throw new Error('Unsupported bit depth: ' + bits);
    const float = bits === 32, bytes = bits / 8, data = x.length * bytes;
    const fmtSize = float ? 18 : 16, factSize = float ? 12 : 0, size = 12 + 8 + fmtSize + factSize + 8 + data + (data & 1);
    const buf = new Uint8Array(size), v = new DataView(buf.buffer);
    let o = 0;
    const str = t => { for (let i = 0; i < t.length; i++) buf[o++] = t.charCodeAt(i); };
    const u32 = n => { v.setUint32(o, n, true); o += 4; }, u16 = n => { v.setUint16(o, n, true); o += 2; };
    str('RIFF'); u32(size - 8); str('WAVE');
    str('fmt '); u32(fmtSize); u16(float ? 3 : 1); u16(1); u32(rate); u32(rate * bytes); u16(bytes); u16(bits);
    if (float) { u16(0); str('fact'); u32(4); u32(x.length); } // a float file names its frame count (as the format asks)
    str('data'); u32(data);
    const q = Math.pow(2, bits - 1);
    for (let i = 0; i < x.length; i++) {
      if (float) { v.setFloat32(o, x[i], true); o += 4; continue; }
      const s = Math.max(-q, Math.min(q - 1, Math.round(x[i] * q)));
      if (bits === 16) { v.setInt16(o, s, true); o += 2; } else { buf[o++] = s & 255; buf[o++] = (s >> 8) & 255; buf[o++] = (s >> 16) & 255; }
    }
    return buf;
  }

  /** read a mono or stereo PCM / float WAV back (for the tests, and to check a file): { rate, bits, float, channels, samples } */
  function decode(buf) {
    const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), tag = o => String.fromCharCode(buf[o], buf[o + 1], buf[o + 2], buf[o + 3]);
    if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
    let o = 12, fmt = null, samples = null;
    while (o + 8 <= buf.length) {
      const id = tag(o), n = v.getUint32(o + 4, true), d = o + 8;
      if (id === 'fmt ') fmt = { format: v.getUint16(d, true), channels: v.getUint16(d + 2, true), rate: v.getUint32(d + 4, true), bits: v.getUint16(d + 14, true) };
      if (id === 'data' && fmt) {
        const bytes = fmt.bits / 8, count = Math.floor(n / bytes / fmt.channels), q = Math.pow(2, fmt.bits - 1);
        samples = new Float32Array(count);
        for (let i = 0; i < count; i++) {
          const p = d + i * bytes * fmt.channels;
          samples[i] = fmt.format === 3 ? v.getFloat32(p, true) : fmt.bits === 16 ? v.getInt16(p, true) / q : (((buf[p] | buf[p + 1] << 8 | buf[p + 2] << 16) << 8) >> 8) / q;
        }
      }
      o = d + n + (n & 1);
    }
    if (!fmt || !samples) throw new Error('WAV file without fmt or data');
    return { rate: fmt.rate, bits: fmt.bits, float: fmt.format === 3, channels: fmt.channels, samples };
  }

  return { quantize, encode, decode };
});
