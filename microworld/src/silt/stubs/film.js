// SILT: films left out of the build (stubs/README.md): never supported, never recording.
export function createFilm() {
  return { state: 'idle', supported: false, elapsed: 0, size: 0, limit: 0, start() {}, stop() {}, frame() {} };
}
export function clearFilms() {}
