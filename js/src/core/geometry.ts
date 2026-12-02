import { rotatedSize, type Crop, type Rotation, type Size } from "./cropGeometry.js";

export type Point = { x: number; y: number };

export type Geometry = {
  rotation: Rotation;
  flip: boolean;
  straighten: number;
  crop: Crop | null;
  focalX: number | null;
  focalY: number | null;
};

export function uprightSize(width: number, height: number, orientation: number): Size {
  return orientation >= 5 && orientation <= 8 ? { width: height, height: width } : { width, height };
}

export function turnedSize(upright: Size, rotation: Rotation): Size {
  return rotatedSize(upright.width, upright.height, rotation);
}

export function straightenFrame(turned: Size, degrees: number): Size {
  if (degrees === 0) return { width: turned.width, height: turned.height };
  const w = turned.width;
  const h = turned.height;
  const rad = (degrees * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const k = Math.min(w / (w * c + h * s), h / (w * s + h * c));
  return { width: Math.floor(w * k + 1e-6), height: Math.floor(h * k + 1e-6) };
}

export function sourcePoint(i: number, j: number, frame: Size, turned: Size, degrees: number): Point {
  const rad = (degrees * Math.PI) / 180;
  const sin = Math.sin(rad);
  const cos = Math.cos(rad);
  const px = i + 0.5 - frame.width / 2;
  const py = j + 0.5 - frame.height / 2;
  return {
    x: px * cos + py * sin + turned.width / 2,
    y: -px * sin + py * cos + turned.height / 2,
  };
}

export function mirrorHorizontal<T extends Geometry>(edit: T, upright: Size): T {
  const frame = straightenFrame(turnedSize(upright, edit.rotation), edit.straighten);
  return {
    ...edit,
    flip: !edit.flip,
    rotation: ((360 - edit.rotation) % 360) as Rotation,
    straighten: edit.straighten === 0 ? 0 : -edit.straighten,
    crop: edit.crop === null ? null : { ...edit.crop, left: frame.width - edit.crop.left - edit.crop.width },
    focalX: edit.focalX === null ? null : 100 - edit.focalX,
  };
}

export function mirrorVertical<T extends Geometry>(edit: T, upright: Size): T {
  const frame = straightenFrame(turnedSize(upright, edit.rotation), edit.straighten);
  return {
    ...edit,
    flip: !edit.flip,
    rotation: ((540 - edit.rotation) % 360) as Rotation,
    straighten: edit.straighten === 0 ? 0 : -edit.straighten,
    crop: edit.crop === null ? null : { ...edit.crop, top: frame.height - edit.crop.top - edit.crop.height },
    focalY: edit.focalY === null ? null : 100 - edit.focalY,
  };
}

export function clampCropToFrame(crop: Crop | null, frame: Size): Crop | null {
  if (crop === null) return null;
  const w0 = Math.round(crop.width);
  const h0 = Math.round(crop.height);
  const f = Math.min(1, frame.width / w0, frame.height / h0);
  const width = Math.max(1, Math.floor(w0 * f + 1e-6));
  const height = Math.max(1, Math.floor(h0 * f + 1e-6));
  return {
    left: clamp(Math.round(crop.left + (crop.width - width) / 2), 0, frame.width - width),
    top: clamp(Math.round(crop.top + (crop.height - height) / 2), 0, frame.height - height),
    width,
    height,
  };
}

export function clampFocal(percent: number): number {
  if (!Number.isFinite(percent)) return 50;
  return Math.min(100, Math.max(0, Math.floor(percent + 0.5)));
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}
