# Audio design and scope

Golden Age ships with a **fully synthesised, adaptive WebAudio score and SFX
system**. It does not ship recorded orchestral performances or voice acting.
This is a deliberate scope decision, not an unfinished asset pipeline:

* The game is a zero-binary-asset browser build. Every texture, mesh, town,
  shanty and cannon shot is generated or synthesised at runtime.
* A recorded orchestral session and a voice cast require external performers,
  contracts and large audio payloads; neither is available in this repository.
* The synthesised score is genuinely adaptive: eight modes (title, sail, port,
  combat, dance, storm, tense, retire) each have their own scale, tempo, layered
  instrumentation and intensity, and the engine crossfades by game state.
* SFX are spatialised with HRTF panners (cannons, splashes, swords, thunder,
  coins, gulls) and wind/storm ambience follows the weather simulation.

## What is implemented

| Layer | Implementation |
| --- | --- |
| Adaptive score | `src/core/audio.js` — mode sequencer, pads, harp, fiddle, brass, drums, harpsichord, sea-shanty motif |
| Combat/storm/dance cues | mode changes from Game (`combat`, `storm`, `tense`, `dance`, `retire`) |
| Spatial SFX | `PannerNode` HRTF, distance model, positional cannon/splash/sword events |
| Weather ambience | filtered noise + LFO, wind speed/storm intensity |
| Settings | music/SFX/ambient buses, persisted volumes, mute |

## Adding recorded audio later

1. Put assets under `public/audio/` (or a CDN).
2. Decode with `AudioContext.decodeAudioData` and route through the existing
   `musicBus` / `sfxBus`.
3. Replace `_playBeat` layers with looped stems and crossfade on `setMode`.
4. For voice, add a dialogue audio track keyed by line id; the subtitle system
   already displays the text.

Until that happens, the synthesized score is the shipped, complete audio
implementation, and all dialogue is text (localisation-ready) with captions.
