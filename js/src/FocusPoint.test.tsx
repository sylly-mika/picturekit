import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent, type UserEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PictureEditor } from "./PictureEditor.js";
import { mediaObject, PICTURE_KINDS } from "./core/testHelpers.js";
import type { PictureEditorProps, PictureRecord, PictureSaveResult } from "./types.js";

const EDIT_URL = "https://img.test/edit";
const THUMB: PictureEditorProps["places"][number] = {
  place: "thumb",
  labelKey: "Product page thumbnail",
  width: 72,
  height: 72,
  fit: "cover",
};
const SHOP_BANNER: PictureEditorProps["places"][number] = {
  place: "banner",
  labelKey: "Shop banner",
  width: 1600,
  height: 400,
  fit: "contain",
};
const HOME_BAND: PictureEditorProps["places"][number] = {
  place: "band",
  labelKey: "Home page band",
  width: 640,
  height: 200,
  fit: "cover",
};

function stubEditSource(alpha = 255) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new Blob(["x"]))));
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width: 1200, height: 800, close() {} })),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () =>
      ({
        drawImage() {},
        putImageData() {},
        createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        getImageData: (_x: number, _y: number, w: number, h: number) => {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let i = 0; i < data.length; i += 4) data.set([255, 255, 255, alpha], i);
          return { width: w, height: h, data };
        },
      }) as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const size = this.classList.contains("pk-viewport") ? { width: 600, height: 240 } : { width: 0, height: 0 };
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
  return {
    get: vi.fn(),
    download: vi.fn(async () => ({ url: EDIT_URL, expires_at: "2030-01-01T00:00:00Z", edit_source: true })),
  };
}

const SAVED = { ok: true as const, picture: mediaObject({ kind: "product_photo" }) };

function saving() {
  return vi.fn<(patch: unknown) => Promise<PictureSaveResult>>(() => Promise.resolve(SAVED));
}

async function ready() {
  await waitFor(() => expect(document.querySelector(".pk-picture")).not.toBeNull());
  await act(async () => {});
}

async function openFocus(overrides: Partial<PictureEditorProps> = {}, pictureOverrides: Partial<PictureRecord> = {}) {
  const user: UserEvent = userEvent.setup();
  const picture = mediaObject({
    kind: "product_photo",
    width: 1200,
    height: 800,
    orientation: 1,
    focal_x: 30,
    focal_y: 40,
    ...pictureOverrides,
  });
  const save = saving();
  render(
    <PictureEditor
      picture={picture}
      api={stubEditSource()}
      kinds={PICTURE_KINDS}
      places={[THUMB]}
      canWrite
      renditions={null}
      save={save}
      onKind={vi.fn()}
      onClose={vi.fn()}
      initialMode="advanced"
      {...overrides}
    />,
  );
  await ready();
  return { user, save };
}

const toggle = () => screen.getByRole("button", { name: /^(Set|Move) focus point$/ });
const target = () => screen.queryByRole("group", { name: "Place focus point" });
const line = () => document.querySelector('.pk-focus-section p[aria-live="polite"]')?.textContent;
const marker = () => document.querySelector<HTMLElement>("[data-pk-focus-marker]");
const checksButton = () => screen.getByRole("button", { name: /^Checks/ });
const boxes = () => within(screen.getByRole("region", { name: "Where it appears" })).queryAllByRole("figure");

function rectAt(left: number, top: number, width: number, height: number) {
  return () =>
    ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;
}

async function saveNow(user: UserEvent, save: ReturnType<typeof saving>) {
  await user.click(screen.getByRole("button", { name: "Save" }));
  return save.mock.calls[0][0];
}

describe("focus point", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("turns placing on and off in place of the crop area", async () => {
    const { user } = await openFocus();
    await waitFor(() => expect(document.querySelector("[data-pk-crop]")).not.toBeNull());
    await user.click(screen.getByRole("button", { name: "Move focus point" }));
    const cancel = screen.queryByRole("button", { name: "Cancel placement" });
    expect(cancel).toHaveAttribute("aria-pressed", "true");
    expect(target()).toHaveFocus();
    expect(screen.getByText("Select a point inside the frame.")).toBeInTheDocument();
    expect(document.querySelector("[data-pk-crop]")).toHaveAttribute("aria-hidden", "true");
    expect(document.querySelector(".pk-stage-caption")).not.toBeNull();
    await user.click(cancel as HTMLElement);
    expect(toggle()).toHaveAttribute("aria-pressed", "false");
    expect(target()).toBeNull();
    expect(document.querySelector("[data-pk-crop]")).not.toHaveAttribute("aria-hidden");
    expect(toggle()).toHaveTextContent("Move focus point");
  });

  it("keeps the place previews out of the focus inspector", async () => {
    await openFocus({}, { focal_x: 30, focal_y: 40 });
    expect(document.querySelectorAll(".pk-place")).toHaveLength(0);
  });

  it("titles the place boxes Where it appears in the Checks panel", async () => {
    const { user } = await openFocus({}, { focal_x: 30, focal_y: 40 });
    await user.click(checksButton());
    expect(screen.getByRole("heading", { name: "Where it appears" })).toBeInTheDocument();
  });

  it("draws the focus marker as a short round-ended crosshair with a ring", async () => {
    await openFocus({}, { focal_x: 30, focal_y: 40 });
    const paths = Array.from(marker()?.querySelectorAll("path") ?? []);
    expect(paths).toHaveLength(2);
    for (const path of paths) {
      expect(path.getAttribute("d")).toBe("M10 2v4m0 8v4M2 10h4m8 0h4M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0");
      expect(path.getAttribute("stroke-linecap")).toBe("round");
    }
  });

  it("sets X and Y in one two-column grid", async () => {
    await openFocus({}, { focal_x: 30, focal_y: 40 });
    const grid = document.querySelector(".pk-focus-section .pk-dim-grid");
    expect(grid?.querySelectorAll("input")).toHaveLength(2);
  });

  it("draws the focus icon on the toggle", async () => {
    await openFocus({}, { focal_x: 30, focal_y: 40 });
    expect(toggle().querySelector("svg")).not.toBeNull();
  });

  it("places the point where the picture is clicked", async () => {
    const { user, save } = await openFocus({}, { focal_x: null, focal_y: null });
    await user.click(screen.getByRole("button", { name: "Set focus point" }));
    const placing = target() as HTMLElement;
    placing.getBoundingClientRect = rectAt(10, 20, 400, 200);
    fireEvent.click(placing, { clientX: 134, clientY: 70 });
    expect(line()).toBe("Focus point: 31% across, 25% down");
    expect(marker()?.style.left).toBe("31%");
    expect(marker()?.style.top).toBe("25%");
    expect(toggle()).toHaveAttribute("aria-pressed", "false");
    expect(toggle()).toHaveFocus();
    expect(await saveNow(user, save)).toEqual({ focal_x: 31, focal_y: 25 });
  });

  it("measures a placed point from the top left of the crop frame", async () => {
    const { user } = await openFocus({}, { focal_x: null, focal_y: null, crop: { left: 300, top: 200, width: 600, height: 400 } });
    await user.click(screen.getByRole("button", { name: "Set focus point" }));
    const placing = target() as HTMLElement;
    placing.getBoundingClientRect = rectAt(0, 0, 1200, 800);
    fireEvent.click(placing, { clientX: 360, clientY: 240 });
    expect(line()).toBe("Focus point: 10% across, 10% down");
  });

  it("places the marker inside the crop frame", async () => {
    await openFocus({}, { focal_x: 30, focal_y: 40, crop: { left: 300, top: 200, width: 600, height: 400 } });
    expect(marker()?.style.left).toBe("40%");
    expect(marker()?.style.top).toBe("45%");
  });

  it("shows a candidate reticle where the pointer is while placing", async () => {
    const { user } = await openFocus({}, { focal_x: null, focal_y: null });
    await user.click(screen.getByRole("button", { name: "Set focus point" }));
    const placing = target() as HTMLElement;
    placing.getBoundingClientRect = rectAt(10, 20, 400, 200);
    fireEvent.mouseMove(placing, { clientX: 134, clientY: 70 });
    expect(marker()?.style.left).toBe("31%");
    expect(marker()?.style.top).toBe("25%");
    expect(target()).not.toBeNull();
  });

  it.each([
    ["ArrowRight", false, false, 30, "Focus point: 31% across, 40% down"],
    ["ArrowLeft", true, false, 30, "Focus point: 20% across, 40% down"],
    ["ArrowUp", false, false, 30, "Focus point: 30% across, 39% down"],
    ["ArrowDown", true, false, 30, "Focus point: 30% across, 50% down"],
    ["ArrowLeft", false, false, 0, "Focus point: 0% across, 40% down"],
    ["ArrowRight", false, true, 30, "Focus point: 30% across, 40% down"],
  ])("moves the point with %s (shift %s, ctrl %s) from x %s", async (key, shiftKey, ctrlKey, startX, expected) => {
    const { user } = await openFocus({}, { focal_x: startX, focal_y: 40 });
    await user.click(screen.getByRole("button", { name: "Move focus point" }));
    fireEvent.keyDown(target() as HTMLElement, { key, shiftKey, ctrlKey });
    expect(line()).toBe(expected);
    expect(target()).not.toBeNull();
  });

  it("makes a run of arrow presses one undo step", async () => {
    const { user } = await openFocus({}, { focal_x: 30, focal_y: 40 });
    await user.click(screen.getByRole("button", { name: "Move focus point" }));
    for (let i = 0; i < 3; i++) fireEvent.keyDown(target() as HTMLElement, { key: "ArrowRight" });
    expect(line()).toBe("Focus point: 33% across, 40% down");
    const history = screen.getByRole("group", { name: "Edit history" });
    await user.click(within(history).getByRole("button", { name: "Undo" }));
    expect(line()).toBe("Focus point: 30% across, 40% down");
    expect(within(history).getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  it.each(["Enter", " ", "Escape"])("ends placing on %s without closing the editor", async (key) => {
    const onClose = vi.fn();
    const { user } = await openFocus({ onClose }, { focal_x: 30, focal_y: 40 });
    await user.click(screen.getByRole("button", { name: "Move focus point" }));
    fireEvent.keyDown(target() as HTMLElement, { key });
    expect(target()).toBeNull();
    expect(toggle()).toHaveAttribute("aria-pressed", "false");
    expect(toggle()).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("names every key that ends placing in the keys hint", async () => {
    const { user } = await openFocus({}, { focal_x: 30, focal_y: 40 });
    await user.click(screen.getByRole("button", { name: "Move focus point" }));
    expect(target()).toHaveAccessibleDescription(
      "Arrow keys move the point by 1%, or by 10% with Shift. Enter or Space finishes.",
    );
  });

  it("clears the point", async () => {
    const { user, save } = await openFocus({}, { focal_x: 30, focal_y: 40 });
    await user.click(screen.getByRole("button", { name: "Clear focus point" }));
    expect(line()).toBe("No focus point: the shop keeps the middle of the picture in view.");
    expect(document.querySelector('.pk-focus-section p[aria-live="polite"]')).toHaveClass("pk-sr-only");
    expect(marker()).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear focus point" })).toBeNull();
    expect(screen.getByRole("button", { name: "Set focus point" })).toHaveFocus();
    expect(await saveNow(user, save)).toEqual({ focal_x: null, focal_y: null });
    await user.click(checksButton());
    expect(boxes()[0].querySelector("canvas")?.style.objectPosition).toBe("50% 50%");
  });

  it.each([
    ["64", "Enter", "64", "Focus point: 64% across, 40% down"],
    ["250", "blur", "100", "Focus point: 100% across, 40% down"],
    ["", "blur", "30", "Focus point: 30% across, 40% down"],
  ])("takes the typed value %s on %s", async (typed, commit, expectedValue, expectedLine) => {
    const { user } = await openFocus({}, { focal_x: 30, focal_y: 40 });
    const field = screen.getByRole("spinbutton", { name: "X (%)" }) as HTMLInputElement;
    await user.clear(field);
    if (typed) await user.type(field, typed);
    if (commit === "Enter") await user.keyboard("{Enter}");
    else await user.tab();
    expect(field.value).toBe(expectedValue);
    expect(line()).toBe(expectedLine);
  });

  it("follows the picture when it is flipped", async () => {
    const { user, save } = await openFocus(
      {},
      { focal_x: 30, focal_y: 40, crop: { left: 10, top: 20, width: 400, height: 300 } },
    );
    await user.click(screen.getByRole("button", { name: "Move focus point" }));
    await user.click(screen.getByRole("button", { name: /Flip horizontal/ }));
    expect(line()).toBe("Focus point: 70% across, 40% down");
    expect(parseFloat(marker()?.style.left ?? "")).toBeCloseTo(89.17, 2);
    expect(target()).not.toBeNull();
    expect(await saveNow(user, save)).toEqual({
      flip: true,
      crop: { left: 790, top: 20, width: 400, height: 300 },
      focal_x: 70,
      focal_y: 40,
    });
  });

  it.each(["saving", "read-only"])("locks the point while %s", async (state) => {
    const { user, save } = await openFocus({ canWrite: state !== "read-only" }, { focal_x: 30, focal_y: 40 });
    if (state === "saving") {
      save.mockImplementation(() => new Promise<never>(() => {}));
      await user.click(screen.getByRole("button", { name: "Move focus point" }));
      fireEvent.keyDown(target() as HTMLElement, { key: "ArrowRight" });
    }
    const before = line();
    if (state === "saving") await user.click(screen.getByRole("button", { name: "Save" }));
    expect(toggle()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Clear focus point" })).toBeDisabled();
    for (const name of ["X (%)", "Y (%)"]) expect(screen.getByRole("spinbutton", { name })).toBeDisabled();
    expect(target()).toBeNull();
    expect(marker()).not.toBeNull();
    expect(line()).toBe(before);
  });

  it.each([
    ["thumb only", [THUMB], 30, 40, ["Product page thumbnail"], "72px", "30% 40%"],
    ["cover among contain", [SHOP_BANNER, HOME_BAND], null, null, ["Home page band"], "640px", "50% 50%"],
  ])("shows the shop's cropped boxes for %s", async (_name, places, x, y, labels, width, position) => {
    const { user } = await openFocus({ places }, { focal_x: x, focal_y: y });
    await user.click(checksButton());
    expect(boxes().map((box) => box.textContent)).toEqual(labels);
    const canvas = boxes()[0].querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.style.width).toBe(width);
    expect(canvas.style.objectFit).toBe("cover");
    expect(canvas.style.objectPosition).toBe(position);
  });

  it("shows a note when no place crops by cover", async () => {
    const { user } = await openFocus({ places: [SHOP_BANNER] }, { focal_x: 30, focal_y: 40 });
    await user.click(checksButton());
    expect(boxes()).toHaveLength(0);
    expect(
      within(screen.getByRole("region", { name: "Where it appears" })).getByText(
        "The shop crops this kind of picture nowhere, so the focus point changes no box.",
      ),
    ).toBeInTheDocument();
  });

  it.each([
    [0, null, "0%", "0%", "100%", "100%"],
    [0, { left: 300, top: 200, width: 600, height: 400 }, "25%", "25%", "50%", "50%"],
    [90, { left: 200, top: 300, width: 400, height: 600 }, "25%", "25%", "50%", "50%"],
  ])(
    "frames the point inside the crop at rotation %s",
    async (rotation, crop, left, top, width, height) => {
      await openFocus({}, { rotation, crop });
      const frame = document.querySelector<HTMLElement>("[data-pk-focus-frame]");
      expect(frame?.style.left).toBe(left);
      expect(frame?.style.top).toBe(top);
      expect(frame?.style.width).toBe(width);
      expect(frame?.style.height).toBe(height);
    },
  );

  it("shows focus controls only with the Crop tool in Advanced", async () => {
    await openFocus({ initialMode: "simple" });
    expect(screen.queryByRole("button", { name: /^(Set|Move) focus point$/ })).toBeNull();
    expect(document.querySelector("[data-pk-focus-frame]")).toBeNull();
  });

  it("shows no focus controls with the Adjust tool", async () => {
    const { user } = await openFocus();
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    expect(screen.queryByRole("button", { name: /^(Set|Move) focus point$/ })).toBeNull();
    expect(document.querySelector("[data-pk-focus-frame]")).toBeNull();
  });

  it("ends placing when the tool changes and comes back", async () => {
    const { user } = await openFocus({}, { focal_x: 30, focal_y: 40 });
    await user.click(screen.getByRole("button", { name: "Move focus point" }));
    expect(target()).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    await user.click(screen.getByRole("button", { name: "Crop" }));
    expect(toggle()).toHaveAttribute("aria-pressed", "false");
    expect(target()).toBeNull();
  });
});
