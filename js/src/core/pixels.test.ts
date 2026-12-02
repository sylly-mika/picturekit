import { describe, expect, it } from "vitest";
import type { Crop } from "./cropGeometry.js";
import { isPlainBackground, renderEdit, toneLut, whiten, type PixelEdit, type Raster } from "./pixels.js";

type Rgba = [number, number, number, number];

const NO_EDIT: PixelEdit = {
  rotation: 0,
  flip: false,
  straighten: 0,
  crop: null,
  brightness: 0,
  contrast: 0,
  whitenBackground: false,
  whitenTolerance: 24,
};

function raster(width: number, height: number, at: (x: number, y: number) => Rgba): Raster {
  const data = new Uint8ClampedArray(4 * width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(at(x, y), 4 * (y * width + x));
  }
  return { width, height, data };
}

function pixel(r: Raster, x: number, y: number): Rgba {
  const i = 4 * (y * r.width + x);
  return [r.data[i], r.data[i + 1], r.data[i + 2], r.data[i + 3]];
}

function paint(r: Raster, x: number, y: number, value: Rgba): void {
  r.data.set(value, 4 * (y * r.width + x));
}

function cut(r: Raster, left: number, top: number, width: number, height: number): Raster {
  return raster(width, height, (x, y) => pixel(r, left + x, top + y));
}

function label(letter: string): Rgba {
  const k = letter.charCodeAt(0) - 97;
  return [10 * k + 10, 10 * k + 11, 10 * k + 12, 250 - k];
}

function labelled(rows: string[]): Raster {
  return raster(rows[0].length, rows.length, (x, y) => label(rows[y][x]));
}

function labels(): Raster {
  return labelled(["abc", "def"]);
}

function gradient(): Raster {
  return raster(20, 16, (x, y) => [10 * x, 12 * y, 100, 255 - 10 * x]);
}

function plainWithObject(): Raster {
  return raster(8, 6, (x, y) =>
    x >= 3 && x <= 5 && y >= 1 && y <= 3 ? [40, 60, 120, 255] : [240, 240, 240, 255],
  );
}

function objectOnPlain(): Raster {
  const r = plainWithObject();
  paint(r, 4, 2, [240, 240, 240, 255]);
  paint(r, 5, 3, [40, 60, 120, 100]);
  paint(r, 2, 2, [210, 210, 210, 255]);
  paint(r, 2, 3, [215, 230, 240, 255]);
  return r;
}

function bordered(corner: Rgba | null = null): Raster {
  return raster(6, 6, (x, y) => {
    if (x === 5 && y === 5 && corner) return corner;
    return y === 0 || y === 5 ? [240, 240, 240, 255] : [0, 0, 0, 255];
  });
}

describe("renderEdit", () => {
  it("renders into a new picture and leaves the source untouched", () => {
    const src = plainWithObject();
    const before = src.data.slice();
    const out = renderEdit(src, { ...NO_EDIT, brightness: 30, whitenBackground: true });
    expect(src.data).toEqual(before);
    expect(out.data).not.toBe(src.data);
  });

  const TURNS: { rotation: PixelEdit["rotation"]; flip: boolean; rows: string[] }[] = [
    { rotation: 0, flip: false, rows: ["abc", "def"] },
    { rotation: 0, flip: true, rows: ["cba", "fed"] },
    { rotation: 90, flip: false, rows: ["da", "eb", "fc"] },
    { rotation: 180, flip: false, rows: ["fed", "cba"] },
    { rotation: 270, flip: false, rows: ["cf", "be", "ad"] },
    { rotation: 90, flip: true, rows: ["fc", "eb", "da"] },
    { rotation: 270, flip: true, rows: ["ad", "be", "cf"] },
  ];

  it.each(TURNS)("flips before turning and turns clockwise: $rotation degrees, flip $flip", ({ rotation, flip, rows }) => {
    expect(renderEdit(labels(), { ...NO_EDIT, rotation, flip })).toEqual(labelled(rows));
  });

  const CROPS: { name: string; crop: Crop; rows: string[] }[] = [
    { name: "inside the turned picture", crop: { left: 1, top: 1, width: 1, height: 2 }, rows: ["b", "c"] },
    { name: "clipped at the edge", crop: { left: 1, top: 2, width: 5, height: 5 }, rows: ["c"] },
    { name: "outside the turned picture", crop: { left: 2, top: 0, width: 1, height: 1 }, rows: ["da", "eb", "fc"] },
    { name: "zero width", crop: { left: 0, top: 0, width: 0, height: 3 }, rows: ["da", "eb", "fc"] },
  ];

  it.each(CROPS)("cuts the crop from the turned picture, clipped to it: $name", ({ crop, rows }) => {
    expect(renderEdit(labels(), { ...NO_EDIT, rotation: 90, crop })).toEqual(labelled(rows));
  });

  const FRAMES: { name: string; rotation: PixelEdit["rotation"]; straighten: number; width: number; height: number }[] = [
    { name: "rotation 0, 7.5 degrees", rotation: 0, straighten: 7.5, width: 54, height: 41 },
    { name: "rotation 0, -30 degrees", rotation: 0, straighten: -30, width: 41, height: 31 },
    { name: "rotation 90, 3 degrees", rotation: 90, straighten: 3, width: 44, height: 59 },
    { name: "rotation 90, 0 degrees", rotation: 90, straighten: 0, width: 48, height: 64 },
  ];

  it.each(FRAMES)("straightens inside the largest frame of the turned picture: $name", ({ rotation, straighten, width, height }) => {
    const out = renderEdit(raster(64, 48, () => [0, 0, 0, 255]), { ...NO_EDIT, rotation, straighten });
    expect({ width: out.width, height: out.height }).toEqual({ width, height });
  });

  it("samples the straightened picture clockwise with bilinear weights", () => {
    const out = renderEdit(gradient(), { ...NO_EDIT, straighten: 10 });
    expect(out.width).toBe(16);
    expect(out.height).toBe(13);
    expect(pixel(out, 0, 0)).toEqual([11, 35, 100, 244]);
    expect(pixel(out, 15, 0)).toEqual([158, 3, 100, 97]);
    expect(pixel(out, 8, 6)).toEqual([100, 89, 100, 155]);
  });

  const SUBFRAMES: { name: string; crop: Crop; expected: (full: Raster) => Raster }[] = [
    { name: "inside the frame", crop: { left: 3, top: 2, width: 8, height: 6 }, expected: (full) => cut(full, 3, 2, 8, 6) },
    { name: "past the far corner", crop: { left: 10, top: 9, width: 20, height: 20 }, expected: (full) => cut(full, 10, 9, 6, 4) },
    { name: "outside the frame", crop: { left: 16, top: 0, width: 4, height: 4 }, expected: (full) => full },
  ];

  it.each(SUBFRAMES)("a crop of the straightened picture equals the same part of the whole frame: $name", ({ crop, expected }) => {
    const full = renderEdit(gradient(), { ...NO_EDIT, straighten: 10 });
    expect(renderEdit(gradient(), { ...NO_EDIT, straighten: 10, crop })).toEqual(expected(full));
  });

  const STRAIGHTENED_FITS: { name: string; crop: Crop; picture: [number, number]; fill: [number, number] }[] = [
    { name: "past the left edge", crop: { left: -5, top: 0, width: 40, height: 34 }, picture: [5, 0], fill: [34, 0] },
    { name: "starting above the frame", crop: { left: 0, top: -5, width: 34, height: 40 }, picture: [0, 5], fill: [0, 34] },
  ];

  it.each(STRAIGHTENED_FITS)("fills a fitted crop of a straightened picture $name", ({ crop, picture, fill }) => {
    const out = renderEdit(raster(34, 34, () => [255, 0, 0, 255]), { ...NO_EDIT, straighten: 10, crop });
    expect({ width: out.width, height: out.height }).toEqual({ width: crop.width, height: crop.height });
    expect(pixel(out, 0, 0)).toEqual([255, 255, 255, 255]);
    expect(pixel(out, crop.width - 1, crop.height - 1)).toEqual([255, 255, 255, 255]);
    expect(pixel(out, ...picture)).toEqual([255, 0, 0, 255]);
    expect(pixel(out, ...fill)).toEqual([255, 255, 255, 255]);
  });

  const TONES: { b: number; c: number; v: number; out: number }[] = [
    { b: 0, c: 0, v: 77, out: 77 },
    { b: 40, c: 25, v: 0, out: 0 },
    { b: 40, c: 25, v: 77, out: 88 },
    { b: 40, c: 25, v: 100, out: 119 },
    { b: 40, c: 25, v: 200, out: 254 },
    { b: 40, c: 25, v: 255, out: 255 },
    { b: -60, c: -40, v: 0, out: 26 },
    { b: -60, c: -40, v: 100, out: 82 },
    { b: -60, c: -40, v: 200, out: 138 },
    { b: 0, c: 50, v: 77, out: 64 },
    { b: 50, c: 0, v: 100, out: 125 },
  ];

  it.each(TONES)("builds the tone table: brightness $b, contrast $c, $v → $out", ({ b, c, v, out }) => {
    const lut = toneLut(b, c);
    expect(lut).toHaveLength(256);
    expect(lut[v]).toBe(out);
  });

  it("tones colour and keeps alpha", () => {
    const out = renderEdit(raster(1, 1, () => [100, 77, 255, 77]), { ...NO_EDIT, brightness: 40, contrast: 25 });
    expect(pixel(out, 0, 0)).toEqual([119, 88, 255, 77]);
  });

  const PLAIN_CASES: { name: string; r: () => Raster; tolerance: number; plain: boolean }[] = [
    { name: "as built, tolerance 24", r: () => bordered(), tolerance: 24, plain: true },
    { name: "corner (5, 5) black, tolerance 24", r: () => bordered([0, 0, 0, 255]), tolerance: 24, plain: false },
    { name: "corner (5, 5) at distance 24, tolerance 24", r: () => bordered([216, 216, 216, 255]), tolerance: 24, plain: true },
    { name: "corner (5, 5) at distance 24, tolerance 23", r: () => bordered([216, 216, 216, 255]), tolerance: 23, plain: false },
    { name: "every pixel transparent", r: () => raster(6, 6, () => [0, 0, 0, 0]), tolerance: 24, plain: true },
    { name: "empty raster", r: () => raster(0, 0, () => [0, 0, 0, 0]), tolerance: 24, plain: false },
  ];

  it.each(PLAIN_CASES)("calls a background plain when 60% of the edge is within tolerance: $name", ({ r, tolerance, plain }) => {
    expect(isPlainBackground(r(), tolerance)).toBe(plain);
  });

  it("whitens the background reached from the edge and keeps enclosed pixels", () => {
    const r = objectOnPlain();
    expect(whiten(r, 24)).toBe(true);
    expect(pixel(r, 0, 0)).toEqual([255, 255, 255, 255]);
    expect(pixel(r, 3, 1)).toEqual([40, 60, 120, 255]);
    expect(pixel(r, 4, 2)).toEqual([240, 240, 240, 255]);
  });

  it("feathers pixels next to the background within twice the tolerance", () => {
    const r = objectOnPlain();
    whiten(r, 24);
    expect(pixel(r, 2, 2)).toEqual([244, 244, 244, 255]);
    expect(pixel(r, 2, 3)).toEqual([253, 254, 254, 255]);
  });

  it("keeps an enclosed pixel within twice the tolerance that does not touch the background", () => {
    const r = plainWithObject();
    paint(r, 4, 2, [210, 210, 210, 255]);
    expect(whiten(r, 24)).toBe(true);
    expect(pixel(r, 4, 2)).toEqual([210, 210, 210, 255]);
  });

  it("composites semi-transparent pixels over white when whitening", () => {
    const r = objectOnPlain();
    whiten(r, 24);
    expect(pixel(r, 5, 3)).toEqual([171, 179, 202, 255]);
  });

  it("leaves a busy picture whole, alpha included", () => {
    const r = gradient();
    const before = r.data.slice();
    expect(whiten(r, 24)).toBe(false);
    expect(r.data).toEqual(before);
  });

  it("tones before whitening", () => {
    const out = renderEdit(plainWithObject(), { ...NO_EDIT, brightness: -20, whitenBackground: true });
    expect(pixel(out, 0, 0)).toEqual([255, 255, 255, 255]);
    expect(pixel(out, 3, 1)).toEqual([36, 54, 108, 255]);
  });

  it("whitens the cropped picture, not the source", () => {
    const out = renderEdit(plainWithObject(), {
      ...NO_EDIT,
      crop: { left: 3, top: 1, width: 3, height: 3 },
      whitenBackground: true,
    });
    expect(out).toEqual(raster(3, 3, () => [255, 255, 255, 255]));
  });

  it("fills the sides of a fitted crop white over an opaque picture", () => {
    const out = renderEdit(raster(2, 4, () => [255, 0, 0, 255]), { ...NO_EDIT, crop: { left: -1, top: 0, width: 4, height: 4 } });
    expect({ width: out.width, height: out.height }).toEqual({ width: 4, height: 4 });
    expect(pixel(out, 0, 0)).toEqual([255, 255, 255, 255]);
    expect(pixel(out, 3, 3)).toEqual([255, 255, 255, 255]);
    expect(pixel(out, 1, 0)).toEqual([255, 0, 0, 255]);
  });

  it("fills the sides of a fitted crop transparent when the picture has a translucent pixel", () => {
    const src = raster(2, 4, (x, y) => (x === 1 && y === 1 ? [255, 0, 0, 0] : [255, 0, 0, 255]));
    const out = renderEdit(src, { ...NO_EDIT, crop: { left: -1, top: 0, width: 4, height: 4 } });
    expect(pixel(out, 0, 0)).toEqual([0, 0, 0, 0]);
  });

  it("keeps the fill white when tone darkens the picture", () => {
    const out = renderEdit(raster(2, 4, () => [255, 0, 0, 255]), {
      ...NO_EDIT,
      brightness: -30,
      crop: { left: -1, top: 0, width: 4, height: 4 },
    });
    expect(pixel(out, 0, 0)).toEqual([255, 255, 255, 255]);
  });

  it("cuts a crop past one side that does not hold the whole other side, as before", () => {
    const out = renderEdit(raster(2, 4, () => [255, 0, 0, 255]), { ...NO_EDIT, crop: { left: -1, top: 0, width: 2, height: 2 } });
    expect({ width: out.width, height: out.height }).toEqual({ width: 1, height: 2 });
  });
});
