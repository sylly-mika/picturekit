import type { PictureRecord, PictureSettingsPatch } from "../types.js";
import { sameCrop } from "./cropGeometry.js";
import type { PixelEdit } from "./pixels.js";

export type EditValues = PixelEdit & { focalX: number | null; focalY: number | null };
export type EditDraftState = {
  saved: EditValues;
  draft: EditValues;
  past: EditValues[];
  future: EditValues[];
  lastKey: string | null;
};
export type EditDraftAction =
  | { type: "set"; values: Partial<EditValues>; coalesceKey?: string }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "endGesture" }
  | { type: "reset" }
  | { type: "discard" }
  | { type: "saved"; values: EditValues };

export const UNDO_DEPTH = 50;
export const FIT_STEP_KEY = "fit";

export const DEFAULT_EDIT: EditValues = {
  rotation: 0,
  flip: false,
  straighten: 0,
  crop: null,
  brightness: 0,
  contrast: 0,
  whitenBackground: false,
  whitenTolerance: 24,
  focalX: null,
  focalY: null,
};

const tenths = (x: number): number => Math.round(x * 10) || 0;

export function fromMedia(media: PictureRecord): EditValues {
  const rotation = media.rotation === 90 || media.rotation === 180 || media.rotation === 270 ? media.rotation : 0;
  return {
    rotation,
    flip: media.flip,
    straighten: tenths(media.straighten) / 10,
    crop: media.crop === null ? null : { ...media.crop },
    brightness: media.brightness,
    contrast: media.contrast,
    whitenBackground: media.whiten_background,
    whitenTolerance: media.whiten_tolerance,
    focalX: media.focal_x,
    focalY: media.focal_y,
  };
}

export function sameValues(a: EditValues, b: EditValues): boolean {
  return (
    a.rotation === b.rotation &&
    a.flip === b.flip &&
    tenths(a.straighten) === tenths(b.straighten) &&
    sameCrop(a.crop, b.crop) &&
    a.brightness === b.brightness &&
    a.contrast === b.contrast &&
    a.whitenBackground === b.whitenBackground &&
    a.whitenTolerance === b.whitenTolerance &&
    a.focalX === b.focalX &&
    a.focalY === b.focalY
  );
}

export function initEditDraft(values: EditValues): EditDraftState {
  return { saved: values, draft: values, past: [], future: [], lastKey: null };
}

function setDraft(state: EditDraftState, values: Partial<EditValues>, coalesceKey?: string): EditDraftState {
  const given = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as Partial<EditValues>;
  const next = { ...state.draft, ...given };
  if (sameValues(next, state.draft)) return state;
  if (coalesceKey !== undefined && coalesceKey === state.lastKey) {
    const stepStart = state.past[state.past.length - 1];
    if (stepStart !== undefined && sameValues(next, stepStart)) {
      return { ...state, draft: next, past: state.past.slice(0, -1), future: [], lastKey: null };
    }
    return { ...state, draft: next, future: [] };
  }
  return {
    ...state,
    draft: next,
    past: [...state.past, state.draft].slice(-UNDO_DEPTH),
    future: [],
    lastKey: coalesceKey ?? null,
  };
}

export function editDraftReducer(state: EditDraftState, action: EditDraftAction): EditDraftState {
  switch (action.type) {
    case "set":
      return setDraft(state, action.values, action.coalesceKey);
    case "undo": {
      if (state.past.length === 0) return state;
      return {
        ...state,
        draft: state.past[state.past.length - 1],
        past: state.past.slice(0, -1),
        future: [state.draft, ...state.future],
        lastKey: null,
      };
    }
    case "redo": {
      if (state.future.length === 0) return state;
      const [draft, ...future] = state.future;
      return {
        ...state,
        draft,
        past: [...state.past, state.draft].slice(-UNDO_DEPTH),
        future,
        lastKey: null,
      };
    }
    case "endGesture":
      return state.lastKey === null ? state : { ...state, lastKey: null };
    case "reset":
      return setDraft(state, DEFAULT_EDIT);
    case "discard":
      return { ...state, draft: state.saved, past: [], future: [], lastKey: null };
    case "saved":
      return { saved: action.values, draft: action.values, past: [], future: [], lastKey: null };
  }
}

export function isDirty(state: EditDraftState): boolean {
  return !sameValues(state.draft, state.saved);
}

export function toPatch(saved: EditValues, draft: EditValues): PictureSettingsPatch | null {
  if (sameValues(saved, draft)) return null;
  const rotationMoved = saved.rotation !== draft.rotation;
  const flipMoved = saved.flip !== draft.flip;
  const straightenMoved = tenths(saved.straighten) !== tenths(draft.straighten);
  const geometry = rotationMoved || flipMoved || straightenMoved;
  const cropMoved = !sameCrop(saved.crop, draft.crop);
  const focalMoved = saved.focalX !== draft.focalX || saved.focalY !== draft.focalY;
  const body: PictureSettingsPatch = {};
  if (rotationMoved) body.rotation = draft.rotation;
  if (flipMoved) body.flip = draft.flip;
  if (straightenMoved) body.straighten = tenths(draft.straighten) / 10;
  if (cropMoved || geometry) body.crop = draft.crop === null ? null : { ...draft.crop };
  if (focalMoved || geometry || cropMoved) {
    body.focal_x = draft.focalX;
    body.focal_y = draft.focalY;
  }
  if (saved.brightness !== draft.brightness) body.brightness = draft.brightness;
  if (saved.contrast !== draft.contrast) body.contrast = draft.contrast;
  if (saved.whitenBackground !== draft.whitenBackground) body.whiten_background = draft.whitenBackground;
  if (saved.whitenTolerance !== draft.whitenTolerance) body.whiten_tolerance = draft.whitenTolerance;
  return body;
}
