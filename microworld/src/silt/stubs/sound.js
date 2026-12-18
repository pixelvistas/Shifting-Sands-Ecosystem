// SILT: the soundtrack left out of the build (stubs/README.md). The page reads it as a soundtrack that is off.
import { defaultMix } from '../../audio/mix.js';

export const DEFAULT_VOLUME = 0;
export const songClip = async () => null;
const none = () => {};
const resolved = () => Promise.resolve();
export function createSound() {
  return {
    on: false, playing: false, wantsOn: false, volume: 0, mix: defaultMix(),
    unlock: none, overture: none, warm: none, reset: none, load: none, listen: none, hand: none, era: none, census: none,
    away: none, setVolume: none, setMix: none, setOn: resolved, toggle: resolved, audition: resolved, stream: () => null,
  };
}
