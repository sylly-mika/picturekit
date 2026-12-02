import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent, type UserEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PictureEditor } from "./PictureEditor.js";
import { deferred, mediaObject, PICTURE_KINDS } from "./core/testHelpers.js";
import type { PictureEditorProps, PictureSaveResult } from "./types.js";

const SAVED = { ok: true as const, picture: mediaObject({ kind: "product_photo" }) };

function saving() {
  return vi.fn<(patch: unknown) => Promise<PictureSaveResult>>(() => Promise.resolve(SAVED));
}

function editor(overrides: Partial<PictureEditorProps> = {}) {
  return (
    <PictureEditor
      picture={mediaObject({ kind: "product_photo" })}
      api={{ get: vi.fn(), download: vi.fn(() => new Promise<never>(() => {})) }}
      kinds={PICTURE_KINDS}
      places={[]}
      canWrite
      renditions={null}
      save={saving()}
      onKind={vi.fn()}
      onClose={vi.fn()}
      initialMode="advanced"
      {...overrides}
    />
  );
}

const panel = () => within(document.querySelector<HTMLElement>("section.pk-inspector")!);
const framing = () => screen.getByRole("group", { name: "Framing mode" });
const framingPressed = () => within(framing()).getByRole("button", { pressed: true }).textContent;
const status = () => document.querySelector(".pk-framing-status")?.textContent;
const dimensionsOpen = () => document.querySelector<HTMLDetailsElement>("details.pk-fold")?.open ?? false;

async function patch(user: UserEvent, save: ReturnType<typeof saving>) {
  await user.click(screen.getByRole("button", { name: "Save" }));
  return save.mock.calls[0][0];
}

function expectAllLocked() {
  for (const button of panel().getAllByRole("button")) expect(button).toBeDisabled();
  for (const input of panel().getAllByRole("spinbutton")) expect(input).toBeDisabled();
}

const frame = (name: string) => screen.getByLabelText(name);
const EDIT_URL = "https://img.test/edit";

function stubEditSource(alpha: number) {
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

async function ready() {
  await waitFor(() => expect(document.querySelector(".pk-picture")).not.toBeNull());
  await act(async () => {});
}

async function readyFrame() {
  await ready();
  await waitFor(() => expect(document.querySelector("[data-pk-crop]")).not.toBeNull());
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Element.prototype.scrollIntoView = vi.fn();
});

describe("crop inspector", () => {
  it.each([
    { kind: "product_photo" as const, value: "Product photo · 1:1", minimum: "Minimum 1200 × 1200 px" },
    { kind: "content_image" as const, value: "Content image · Free crop", minimum: "Minimum 800 px wide" },
    { kind: "document" as const, value: "Document · Free crop", minimum: null },
  ])("shows the shape of a $kind picture", ({ kind, value, minimum }) => {
    render(editor({ picture: mediaObject({ kind }) }));
    expect(document.querySelector(".pk-shape-value")?.textContent).toBe(value);
    const minimums = Array.from(document.querySelectorAll("p.pk-muted"), (p) => p.textContent ?? "").filter((text) =>
      text.startsWith("Minimum"),
    );
    expect(minimums).toEqual(minimum === null ? [] : [minimum]);
  });

  it("shows only Free crop when the kind is not in the list", () => {
    render(editor({ kinds: [] }));
    expect(document.querySelector(".pk-shape-value")?.textContent).toBe("Free crop");
  });

  it.each([
    {
      name: "a picture with no saved crop",
      crop: null,
      pressedName: "Automatic",
      text: "Automatic crop · 800 × 800 px",
      hint: "The shop crops to the centre by default.",
      reset: false,
    },
    {
      name: "a saved fit",
      crop: { left: 0, top: -200, width: 1200, height: 1200 },
      pressedName: "Fit whole picture",
      text: "Fit whole picture · 1200 × 1200 px",
      hint: "Keeps the entire photo with white padding.",
      reset: true,
    },
    {
      name: "a saved custom crop",
      crop: { left: 100, top: 0, width: 800, height: 800 },
      pressedName: "Custom crop",
      text: "Custom crop · 800 × 800 px",
      hint: "Drag the frame or a corner to adjust it.",
      reset: true,
    },
  ])("marks the framing of $name", ({ crop, pressedName, text, hint, reset }) => {
    render(editor({ picture: mediaObject({ kind: "product_photo", crop }) }));
    expect(framingPressed()).toBe(pressedName);
    expect(status()).toBe(text);
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset crop" }) !== null).toBe(reset);
  });

  it("offers only Automatic when the picture has no width", () => {
    render(editor({ picture: mediaObject({ kind: "product_photo", width: null }) }));
    expect(framingPressed()).toBe("Automatic");
    expect(status()).toBe("Automatic crop");
    expect(within(framing()).getByRole("button", { name: "Custom crop" })).toBeDisabled();
    expect(within(framing()).getByRole("button", { name: "Fit whole picture" })).toBeDisabled();
  });

  it.each([
    { name: "a 1200 × 800 product photo", kind: "product_photo" as const, width: 1200, height: 800, enabled: true },
    { name: "a product photo already square", kind: "product_photo" as const, width: 1000, height: 1000, enabled: false },
    { name: "a content image", kind: "content_image" as const, width: 1200, height: 800, enabled: false },
  ])("offers Fit whole picture only when it adds space: $name", ({ kind, width, height, enabled }) => {
    render(editor({ picture: mediaObject({ kind, width, height }) }));
    const fit = within(framing()).getByRole("button", { name: "Fit whole picture" });
    expect(fit.hasAttribute("disabled")).toBe(!enabled);
  });

  it("fits the whole picture as one undo step and saves it", async () => {
    const user = userEvent.setup();
    const save = saving();
    render(
      editor({
        save,
        picture: mediaObject({
          kind: "product_photo",
          crop: { left: 100, top: 0, width: 800, height: 800 },
          focal_x: 30,
          focal_y: 40,
        }),
      }),
    );
    await user.click(within(framing()).getByRole("button", { name: "Fit whole picture" }));
    expect(framingPressed()).toBe("Fit whole picture");
    expect(status()).toBe("Fit whole picture · 1200 × 1200 px");
    await user.click(
      within(screen.getByRole("group", { name: "Edit history" })).getByRole("button", { name: "Undo" }),
    );
    expect(framingPressed()).toBe("Custom crop");
    await user.click(within(framing()).getByRole("button", { name: "Fit whole picture" }));
    expect(await patch(user, save)).toEqual({
      crop: { left: 0, top: -200, width: 1200, height: 1200 },
      focal_x: null,
      focal_y: null,
    });
  });

  it("starts a custom crop and resets it", async () => {
    const user = userEvent.setup();
    render(editor());
    await user.click(within(framing()).getByRole("button", { name: "Custom crop" }));
    expect(framingPressed()).toBe("Custom crop");
    expect(status()).toBe("Custom crop · 800 × 800 px");
    await user.click(screen.getByRole("button", { name: "Reset crop" }));
    expect(framingPressed()).toBe("Automatic");
    expect(screen.queryByRole("button", { name: "Reset crop" })).toBeNull();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("shows the saved crop sides and the aspect note under Crop dimensions", async () => {
    const user = userEvent.setup();
    render(
      editor({ picture: mediaObject({ kind: "product_photo", crop: { left: 200, top: 0, width: 800, height: 800 } }) }),
    );
    await user.click(panel().getByText("Crop dimensions"));
    expect(dimensionsOpen()).toBe(true);
    expect(screen.getByLabelText("Left (px)")).toHaveValue(200);
    expect(screen.getByLabelText("Top (px)")).toHaveValue(0);
    expect(screen.getByLabelText("Width (px)")).toHaveValue(800);
    expect(screen.getByLabelText("Height (px)")).toHaveValue(800);
    expect(screen.getByText("Changing either side keeps the 1:1 shape.")).toBeInTheDocument();
  });

  it("draws the Crop dimensions chevron as a 16px SVG path in its own disclosure", () => {
    render(
      editor({ picture: mediaObject({ kind: "product_photo", crop: { left: 200, top: 0, width: 800, height: 800 } }) }),
    );
    const chevron = document.querySelector("details.pk-dimensions > summary > svg");
    expect(chevron?.querySelector("path")?.getAttribute("d")).toBe("m6 9 6 6 6-6");
  });

  it.each([
    { field: "Width (px)", type: "600{Enter}", notice: null, crop: { left: 200, top: 0, width: 600, height: 600 } },
    { field: "Height (px)", type: "600{Tab}", notice: null, crop: { left: 200, top: 0, width: 600, height: 600 } },
    {
      field: "Left (px)",
      type: "1000{Enter}",
      notice: "Left must be at most 400 px. The nearest value was used.",
      crop: { left: 400, top: 0, width: 800, height: 800 },
    },
    {
      field: "Width (px)",
      type: "10{Enter}",
      notice: "Width must be at least 16 px. The nearest value was used.",
      crop: { left: 200, top: 0, width: 16, height: 16 },
    },
  ])("commits $field typed as $type", async ({ field, type, notice, crop }) => {
    const user = userEvent.setup();
    const save = saving();
    render(
      editor({ save, picture: mediaObject({ kind: "product_photo", crop: { left: 200, top: 0, width: 800, height: 800 } }) }),
    );
    await user.click(panel().getByText("Crop dimensions"));
    const input = screen.getByLabelText(field);
    await user.clear(input);
    await user.type(input, type);
    expect(await patch(user, save)).toMatchObject({ crop });
    expect(input).toHaveAccessibleDescription(notice ?? "");
  });

  it("sets Width to the largest allowed value and says so", async () => {
    const user = userEvent.setup();
    const save = saving();
    render(
      editor({ save, picture: mediaObject({ kind: "product_photo", crop: { left: 200, top: 0, width: 600, height: 600 } }) }),
    );
    await user.click(panel().getByText("Crop dimensions"));
    const input = screen.getByLabelText("Width (px)");
    await user.clear(input);
    await user.type(input, "5000{Enter}");
    expect(await patch(user, save)).toMatchObject({ crop: { left: 200, top: 0, width: 800, height: 800 } });
    expect(input).toHaveAccessibleDescription("Width must be at most 800 px. The nearest value was used.");
  });

  it("clears the nearest-value notice on the next valid edit", async () => {
    const user = userEvent.setup();
    render(
      editor({ picture: mediaObject({ kind: "product_photo", crop: { left: 200, top: 0, width: 800, height: 800 } }) }),
    );
    await user.click(panel().getByText("Crop dimensions"));
    const input = screen.getByLabelText("Width (px)");
    await user.clear(input);
    await user.type(input, "10{Enter}");
    expect(input).toHaveAccessibleDescription("Width must be at least 16 px. The nearest value was used.");
    await user.clear(input);
    await user.type(input, "600{Enter}");
    expect(input).toHaveAccessibleDescription("");
  });

  it("sets Width from the locked aspect when Height is typed", async () => {
    const user = userEvent.setup();
    const save = saving();
    render(
      editor({ save, picture: mediaObject({ kind: "category_image", crop: { left: 200, top: 0, width: 800, height: 600 } }) }),
    );
    await user.click(panel().getByText("Crop dimensions"));
    const input = screen.getByLabelText("Height (px)");
    await user.clear(input);
    await user.type(input, "300{Enter}");
    expect(await patch(user, save)).toMatchObject({ crop: { left: 200, top: 0, width: 400, height: 300 } });
  });

  it("restores a cleared side without a draft change", async () => {
    const user = userEvent.setup();
    render(
      editor({ picture: mediaObject({ kind: "product_photo", crop: { left: 200, top: 0, width: 800, height: 800 } }) }),
    );
    await user.click(panel().getByText("Crop dimensions"));
    const input = screen.getByLabelText("Width (px)");
    await user.clear(input);
    await user.tab();
    expect(input).toHaveValue(800);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("hides Crop dimensions while the crop fits the whole picture", () => {
    render(
      editor({ picture: mediaObject({ kind: "product_photo", crop: { left: 0, top: -200, width: 1200, height: 1200 } }) }),
    );
    expect(framingPressed()).toBe("Fit whole picture");
    expect(panel().queryByText("Crop dimensions")).toBeNull();
  });

  it.each([
    {
      name: "an automatic crop",
      button: "Rotate right 90°",
      expected: { rotation: 90, crop: null, focal_x: null, focal_y: null },
    },
    {
      name: "an automatic crop turned left",
      button: "Rotate left 90°",
      expected: { rotation: 270, crop: null, focal_x: null, focal_y: null },
    },
  ])("turns the picture and clears the crop for $name", async ({ button, expected }) => {
    const user = userEvent.setup();
    const save = saving();
    render(editor({ save }));
    await user.click(panel().getByRole("button", { name: button }));
    expect(await patch(user, save)).toEqual(expected);
  });

  it("refits a custom crop to the turned frame", async () => {
    const user = userEvent.setup();
    const save = saving();
    render(
      editor({ save, picture: mediaObject({ kind: "product_photo", crop: { left: 100, top: 0, width: 800, height: 800 } }) }),
    );
    await user.click(panel().getByRole("button", { name: "Rotate right 90°" }));
    expect(await patch(user, save)).toMatchObject({ crop: { left: 0, top: 200, width: 800, height: 800 } });
  });

  it("keeps a fit crop fitting the turned picture", async () => {
    const user = userEvent.setup();
    const save = saving();
    render(
      editor({ save, picture: mediaObject({ kind: "product_photo", crop: { left: 0, top: -200, width: 1200, height: 1200 } }) }),
    );
    await user.click(panel().getByRole("button", { name: "Rotate right 90°" }));
    expect(framingPressed()).toBe("Fit whole picture");
    expect(await patch(user, save)).toMatchObject({ crop: { left: -200, top: 0, width: 1200, height: 1200 } });
  });

  it("mirrors the crop and focus on Flip horizontal", async () => {
    const user = userEvent.setup();
    const save = saving();
    render(
      editor({
        save,
        picture: mediaObject({
          kind: "product_photo",
          crop: { left: 100, top: 0, width: 800, height: 800 },
          focal_x: 30,
          focal_y: 40,
        }),
      }),
    );
    await user.click(panel().getByRole("button", { name: "Flip horizontal" }));
    expect(panel().getByRole("button", { name: "Flip horizontal" })).toHaveAttribute("aria-pressed", "true");
    expect(await patch(user, save)).toMatchObject({
      flip: true,
      crop: { left: 300, top: 0, width: 800, height: 800 },
      focal_x: 70,
      focal_y: 40,
    });
  });

  it("turns the picture half way and mirrors the crop and focus on Flip vertical", async () => {
    const user = userEvent.setup();
    const save = saving();
    render(
      editor({
        save,
        picture: mediaObject({
          kind: "product_photo",
          crop: { left: 100, top: 0, width: 800, height: 800 },
          focal_x: 30,
          focal_y: 40,
        }),
      }),
    );
    await user.click(panel().getByRole("button", { name: "Flip vertical" }));
    expect(panel().getByRole("button", { name: "Flip horizontal" })).toHaveAttribute("aria-pressed", "true");
    expect(await patch(user, save)).toMatchObject({
      rotation: 180,
      flip: true,
      crop: { left: 100, top: 0, width: 800, height: 800 },
      focal_x: 30,
      focal_y: 60,
    });
  });

  it("shows the Simple crop panel and its one link to Advanced", async () => {
    const user = userEvent.setup();
    render(
      editor({
        initialMode: "simple",
        picture: mediaObject({ kind: "product_photo", crop: { left: 100, top: 0, width: 800, height: 800 } }),
      }),
    );
    const inspector = panel();
    expect(inspector.getByRole("heading", { name: "Shape" })).toBeInTheDocument();
    expect(inspector.getByRole("heading", { name: "Rotate" })).toBeInTheDocument();
    expect(inspector.getByRole("button", { name: "Rotate left 90°" }).textContent).toBe("Left 90°");
    expect(inspector.getByRole("button", { name: "Rotate right 90°" }).textContent).toBe("Right 90°");
    expect(inspector.getByRole("button", { name: "Reset crop" })).toBeInTheDocument();
    expect(inspector.getByRole("button", { name: "Crop dimensions in Advanced" })).toBeInTheDocument();
    expect(inspector.queryByRole("button", { name: "Flip horizontal" })).toBeNull();
    expect(inspector.queryByRole("slider")).toBeNull();
    expect(inspector.queryByRole("combobox")).toBeNull();
    expect(inspector.queryByText("Crop dimensions")).toBeNull();
    await user.click(inspector.getByRole("button", { name: "Crop dimensions in Advanced" }));
    expect(screen.getByRole("button", { name: "Advanced", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crop", pressed: true })).toBeInTheDocument();
    expect(dimensionsOpen()).toBe(true);
    expect(screen.getByLabelText("Left (px)")).toHaveValue(100);
  });

  it("leaves out the Simple actions row while the crop is automatic", () => {
    render(editor({ initialMode: "simple", picture: mediaObject({ kind: "product_photo" }) }));
    expect(panel().getByRole("heading", { name: "Shape" })).toBeInTheDocument();
    expect(document.querySelector(".pk-framing-actions")).toBeNull();
  });

  it("shows the crop inspector only under Crop", async () => {
    const user = userEvent.setup();
    render(editor());
    expect(screen.getByRole("heading", { name: "Shape" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    expect(screen.queryByRole("heading", { name: "Shape" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Simple" }));
    expect(screen.getByRole("heading", { name: "Shape" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Advanced" }));
    expect(screen.queryByRole("heading", { name: "Shape" })).toBeNull();
  });

  it("disables the crop controls while read-only", async () => {
    const user = userEvent.setup();
    render(editor({ canWrite: false }));
    await user.click(panel().getByText("Crop dimensions"));
    expect(dimensionsOpen()).toBe(true);
    expectAllLocked();
  });

  it("disables the crop controls while a save is pending", async () => {
    const user = userEvent.setup();
    const pending = deferred<PictureSaveResult>();
    render(editor({ save: vi.fn<(patch: unknown) => Promise<PictureSaveResult>>(() => pending.promise) }));
    await user.click(panel().getByRole("button", { name: "Rotate right 90°" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(panel().getByText("Crop dimensions"));
    expect(dimensionsOpen()).toBe(true);
    expectAllLocked();
  });
});

describe("kind, straighten and small crop controls", () => {
  const CROP_16 = { left: 0, top: 0, width: 16, height: 16 };

  async function openKind(user: UserEvent): Promise<HTMLElement> {
    await user.click(screen.getByRole("button", { name: "Details" }));
    return within(screen.getByRole("region", { name: "Details" })).getByRole("combobox", { name: "Kind" });
  }

  it("shows the kind in the Details panel, not the crop inspector", async () => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject({ kind: "content_image" }) }));
    expect(panel().queryByRole("combobox", { name: "Kind" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Details" }));
    expect(within(screen.getByRole("region", { name: "Details" })).getByRole("combobox", { name: "Kind" })).toHaveValue(
      "content_image",
    );
  });

  it("changes the kind at once on a saved draft", async () => {
    const user = userEvent.setup();
    const onKind = vi.fn(async () => ({ ok: true as const, picture: mediaObject({ kind: "product_photo" }) }));
    render(editor({ picture: mediaObject({ kind: "content_image" }), onKind }));
    const select = await openKind(user);
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Product photo",
      "Category image",
      "Banner",
      "Content image",
    ]);
    await user.selectOptions(select, "Product photo");
    expect(onKind.mock.calls).toEqual([["product_photo"]]);
    expect(document.querySelector(".pk-shape-value")?.textContent).toBe("Product photo · 1:1");
    expect(select).toHaveValue("product_photo");
  });

  it("locks the kind while the draft has changes", async () => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject({ kind: "content_image" }) }));
    await user.click(panel().getByRole("button", { name: "Rotate right 90°" }));
    const select = await openKind(user);
    expect(select).toBeDisabled();
    expect(select).toHaveAccessibleDescription("Save or undo your changes before you change the kind.");
    await user.click(screen.getByRole("button", { name: "Back to editing" }));
    await user.click(
      within(screen.getByRole("group", { name: "Edit history" })).getByRole("button", { name: "Undo" }),
    );
    const reopened = await openKind(user);
    expect(reopened).toBeEnabled();
    expect(reopened).not.toHaveAttribute("aria-describedby");
  });

  it.each([
    {
      reason: "a refusal",
      onKind: () => Promise.resolve({ ok: false as const, status: 422 as const, message: "Kind not allowed." }),
      text: "The kind did not change. Kind not allowed.",
    },
    {
      reason: "a failed request",
      onKind: () => Promise.reject(new Error("unavailable")),
      text: "The kind did not change.",
    },
  ])("keeps the kind when the change fails with $reason", async ({ onKind, text }) => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject({ kind: "content_image" }), onKind: vi.fn(onKind) }));
    const select = await openKind(user);
    await user.selectOptions(select, "Product photo");
    expect((await screen.findByRole("alert")).textContent).toBe(text);
    expect(select).toHaveValue("content_image");
    expect(document.querySelector(".pk-shape-value")?.textContent).toBe("Content image · Free crop");
    expect(select).toBeEnabled();
  });

  it("hides the kind and angle in Simple mode", () => {
    render(editor({ initialMode: "simple" }));
    expect(screen.queryByRole("combobox", { name: "Kind" })).toBeNull();
    expect(screen.queryByRole("slider", { name: "Straighten in degrees" })).toBeNull();
  });

  it("hides the kind for a document", () => {
    render(editor({ picture: mediaObject({ kind: "document" }) }));
    expect(screen.queryByRole("combobox", { name: "Kind" })).toBeNull();
  });

  it("disables the kind and angle while read-only", async () => {
    const user = userEvent.setup();
    render(editor({ canWrite: false }));
    expect(screen.getByRole("slider", { name: "Straighten in degrees" })).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: "Straighten (°)" })).toBeDisabled();
    expect(await openKind(user)).toBeDisabled();
  });

  it("disables the kind and angle while a save is pending", async () => {
    const user = userEvent.setup();
    const pending = deferred<PictureSaveResult>();
    render(editor({ save: vi.fn<(patch: unknown) => Promise<PictureSaveResult>>(() => pending.promise) }));
    await user.click(panel().getByRole("button", { name: "Rotate right 90°" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("slider", { name: "Straighten in degrees" })).toBeDisabled();
    expect(screen.getByRole("spinbutton", { name: "Straighten (°)" })).toBeDisabled();
  });

  it.each([
    { typed: "12.34{Enter}", field: 12.3, slider: "12.3", dirty: true },
    { typed: "-60{Tab}", field: -45, slider: "-45", dirty: true },
    { typed: "{Tab}", field: 0, slider: "0", dirty: false },
  ])("types the angle $typed", async ({ typed, field, slider, dirty }) => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject({ kind: "product_photo" }) }));
    const input = screen.getByRole("spinbutton", { name: "Straighten (°)" });
    await user.clear(input);
    await user.type(input, typed);
    expect(input).toHaveValue(field);
    expect(screen.getByRole("slider", { name: "Straighten in degrees" })).toHaveValue(slider);
    const save = screen.getByRole("button", { name: "Save" });
    if (dirty) expect(save).toBeEnabled();
    else expect(save).toBeDisabled();
  });

  it.each([
    { name: "the slider", role: "slider" as const, label: "Straighten in degrees" },
    { name: "the field", role: "spinbutton" as const, label: "Straighten (°)" },
  ])("steps the angle by keys on $name as one undo step", async ({ role, label }) => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject({ kind: "product_photo" }) }));
    const input = screen.getByRole(role, { name: label });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.keyDown(input, { key: "ArrowUp", shiftKey: true });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(screen.getByRole("spinbutton", { name: "Straighten (°)" })).toHaveValue(1);
    await user.click(
      within(screen.getByRole("group", { name: "Edit history" })).getByRole("button", { name: "Undo" }),
    );
    expect(screen.getByRole("spinbutton", { name: "Straighten (°)" })).toHaveValue(0);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it.each([
    {
      name: "a custom crop",
      crop: { left: 200, top: 0, width: 800, height: 800 },
      expected: { left: 279, top: 0, width: 642, height: 642 },
    },
    { name: "no crop", crop: null, expected: null },
  ])("keeps the crop inside the straightened frame for $name", async ({ crop, expected }) => {
    const user = userEvent.setup();
    const save = saving();
    render(editor({ save, picture: mediaObject({ kind: "product_photo", crop }) }));
    fireEvent.change(screen.getByRole("slider", { name: "Straighten in degrees" }), { target: { value: "10" } });
    expect(await patch(user, save)).toMatchObject({ straighten: 10, crop: expected });
  });

  it("keeps a fit crop fitting the straightened frame", async () => {
    const user = userEvent.setup();
    const save = saving();
    render(
      editor({ save, picture: mediaObject({ kind: "product_photo", crop: { left: 0, top: -200, width: 1200, height: 1200 } }) }),
    );
    fireEvent.change(screen.getByRole("slider", { name: "Straighten in degrees" }), { target: { value: "10" } });
    expect(framingPressed()).toBe("Fit whole picture");
    expect(await patch(user, save)).toMatchObject({
      straighten: 10,
      crop: { left: 0, top: -161, width: 963, height: 963 },
    });
  });

  it("rechecks the fade when Crop dimensions opens and closes", async () => {
    const user = userEvent.setup();
    render(editor());
    const inspector = document.querySelector<HTMLElement>("section.pk-inspector")!;
    const fade = document.querySelector<HTMLElement>(".pk-inspector-fade")!;
    let scrollHeight = 400;
    Object.defineProperties(inspector, {
      clientHeight: { configurable: true, get: () => 400 },
      scrollTop: { configurable: true, get: () => 0 },
      scrollHeight: { configurable: true, get: () => scrollHeight },
    });
    const scrolled: Element[] = [];
    const scroll = vi.fn(function (this: Element) {
      scrolled.push(this);
    });
    Element.prototype.scrollIntoView = scroll;
    expect(fade.hidden).toBe(true);
    scrollHeight = 900;
    await user.click(panel().getByText("Crop dimensions"));
    expect(fade.hidden).toBe(false);
    expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
    expect(scrolled).toEqual([document.querySelector("details.pk-fold")]);
    scrollHeight = 400;
    await user.click(panel().getByText("Crop dimensions"));
    expect(fade.hidden).toBe(true);
    expect(scrolled).toHaveLength(1);
  });

  it.each([
    { name: "a transparent fill", alpha: 0, overrides: {}, text: "Keeps the entire photo with transparent padding." },
    { name: "a white fill", alpha: 255, overrides: {}, text: "Keeps the entire photo with white padding." },
    {
      name: "a whitened background",
      alpha: 0,
      overrides: { whiten_background: true, whiten_tolerance: 32 },
      text: "Keeps the entire photo with white padding.",
    },
  ])("says how Fit pads a picture with $name", async ({ alpha, overrides, text }) => {
    const api = stubEditSource(alpha);
    render(
      editor({
        api,
        picture: mediaObject({
          kind: "product_photo",
          edit_source_ready: true,
          crop: { left: 0, top: -200, width: 1200, height: 1200 },
          ...overrides,
        }),
      }),
    );
    await ready();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it.each([
    { name: "a 16 px frame", crop: CROP_16, touch: false, compact: true },
    { name: "an 800 px frame", crop: { left: 200, top: 0, width: 800, height: 800 }, touch: false, compact: false },
    { name: "a 240 px frame", crop: { left: 0, top: 0, width: 240, height: 240 }, touch: false, compact: false },
    { name: "a 240 px frame on touch", crop: { left: 0, top: 0, width: 240, height: 240 }, touch: true, compact: true },
  ])("shows compact controls for $name", async ({ crop, touch, compact }) => {
    if (touch) {
      vi.stubGlobal(
        "matchMedia",
        vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })),
      );
    }
    const api = stubEditSource(255);
    render(editor({ api, picture: mediaObject({ kind: "product_photo", edit_source_ready: true, crop }) }));
    await readyFrame();
    await waitFor(() => expect(screen.queryByRole("group", { name: "Small crop controls" }) !== null).toBe(compact));
    if (compact) expect(document.querySelectorAll(".pk-crop-grip")).toHaveLength(0);
    else expect(document.querySelectorAll(".pk-crop-grip").length).toBeGreaterThan(0);
  });

  it("gives every announced button in the crop stage a tab stop", async () => {
    const user = userEvent.setup();
    const api = stubEditSource(255);
    render(editor({ api, picture: mediaObject({ kind: "product_photo", edit_source_ready: true, crop: { left: 0, top: 0, width: 16, height: 16 } }) }));
    await readyFrame();
    await screen.findByRole("group", { name: "Small crop controls" });
    await user.click(screen.getByRole("button", { name: "Resize crop" }));
    await waitFor(() => expect(document.querySelector(".pk-compact-resize")).not.toBeNull());
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-pk-crop] button"));
    for (const button of buttons.filter((b) => b.getAttribute("aria-hidden") !== "true")) expect(button.tabIndex).toBeGreaterThanOrEqual(0);
  });

  it("arms Resize crop and shows the glyph", async () => {
    const user = userEvent.setup();
    const api = stubEditSource(255);
    render(editor({ api, picture: mediaObject({ kind: "product_photo", edit_source_ready: true, crop: CROP_16 }) }));
    await readyFrame();
    await screen.findByRole("group", { name: "Small crop controls" });
    const move = screen.getByRole("button", { name: "Move crop" });
    const resize = screen.getByRole("button", { name: "Resize crop" });
    expect(move).toHaveAttribute("aria-pressed", "true");
    expect(resize).toHaveAttribute("aria-pressed", "false");
    expect(frame("Crop frame, move with arrow keys")).toBeInTheDocument();
    expect(screen.queryByLabelText("Resize crop from bottom right")).toBeNull();
    await user.click(resize);
    expect(resize).toHaveAttribute("aria-pressed", "true");
    expect(move).toHaveAttribute("aria-pressed", "false");
    expect(frame("Crop frame, resize with arrow keys")).toBeInTheDocument();
    expect(screen.getByLabelText("Resize crop from bottom right")).toHaveAttribute("tabindex", "-1");
  });

  it.each([
    { name: "moves by 1 px in move mode", mode: "Move crop", key: { key: "ArrowRight" }, expected: { left: 1, top: 0, width: 16, height: 16 } },
    { name: "resizes by 1 px in resize mode", mode: "Resize crop", key: { key: "ArrowRight" }, expected: { left: 0, top: 0, width: 17, height: 17 } },
    {
      name: "resizes by 10 px with Shift in resize mode",
      mode: "Resize crop",
      key: { key: "ArrowDown", shiftKey: true },
      expected: { left: 0, top: 0, width: 26, height: 26 },
    },
  ])("nudges a small frame: $name", async ({ mode, key, expected }) => {
    const user = userEvent.setup();
    const save = saving();
    const api = stubEditSource(255);
    render(editor({ api, save, picture: mediaObject({ kind: "product_photo", edit_source_ready: true, crop: CROP_16 }) }));
    await readyFrame();
    await screen.findByRole("group", { name: "Small crop controls" });
    if (mode === "Resize crop") await user.click(screen.getByRole("button", { name: "Resize crop" }));
    fireEvent.keyDown(
      frame(mode === "Move crop" ? "Crop frame, move with arrow keys" : "Crop frame, resize with arrow keys"),
      key,
    );
    expect(await patch(user, save)).toMatchObject({ crop: expected });
  });

  it("resizes the small frame from the glyph", async () => {
    const user = userEvent.setup();
    const save = saving();
    const api = stubEditSource(255);
    render(editor({ api, save, picture: mediaObject({ kind: "product_photo", edit_source_ready: true, crop: CROP_16 }) }));
    await readyFrame();
    await user.click(await screen.findByRole("button", { name: "Resize crop" }));
    const glyph = screen.getByLabelText("Resize crop from bottom right");
    fireEvent.pointerDown(glyph, { clientX: 5, clientY: 5, pointerId: 1 });
    fireEvent.pointerMove(glyph, { clientX: 35, clientY: 35, pointerId: 1 });
    fireEvent.pointerUp(glyph, { clientX: 35, clientY: 35, pointerId: 1 });
    expect(await patch(user, save)).toMatchObject({ crop: { left: 0, top: 0, width: 116, height: 116 } });
  });

  it("disables the compact toggles while read-only", async () => {
    const api = stubEditSource(255);
    render(editor({ api, canWrite: false, picture: mediaObject({ kind: "product_photo", edit_source_ready: true, crop: CROP_16 }) }));
    await readyFrame();
    await screen.findByRole("group", { name: "Small crop controls" });
    expect(screen.getByRole("button", { name: "Move crop" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Resize crop" })).toBeDisabled();
  });

  it("disables the compact toggles while a save is pending", async () => {
    const user = userEvent.setup();
    const pending = deferred<PictureSaveResult>();
    const api = stubEditSource(255);
    render(
      editor({
        api,
        save: vi.fn<(patch: unknown) => Promise<PictureSaveResult>>(() => pending.promise),
        picture: mediaObject({ kind: "product_photo", edit_source_ready: true, crop: CROP_16 }),
      }),
    );
    await readyFrame();
    await screen.findByRole("group", { name: "Small crop controls" });
    fireEvent.keyDown(frame("Crop frame, move with arrow keys"), { key: "ArrowRight" });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Move crop" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Resize crop" })).toBeDisabled();
  });
});

describe("zoom to crop", () => {
  const CROP_16 = { left: 0, top: 0, width: 16, height: 16 };

  async function zoomToCrop(user: UserEvent) {
    await user.click(screen.getByRole("button", { name: /^Zoom level/ }));
    const menu = within(screen.getByRole("group", { name: "Zoom and pan" }));
    await user.click(menu.getByRole("button", { name: "Zoom to crop" }));
  }

  async function openCropZoom() {
    const user = userEvent.setup();
    const api = stubEditSource(255);
    render(editor({ api, picture: mediaObject({ kind: "product_photo", edit_source_ready: true, crop: CROP_16 }) }));
    await readyFrame();
    await screen.findByRole("group", { name: "Small crop controls" });
    return user;
  }

  it("lists Zoom to crop right after Fit view", async () => {
    const user = await openCropZoom();
    await user.click(screen.getByRole("button", { name: /^Zoom level/ }));
    const items = within(screen.getByRole("group", { name: "Zoom and pan" })).getAllByRole("button");
    expect(items.slice(0, 2).map((item) => item.textContent)).toEqual(["Fit view", "Zoom to crop"]);
  });

  it("sets the scale so the crop fills the view", async () => {
    const user = await openCropZoom();
    await zoomToCrop(user);
    expect(screen.getByRole("button", { name: "Zoom level, 1500%" })).toBeInTheDocument();
    expect(document.querySelector<HTMLElement>(".pk-picture")!.style.width).toBe("18000px");
  });

  it("centres the crop in the view", async () => {
    const user = await openCropZoom();
    await zoomToCrop(user);
    const picture = document.querySelector<HTMLElement>(".pk-picture")!;
    const left = parseFloat(picture.style.left);
    const top = parseFloat(picture.style.top);
    expect(left + 8 * (parseFloat(picture.style.width) / 1200)).toBeCloseTo(300);
    expect(top + 8 * (parseFloat(picture.style.height) / 800)).toBeCloseTo(120);
  });

  it("returns to Fit view when the framing becomes the whole picture or Automatic", async () => {
    const user = await openCropZoom();
    await zoomToCrop(user);
    await user.click(within(framing()).getByRole("button", { name: "Fit whole picture" }));
    expect(screen.getByRole("button", { name: /^Zoom level, fit view at/ })).toBeInTheDocument();
    await zoomToCrop(user);
    await user.click(within(framing()).getByRole("button", { name: "Automatic" }));
    expect(screen.getByRole("button", { name: /^Zoom level, fit view at/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Zoom level/ }));
    expect(within(screen.getByRole("group", { name: "Zoom and pan" })).getByRole("button", { name: "Zoom to crop" })).toBeDisabled();
  });
});
