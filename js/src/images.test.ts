import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pickRendition, renditionSrcSet } from "./images.js";
import * as images from "./images.js";

const HERE = dirname(fileURLToPath(import.meta.url));
type PickerCase = { name: string; widths: number[]; want: number; expect: number };
type SrcSetCase = { name: string; widths: number[]; expectedCalls: number[]; expect: string };
const PICKER = JSON.parse(readFileSync(join(HERE, "../../testdata/picker-v1.json"), "utf8")) as { version: number; cases: PickerCase[] };
const README = readFileSync(join(HERE, "../../README.md"), "utf8");
const SOURCE = readFileSync(join(HERE, "images.ts"), "utf8");
const IMAGES_IMPORTS = /^\s*import\b|\bfrom\s*["']|\bimport\s*\(/m;

const frozen = (widths: readonly number[]): readonly number[] => Object.freeze([...widths]);
const urlOf = (width: number): string => "/m/" + width;

const PICK_TABLE: PickerCase[] = [
  { name: "an exact width", widths: [160, 480, 960], want: 480, expect: 480 },
  { name: "the next width above, widths unsorted", widths: [960, 160, 480], want: 481, expect: 960 },
  { name: "a want above the largest", widths: [160, 480, 960], want: 5000, expect: 960 },
  { name: "a want of zero counts as 1", widths: [480, 160], want: 0, expect: 160 },
  { name: "a negative want counts as 1", widths: [480, 160], want: -50, expect: 160 },
  { name: "no width stored", widths: [], want: 100, expect: 0 },
  { name: "a NaN want counts as 1", widths: [480, 160], want: NaN, expect: 160 },
  { name: "an infinite want gives the largest", widths: [480, 160], want: Infinity, expect: 480 },
  { name: "a fractional want compares as it is", widths: [160, 480, 960], want: 480.5, expect: 960 },
  { name: "entries that are not whole numbers of at least 1 are ignored", widths: [0, -5, 1.5, NaN, Infinity, 480], want: 500, expect: 480 },
  { name: "nothing but such entries gives 0", widths: [0, NaN, 2.5], want: 100, expect: 0 },
];

const SRCSET_TABLE: SrcSetCase[] = [
  { name: "unsorted widths, smallest first", widths: [960, 160, 480], expectedCalls: [160, 480, 960], expect: "/m/160 160w, /m/480 480w, /m/960 960w" },
  { name: "duplicates, one call each", widths: [480, 160, 480, 160], expectedCalls: [160, 480], expect: "/m/160 160w, /m/480 480w" },
  { name: "one width, no separator", widths: [700], expectedCalls: [700], expect: "/m/700 700w" },
  { name: "no width, href never called", widths: [], expectedCalls: [], expect: "" },
  { name: "entries that are not whole numbers of at least 1 are dropped", widths: [0, -5, 1.5, NaN, Infinity, 320], expectedCalls: [320], expect: "/m/320 320w" },
  { name: "nothing but such entries", widths: [0, NaN], expectedCalls: [], expect: "" },
];

it("reads picker-v1.json as version 1 with well-formed cases", () => {
  expect(PICKER.version).toBe(1);
  expect(PICKER.cases.length).toBeGreaterThan(0);
  for (const c of PICKER.cases) {
    expect(typeof c.name).toBe("string");
    expect(c.name).not.toBe("");
    expect(c.widths.every((width) => typeof width === "number")).toBe(true);
    expect(Number.isInteger(c.want)).toBe(true);
    expect(Number.isInteger(c.expect)).toBe(true);
    expect(c.expect).toBeGreaterThanOrEqual(0);
  }
});

it.each(PICKER.cases)("pickRendition gives the shared answer for $name", (c) => {
  expect(pickRendition(frozen(c.widths), c.want)).toBe(c.expect);
});

it.each(PICKER.cases)("renditionSrcSet lists the picked width and only whole widths, smallest first, for $name", (c) => {
  const set = renditionSrcSet(frozen(c.widths), urlOf);
  const picked = pickRendition(frozen(c.widths), c.want);
  if (picked === 0) {
    expect(set).toBe("");
    return;
  }
  const items = set.split(", ");
  for (const item of items) {
    expect(item).toMatch(/^\/m\/([1-9][0-9]*) \1w$/);
  }
  const widths = items.map((item) => Number(item.slice(3).split(" ")[0]));
  expect(widths.every((width, i) => i === 0 || width > Number(widths[i - 1]))).toBe(true);
  expect(items).toContain(`/m/${picked} ${picked}w`);
});

it.each(PICK_TABLE)("pickRendition answers $name", (c) => {
  expect(pickRendition(frozen(c.widths), c.want)).toBe(c.expect);
});

it.each(SRCSET_TABLE)("renditionSrcSet answers $name", (c) => {
  const calls: number[] = [];
  const href = (width: number): string => {
    calls.push(width);
    return urlOf(width);
  };
  expect(renditionSrcSet(frozen(c.widths), href)).toBe(c.expect);
  expect(calls).toEqual(c.expectedCalls);
});

it("pickRendition takes a missing want as the largest width", () => {
  expect(pickRendition([160, 480], undefined as unknown as number)).toBe(480);
});

it("pickRendition gives 0 and renditionSrcSet gives an empty string for a missing widths", () => {
  expect(pickRendition(undefined as unknown as number[], 100)).toBe(0);
  expect(renditionSrcSet(undefined as unknown as number[], urlOf)).toBe("");
});

it("exports exactly pickRendition and renditionSrcSet", () => {
  expect(Object.keys(images).sort()).toEqual(["pickRendition", "renditionSrcSet"]);
});

it("has no banner, no React and no import in its source", () => {
  expect(SOURCE).not.toContain("use client");
  expect(SOURCE).not.toMatch(/react/i);
  expect(SOURCE).not.toMatch(IMAGES_IMPORTS);
});

it.each(["@sylly-mika/picturekit/images", "pickRendition", "renditionSrcSet"])("README names %s", (name) => {
  expect(README).toContain("`" + name + "`");
});
