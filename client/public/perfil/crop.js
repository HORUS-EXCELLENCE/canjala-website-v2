export const SIZE = 1080;
export function fitScale(width, height, turns = 0) {
  const swapped = Math.abs(turns % 2) === 1;
  return Math.max(SIZE / (swapped ? height : width), SIZE / (swapped ? width : height));
}
export function limits(width, height, turns, zoom) {
  const scale = fitScale(width, height, turns) * zoom;
  return { x: Math.max(0, ((turns % 2 ? height : width) * scale - SIZE) / 2), y: Math.max(0, ((turns % 2 ? width : height) * scale - SIZE) / 2) };
}
export function constrain(state, width, height) {
  const zoom = Math.max(1, Math.min(4, state.zoom));
  const bound = limits(width, height, state.turns, zoom);
  return { ...state, zoom, x: Math.max(-bound.x, Math.min(bound.x, state.x)), y: Math.max(-bound.y, Math.min(bound.y, state.y)) };
}
export function zoomAt(state, zoom, previous, next = previous) {
  const ratio = zoom / state.zoom;
  return { ...state, zoom, x: next.x - (previous.x - state.x) * ratio, y: next.y - (previous.y - state.y) * ratio };
}
