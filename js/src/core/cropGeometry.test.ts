import { describe, expect, it } from "vitest";
import {
  clampCrop,
  fitAspect,
  fitWhole,
  fromDisplay,
  rotateBy,
  rotatedSize,
  toDisplay,
  type Crop,
  type Rotation,
  type Size,
} from "./cropGeometry.js";

const FRAME: Size = { width: 1200, height: 800 };

const FIT_CASES: { w: number; h: number; rotation: Rotation; aspect: Size | null; expected: Crop }[] = [
  { w: 1200, h: 800, rotation: 0, aspect: { width: 1, height: 1 }, expected: { left: 200, top: 0, width: 800, height: 800 } },
  { w: 1200, h: 800, rotation: 90, aspect: { width: 1, height: 1 }, expected: { left: 0, top: 200, width: 800, height: 800 } },
  { w: 1200, h: 800, rotation: 180, aspect: { width: 4, height: 3 }, expected: { left: 67, top: 0, width: 1066, height: 800 } },
  { w: 1000, h: 1000, rotation: 270, aspect: { width: 4, height: 3 }, expected: { left: 0, top: 125, width: 1000, height: 750 } },
  { w: 1001, h: 1001, rotation: 0, aspect: { width: 16, height: 9 }, expected: { left: 0, top: 219, width: 1001, height: 563 } },
  { w: 1200, h: 800, rotation: 270, aspect: null, expected: { left: 0, top: 0, width: 800, height: 1200 } },
];

describe("fitAspect", () => {
  it.each(FIT_CASES)(
    "fits the largest centred crop of the kind's shape to the turned image: $w x $h at $rotation degrees",
    ({ w, h, rotation, aspect, expected }) => {
      expect(fitAspect(rotatedSize(w, h, rotation), aspect)).toEqual(expected);
    },
  );
});

const CLAMP_CASES: { name: string; crop: Crop; aspect: Size | null; expected: Crop }[] = [
  { name: "past the edge", crop: { left: 1000, top: 700, width: 400, height: 300 }, aspect: null, expected: { left: 800, top: 500, width: 400, height: 300 } },
  { name: "negative", crop: { left: -5, top: -1, width: 400, height: 300 }, aspect: null, expected: { left: 0, top: 0, width: 400, height: 300 } },
  { name: "too small", crop: { left: 10, top: 10, width: 5, height: 3 }, aspect: null, expected: { left: 10, top: 10, width: 16, height: 16 } },
  { name: "too large", crop: { left: 0, top: 0, width: 1500, height: 900 }, aspect: null, expected: { left: 0, top: 0, width: 1200, height: 800 } },
  { name: "fractions", crop: { left: 10.4, top: 20.6, width: 100.5, height: 50.2 }, aspect: null, expected: { left: 10, top: 21, width: 101, height: 50 } },
  { name: "height from width", crop: { left: 0, top: 0, width: 600, height: 100 }, aspect: { width: 4, height: 3 }, expected: { left: 0, top: 0, width: 600, height: 450 } },
  { name: "too tall narrows", crop: { left: 0, top: 0, width: 1200, height: 1 }, aspect: { width: 1, height: 1 }, expected: { left: 0, top: 0, width: 800, height: 800 } },
  { name: "one pixel taller than the frame narrows", crop: { left: 0, top: 0, width: 801, height: 1 }, aspect: { width: 1, height: 1 }, expected: { left: 0, top: 0, width: 800, height: 800 } },
  { name: "tiny", crop: { left: 0, top: 0, width: 10, height: 10 }, aspect: { width: 1, height: 1 }, expected: { left: 0, top: 0, width: 16, height: 16 } },
  { name: "wide shape at the minimum", crop: { left: 0, top: 0, width: 16, height: 16 }, aspect: { width: 4, height: 1 }, expected: { left: 0, top: 0, width: 64, height: 16 } },
  { name: "3:1 shape at 47 px wide keeps the minimum height", crop: { left: 0, top: 0, width: 47, height: 16 }, aspect: { width: 3, height: 1 }, expected: { left: 0, top: 0, width: 47, height: 16 } },
  { name: "moved back after the shape", crop: { left: 1000, top: 0, width: 400, height: 1 }, aspect: { width: 1, height: 1 }, expected: { left: 800, top: 0, width: 400, height: 400 } },
];

describe("clampCrop", () => {
  it.each(CLAMP_CASES)(
    "keeps a crop inside the frame, at least 16 px a side and in the kind's shape: $name",
    ({ crop, aspect, expected }) => {
      expect(clampCrop(crop, FRAME, aspect)).toEqual(expected);
    },
  );
});

const WHOLE_CASES: { frame: Size; aspect: Size; expected: Crop }[] = [
  { frame: { width: 800, height: 1200 }, aspect: { width: 1, height: 1 }, expected: { left: -200, top: 0, width: 1200, height: 1200 } },
  { frame: { width: 395, height: 640 }, aspect: { width: 1, height: 1 }, expected: { left: -123, top: 0, width: 640, height: 640 } },
  { frame: { width: 1200, height: 800 }, aspect: { width: 1, height: 1 }, expected: { left: 0, top: -200, width: 1200, height: 1200 } },
  { frame: { width: 1000, height: 500 }, aspect: { width: 16, height: 9 }, expected: { left: 0, top: -32, width: 1000, height: 563 } },
  { frame: { width: 1000, height: 1000 }, aspect: { width: 1, height: 1 }, expected: { left: 0, top: 0, width: 1000, height: 1000 } },
];

describe("fitWhole", () => {
  it.each(WHOLE_CASES)(
    "holds the whole frame ($frame.width x $frame.height in $aspect.width:$aspect.height)",
    ({ frame, aspect, expected }) => {
      expect(fitWhole(frame, aspect)).toEqual(expected);
    },
  );
});

const REACH_FRAME: Size = { width: 800, height: 1200 };
const REACH: Size = { width: 1200, height: 1200 };

const REACH_CASES: { name: string; crop: Crop; reach: Size | null; expected: Crop }[] = [
  { name: "a fit past the edge", crop: { left: -200, top: 0, width: 1200, height: 1200 }, reach: REACH, expected: { left: -200, top: 0, width: 1200, height: 1200 } },
  { name: "moved past the reach", crop: { left: -500, top: 0, width: 1200, height: 1200 }, reach: REACH, expected: { left: -400, top: 0, width: 1200, height: 1200 } },
  { name: "moved back inside the reach", crop: { left: 100, top: 0, width: 1200, height: 1200 }, reach: REACH, expected: { left: 0, top: 0, width: 1200, height: 1200 } },
  { name: "a smaller fit", crop: { left: -50, top: 0, width: 1100, height: 1100 }, reach: REACH, expected: { left: -50, top: 0, width: 1100, height: 1100 } },
  { name: "no reach keeps the frame", crop: { left: -200, top: 0, width: 1200, height: 1200 }, reach: null, expected: { left: 0, top: 0, width: 800, height: 800 } },
];

describe("clampCrop within a reach", () => {
  it.each(REACH_CASES)("keeps a crop within its reach: $name", ({ crop, reach, expected }) => {
    expect(clampCrop(crop, REACH_FRAME, { width: 1, height: 1 }, reach)).toEqual(expected);
  });
});

describe("rotateBy", () => {
  it.each([
    { rotation: 0 as Rotation, step: 90 as const, expected: 90 },
    { rotation: 90 as Rotation, step: 90 as const, expected: 180 },
    { rotation: 270 as Rotation, step: 90 as const, expected: 0 },
    { rotation: 0 as Rotation, step: -90 as const, expected: 270 },
    { rotation: 180 as Rotation, step: -90 as const, expected: 90 },
  ])("turns a quarter at a time in both directions: $rotation by $step gives $expected", ({ rotation, step, expected }) => {
    expect(rotateBy(rotation, step)).toBe(expected);
  });
});

describe("display conversion", () => {
  it("converts an image crop to screen pixels in whole numbers", () => {
    expect(toDisplay({ left: 201, top: 0, width: 800, height: 799 }, 0.4)).toEqual({ left: 80, top: 0, width: 320, height: 320 });
  });

  it("converts a screen crop back to image pixels in whole numbers", () => {
    expect(fromDisplay({ left: 81, top: 0, width: 200, height: 100 }, 0.5)).toEqual({ left: 162, top: 0, width: 400, height: 200 });
  });
});
