// The cases are testdata/parity-v1.json at the repo root; the Go parity test writes it with go test -count=1 -run Parity . -update from the repo root.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { renderEdit, type PixelEdit } from "./pixels.js";

type WireCrop = { left: number; top: number; width: number; height: number };
type WireEdit = {
  rotation: 0 | 90 | 180 | 270;
  flip: boolean;
  straighten: number;
  crop: WireCrop | null;
  brightness: number;
  contrast: number;
  whiten_background: boolean;
  whiten_tolerance: number;
};
type WireFixture = { width: number; height: number; rgba: string };
type WireCase = { name: string; fixture: string; edit: WireEdit; width: number; height: number; rgba: string };
type WireParity = { version: number; fixtures: Record<string, WireFixture>; cases: WireCase[]; exact: string[] };

const parity: WireParity = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../testdata/parity-v1.json"), "utf8"),
);

function bytesOf(base64: string): Uint8ClampedArray {
  return new Uint8ClampedArray(Buffer.from(base64, "base64"));
}

function toEdit(edit: WireEdit): PixelEdit {
  return {
    rotation: edit.rotation,
    flip: edit.flip,
    straighten: edit.straighten,
    crop: edit.crop,
    brightness: edit.brightness,
    contrast: edit.contrast,
    whitenBackground: edit.whiten_background,
    whitenTolerance: edit.whiten_tolerance,
  };
}

function differences(got: Uint8ClampedArray, want: Uint8ClampedArray) {
  let bytes = 0;
  let total = 0;
  let pixels = 0;
  let over = 0;
  for (let p = 0; p < want.length; p += 4) {
    let worst = 0;
    for (let k = 0; k < 4; k++) {
      const d = Math.abs(got[p + k] - want[p + k]);
      total += d;
      if (d > 0) bytes++;
      if (d > worst) worst = d;
    }
    pixels++;
    if (worst > 8) over++;
  }
  return { bytes, mean: total / want.length, over, pixels };
}

describe("backend parity copy", () => {
  it("holds every case the backend writes", () => {
    expect(parity.version).toBe(1);
    expect(Object.keys(parity.fixtures)).toEqual(["gradient", "plain", "plain-alpha"]);
    expect(parity.cases.map((c) => c.name)).toEqual([
      "identity",
      "flip",
      "rot90",
      "rot270-flip",
      "straighten-7.5",
      "straighten-neg30-crop",
      "flip-rot90-straighten-3",
      "tone-40-25",
      "tone-neg60-neg40",
      "whiten-plain-24",
      "whiten-gradient",
      "all-steps-plain",
      "whiten-plain-alpha-24",
      "crop-alone",
      "brightness-alone",
      "contrast-alone",
    ]);
    expect(parity.exact).toEqual([
      "identity",
      "flip",
      "rot90",
      "rot270-flip",
      "tone-40-25",
      "tone-neg60-neg40",
      "whiten-plain-24",
      "whiten-gradient",
      "whiten-plain-alpha-24",
      "crop-alone",
      "brightness-alone",
      "contrast-alone",
    ]);
  });

  it.each(parity.cases.map((c) => [c.name, c] as const))("renderEdit gives the backend's pixels for %s", (_name, c) => {
    const fixture = parity.fixtures[c.fixture];
    const got = renderEdit(
      { width: fixture.width, height: fixture.height, data: bytesOf(fixture.rgba) },
      toEdit(c.edit),
    );
    expect({ width: got.width, height: got.height }, `${c.name}: size`).toEqual({ width: c.width, height: c.height });
    const want = bytesOf(c.rgba);
    const d = differences(got.data, want);
    const report = `${c.name}: ${d.bytes} bytes differ, mean ${d.mean.toFixed(2)}, ${d.over} of ${d.pixels} pixels over 8`;
    if (parity.exact.includes(c.name)) {
      expect(d.bytes, report).toBe(0);
    } else {
      expect(d.mean, report).toBeLessThanOrEqual(1.5);
      expect(d.over, report).toBeLessThanOrEqual(0.01 * d.pixels);
    }
  });
});
