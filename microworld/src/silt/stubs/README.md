# SILT build stand-ins

`build.mjs` (the `siltStubs` plugin) bundles these in place of Tidemote's soundtrack (`audio/sound.js`), films
(`film.js`), species cards (`card.js`), controller (`input/pad.js`) and achievements (`achievements.js`), which SILT's
installation leaves out of the build (SILT's docs/PROCESS_NOTES.md, microworld step 3). Each module exports what the
page imports from the module it replaces, with nothing behind it: no sound, no film, no card, no pad, no unlock.
