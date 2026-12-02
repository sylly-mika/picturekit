import type { Crop, Size } from "./cropGeometry.js";
import { sourcePoint, straightenFrame, turnedSize } from "./geometry.js";

export type Raster = { width: number; height: number; data: Uint8ClampedArray };

export type PixelEdit = {
  rotation: 0 | 90 | 180 | 270;
  flip: boolean;
  straighten: number;
  crop: Crop | null;
  brightness: number;
  contrast: number;
  whitenBackground: boolean;
  whitenTolerance: number;
};

type Rgb = [number, number, number];

export function renderEdit(src: Raster, edit: PixelEdit): Raster {
  const turned = turnPicture(src, edit.rotation, edit.flip);
  const frame = straightenFrame(turnedSize({ width: src.width, height: src.height }, edit.rotation), edit.straighten);
  const rect = usedRect(edit.crop, frame);
  const out =
    edit.straighten === 0
      ? cutPicture(turned, rect)
      : straightenPicture(turned, edit.straighten, frame, rect);
  if (edit.brightness !== 0 || edit.contrast !== 0) {
    const lut = toneLut(edit.brightness, edit.contrast);
    for (let i = 0; i < out.data.length; i += 4) {
      out.data[i] = lut[out.data[i]];
      out.data[i + 1] = lut[out.data[i + 1]];
      out.data[i + 2] = lut[out.data[i + 2]];
    }
  }
  if (edit.whitenBackground) whiten(out, edit.whitenTolerance);
  const at = edit.crop === null ? null : fitPlacement(edit.crop, frame, rect);
  return at === null || edit.crop === null ? out : fillCanvas(out, edit.crop, at);
}

export function hasAlpha(r: Raster): boolean {
  for (let i = 3; i < r.data.length; i += 4) {
    if (r.data[i] < 255) return true;
  }
  return false;
}

function fitPlacement(crop: Crop, frame: Size, rect: Crop): { left: number; top: number } | null {
  const overlaps = crop.left < frame.width && crop.left + crop.width > 0 && crop.top < frame.height && crop.top + crop.height > 0;
  if (!overlaps) return null;
  if (rect.left === crop.left && rect.top === crop.top && rect.width === crop.width && rect.height === crop.height) return null;
  if (rect.width !== crop.width && rect.width !== frame.width) return null;
  if (rect.height !== crop.height && rect.height !== frame.height) return null;
  return { left: rect.left - crop.left, top: rect.top - crop.top };
}

function fillCanvas(out: Raster, crop: Crop, at: { left: number; top: number }): Raster {
  const data = new Uint8ClampedArray(4 * crop.width * crop.height);
  if (hasAlpha(out)) {
    data.fill(0);
  } else {
    data.fill(255);
  }
  for (let y = 0; y < out.height; y++) {
    const from = 4 * y * out.width;
    data.set(out.data.subarray(from, from + 4 * out.width), 4 * ((at.top + y) * crop.width + at.left));
  }
  return { width: crop.width, height: crop.height, data };
}

export function toneLut(brightness: number, contrast: number): Uint8Array {
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    const v1 = v * (1 + brightness / 200);
    const v2 = (v1 - 127.5) * (1 + contrast / 200) + 127.5;
    lut[v] = Math.max(0, Math.min(255, Math.floor(v2 + 0.5)));
  }
  return lut;
}

export function isPlainBackground(r: Raster, tolerance: number): boolean {
  if (r.width === 0 || r.height === 0) return false;
  const ring = ringPixels(r);
  const ref = referenceColour(r, ring);
  const near = ring.filter((p) => distance(r, p, ref) <= tolerance).length;
  return near * 100 >= 60 * ring.length;
}

export function whiten(r: Raster, tolerance: number): boolean {
  if (!isPlainBackground(r, tolerance)) return false;
  const pixels = r.width * r.height;
  for (let p = 0; p < pixels; p++) {
    const i = 4 * p;
    const [R, G, B] = flatten(r, p);
    r.data[i] = R;
    r.data[i + 1] = G;
    r.data[i + 2] = B;
    r.data[i + 3] = 255;
  }
  const ring = ringPixels(r);
  const ref = referenceColour(r, ring);
  const background = new Uint8Array(pixels);
  const stack: number[] = [];
  const reach = (q: number): void => {
    if (!background[q] && distance(r, q, ref) <= tolerance) {
      background[q] = 1;
      stack.push(q);
    }
  };
  for (const p of ring) reach(p);
  while (stack.length > 0) {
    const p = stack.pop() as number;
    const x = p % r.width;
    const y = (p - x) / r.width;
    if (x > 0) reach(p - 1);
    if (x < r.width - 1) reach(p + 1);
    if (y > 0) reach(p - r.width);
    if (y < r.height - 1) reach(p + r.width);
  }
  for (let p = 0; p < pixels; p++) {
    if (!background[p]) continue;
    const i = 4 * p;
    r.data[i] = 255;
    r.data[i + 1] = 255;
    r.data[i + 2] = 255;
  }
  for (let p = 0; p < pixels; p++) {
    const d = distance(r, p, ref);
    if (d <= tolerance || d > 2 * tolerance || !touchesBackground(background, r.width, r.height, p)) continue;
    const i = 4 * p;
    const [R, G, B] = flatten(r, p);
    r.data[i] = feather(R, d, tolerance);
    r.data[i + 1] = feather(G, d, tolerance);
    r.data[i + 2] = feather(B, d, tolerance);
    r.data[i + 3] = 255;
  }
  return true;
}

function turnPicture(src: Raster, rotation: PixelEdit["rotation"], flip: boolean): Raster {
  const { width, height } = turnedSize({ width: src.width, height: src.height }, rotation);
  const data = new Uint8ClampedArray(4 * width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = 4 * pullBack(x, y, src.width, src.height, rotation, flip);
      data.set(src.data.subarray(from, from + 4), 4 * (y * width + x));
    }
  }
  return { width, height, data };
}

function pullBack(
  x: number,
  y: number,
  w: number,
  h: number,
  rotation: PixelEdit["rotation"],
  flip: boolean,
): number {
  let qx = x;
  let qy = y;
  if (rotation === 90) {
    qx = y;
    qy = h - 1 - x;
  } else if (rotation === 180) {
    qx = w - 1 - x;
    qy = h - 1 - y;
  } else if (rotation === 270) {
    qx = w - 1 - y;
    qy = x;
  }
  if (flip) qx = w - 1 - qx;
  return qy * w + qx;
}

function usedRect(crop: Crop | null, frame: Size): Crop {
  const whole = { left: 0, top: 0, width: frame.width, height: frame.height };
  if (crop === null) return whole;
  const left = Math.max(0, crop.left);
  const top = Math.max(0, crop.top);
  const right = Math.min(frame.width, crop.left + crop.width);
  const bottom = Math.min(frame.height, crop.top + crop.height);
  if (right <= left || bottom <= top) return whole;
  return { left, top, width: right - left, height: bottom - top };
}

function cutPicture(turned: Raster, rect: Crop): Raster {
  const data = new Uint8ClampedArray(4 * rect.width * rect.height);
  for (let y = 0; y < rect.height; y++) {
    const from = 4 * ((rect.top + y) * turned.width + rect.left);
    data.set(turned.data.subarray(from, from + 4 * rect.width), 4 * y * rect.width);
  }
  return { width: rect.width, height: rect.height, data };
}

function straightenPicture(turned: Raster, degrees: number, frame: Size, rect: Crop): Raster {
  const data = new Uint8ClampedArray(4 * rect.width * rect.height);
  for (let y = 0; y < rect.height; y++) {
    for (let x = 0; x < rect.width; x++) {
      const { x: sx, y: sy } = sourcePoint(rect.left + x, rect.top + y, frame, turned, degrees);
      const fx = sx - 0.5;
      const fy = sy - 0.5;
      const x0f = Math.floor(fx);
      const y0f = Math.floor(fy);
      const ax = fx - x0f;
      const ay = fy - y0f;
      const x1 = clampIndex(x0f + 1, turned.width);
      const y1 = clampIndex(y0f + 1, turned.height);
      const x0 = clampIndex(x0f, turned.width);
      const y0 = clampIndex(y0f, turned.height);
      const p00 = 4 * (y0 * turned.width + x0);
      const p10 = 4 * (y0 * turned.width + x1);
      const p01 = 4 * (y1 * turned.width + x0);
      const p11 = 4 * (y1 * turned.width + x1);
      for (let c = 0; c < 4; c++) {
        const v =
          (turned.data[p00 + c] * (1 - ax) + turned.data[p10 + c] * ax) * (1 - ay) +
          (turned.data[p01 + c] * (1 - ax) + turned.data[p11 + c] * ax) * ay;
        // WHY: Uint8ClampedArray rounds halves to even, not up, so floor(v + 0.5) is taken as an integer first.
        data[4 * (y * rect.width + x) + c] = Math.min(255, Math.max(0, Math.floor(v + 0.5)));
      }
    }
  }
  return { width: rect.width, height: rect.height, data };
}

function clampIndex(v: number, size: number): number {
  return Math.min(size - 1, Math.max(0, v));
}

function composite(value: number, alpha: number): number {
  return Math.floor((value * alpha + 255 * (255 - alpha) + 127) / 255);
}

function flatten(r: Raster, p: number): Rgb {
  const i = 4 * p;
  const a = r.data[i + 3];
  return [composite(r.data[i], a), composite(r.data[i + 1], a), composite(r.data[i + 2], a)];
}

function ringPixels(r: Raster): number[] {
  const ring: number[] = [];
  for (let y = 0; y < r.height; y++) {
    for (let x = 0; x < r.width; x++) {
      if (x === 0 || y === 0 || x === r.width - 1 || y === r.height - 1) ring.push(y * r.width + x);
    }
  }
  return ring;
}

function referenceColour(r: Raster, ring: number[]): Rgb {
  const ref: Rgb = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const values = ring.map((p) => flatten(r, p)[c]).sort((a, b) => a - b);
    ref[c] = values[Math.floor((values.length - 1) / 2)];
  }
  return ref;
}

function distance(r: Raster, p: number, ref: Rgb): number {
  const v = flatten(r, p);
  return Math.max(Math.abs(v[0] - ref[0]), Math.abs(v[1] - ref[1]), Math.abs(v[2] - ref[2]));
}

function touchesBackground(background: Uint8Array, w: number, h: number, p: number): boolean {
  const x = p % w;
  const y = (p - x) / w;
  return (
    (x > 0 && background[p - 1] === 1) ||
    (x < w - 1 && background[p + 1] === 1) ||
    (y > 0 && background[p - w] === 1) ||
    (y < h - 1 && background[p + w] === 1)
  );
}

function feather(v: number, d: number, tolerance: number): number {
  return Math.floor((v * (d - tolerance) + 255 * (2 * tolerance - d) + Math.floor(tolerance / 2)) / tolerance);
}
