import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fitAspect, type Crop } from "../core/cropGeometry.js";
import { DEFAULT_EDIT } from "../core/editDraft.js";
import { renderEdit, type PixelEdit, type Raster } from "../core/pixels.js";
import { previewEdit, type EditSource } from "../core/useEditSource.js";
import { defaultPictureMessages } from "../messages.js";
import type { EditorMode } from "../types.js";
import { Stage } from "./Stage.js";

type Draw = { canvas: HTMLCanvasElement; width: number; height: number; data: Uint8ClampedArray };

const rect = { width: 600, height: 240 };
let draws: Draw[];
let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;

beforeEach(() => {
  rect.width = 600;
  rect.height = 240;
  draws = [];
  frames = new Map();
  nextFrame = 1;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    return fakeContext(this);
  });
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback: FrameRequestCallback) => {
    const id = nextFrame++;
    frames.set(id, callback);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id: number) => {
    frames.delete(id);
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const size = this.classList.contains("pk-viewport") ? rect : { width: 0, height: 0 };
    return {
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      right: size.width,
      bottom: size.height,
      width: size.width,
      height: size.height,
      toJSON: () => ({}),
    } as DOMRect;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

function fakeContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  return {
    createImageData: (width: number, height: number) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData: (image: ImageData) => {
      draws.push({
        canvas,
        width: image.width,
        height: image.height,
        data: Uint8ClampedArray.from(image.data),
      });
    },
  } as unknown as CanvasRenderingContext2D;
}

function runFrames() {
  act(() => {
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      callback(0);
    }
  });
}

function drawOn(element: Element): Draw {
  const own = draws.filter((item) => item.canvas === element);
  const last = own[own.length - 1];
  if (!last) throw new Error("no draw on this canvas");
  return last;
}

const ready = (raster: Raster, scale = 1): EditSource => ({ status: "ready", raster, scale });
const opaque = (width: number, height: number): Raster => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4).fill(255),
});
const big = () => ready(opaque(200, 100), 0.25);

function stage(source: EditSource, edit: PixelEdit = DEFAULT_EDIT, mode: EditorMode = "advanced") {
  return <Stage source={source} edit={edit} mode={mode} messages={defaultPictureMessages} />;
}

const canvas = () => screen.getByRole("img", { name: "Edited" }) as HTMLCanvasElement;
const ramp: Raster = { width: 4, height: 2, data: Uint8ClampedArray.from({ length: 32 }, (_, i) => i % 251) };
const view = (name: string) => within(screen.getByRole("group", { name: "Stage view" })).getByRole("button", { name });
const caption = () => document.querySelector(".pk-stage-caption")?.textContent;
const overlayOf = (crop: Crop | null = null) => ({
  frame: { width: 8, height: 4 },
  aspect: { width: 1, height: 1 },
  crop,
  fill: "white" as const,
  interactive: false,
  onCrop: vi.fn(),
});
const pic = () => canvas().parentElement as HTMLElement;
const viewport = () => pic().parentElement as HTMLElement;
const menuGroup = () => screen.getByRole("group", { name: "Zoom and pan" });
const zoomButton = (percent: string, fit = false) =>
  screen.getByRole("button", { name: fit ? `Zoom level, fit view at ${percent}` : `Zoom level, ${percent}` });

function expectShows(left: number, top: number, width: number, height: number) {
  const { style } = pic();
  expect([style.left, style.top, style.width, style.height]).toEqual([
    `${left}px`,
    `${top}px`,
    `${width}px`,
    `${height}px`,
  ]);
}

function dragPan() {
  fireEvent.pointerDown(viewport(), { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(viewport(), { pointerId: 1, clientX: 130, clientY: 80 });
  fireEvent.pointerUp(viewport(), { pointerId: 1, clientX: 130, clientY: 80 });
}

describe("Stage", () => {
  it("draws the edit of the source on a named canvas", () => {
    const source = ready({
      width: 3,
      height: 1,
      data: new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255]),
    });
    render(stage(source, { ...DEFAULT_EDIT, flip: true }));
    runFrames();
    expect([canvas().width, canvas().height]).toEqual([3, 1]);
    expect(draws).toHaveLength(1);
    expect([...drawOn(canvas()).data]).toEqual([70, 80, 90, 255, 40, 50, 60, 255, 10, 20, 30, 255]);
  });

  it("scales the saved crop to the preview", () => {
    const data = new Uint8ClampedArray(50 * 25 * 4);
    for (let y = 0; y < 25; y++) {
      for (let x = 0; x < 50; x++) data.set([5 * x, 10 * y, 0, 255], (y * 50 + x) * 4);
    }
    const crop = { left: 20, top: 10, width: 40, height: 20 };
    render(stage(ready({ width: 50, height: 25, data }, 0.5), { ...DEFAULT_EDIT, crop }));
    runFrames();
    const draw = drawOn(canvas());
    expect([draw.width, draw.height]).toEqual([20, 10]);
    expect([...draw.data.slice(0, 4)]).toEqual([50, 50, 0, 255]);
    expect([...draw.data.slice(-4)]).toEqual([145, 140, 0, 255]);
  });

  it("redraws once per frame with the latest edit", () => {
    const raster: Raster = { width: 2, height: 1, data: new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]) };
    const source = ready(raster);
    const { rerender } = render(stage(source));
    runFrames();
    rerender(stage(source, { ...DEFAULT_EDIT, brightness: 40 }));
    rerender(stage(source, { ...DEFAULT_EDIT, brightness: 80 }));
    runFrames();
    expect(draws).toHaveLength(2);
    expect([...draws[1].data]).toEqual([...renderEdit(raster, { ...DEFAULT_EDIT, brightness: 80 }).data]);
  });

  it.each<[string, EditSource, string | null, string]>([
    ["preparing", { status: "preparing" }, "status", "Preparing the picture for editing…"],
    [
      "failed",
      { status: "failed" },
      "alert",
      "This picture can't be edited because its file could not be read. Upload it again to edit it.",
    ],
    ["error", { status: "error", retry: vi.fn() }, "alert", "The picture could not be loaded for editing."],
    ["loading", { status: "loading" }, null, ""],
  ])("says what the source is doing until it is ready (%s)", (_name, source, role, text) => {
    const { container } = render(stage(source));
    runFrames();
    if (role) {
      expect(screen.getByRole(role).textContent).toContain(text);
    } else {
      expect(container.querySelector('[aria-busy="true"]')?.textContent).toBe("");
    }
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(draws).toHaveLength(0);
  });

  it("retries from the load error", () => {
    const retry = vi.fn();
    render(stage({ status: "error", retry }));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it.each<[string, number[], PixelEdit["crop"], boolean]>([
    ["opaque", [0, 0, 0, 255, 0, 0, 0, 255], null, false],
    ["one transparent pixel", [0, 0, 0, 255, 0, 0, 0, 0], null, true],
    ["white padding of an opaque crop", [0, 0, 0, 255, 0, 0, 0, 255], { left: -1, top: 0, width: 4, height: 1 }, false],
  ])("puts the checkerboard behind transparent output only (%s)", (_name, bytes, crop, alpha) => {
    render(stage(ready({ width: 2, height: 1, data: new Uint8ClampedArray(bytes) }), { ...DEFAULT_EDIT, crop }));
    runFrames();
    expect(pic().hasAttribute("data-alpha")).toBe(alpha);
  });

  it("fits the picture to the viewport", () => {
    render(stage(big()));
    runFrames();
    expect(zoomButton("60%", true)).toHaveTextContent(/Fit view\s*60%/);
    expectShows(60, 0, 480, 240);
  });

  it("steps the zoom in and out and stops at the ends", () => {
    render(stage(big()));
    runFrames();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(zoomButton("100%")).toHaveTextContent("100%");
    expectShows(-100, -80, 800, 400);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(zoomButton("200%")).toHaveTextContent("200%");
    expectShows(-500, -280, 1600, 800);
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(zoomButton("100%")).toHaveTextContent("100%");
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(zoomButton("60%", true)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(zoomButton("50%")).toBeInTheDocument();
    expectShows(100, 20, 400, 200);
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled();
  });

  it.each<[string, string[], string]>([
    ["+", ["+"], "Zoom level, 100%"],
    ["+ =", ["+", "="], "Zoom level, 200%"],
    ["+ + -", ["+", "+", "-"], "Zoom level, 100%"],
    ["+ −", ["+", "−"], "Zoom level, fit view at 60%"],
    ["+ 0", ["+", "0"], "Zoom level, fit view at 60%"],
  ])("zooms from the keyboard in Advanced (%s)", (_name, keys, label) => {
    render(
      <>
        {stage(big())}
        <input aria-label="Width" />
      </>,
    );
    runFrames();
    for (const key of keys) fireEvent.keyDown(document.body, { key });
    expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
  });

  it.each<[string, (input: HTMLElement) => void]>([
    ["with Ctrl held", () => fireEvent.keyDown(document.body, { key: "+", ctrlKey: true })],
    ["in a text field", (input) => fireEvent.keyDown(input, { key: "+" })],
  ])("ignores zoom keys %s", (_name, press) => {
    render(
      <>
        {stage(big())}
        <input aria-label="Width" />
      </>,
    );
    runFrames();
    press(screen.getByLabelText("Width"));
    expect(zoomButton("60%", true)).toBeInTheDocument();
  });

  it("ignores zoom keys in Simple", () => {
    render(stage(big(), DEFAULT_EDIT, "simple"));
    runFrames();
    fireEvent.keyDown(document.body, { key: "+" });
    expect(zoomButton("60%", true)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zoom in" })).toBeNull();
  });

  it("picks a zoom from the menu and returns focus", () => {
    render(stage(big()));
    runFrames();
    fireEvent.click(zoomButton("60%", true));
    expect(zoomButton("60%", true)).toHaveAttribute("aria-expanded", "true");
    expect(within(menuGroup()).getAllByRole("button").map((item) => item.textContent)).toEqual([
      "Fit view",
      "50%",
      "100%",
      "200%",
    ]);
    const fitView = within(menuGroup()).getByRole("button", { name: "Fit view" });
    expect(fitView).toHaveAttribute("aria-current", "true");
    expect(fitView).toHaveFocus();
    fireEvent.click(within(menuGroup()).getByRole("button", { name: "200%" }));
    expect(screen.queryByRole("group", { name: "Zoom and pan" })).toBeNull();
    expect(zoomButton("200%")).toHaveFocus();
    expect(zoomButton("200%")).toHaveAttribute("aria-expanded", "false");
  });

  it("closes the menu on Escape without reaching the dialog", () => {
    const onKey = vi.fn();
    document.addEventListener("keydown", onKey);
    render(stage(big()));
    runFrames();
    fireEvent.click(zoomButton("60%", true));
    fireEvent.keyDown(within(menuGroup()).getByRole("button", { name: "Fit view" }), { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Zoom and pan" })).toBeNull();
    expect(zoomButton("60%", true)).toHaveFocus();
    expect(onKey).not.toHaveBeenCalled();
    document.removeEventListener("keydown", onKey);
  });

  it("pans with the Pan button and Fit view centres again", () => {
    render(stage(big()));
    runFrames();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    dragPan();
    expectShows(-100, -80, 800, 400);
    fireEvent.click(screen.getByRole("button", { name: "Pan preview" }));
    expect(screen.getByRole("button", { name: "Pan preview" })).toHaveAttribute("aria-pressed", "true");
    expect(viewport()).toHaveAttribute("data-pan");
    dragPan();
    expectShows(-70, -100, 800, 400);
    fireEvent.click(zoomButton("100%"));
    fireEvent.click(within(menuGroup()).getByRole("button", { name: "Fit view" }));
    expectShows(60, 0, 480, 240);
    fireEvent.click(screen.getByRole("button", { name: "Pan preview" }));
    expect(screen.getByRole("button", { name: "Pan preview" })).toHaveAttribute("aria-pressed", "false");
    expect(viewport()).not.toHaveAttribute("data-pan");
  });

  it("pans while space is held in Advanced", () => {
    render(stage(big()));
    runFrames();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.keyDown(document.body, { key: " " });
    expect(viewport()).toHaveAttribute("data-pan");
    dragPan();
    expectShows(-70, -100, 800, 400);
    fireEvent.keyUp(document.body, { key: " " });
    expect(viewport()).not.toHaveAttribute("data-pan");
    dragPan();
    expectShows(-70, -100, 800, 400);
  });

  it("does not pan while space is held in Simple", () => {
    render(stage(big(), DEFAULT_EDIT, "simple"));
    runFrames();
    fireEvent.click(zoomButton("60%", true));
    fireEvent.click(within(menuGroup()).getByRole("button", { name: "100%" }));
    fireEvent.keyDown(document.body, { key: " " });
    expect(viewport()).not.toHaveAttribute("data-pan");
    dragPan();
    expectShows(-100, -80, 800, 400);
  });

  it("stops a pan when the pointer loses capture", () => {
    render(stage(big()));
    runFrames();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Pan preview" }));
    fireEvent.pointerDown(viewport(), { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    fireEvent.lostPointerCapture(viewport(), { pointerId: 1 });
    const before = [pic().style.left, pic().style.top];
    fireEvent.pointerMove(viewport(), { pointerId: 1, clientX: 130, clientY: 80 });
    expect([pic().style.left, pic().style.top]).toEqual(before);
  });

  it("does not pan after the pointer is up", () => {
    render(stage(big()));
    runFrames();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Pan preview" }));
    dragPan();
    const before = [pic().style.left, pic().style.top];
    fireEvent.pointerMove(viewport(), { pointerId: 1, clientX: 160, clientY: 60 });
    expect([pic().style.left, pic().style.top]).toEqual(before);
  });

  it("pinches to zoom around the fingers", () => {
    render(stage(big()));
    runFrames();
    fireEvent.pointerDown(viewport(), { pointerId: 1, button: 0, clientX: 250, clientY: 120 });
    fireEvent.pointerDown(viewport(), { pointerId: 2, button: 0, clientX: 350, clientY: 120 });
    fireEvent.pointerMove(viewport(), { pointerId: 2, clientX: 450, clientY: 120 });
    expect(zoomButton("120%")).toBeInTheDocument();
    expectShows(-130, -120, 960, 480);
    fireEvent.pointerMove(viewport(), { pointerId: 2, clientX: 1250, clientY: 120 });
    expect(zoomButton("200%")).toBeInTheDocument();
  });

  it("keeps the fit when the viewport resizes and a chosen zoom when it does not", () => {
    render(stage(big()));
    runFrames();
    rect.width = 1200;
    rect.height = 480;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(zoomButton("120%", true)).toBeInTheDocument();
    expect(pic().style.width).toBe("960px");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(zoomButton("200%")).toBeInTheDocument();
    rect.width = 600;
    rect.height = 240;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(zoomButton("200%")).toBeInTheDocument();
    expect(pic().style.width).toBe("1600px");
  });

  it("keeps zoom and pan when the mode changes", () => {
    const source = big();
    const { rerender } = render(stage(source, DEFAULT_EDIT, "advanced"));
    runFrames();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Pan preview" }));
    dragPan();
    expectShows(-470, -300, 1600, 800);
    rerender(stage(source, DEFAULT_EDIT, "simple"));
    expect(zoomButton("200%")).toBeInTheDocument();
    expectShows(-470, -300, 1600, 800);
    expect(screen.getByRole("button", { name: "Pan preview" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Zoom in" })).toBeNull();
    rerender(stage(source, DEFAULT_EDIT, "advanced"));
    expect(screen.getByRole("button", { name: "Zoom in" })).toBeDisabled();
  });
});

describe("Stage views", () => {
  const edit = { ...DEFAULT_EDIT, brightness: 40 };

  it("draws the edit, the original bytes and the shop output by view", () => {
    const overlay = overlayOf();
    render(
      <Stage source={ready(ramp, 0.5)} edit={edit} mode="advanced" messages={defaultPictureMessages} overlay={overlay} />,
    );
    runFrames();
    expect(view("Edit")).toHaveAttribute("aria-pressed", "true");
    expect(view("Original")).toHaveAttribute("aria-pressed", "false");
    expect(view("Output")).toHaveAttribute("aria-pressed", "false");
    expect([...drawOn(canvas()).data]).toEqual([...renderEdit(ramp, previewEdit(edit, 0.5, ramp)).data]);
    expect(caption()).toMatch(/^Edit preview/);

    fireEvent.click(view("Original"));
    runFrames();
    const original = screen.getByRole("img", { name: "Original" }) as HTMLCanvasElement;
    expect(view("Original")).toHaveAttribute("aria-pressed", "true");
    expect(view("Edit")).toHaveAttribute("aria-pressed", "false");
    expect([drawOn(original).width, drawOn(original).height]).toEqual([4, 2]);
    expect([...drawOn(original).data]).toEqual([...ramp.data]);
    expect(caption()).toBe("Original· 8 × 4 px");

    fireEvent.click(view("Output"));
    runFrames();
    const output = screen.getByRole("img", { name: "Shop preview" }) as HTMLCanvasElement;
    const shop = renderEdit(ramp, previewEdit({ ...edit, crop: fitAspect(overlay.frame, overlay.aspect) }, 0.5, ramp));
    expect(view("Output")).toHaveAttribute("aria-pressed", "true");
    expect([drawOn(output).width, drawOn(output).height]).toEqual([shop.width, shop.height]);
    expect([...drawOn(output).data]).toEqual([...shop.data]);
    expect(caption()).toMatch(/^Shop preview/);
  });

  it("draws the saved crop in the shop output", () => {
    const crop = { left: 4, top: 0, width: 4, height: 4 };
    render(
      <Stage source={ready(ramp, 0.5)} edit={edit} mode="advanced" messages={defaultPictureMessages} overlay={overlayOf(crop)} />,
    );
    runFrames();
    fireEvent.click(view("Output"));
    runFrames();
    const output = screen.getByRole("img", { name: "Shop preview" }) as HTMLCanvasElement;
    expect([...drawOn(output).data]).toEqual([...renderEdit(ramp, previewEdit({ ...edit, crop }, 0.5, ramp)).data]);
  });

  it("shows the crop frame only in the Edit view", () => {
    render(
      <Stage
        source={ready(ramp, 0.5)}
        edit={edit}
        mode="advanced"
        messages={defaultPictureMessages}
        overlay={{ ...overlayOf(), interactive: true }}
      />,
    );
    runFrames();
    expect(document.querySelector(".pk-crop")).not.toBeNull();
    fireEvent.click(view("Original"));
    runFrames();
    expect(document.querySelector(".pk-crop")).toBeNull();
    fireEvent.click(view("Output"));
    runFrames();
    expect(document.querySelector(".pk-crop")).toBeNull();
    fireEvent.click(view("Edit"));
    runFrames();
    expect(document.querySelector(".pk-crop")).not.toBeNull();
  });

  it.each(["simple", "advanced"] as const)("toggles Edit and Output with B in %s mode", (mode) => {
    render(stage(ready(ramp, 0.5), edit, mode));
    runFrames();
    fireEvent.keyDown(document.body, { key: "b" });
    expect(view("Output")).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(document.body, { key: "b" });
    expect(view("Edit")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(view("Original"));
    fireEvent.keyDown(document.body, { key: "B" });
    expect(view("Edit")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(view("Output"));
    fireEvent.keyDown(document.body, { key: "b", ctrlKey: true });
    expect(view("Output")).toHaveAttribute("aria-pressed", "true");
    const field = document.createElement("input");
    document.body.appendChild(field);
    fireEvent.keyDown(field, { key: "b" });
    field.remove();
    expect(view("Output")).toHaveAttribute("aria-pressed", "true");
  });
});
