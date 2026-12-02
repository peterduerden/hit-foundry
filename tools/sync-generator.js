// Copies the generator (js/synth.js) to the UNO Drum Sound Pack Builder, beside this folder, as its js/synth.js. One generator for
// both apps: edit it here only, then run this. The copy starts with a header naming where it came from (Hit Foundry's version and
// commit) and a checksum of the rest, so the builder's test can tell if the copy was edited by hand.
// Usage: node tools/sync-generator.js [builder folder]     (default: ../uno-drum-sound-pack-builder)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BUILDER = path.resolve(process.argv[2] || path.join(ROOT, '..', 'uno-drum-sound-pack-builder'));
const target = path.join(BUILDER, 'js', 'synth.js');
if (!fs.existsSync(path.join(BUILDER, 'index.html'))) { console.error('Not the builder folder: ' + BUILDER); process.exit(1); }

const body = fs.readFileSync(path.join(ROOT, 'js', 'synth.js'), 'utf8');
const version = (/<span class="version">([\d.]+)<\/span>/.exec(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')) || [])[1] || '?';
let commit = 'no git';
try {
  commit = execSync('git rev-parse --short HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
  if (execSync('git status --porcelain -- js/synth.js', { cwd: ROOT, encoding: 'utf8' }).trim()) commit += ', with changes not yet committed';
} catch (e) { /* not a git folder: say so */ }
const sha = crypto.createHash('sha256').update(body).digest('hex');
const header = '// GENERATED: a copy of Hit Foundry\'s js/synth.js (Hit Foundry ' + version + ', commit ' + commit + ') made by its\n' +
  '// tools/sync-generator.js. Do not edit it here: change Hit Foundry\'s file and run the tool again. The builder uses\n' +
  '// HitSynth.create(32000, { profile: \'uno\' }).\n' +
  '// sha256 of the rest of this file: ' + sha + '\n';
const before = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
fs.writeFileSync(target, header + body);
console.log((before === header + body ? 'unchanged: ' : 'wrote ') + path.relative(path.join(ROOT, '..'), target) + ' (Hit Foundry ' + version + ', ' + commit + ')');
