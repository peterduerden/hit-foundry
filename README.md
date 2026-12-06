# Hit Foundry

A drum and percussion synthesiser in one web page. Pick a generator, shape the sound with sliders (or roll the dice), hear it
at once, and download it as a studio-quality WAV file. Nothing to install, no samples inside: every sound is made from scratch,
in your browser.

It is for making **new** sounds: kicks, snares, hats and cymbals, but also bells, plucks, zaps, blips and short sung syllables.

## What it does

- **19 generators in four groups**, each a different way of making a sound:

  | Group | Generators |
  |---|---|
  | Drums | Pitch-drop kick, Ringing kick, Tone and noise snare, Membrane tom, Metal hat, Metal cymbal, Two-square bell, Pinged resonator (rim shots and side-sticks), Multi-burst clap |
  | FM | FM percussion |
  | Modelled | Struck object, Plucked string / drum |
  | Modular / FX | Low-pass gate, Laser zap, Ring modulator, Random blips, Comb robot, Chip voice, Formant voice |

- **Twelve starting points** (kick, ringing kick, snare, clap, high and low tom, rim, cowbell, closed and open hat, ride,
  crash). Each one picks a generator and settings that suit the sound, and any generator can be used from any starting point.
- **🎲 Roll** picks new settings in ranges that suit the starting point. Lock (🔒) the settings you like and roll again.
- **Effects**, in this order: an **Envelope** (Attack up to 100 ms with a curve, Hold up to 300 ms), **Overdrive**, a
  **Bit crusher** (24 bits down to 1, and the sample rate down to 300 Hz) and a **Small room**, as a row of pedals, each
  with its own switch to take it out and put it back, to compare.
- **An eight-band EQ** at the very end: its curve and dots over the spectrum (drag them), low and high cuts (12 or
  48 dB/octave), shelves, peaks and a notch, Adaptive Q and Scale. It starts off; Reset EQ brings back its starting bands.
- **A big waveform and a spectrum** of the sound as the file will hold it.
- **Studio-quality files**: WAV at 44.1, 48 or 96 kHz, in 16-bit or 24-bit (dithered) or 32-bit float, up to 10 seconds
  long. Every sound is made at two or three times the rate and filtered down, so it stays clean right up to the top of the band.
- **Recipes**: *Save recipe* writes a small text file (JSON) with everything that makes the sound. Opened again, it makes the
  same sound, sample for sample. Share recipes instead of WAV files: they are tiny.
- **Built-in help**: the **?** button in the top right explains every generator, setting and effect, and shows the change
  history. Hover over a slider for a short tip.
- Light and dark themes (the ☀ button). The page remembers your sound and your theme between visits, in your browser only.

Keyboard: **Space** plays, **R** rolls.

## Running it

Open `index.html` in a browser by double-clicking it. Everything works that way, except the change history in the Help, which
the page has to fetch. To have that too, serve the folder locally with [Node.js](https://nodejs.org):

```
node serve.js            # then open http://localhost:8082
node serve.js 8090       # use another port
```

It works in any current browser (Chrome, Edge, Firefox, Safari).

## Hosting it on a web site

The page is plain HTML, CSS and JavaScript that runs in the visitor's browser, so any static web host will do. It loads no
external files and sends nothing anywhere.

```
node tools/make-deploy-zip.js     # writes deploy/hit-foundry-v<version>.zip, e.g. hit-foundry-v0.1.zip
```

The zip holds only what the site needs (`index.html`, `favicon.ico`, `CHANGES.md`, `css/`, `js/`, `img/help/` and a `.htaccess`). Upload it
to a folder on the host and extract it there. If the page's look changes, run `node tools/make-help-screenshots.js` before packing. The `.htaccess` makes browsers check for new versions of the files after each
update. Each zip packed moves the version in the title on by 0.1 (`--same` packs again without moving it, `--version 1.0` sets
it); see [CHANGES.md](CHANGES.md).

## Tests

```
node --test test/*.test.js     # the sound engine, the WAV files and the change history
node test/browser.e2e.js       # drives the real page in headless Chrome or Edge
```

On Windows, `node --test test/` does not find the tests: give the files, as above.

## Files

| Path | Purpose |
|---|---|
| `index.html`, `css/app.css` | The page |
| `js/synth.js` | The sound engine: the generators, the effects, Roll, and the filtering down to the file's rate (also usable from Node). The UNO Drum Sound Pack Builder uses the same file, with its UNO profile (32 kHz, 2.048 s, 12 bits) |
| `js/wav.js` | WAV files: 16 or 24 bits with dither, or 32-bit float |
| `js/app.js` | The user interface |
| `js/changes.js` | Shows CHANGES.md in the Help |
| `CHANGES.md` | What changed in each version |
| `tools/make-deploy-zip.js`, `tools/zip.js`, `deploy/.htaccess` | Builds the upload zip for a web host |
| `tools/make-favicon.js` | Regenerates `favicon.ico` |
| `tools/sync-generator.js` | Copies `js/synth.js` to the UNO Drum Sound Pack Builder (beside this folder), with a header saying where it came from. Edit the generator here only |
| `tools/make-help-screenshots.js` | Regenerates the Help pictures in `img/help/` (light and dark) from a made-up demo sound |
| `img/help/` | The Help pictures |
| `serve.js` | Local web server (127.0.0.1 only) |
| `test/` | Tests |

## Background

Hit Foundry began as the sound generator in the
[UNO Drum Sound Pack Builder](https://github.com/peterduerden/uno-drum-sound-pack-builder), made into a page of its own and
taken much further: higher rates and bit depths, more generators and settings, and the effects.
