// Geometry for the profile-photo frame editor (ported from the approved canjala-perfil/crop.js).
export const SIZE = 1080;

export interface CropState {
  x: number;
  y: number;
  zoom: number;
  turns: number;
}

export interface Point {
  x: number;
  y: number;
}

export function fitScale(width: number, height: number, turns = 0) {
  const swapped = Math.abs(turns % 2) === 1;
  return Math.max(SIZE / (swapped ? height : width), SIZE / (swapped ? width : height));
}

export function limits(width: number, height: number, turns: number, zoom: number) {
  const scale = fitScale(width, height, turns) * zoom;
  return {
    x: Math.max(0, ((turns % 2 ? height : width) * scale - SIZE) / 2),
    y: Math.max(0, ((turns % 2 ? width : height) * scale - SIZE) / 2),
  };
}

export function constrain(state: CropState, width: number, height: number): CropState {
  const zoom = Math.max(1, Math.min(4, state.zoom));
  const bound = limits(width, height, state.turns, zoom);
  return {
    ...state,
    zoom,
    x: Math.max(-bound.x, Math.min(bound.x, state.x)),
    y: Math.max(-bound.y, Math.min(bound.y, state.y)),
  };
}

export function zoomAt(state: CropState, zoom: number, previous: Point, next: Point = previous): CropState {
  const ratio = zoom / state.zoom;
  return {
    ...state,
    zoom,
    x: next.x - (previous.x - state.x) * ratio,
    y: next.y - (previous.y - state.y) * ratio,
  };
}
