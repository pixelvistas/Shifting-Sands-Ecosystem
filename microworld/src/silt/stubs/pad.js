// SILT: controller support left out of the build (stubs/README.md): no pad is ever read. Its state is a pad at rest.
export const REPEAT_MS = [400, 90];
export function createPads() {
  const state = { down: new Array(17).fill(-1), held: new Array(17).fill(false), next: new Array(17).fill(0), left: [0, 0], right: [0, 0], lt: 0, rt: 0, active: false };
  return { id: undefined, state, poll: () => [] };
}
