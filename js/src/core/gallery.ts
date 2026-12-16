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
export type GalleryUploadStatus = "queued" | "uploading" | "failed";
export type GalleryRefusal = "tooLarge" | "full" | "upload";
export interface GalleryUpload {
  key: number;
  file: File;
  status: GalleryUploadStatus;
  reason: GalleryRefusal | null;
  message: string;
  before: readonly string[];
}
export interface GalleryNotice {
  key: number;
  name: string;
}
export interface GalleryCoreState {
  grab: GalleryGrab | null;
  settled: GallerySettled | null;
  uploads: readonly GalleryUpload[];
  notices: readonly GalleryNotice[];
  done: number;
  total: number;
  added: readonly string[];
  nextKey: number;
}
export type GalleryAction =
  | { type: "grab"; ids: readonly string[]; id: string }
  | { type: "move"; to: number }
  | { type: "drop" }
  | { type: "cancel" }
  | { type: "sync"; ids: readonly string[] }
  | { type: "add"; files: readonly File[]; ids: readonly string[]; maxBytes?: number; maxItems?: number }
  | { type: "uploaded"; key: number; result: GalleryUploadResult; ids: readonly string[] }
  | { type: "retry"; key: number; ids: readonly string[]; maxItems?: number }
  | { type: "dismiss"; key: number };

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
  return { grab: null, settled: null, uploads: [], notices: [], done: 0, total: 0, added: [], nextKey: 1 };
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
    case "add":
      return addFiles(state, action);
    case "uploaded":
      return uploaded(state, action);
    case "retry":
      return retry(state, action);
    case "dismiss":
      return dismiss(state, action.key);
  }
}

export function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

function openCount(uploads: readonly GalleryUpload[]): number {
  return uploads.filter((u) => u.status === "queued" || u.status === "uploading").length;
}

function roomFor(uploads: readonly GalleryUpload[], ids: readonly string[], maxItems?: number): number {
  return maxItems === undefined ? Infinity : maxItems - ids.length - openCount(uploads);
}

function newBatchIfIdle(state: GalleryCoreState): GalleryCoreState {
  return openCount(state.uploads) === 0 ? { ...state, done: 0, total: 0, added: [] } : state;
}

function patchUpload(
  uploads: readonly GalleryUpload[],
  key: number,
  change: (upload: GalleryUpload) => GalleryUpload,
): GalleryUpload[] {
  return uploads.map((u) => (u.key === key ? change(u) : u));
}

function startNext(state: GalleryCoreState, ids: readonly string[]): GalleryCoreState {
  if (state.uploads.some((u) => u.status === "uploading")) return state;
  const index = state.uploads.findIndex((u) => u.status === "queued");
  if (index < 0) return state;
  const uploads = state.uploads.map((u, i): GalleryUpload => (i === index ? { ...u, status: "uploading", before: [...ids] } : u));
  return { ...state, uploads };
}

function addFiles(state: GalleryCoreState, action: Extract<GalleryAction, { type: "add" }>): GalleryCoreState {
  if (action.files.length === 0) return state;
  const base = newBatchIfIdle(state);
  let room = roomFor(base.uploads, action.ids, action.maxItems);
  let total = base.total;
  let nextKey = base.nextKey;
  const uploads = [...base.uploads];
  for (const file of action.files) {
    const key = nextKey;
    nextKey += 1;
    if (action.maxBytes !== undefined && file.size > action.maxBytes) {
      uploads.push({ key, file, status: "failed", reason: "tooLarge", message: "", before: [] });
    } else if (room <= 0) {
      uploads.push({ key, file, status: "failed", reason: "full", message: "", before: [] });
    } else {
      uploads.push({ key, file, status: "queued", reason: null, message: "", before: [] });
      room -= 1;
      total += 1;
    }
  }
  return startNext({ ...base, uploads, total, nextKey }, action.ids);
}

function uploaded(state: GalleryCoreState, action: Extract<GalleryAction, { type: "uploaded" }>): GalleryCoreState {
  const entry = state.uploads.find((u) => u.key === action.key && u.status === "uploading");
  if (entry === undefined) return state;
  const done = state.done + 1;
  const result = action.result;
  if (!result.ok) {
    const failed = patchUpload(state.uploads, action.key, (u) => ({
      ...u,
      status: "failed",
      reason: "upload",
      message: result.message,
    }));
    return startNext({ ...state, uploads: failed, done }, action.ids);
  }
  const duplicate = entry.before.includes(result.id) || state.added.includes(result.id);
  return startNext(
    {
      ...state,
      uploads: state.uploads.filter((u) => u.key !== action.key),
      notices: duplicate ? [...state.notices, { key: entry.key, name: entry.file.name }] : state.notices,
      added: state.added.includes(result.id) ? state.added : [...state.added, result.id],
      done,
    },
    action.ids,
  );
}

function retry(state: GalleryCoreState, action: Extract<GalleryAction, { type: "retry" }>): GalleryCoreState {
  const entry = state.uploads.find((u) => u.key === action.key);
  if (entry === undefined || entry.status !== "failed") return state;
  if (entry.reason !== "upload" && entry.reason !== "full") return state;
  if (roomFor(state.uploads, action.ids, action.maxItems) <= 0) {
    if (entry.reason === "full") return state;
    return {
      ...state,
      uploads: patchUpload(state.uploads, action.key, (u) => ({ ...u, reason: "full", message: "" })),
    };
  }
  const base = newBatchIfIdle(state);
  const queued = {
    ...base,
    uploads: patchUpload(base.uploads, action.key, (u) => ({ ...u, status: "queued", reason: null, message: "" })),
    total: base.total + 1,
  };
  return startNext(queued, action.ids);
}

function dismiss(state: GalleryCoreState, key: number): GalleryCoreState {
  if (state.uploads.some((u) => u.key === key && u.status === "failed")) {
    return { ...state, uploads: state.uploads.filter((u) => u.key !== key) };
  }
  if (state.notices.some((n) => n.key === key)) {
    return { ...state, notices: state.notices.filter((n) => n.key !== key) };
  }
  return state;
}
