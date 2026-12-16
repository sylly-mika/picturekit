import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GalleryItem, GalleryResult } from "./core/gallery.js";
import { PictureGallery } from "./PictureGallery.js";

const ITEMS: GalleryItem[] = [
  { id: "a", name: "a.jpg", media_type: "image/jpeg", renditions_state: "ready" },
  { id: "b", name: "b.jpg", media_type: "image/jpeg", renditions_state: "ready" },
  { id: "c", name: "c.jpg", media_type: "image/jpeg", renditions_state: "ready" },
];

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return { x: left, y: top, left, top, right: left + width, bottom: top + height, width, height, toJSON() {} } as DOMRect;
}

function placeTiles() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const tiles = Array.from(document.querySelectorAll("[data-pk-tile]"));
    const i = tiles.indexOf(this);
    return i < 0 ? rect(0, 0, 0, 0) : rect(i * 100, 0, 90, 90);
  });
}

function renderGallery() {
  const onReorder = vi.fn(async (): Promise<GalleryResult> => ({ ok: true }));
  const { unmount } = render(
    <PictureGallery
      items={ITEMS}
      canWrite
      renderThumbnail={(item) => <span>{item.name}</span>}
      onReorder={onReorder}
      onRemove={vi.fn(async (): Promise<GalleryResult> => ({ ok: true }))}
    />,
  );
  return { onReorder, unmount };
}

function order(): string[] {
  return Array.from(document.querySelectorAll<HTMLElement>("[data-pk-tile]"), (el) => el.dataset.pkTile ?? "");
}

function tile(id: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-pk-tile="${id}"]`);
  if (!el) throw new Error(`no tile ${id}`);
  return el;
}

function grip(name: string): HTMLElement {
  return screen.getByRole("button", { name: `Reorder ${name}` });
}

function live(): HTMLElement {
  return screen.getByRole("status");
}

function press(el: HTMLElement, x: number, y: number, button = 0) {
  fireEvent.pointerDown(el, { button, clientX: x, clientY: y });
}

function moveTo(x: number, y: number) {
  fireEvent.pointerMove(window, { clientX: x, clientY: y });
}

function release() {
  fireEvent.pointerUp(window);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("pointer drag on the gallery grip", () => {
  it("drags a picture to the tile under the pointer and drops it there", () => {
    placeTiles();
    const { onReorder } = renderGallery();
    press(grip("a.jpg"), 45, 45);
    moveTo(50, 45);
    expect(live().textContent).toBe("a.jpg picked up, position 1 of 3.");
    expect(tile("a").hasAttribute("data-pk-dragging")).toBe(true);
    expect(order()).toEqual(["a", "b", "c"]);
    moveTo(245, 45);
    expect(order()).toEqual(["b", "c", "a"]);
    expect(live().textContent).toBe("a.jpg moved to position 3 of 3.");
    release();
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledWith(["b", "c", "a"]);
    expect(live().textContent).toBe("a.jpg dropped at position 3 of 3.");
    expect(document.querySelector("[data-pk-dragging]")).toBeNull();
    expect(document.activeElement).toBe(grip("a.jpg"));
    moveTo(45, 45);
    release();
    expect(order()).toEqual(["b", "c", "a"]);
    expect(onReorder).toHaveBeenCalledTimes(1);
  });

  it("keeps the place when the pointer is over a gap, outside the tiles or over the dragged tile", () => {
    placeTiles();
    const { onReorder } = renderGallery();
    press(grip("a.jpg"), 45, 45);
    moveTo(145, 45);
    expect(order()).toEqual(["b", "a", "c"]);
    const points: [number, number][] = [
      [198, 45],
      [245, 95],
      [1000, 1000],
      [150, 45],
    ];
    for (const [x, y] of points) {
      moveTo(x, y);
      expect(order()).toEqual(["b", "a", "c"]);
    }
    release();
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledWith(["b", "a", "c"]);
  });

  it.each<[string, number, number, string[]]>([
    ["x=0 is the left edge, inside", 0, 45, ["c", "a", "b"]],
    ["y=0 is the top edge, inside", 45, 0, ["c", "a", "b"]],
    ["x=89 is the last column, inside", 89, 45, ["c", "a", "b"]],
    ["x=90 is the right edge, outside", 90, 45, ["a", "b", "c"]],
    ["y=89 is the last row, inside", 45, 89, ["c", "a", "b"]],
    ["y=90 is the bottom edge, outside", 45, 90, ["a", "b", "c"]],
  ])("hit-tests tile a half-open at its edges: %s", (_name, x, y, expected) => {
    placeTiles();
    renderGallery();
    press(grip("c.jpg"), 245, 45);
    moveTo(250, 45);
    moveTo(x, y);
    expect(order()).toEqual(expected);
    release();
  });

  it.each<[string, number, number]>([
    ["a secondary button", 2, 245],
    ["a move under 4 px", 0, 48],
  ])("starts no drag for %s", (_name, button, x) => {
    placeTiles();
    const { onReorder } = renderGallery();
    press(grip("a.jpg"), 45, 45, button);
    moveTo(x, 45);
    release();
    expect(order()).toEqual(["a", "b", "c"]);
    expect(live().textContent).not.toContain("picked up");
    expect(document.querySelector("[data-pk-dragging]")).toBeNull();
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("starts the drag once the pointer has moved 4 px", () => {
    placeTiles();
    renderGallery();
    press(grip("a.jpg"), 45, 45);
    moveTo(49, 45);
    expect(live().textContent).toBe("a.jpg picked up, position 1 of 3.");
  });

  it.each<[string, () => unknown]>([
    ["Escape", () => fireEvent.keyDown(document.body, { key: "Escape" })],
    ["pointercancel", () => fireEvent.pointerCancel(window)],
    ["a second press", () => fireEvent.pointerDown(document.body, { button: 0 })],
  ])("reverts the order and writes nothing when the drag ends by %s", (_name, end) => {
    placeTiles();
    const { onReorder } = renderGallery();
    press(grip("a.jpg"), 45, 45);
    moveTo(50, 45);
    moveTo(245, 45);
    expect(order()).toEqual(["b", "c", "a"]);
    end();
    expect(order()).toEqual(["a", "b", "c"]);
    expect(live().textContent).toBe("Reorder cancelled. a.jpg is back at position 1 of 3.");
    expect(document.querySelector("[data-pk-dragging]")).toBeNull();
    moveTo(145, 45);
    release();
    expect(order()).toEqual(["a", "b", "c"]);
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("keeps keys from the grip while a pointer drag is active", () => {
    placeTiles();
    const { onReorder } = renderGallery();
    press(grip("a.jpg"), 45, 45);
    moveTo(50, 45);
    fireEvent.keyDown(grip("a.jpg"), { key: "ArrowRight" });
    expect(order()).toEqual(["a", "b", "c"]);
    expect(live().textContent).toBe("a.jpg picked up, position 1 of 3.");
    fireEvent.keyDown(grip("a.jpg"), { key: "Escape" });
    expect(live().textContent).toBe("Reorder cancelled. a.jpg is back at position 1 of 3.");
    release();
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("ignores a pointer drag that starts during a keyboard grab", () => {
    placeTiles();
    const { onReorder } = renderGallery();
    fireEvent.keyDown(grip("a.jpg"), { key: "Enter" });
    const announced = live().textContent;
    expect(announced).toBe("a.jpg picked up, position 1 of 3.");
    const focused = document.activeElement;
    press(grip("b.jpg"), 145, 45);
    moveTo(245, 45);
    expect(order()).toEqual(["a", "b", "c"]);
    expect(live().textContent).toBe(announced);
    expect(document.activeElement).toBe(focused);
    release();
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("calls nothing after the gallery unmounts mid-drag", () => {
    placeTiles();
    const { onReorder, unmount } = renderGallery();
    press(grip("a.jpg"), 45, 45);
    moveTo(50, 45);
    moveTo(245, 45);
    unmount();
    expect(() => {
      moveTo(145, 45);
      release();
      fireEvent.pointerCancel(window);
    }).not.toThrow();
    expect(onReorder).not.toHaveBeenCalled();
  });
});
