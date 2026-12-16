export type GalleryState = "pending" | "ready" | "failed" | "none";
export interface GalleryItem {
  id: string;
  name: string;
  media_type: string;
  renditions_state: GalleryState;
}
export type GalleryResult = { ok: true } | { ok: false; message: string };
export type GalleryUploadResult = { ok: true; id: string } | { ok: false; message: string };

export interface GalleryGrab {
  id: string;
  from: readonly string[];
  order: readonly string[];
}
export interface GallerySettled {
  kind: "dropped" | "cancelled";
  id: string;
  order: readonly string[];
  changed: boolean;
}
export interface GalleryCoreState {
  grab: GalleryGrab | null;
  settled: GallerySettled | null;
}
export type GalleryAction =
  | { type: "grab"; ids: readonly string[]; id: string }
  | { type: "move"; to: number }
  | { type: "drop" }
  | { type: "cancel" }
  | { type: "sync"; ids: readonly string[] };

export function moveId(ids: readonly string[], id: string, to: number): string[] {
  const out = [...ids];
  const from = out.indexOf(id);
  if (from < 0 || Number.isNaN(to)) return out;
  const [moved] = out.splice(from, 1);
  const index = Math.min(Math.max(Math.trunc(to), 0), ids.length - 1);
  out.splice(index, 0, moved);
  return out;
}

export function initGallery(): GalleryCoreState {
  return { grab: null, settled: null };
}

export function galleryReducer(state: GalleryCoreState, action: GalleryAction): GalleryCoreState {
  switch (action.type) {
    case "grab": {
      if (state.grab !== null || !action.ids.includes(action.id)) return state;
      return {
        ...state,
        grab: { id: action.id, from: [...action.ids], order: [...action.ids] },
        settled: null,
      };
    }
    case "move": {
      if (state.grab === null) return state;
      const order = moveId(state.grab.order, state.grab.id, action.to);
      if (sameOrder(order, state.grab.order)) return state;
      return { ...state, grab: { ...state.grab, order } };
    }
    case "drop": {
      if (state.grab === null) return state;
      const { id, from, order } = state.grab;
      return {
        ...state,
        grab: null,
        settled: { kind: "dropped", id, order, changed: !sameOrder(order, from) },
      };
    }
    case "cancel": {
      if (state.grab === null) return state;
      return {
        ...state,
        grab: null,
        settled: { kind: "cancelled", id: state.grab.id, order: state.grab.from, changed: false },
      };
    }
    case "sync": {
      if (state.grab === null) return state;
      const { id } = state.grab;
      if (!action.ids.includes(id)) return { ...state, grab: null };
      return {
        ...state,
        grab: { id, from: [...action.ids], order: moveId(action.ids, id, state.grab.order.indexOf(id)) },
      };
    }
  }
}

export function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}
