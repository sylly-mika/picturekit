import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { useState, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CropOverlay } from "./CropOverlay.js";
import type { Crop, Size } from "./core/cropGeometry.js";
import { defaultPictureMessages, formatMessage } from "./messages.js";
import { PICTUREKIT_CSS } from "./styles.js";

const FRAME: Size = { width: 1200, height: 800 };
const SQUARE: Size = { width: 1, height: 1 };
const FOUR_THREE: Size = { width: 4, height: 3 };

type Options = {
  aspect?: Size | null;
  crop?: Crop | null;
  fill?: "white" | "transparent";
  interactive?: boolean;
  panning?: boolean;
};

function Harness({ options, onCrop }: { options: Options; onCrop: (next: Crop | null, gesture: string) => void }) {
  const [crop, setCrop] = useState<Crop | null>(options.crop ?? null);
  return (
    <CropOverlay
      frame={FRAME}
      aspect={options.aspect ?? null}
      crop={crop}
      scale={0.4}
      fill={options.fill ?? "white"}
      interactive={options.interactive ?? true}
      panning={options.panning ?? false}
      messages={defaultPictureMessages}
      targetMode="move"
      compactDisabled={false}
      onCompact={() => undefined}
      onCrop={(next, gesture) => {
        onCrop(next, gesture);
        setCrop(next);
      }}
    />
  );
}

function renderOverlay(options: Options = {}, wrap?: (node: ReactElement) => ReactElement) {
  const onCrop = vi.fn();
  const node = <Harness options={options} onCrop={onCrop} />;
  const result = render(wrap ? wrap(node) : node);
  return { ...result, onCrop };
}

const last = (onCrop: ReturnType<typeof vi.fn>): Crop | null | undefined => onCrop.mock.calls.at(-1)?.[0];
const gestures = (onCrop: ReturnType<typeof vi.fn>): string[] => onCrop.mock.calls.map((call) => call[1] as string);
const hit = (name: string): HTMLElement => screen.getByRole("group", { name });
const root = (): HTMLElement => document.querySelector("[data-pk-crop]") as HTMLElement;
const frameBox = (): HTMLElement => document.querySelector("[data-pk-crop-frame]") as HTMLElement;

function description(el: HTMLElement): string {
  return (el.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
}

function drag(target: Element, dx: number, dy: number): void {
  fireEvent.pointerDown(target, { button: 0, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(window, { clientX: 100 + dx, clientY: 100 + dy });
  fireEvent.pointerUp(window);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("CropOverlay", () => {
  it("shows the automatic guide where the shop crops", () => {
    renderOverlay({ aspect: SQUARE, crop: null });
    hit("Automatic crop guide, move with arrow keys");
    const box = frameBox();
    expect(box.hasAttribute("data-automatic")).toBe(true);
    expect(parseFloat(box.style.getPropertyValue("--pk-guide-left"))).toBeCloseTo(16.6667, 3);
    expect(box.style.getPropertyValue("--pk-guide-top")).toBe("0%");
    expect(parseFloat(box.style.getPropertyValue("--pk-guide-right"))).toBeCloseTo(83.3333, 3);
    expect(box.style.getPropertyValue("--pk-guide-bottom")).toBe("100%");
    expect(document.querySelector("[data-pk-crop-shade]")).toBeNull();
  });

  it("shows the automatic guide over the whole frame with no aspect", () => {
    renderOverlay({ aspect: null, crop: null });
    const box = frameBox();
    expect(box.style.getPropertyValue("--pk-guide-left")).toBe("0%");
    expect(box.style.getPropertyValue("--pk-guide-top")).toBe("0%");
    expect(box.style.getPropertyValue("--pk-guide-right")).toBe("100%");
    expect(box.style.getPropertyValue("--pk-guide-bottom")).toBe("100%");
  });

  it("draws the automatic guide as a two-rect SVG inside the frame", () => {
    renderOverlay({ aspect: null, crop: null });
    expect(frameBox().querySelectorAll("svg.pk-crop-guide > rect")).toHaveLength(2);
  });

  it("draws no SVG guide for a custom crop", () => {
    renderOverlay({ aspect: SQUARE, crop: { left: 0, top: 0, width: 400, height: 400 } });
    expect(frameBox().querySelector("svg.pk-crop-guide")).toBeNull();
  });

  it("shows a custom crop with its four shades", () => {
    renderOverlay({ aspect: SQUARE, crop: { left: 0, top: 0, width: 400, height: 400 } });
    hit("Crop frame");
    expect(frameBox().hasAttribute("data-automatic")).toBe(false);
    expect(document.querySelectorAll("[data-pk-crop-shade]")).toHaveLength(4);
  });

  it("sets the scrim edges on the root", () => {
    renderOverlay({ aspect: SQUARE, crop: { left: 100, top: 80, width: 400, height: 400 } });
    const style = root().style;
    expect(parseFloat(style.getPropertyValue("--pk-crop-left"))).toBeCloseTo(8.3333, 3);
    expect(parseFloat(style.getPropertyValue("--pk-crop-top"))).toBeCloseTo(10, 3);
    expect(parseFloat(style.getPropertyValue("--pk-crop-right"))).toBeCloseTo(41.6667, 3);
    expect(parseFloat(style.getPropertyValue("--pk-crop-bottom"))).toBeCloseTo(60, 3);
  });

  it("offers eight grips without a shape and four corners with one", () => {
    const names = ["Top crop edge", "Right crop edge", "Bottom crop edge", "Left crop edge", "Top left crop handle", "Top right crop handle", "Bottom left crop handle", "Bottom right crop handle"];
    const free = renderOverlay({ aspect: null, crop: null });
    const freeGroup = hit("Automatic crop guide, move with arrow keys");
    expect(Array.from(freeGroup.querySelectorAll("[data-grip]"), (b) => b.getAttribute("aria-label"))).toEqual(names);
    free.unmount();

    renderOverlay({ aspect: SQUARE, crop: null });
    const shapeGroup = hit("Automatic crop guide, move with arrow keys");
    expect(Array.from(shapeGroup.querySelectorAll("[data-grip]"), (b) => b.getAttribute("aria-label"))).toEqual(names.slice(4));
  });

  it("does not announce the grips as buttons", () => {
    renderOverlay({ aspect: null, crop: null });
    expect(within(hit("Automatic crop guide, move with arrow keys")).queryAllByRole("button")).toHaveLength(0);
  });

  it("moves the area with the arrow keys and stops at the image's edge", () => {
    const { onCrop } = renderOverlay({ aspect: SQUARE, crop: null });
    const group = hit("Automatic crop guide, move with arrow keys");
    act(() => group.focus());
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(last(onCrop)).toEqual({ left: 201, top: 0, width: 800, height: 800 });
    fireEvent.keyDown(group, { key: "ArrowRight", shiftKey: true });
    expect(last(onCrop)).toEqual({ left: 211, top: 0, width: 800, height: 800 });
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(last(onCrop)?.left).toBe(210);
    const before = onCrop.mock.calls.length;
    fireEvent.keyDown(group, { key: "ArrowDown" });
    expect(onCrop.mock.calls.length).toBe(before);
    for (let i = 0; i < 25; i++) fireEvent.keyDown(group, { key: "ArrowRight", shiftKey: true });
    expect(last(onCrop)?.left).toBe(400);
    const atEdge = onCrop.mock.calls.length;
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(onCrop.mock.calls.length).toBe(atEdge);
    for (let i = 0; i < 45; i++) fireEvent.keyDown(group, { key: "ArrowLeft", shiftKey: true });
    expect(last(onCrop)?.left).toBe(0);
    const controlled = onCrop.mock.calls.length;
    fireEvent.keyDown(group, { key: "ArrowRight", ctrlKey: true });
    expect(onCrop.mock.calls.length).toBe(controlled);
    expect(new Set(gestures(onCrop)).size).toBe(1);
    expect(gestures(onCrop)[0]).toMatch(/^crop-keys-\d+$/);
    group.blur();
    act(() => group.focus());
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(gestures(onCrop).at(-1)).not.toBe(gestures(onCrop)[0]);
  });

  it("moves the area down with the arrow keys when it has a shape", () => {
    const { onCrop } = renderOverlay({ aspect: SQUARE, crop: { left: 0, top: 0, width: 400, height: 400 } });
    const group = hit("Crop frame");
    fireEvent.keyDown(group, { key: "ArrowDown" });
    expect(last(onCrop)).toEqual({ left: 0, top: 1, width: 400, height: 400 });
    fireEvent.keyDown(group, { key: "ArrowDown", shiftKey: true });
    expect(last(onCrop)?.top).toBe(11);
  });

  it("keeps the shape of a square while Alt and the arrow keys resize it", () => {
    const { onCrop } = renderOverlay({ aspect: SQUARE, crop: null });
    const group = hit("Automatic crop guide, move with arrow keys");
    fireEvent.keyDown(group, { key: "ArrowLeft", altKey: true });
    expect(last(onCrop)).toEqual({ left: 200, top: 0, width: 799, height: 799 });
    fireEvent.keyDown(group, { key: "ArrowLeft", altKey: true, shiftKey: true });
    expect(last(onCrop)).toEqual({ left: 200, top: 0, width: 789, height: 789 });
    fireEvent.keyDown(group, { key: "ArrowUp", altKey: true });
    expect(last(onCrop)).toEqual({ left: 200, top: 0, width: 788, height: 788 });
    fireEvent.keyDown(group, { key: "ArrowRight", altKey: true });
    expect(last(onCrop)).toEqual({ left: 200, top: 0, width: 789, height: 789 });
  });

  it("resizes a free area in both directions with Alt and the arrow keys", () => {
    const { onCrop } = renderOverlay({ aspect: null, crop: null });
    const group = hit("Automatic crop guide, move with arrow keys");
    fireEvent.keyDown(group, { key: "ArrowUp", altKey: true });
    expect(last(onCrop)).toEqual({ left: 0, top: 0, width: 1200, height: 799 });
    fireEvent.keyDown(group, { key: "ArrowLeft", altKey: true });
    expect(last(onCrop)).toEqual({ left: 0, top: 0, width: 1199, height: 799 });
    fireEvent.keyDown(group, { key: "ArrowDown", altKey: true });
    expect(last(onCrop)).toEqual({ left: 0, top: 0, width: 1199, height: 800 });
  });

  it("drags the frame and its grips", () => {
    const cases: { name: string; aspect: Size | null; target: string | null; dx: number; dy: number; want: Crop }[] = [
      { name: "the area", aspect: SQUARE, target: null, dx: 40, dy: 0, want: { left: 300, top: 0, width: 800, height: 800 } },
      { name: "a corner", aspect: SQUARE, target: "Bottom right crop handle", dx: -40, dy: -40, want: { left: 200, top: 0, width: 700, height: 700 } },
      { name: "the top left corner", aspect: SQUARE, target: "Top left crop handle", dx: 40, dy: 40, want: { left: 300, top: 100, width: 700, height: 700 } },
      { name: "the left edge", aspect: null, target: "Left crop edge", dx: 40, dy: 0, want: { left: 100, top: 0, width: 1100, height: 800 } },
      { name: "the minimum size", aspect: null, target: "Bottom right crop handle", dx: -4000, dy: -4000, want: { left: 0, top: 0, width: 16, height: 16 } },
    ];
    for (const c of cases) {
      const { onCrop, unmount } = renderOverlay({ aspect: c.aspect, crop: null });
      const target = c.target ? screen.getByLabelText(c.target) : hit("Automatic crop guide, move with arrow keys");
      drag(target, c.dx, c.dy);
      expect(last(onCrop), c.name).toEqual(c.want);
      if (c.name === "the area") {
        fireEvent.pointerMove(window, { clientX: 300, clientY: 300 });
        expect(onCrop.mock.calls.length, "no call after pointerup").toBe(1);
      }
      unmount();
    }
  });

  it("makes one undo step per drag", () => {
    const { onCrop } = renderOverlay({ aspect: SQUARE, crop: null });
    const group = hit("Automatic crop guide, move with arrow keys");
    fireEvent.pointerDown(group, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 120, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 140, clientY: 100 });
    fireEvent.pointerUp(window);
    fireEvent.pointerDown(hit("Crop frame"), { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 120, clientY: 100 });
    fireEvent.pointerUp(window);
    const keys = gestures(onCrop);
    expect(keys).toHaveLength(3);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("maps a drag through the rendered size of the stage", () => {
    const { onCrop } = renderOverlay({ aspect: SQUARE, crop: null });
    vi.spyOn(root(), "getBoundingClientRect").mockReturnValue({ width: 240, height: 160 } as DOMRect);
    drag(hit("Automatic crop guide, move with arrow keys"), 20, 0);
    expect(last(onCrop)).toEqual({ left: 300, top: 0, width: 800, height: 800 });
  });

  it("keeps a 4:3 shape while a corner resizes it, inside the picture", () => {
    const { onCrop } = renderOverlay({ aspect: FOUR_THREE, crop: null });
    const corner = screen.getByLabelText("Bottom right crop handle");
    drag(corner, -40, -40);
    expect(last(onCrop)).toEqual({ left: 67, top: 0, width: 933, height: 700 });
    drag(corner, 400, 400);
    expect(last(onCrop)).toEqual({ left: 67, top: 0, width: 1066, height: 800 });
  });

  it("shows the thirds while dragging and briefly after a key", () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderOverlay({ aspect: SQUARE, crop: null });
    const group = hit("Automatic crop guide, move with arrow keys");
    expect(group.hasAttribute("data-guides")).toBe(false);
    fireEvent.pointerDown(group, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(window, { clientX: 120, clientY: 100 });
    expect(group.hasAttribute("data-guides")).toBe(true);
    fireEvent.pointerUp(window);
    expect(group.hasAttribute("data-guides")).toBe(false);
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(group.hasAttribute("data-guides")).toBe(true);
    vi.advanceTimersByTime(349);
    expect(group.hasAttribute("data-guides")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(group.hasAttribute("data-guides")).toBe(false);
  });

  it("cancels a drag and gives back the crop it started from", () => {
    const cases = [
      { name: "Escape", end: (g: HTMLElement) => fireEvent.keyDown(g, { key: "Escape" }) },
      { name: "pointer cancel", end: () => fireEvent.pointerCancel(window) },
      { name: "a second pointer down", end: (g: HTMLElement) => fireEvent.pointerDown(g, { button: 0 }) },
    ];
    for (const c of cases) {
      const parent = vi.fn();
      const { onCrop, unmount } = renderOverlay({ aspect: SQUARE, crop: null }, (node) => <div onKeyDown={parent}>{node}</div>);
      const group = hit("Automatic crop guide, move with arrow keys");
      fireEvent.pointerDown(group, { button: 0, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(window, { clientX: 140, clientY: 100 });
      expect(onCrop.mock.calls).toHaveLength(1);
      const key = onCrop.mock.calls[0][1];
      c.end(group);
      expect(onCrop.mock.calls, c.name).toHaveLength(2);
      expect(onCrop.mock.calls[1], c.name).toEqual([null, key]);
      if (c.name === "Escape") expect(parent, c.name).not.toHaveBeenCalled();
      fireEvent.pointerMove(window, { clientX: 180, clientY: 100 });
      expect(onCrop.mock.calls, c.name).toHaveLength(2);
      unmount();
    }
    const parent = vi.fn();
    renderOverlay({ aspect: SQUARE, crop: null }, (node) => <div onKeyDown={parent}>{node}</div>);
    fireEvent.keyDown(hit("Automatic crop guide, move with arrow keys"), { key: "Escape" });
    expect(parent).toHaveBeenCalledTimes(1);
  });

  it("stays still when read-only and while panning", () => {
    const readOnly = renderOverlay({ aspect: SQUARE, crop: null, interactive: false });
    expect(screen.queryByRole("group")).toBeNull();
    expect(root().getAttribute("aria-hidden")).toBe("true");
    expect(frameBox()).not.toBeNull();
    readOnly.unmount();

    const { onCrop } = renderOverlay({ aspect: SQUARE, crop: null, panning: true });
    const group = hit("Automatic crop guide, move with arrow keys");
    expect(group.hasAttribute("data-pan")).toBe(true);
    drag(group, 40, 0);
    expect(onCrop).not.toHaveBeenCalled();
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(last(onCrop)?.left).toBe(201);
  });

  it("says how much space the crop adds and what fills it", () => {
    const hint = defaultPictureMessages.cropHint;
    const example = renderOverlay({ aspect: SQUARE, crop: { left: -200, top: 0, width: 1200, height: 1200 } });
    expect(description(hit("Crop frame"))).toBe(
      `${hint} This 1200 × 1200 px area holds the whole picture and adds 200 px on the left and 400 px on the bottom. Left -200 means the area starts 200 px before the picture's left edge. The space added outside the dashed picture edges is white in the shop.`,
    );
    example.unmount();

    const transparent = renderOverlay({ aspect: SQUARE, crop: { left: -200, top: 0, width: 1200, height: 1200 }, fill: "transparent" });
    expect(description(hit("Crop frame"))).toMatch(/is transparent in the shop\.$/);
    transparent.unmount();

    renderOverlay({ aspect: null, crop: { left: 0, top: 0, width: 1300, height: 800 } });
    expect(description(hit("Crop frame"))).toBe(
      `${hint} This 1300 × 800 px area holds the whole picture and adds 100 px on the right. The space added outside the dashed picture edges is white in the shop.`,
    );
    expect(document.querySelectorAll("[data-pk-crop-edges]")).toHaveLength(1);
  });

  it("draws the frame under the grips with the picked look", () => {
    renderOverlay({ aspect: null, crop: null });
    expect(frameBox().nextElementSibling).toBe(hit("Automatic crop guide, move with arrow keys"));
    expect(PICTUREKIT_CSS).toContain(":where(.pk-crop-grip) { position: absolute; width: 44px; height: 44px;");
    expect(PICTUREKIT_CSS).toContain(":where(.pk-crop-edges) { position: absolute; inset: 0; border: 2px dashed var(--pk-stage-edge); pointer-events: none; }");
    expect(PICTUREKIT_CSS).toContain(":where(.pk-crop-frame) { position: absolute; box-sizing: border-box; border: 1px solid #ffffff;");
    expect(PICTUREKIT_CSS).toContain(":where(.pk-crop-frame[data-automatic]) { left: max(1px, var(--pk-guide-left)); top: max(1px, var(--pk-guide-top)); width: calc(min(100% - 1px, var(--pk-guide-right)) - max(1px, var(--pk-guide-left))); height: calc(min(100% - 1px, var(--pk-guide-bottom)) - max(1px, var(--pk-guide-top))); }");
    expect(PICTUREKIT_CSS).toContain(":where(.pk-crop-shade) { position: absolute; background: var(--pk-crop-scrim); }");
  });

  it("formats the added-space text with its named values", () => {
    expect(formatMessage("{amount} px on the {side}", { amount: 200, side: "left" })).toBe("200 px on the left");
    expect(formatMessage("{a} and {b}", { a: "x" })).toBe("x and {b}");
  });
});
