import { describe, expect, it } from "vitest";
import type { Crop, Rotation, Size } from "./cropGeometry.js";
import {
  clampCropToFrame,
  clampFocal,
  mirrorHorizontal,
  mirrorVertical,
  sourcePoint,
  straightenFrame,
  turnedSize,
  uprightSize,
  type Geometry,
  type Point,
} from "./geometry.js";

type MirrorCase = {
  name: string;
  fn: (edit: Geometry, upright: Size) => Geometry;
  horizontal: boolean;
  rotation: Rotation;
  flip: boolean;
  straighten: number;
  cropped: boolean;
};

function uprightPoint(edit: Geometry, upright: Size, i: number, j: number): Point {
  const turned = turnedSize(upright, edit.rotation);
  const frame = straightenFrame(turned, edit.straighten);
  const crop = edit.crop ?? { left: 0, top: 0, width: frame.width, height: frame.height };
  const p = sourcePoint(crop.left + i, crop.top + j, frame, turned, edit.straighten);
  let u = p.x;
  let v = p.y;
  if (edit.rotation === 90) [u, v] = [p.y, upright.height - p.x];
  if (edit.rotation === 180) [u, v] = [upright.width - p.x, upright.height - p.y];
  if (edit.rotation === 270) [u, v] = [upright.width - p.y, p.x];
  return { x: edit.flip ? upright.width - u : u, y: v };
}

const STRAIGHTEN_CASES: {
  w: number;
  h: number;
  degrees: number;
  width: number;
  height: number;
}[] = [
  { w: 64, h: 48, degrees: 0, width: 64, height: 48 },
  { w: 64, h: 48, degrees: 7.5, width: 54, height: 41 },
  { w: 64, h: 48, degrees: -7.5, width: 54, height: 41 },
  { w: 64, h: 48, degrees: -30, width: 41, height: 31 },
  { w: 48, h: 64, degrees: 3, width: 44, height: 59 },
  { w: 100, h: 100, degrees: 45, width: 70, height: 70 },
  { w: 3000, h: 4000, degrees: -45, width: 1818, height: 2424 },
  { w: 4000, h: 3000, degrees: 0.1, width: 3990, height: 2993 },
];

const FRAME_CASES: {
  width: number;
  height: number;
  orientation: number;
  rotation: Rotation;
  degrees: number;
  expected: Size;
}[] = [
  { width: 64, height: 48, orientation: 1, rotation: 0, degrees: 0, expected: { width: 64, height: 48 } },
  { width: 64, height: 48, orientation: 6, rotation: 0, degrees: 0, expected: { width: 48, height: 64 } },
  { width: 64, height: 48, orientation: 5, rotation: 90, degrees: 0, expected: { width: 64, height: 48 } },
  { width: 64, height: 48, orientation: 8, rotation: 270, degrees: 7.5, expected: { width: 54, height: 41 } },
  { width: 64, height: 48, orientation: 4, rotation: 90, degrees: 7.5, expected: { width: 41, height: 54 } },
  { width: 64, height: 48, orientation: 7, rotation: 180, degrees: -30, expected: { width: 31, height: 41 } },
  { width: 64, height: 48, orientation: 0, rotation: 270, degrees: 3, expected: { width: 44, height: 59 } },
];

const SOURCE_CASES: {
  i: number;
  j: number;
  frame: Size;
  turned: Size;
  degrees: number;
  x: number;
  y: number;
}[] = [
  { i: 3, j: 4, frame: { width: 64, height: 48 }, turned: { width: 64, height: 48 }, degrees: 0, x: 3.5, y: 4.5 },
  {
    i: 0,
    j: 0,
    frame: { width: 54, height: 41 },
    turned: { width: 64, height: 48 },
    degrees: 7.5,
    x: 3.1161873291929965,
    y: 7.630046866355158,
  },
  {
    i: 53,
    j: 40,
    frame: { width: 54, height: 41 },
    turned: { width: 64, height: 48 },
    degrees: 7.5,
    x: 60.883812670807,
    y: 40.36995313364484,
  },
  {
    i: 0,
    j: 0,
    frame: { width: 41, height: 31 },
    turned: { width: 64, height: 48 },
    degrees: -30,
    x: 22.179491924311225,
    y: 1.00961894323342,
  },
  {
    i: 40,
    j: 30,
    frame: { width: 41, height: 31 },
    turned: { width: 64, height: 48 },
    degrees: -30,
    x: 41.82050807568878,
    y: 46.99038105676658,
  },
];

const MIRROR_CASES: MirrorCase[] = [
  { name: "mirrorHorizontal", fn: mirrorHorizontal, horizontal: true },
  { name: "mirrorVertical", fn: mirrorVertical, horizontal: false },
].flatMap((mirror) =>
  ([0, 90, 180, 270] as const).flatMap((rotation) =>
    [false, true].flatMap((flip) =>
      [0, 7.5, -30].flatMap((straighten) =>
        [true, false].map((cropped) => ({ ...mirror, rotation, flip, straighten, cropped })),
      ),
    ),
  ),
);

const CLAMP_CASES: {
  name: string;
  crop: Crop | null;
  frame: Size;
  expected: Crop | null;
}[] = [
  { name: "no crop", crop: null, frame: { width: 1200, height: 800 }, expected: null },
  {
    name: "inside",
    crop: { left: 100, top: 100, width: 400, height: 300 },
    frame: { width: 1200, height: 800 },
    expected: { left: 100, top: 100, width: 400, height: 300 },
  },
  {
    name: "past the edge",
    crop: { left: 900, top: 600, width: 400, height: 300 },
    frame: { width: 1100, height: 700 },
    expected: { left: 700, top: 400, width: 400, height: 300 },
  },
  {
    name: "larger than the frame",
    crop: { left: 0, top: 0, width: 1200, height: 800 },
    frame: { width: 1000, height: 600 },
    expected: { left: 100, top: 0, width: 900, height: 600 },
  },
  {
    name: "whole turned picture after straightening",
    crop: { left: 0, top: 0, width: 64, height: 48 },
    frame: { width: 54, height: 41 },
    expected: { left: 0, top: 1, width: 54, height: 40 },
  },
  {
    name: "fractions",
    crop: { left: 10.4, top: 20.6, width: 100.5, height: 50.2 },
    frame: { width: 1200, height: 800 },
    expected: { left: 10, top: 21, width: 101, height: 50 },
  },
];

const FOCAL_CASES: { percent: number; expected: number }[] = [
  { percent: 0, expected: 0 },
  { percent: 49.4, expected: 49 },
  { percent: 49.5, expected: 50 },
  { percent: 33.333, expected: 33 },
  { percent: 100, expected: 100 },
  { percent: 100.6, expected: 100 },
  { percent: -3, expected: 0 },
  { percent: -0.2, expected: 0 },
];

describe("straightenFrame", () => {
  it.each(STRAIGHTEN_CASES)(
    "straightenFrame matches the backend's frame for $w x $h at $degrees degrees",
    ({ w, h, degrees, width, height }) => {
      expect(straightenFrame({ width: w, height: h }, degrees)).toEqual({ width, height });
    },
  );
});

describe("crop frame", () => {
  it.each(FRAME_CASES)(
    "the crop frame of a $width x $height picture with orientation $orientation, turned $rotation and straightened $degrees",
    ({ width, height, orientation, rotation, degrees, expected }) => {
      expect(straightenFrame(turnedSize(uprightSize(width, height, orientation), rotation), degrees)).toEqual(expected);
    },
  );
});

describe("sourcePoint", () => {
  it.each(SOURCE_CASES)(
    "sourcePoint maps an output pixel to the point the backend samples",
    ({ i, j, frame, turned, degrees, x, y }) => {
      const point = sourcePoint(i, j, frame, turned, degrees);
      expect(point.x).toBeCloseTo(x, 9);
      expect(point.y).toBeCloseTo(y, 9);
    },
  );
});

describe("mirror buttons", () => {
  it.each(MIRROR_CASES)(
    "$name shows the edited picture mirrored at rotation $rotation, flip $flip, straighten $straighten, crop $cropped",
    ({ fn, horizontal, rotation, flip, straighten, cropped }) => {
      const upright = { width: 64, height: 48 };
      const frame = straightenFrame(turnedSize(upright, rotation), straighten);
      const crop: Crop | null = cropped
        ? {
            left: 3,
            top: 2,
            width: Math.min(20, frame.width - 3),
            height: Math.min(15, frame.height - 2),
          }
        : null;
      const edit: Geometry = { rotation, flip, straighten, crop, focalX: 30, focalY: 80 };
      const mirrored = fn(edit, upright);
      const cw = crop?.width ?? frame.width;
      const ch = crop?.height ?? frame.height;
      for (const [i, j] of [
        [0, 0],
        [5, 7],
        [cw - 1, ch - 1],
      ]) {
        const actual = uprightPoint(mirrored, upright, i, j);
        const expected = horizontal
          ? uprightPoint(edit, upright, cw - 1 - i, j)
          : uprightPoint(edit, upright, i, ch - 1 - j);
        expect(actual.x).toBeCloseTo(expected.x, 9);
        expect(actual.y).toBeCloseTo(expected.y, 9);
      }
    },
  );

  it("the mirror buttons change only flip, rotation, straighten, crop and the focus point, and undo themselves", () => {
    const edit: Geometry & { brightness: number } = {
      rotation: 90,
      flip: false,
      straighten: 7.5,
      crop: { left: 3, top: 2, width: 20, height: 15 },
      focalX: 30,
      focalY: 80,
      brightness: 10,
    };
    const upright = { width: 64, height: 48 };

    expect(mirrorHorizontal(edit, upright)).toEqual({
      rotation: 270,
      flip: true,
      straighten: -7.5,
      crop: { left: 18, top: 2, width: 20, height: 15 },
      focalX: 70,
      focalY: 80,
      brightness: 10,
    });
    expect(mirrorVertical(edit, upright)).toEqual({
      rotation: 90,
      flip: true,
      straighten: -7.5,
      crop: { left: 3, top: 37, width: 20, height: 15 },
      focalX: 30,
      focalY: 20,
      brightness: 10,
    });
    expect(mirrorHorizontal(mirrorHorizontal(edit, upright), upright)).toEqual(edit);
    expect(mirrorVertical(mirrorVertical(edit, upright), upright)).toEqual(edit);

    const flipped: Geometry = { rotation: 0, flip: true, straighten: 0, crop: null, focalX: null, focalY: null };
    for (const result of [mirrorHorizontal(flipped, upright), mirrorVertical(flipped, upright)]) {
      expect(result.crop).toBeNull();
      expect(result.focalX).toBeNull();
      expect(result.focalY).toBeNull();
      expect(result.flip).toBe(false);
      expect(result.straighten).toBe(0);
    }
  });
});

describe("clampCropToFrame", () => {
  it.each(CLAMP_CASES)("clampCropToFrame keeps a crop's centre and shape inside a changed frame: $name", ({ crop, frame, expected }) => {
    expect(clampCropToFrame(crop, frame)).toEqual(expected);
  });
});

describe("clampFocal", () => {
  it.each(FOCAL_CASES)("clampFocal rounds $percent half up to $expected inside 0..100", ({ percent, expected }) => {
    expect(clampFocal(percent)).toBe(expected);
  });

  it.each([NaN, Infinity, -Infinity])("clampFocal gives the centre for a percent that is not finite: %s", (percent) => {
    expect(clampFocal(percent)).toBe(50);
  });
});
