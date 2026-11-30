// Tests for js/wav.js (the WAV files). Run: node --test test/
const test = require('node:test');
const assert = require('node:assert');
const W = require('../js/wav.js');

const sweep = n => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = 0.9 * Math.sin(i * i * 0.0001) * Math.exp(-i / n); return x; };

test('quantize then encode then decode gives back exactly the samples, at every rate and bit depth', () => {
  for (const rate of [44100, 48000, 96000]) for (const bits of [16, 24, 32]) {
    const q = W.quantize(sweep(5001), bits, 9), file = W.encode(q, rate, bits), d = W.decode(file);
    assert.deepStrictEqual([d.rate, d.bits, d.float, d.channels], [rate, bits, bits === 32, 1], rate + ' ' + bits);
    assert.deepStrictEqual(d.samples, q, rate + ' ' + bits + ' sample for sample');
    assert.strictEqual(file.length % 2, 0, 'chunks are word-aligned');
    const v = new DataView(file.buffer);
    assert.strictEqual(v.getUint32(4, true), file.length - 8, 'RIFF size');
    assert.strictEqual(v.getUint16(20, true), bits === 32 ? 3 : 1, 'format: PCM or IEEE float');
    assert.strictEqual(v.getUint32(28, true), rate * bits / 8, 'bytes per second');
  }
});

test('dither: at most one step from the true value, centred on it, the same from the same seed', () => {
  for (const bits of [16, 24]) {
    const q = Math.pow(2, bits - 1), x = new Float32Array(20000).fill(0.3 / q), y = W.quantize(x, bits, 5);
    let sum = 0; for (const v of y) { assert.ok(Math.abs(v * q - 0.3) <= 1.3, bits + ': ' + v * q); sum += v * q; }
    assert.ok(Math.abs(sum / y.length - 0.3) < 0.02, bits + ': the average is the true value (' + sum / y.length + ')');
    assert.deepStrictEqual(W.quantize(x, bits, 5), y);
  }
  const loud = W.quantize(Float32Array.of(1, -1, 2), 16, 1);
  assert.ok(loud[0] <= 32767 / 32768 && loud[1] >= -1 && loud[2] <= 32767 / 32768, 'clipped into range');
  assert.throws(() => W.encode(new Float32Array(4), 48000, 8));
});
