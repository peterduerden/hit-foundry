# Hit Foundry: changes

The version is in the title bar. Each release moves it on by 0.1.

## 0.3
Released Dec 6, 2026

### An EQ
An eight-band EQ at the very end of the chain, after the effects. It starts off: its switch is next to Play on change. Switched on, its curve and a dot for each band sit over the spectrum, which shows the sound before the EQ, with the result as a faint line over it. Drag a dot sideways for its frequency and up or down for its gain (on the cuts and the notch, its Q); Alt and drag, or the wheel over a dot, sets its Q; a double-click turns a band on or off. Under the spectrum, each band has its own shape (low and high cuts at 12 or 48 dB per octave, low and high shelves, peak, notch) and on/off button, and the selected band has Freq, Gain and Q knobs. Adaptive Q makes a band narrower as its boost or cut grows; Scale sets every shelf's and peak's gain at once (100 % as set, 0 flat, below 0 turned over). Four bands start on and flat: a low cut at 30 Hz, peaks at 250 Hz and 2.5 kHz, a high shelf at 10 kHz. The sound is still brought to -1 dB at its peak after it, and recipes keep the EQ. Reset EQ, next to its switch, brings back the starting bands.

## 0.2
Released Dec 2, 2026

### One generator for two apps
The UNO Drum Sound Pack Builder now uses this generator too, made for the unit (32 kHz, 2 seconds at most, 12 bits), so every improvement here reaches it as well. Sounds here are made exactly as before.

### A richer metal cymbal
The metal cymbal has three more settings, as the hat has. Noise length makes the noise shorter than the metal, a share of the Decay, so the cymbal can be a bright burst at the strike with the metal ringing on after it. Darken makes the top fade first, as it decays. Metal type chooses six squares (the classic clang) or many partials, the higher ones dying sooner (dense and tonal). All start off. Tone now goes down to 1 kHz and Metal pitch down to 0.25, for lower, gong-like and trashy cymbals. At their starting values every sound is as before.

### Ride and Crash, with new starting sounds
The Cymbal starting point is now called Crash: Ride and Crash are two ways of playing the metal cymbal, as Hat, closed and Hat, open are for the metal hat. Recipes made with Cymbal open as Crash. Ride now starts as a short, tight ride: a burst of noise and a ringing metal tail, choked at about 1.2 s. Crash starts as a long, darkening crash with the many-partials metal, choked at about 3.2 s. Both start with a soft attack (2 ms for the ride, 4 ms for the crash). 🎲 Roll stays around each starting sound: the ride keeps its short burst of noise and quiet metal, sometimes with a bell; the crash keeps its long wash and stronger metal. A setting Roll leaves at the start now keeps the starting sound's value (the crash's Darken, say) rather than going off.

### Roll tries the extras, and Extra tweaks
🎲 Roll now also picks the newer settings of the metal hat, the metal cymbal and the rim: Metal type (either kind, half the time each), Darken, Air, Noise length and Bounce (off most of the time, a moderate amount otherwise) and Bounce time. Lock any of them to keep it. Cut and Top, which start off, are never rolled: they are under Extra tweaks, below the other settings, in a colour of their own and with no lock.

### A cowbell that rolls well
🎲 Roll on the cowbell now stays where cowbells are: Tone follows Pitch (1.6 to 5 times it, so a high bell isn't dull and a low one isn't buzzy), Interval is near a fifth or near the wider 2.1 of many sampled bells, and Knock and Decay stay more moderate. Interval now goes up to 2.4 and Tone down to 300 Hz, for darker bells. A new setting, Upper tone, sets the upper square against the lower: below the middle the lower one leads, above it the upper one. At its starting values the cowbell sounds as before.

### The effects as a row of pedals
The four effects (Envelope, Overdrive, Bit crusher, Small room) are now four panels in a row, each with a border in its own colour, knobs instead of sliders, and its own on/off switch at the foot, with a light. Switch one off to hear the sound without just that effect; its settings are kept, and switching it on brings them back. The single Effects switch is gone for now. Drag a knob up or down (Shift for fine moves), or click it and use the wheel or the arrow keys.

### A shorter list of generators
Chip voice and Formant voice are now under Modular / FX, at the end, so the list down the left has four groups (Drums, FM, Modelled, Modular / FX) and needs less scrolling.

## 0.1
Released Nov 30, 2026

### A drum and percussion synthesiser on one page
19 generators in six groups (drums, FM, chip, modelled objects, modular / FX and a formant voice), with a big waveform and spectrum, sliders, 🎲 Roll and 🔒 locks. Twelve starting points (kick, snare, clap, toms, rim, cowbell, hats, ride, cymbal) set a generator and ranges that suit the sound.

### Studio-quality files
WAV files at 44.1, 48 or 96 kHz, in 16-bit or 24-bit (dithered) or 32-bit float. Sounds up to 10 seconds long. Every sound is made at two or three times the rate and filtered down, so it stays clean up to the top of the band.

### Matching a sound
The metal hat and metal cymbal have two more settings: Cut chokes the sound at a time, with a fast fade (a gate closing, or a hand on the cymbal), and Top softens the very top. The hat has three more: Metal type (six squares, or the many partials of a real cymbal, the higher ones dying sooner), Darken (the top fades first, as the sound decays) and Air (hiss beside the ringing band, for an open, airy sound). All start off, and 🎲 Roll leaves them alone. The hat's Brightness now goes down to 300 Hz, and its Resonance up to 12, for narrow, ringing tones.

### Rim shots and side-sticks
The Pinged resonator does much more than ping. Material chooses which modes ring: Rim (as before), Wood (a struck bar: stick, clave, block), Shell (a damped drum head and its shell) or Hoop (the metal rim, ringing longer). Contact sets how long the stick touches, from a hard crack to a soft, woody knock; Damp makes the higher modes die sooner, for the tight snap of a side-stick; Crack length and Crack tone shape the noise of the hit; Snares add the rattle of a rim shot; Bounce strikes again, softer (a short Bounce time gives the double contact of stick on head and rim). Pitch now goes down to 150 Hz. At their starting values the sound is as before.

### Attack and hold
An Envelope for every generator, beside the effects. Attack (up to 100 ms) fades the start in, with a Curve from a fast start (resonance building up) to a slow one (a swell). Hold (up to 300 ms) keeps the sound at full level before it decays: ringing, tones and noise wait, while clicks and strikes stay short. The hats, the cymbals and the voice start with a little attack (a softer front); the others start at once. 🎲 Roll gives the Envelope a new shape too, mostly a short attack and now and then a hold, in proportion to the decay; lock its settings to keep them. With Attack and Hold at 0 every sound is as before.

### Effects
Overdrive, a bit crusher (24 bits down to 1, and the full rate down to 300 Hz) and a small room. The Effects switch turns them all off and on again as they were, to compare.

### Recipes
Save a sound's settings as a small text file and open it again to make the same sound, sample for sample.

### Help
The **?** button opens a guide to every part of the page, with pictures in the light and the dark theme, and this change history.
