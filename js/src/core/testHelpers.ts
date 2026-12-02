import type { PictureKind, PictureRecord } from "../types.js";

export const COVER_MEDIA_ID = "f1111111-1111-4111-8111-111111111111";
export const MEDIA_SIGNED_URL = "https://objects.test/media/f1111111.jpg?sig=4d5e6f7a";

export function mediaObject(overrides: Partial<PictureRecord> = {}): PictureRecord {
  return {
    id: COVER_MEDIA_ID,
    media_type: "image/jpeg",
    width: 1200,
    height: 800,
    content_sha256: "a".repeat(64),
    kind: "content_image",
    rotation: 0,
    crop: null,
    orientation: 1,
    flip: false,
    straighten: 0,
    focal_x: null,
    focal_y: null,
    brightness: 0,
    contrast: 0,
    whiten_background: false,
    whiten_tolerance: 24,
    edit_source_ready: true,
    revision: 1,
    renditions_state: "ready",
    ...overrides,
  };
}

export function mediaObjectDetail(overrides: Partial<PictureRecord> = {}): PictureRecord {
  return { ...mediaObject(), ...overrides };
}

export function problem(status: number): Error & { status: number } {
  return Object.assign(new Error(`request answered ${status}`), { status });
}

export interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const IMG = ["image/jpeg", "image/png", "image/webp"];

export const PICTURE_KINDS: PictureKind[] = [
  {
    kind: "product_photo",
    label: "Product photo",
    guidance: "One product on a plain background, square.",
    min_width: 1200,
    min_height: 1200,
    aspect: { width: 1, height: 1 },
    background: "any",
    media_types: IMG,
    max_bytes: 16777216,
  },
  {
    kind: "category_image",
    label: "Category image",
    guidance: "A wide picture for a category.",
    min_width: 1200,
    min_height: 900,
    aspect: { width: 4, height: 3 },
    background: "any",
    media_types: IMG,
    max_bytes: 16777216,
  },
  {
    kind: "banner",
    label: "Banner",
    guidance: "A wide picture for the home page band.",
    min_width: 1920,
    min_height: 1080,
    aspect: { width: 16, height: 9 },
    background: "any",
    media_types: IMG,
    max_bytes: 16777216,
  },
  {
    kind: "content_image",
    label: "Content image",
    guidance: "A picture for a content page, any shape.",
    min_width: 800,
    min_height: 16,
    aspect: null,
    background: "any",
    media_types: IMG,
    max_bytes: 16777216,
  },
  {
    kind: "document",
    label: "Document",
    guidance: "A PDF file.",
    min_width: 0,
    min_height: 0,
    aspect: null,
    background: "any",
    media_types: ["application/pdf"],
    max_bytes: 10485760,
  },
];
