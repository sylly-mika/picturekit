import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent, type UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PictureEditor } from "./PictureEditor.js";
import { deferred, MEDIA_SIGNED_URL, mediaObject, PICTURE_KINDS } from "./core/testHelpers.js";
import type { PictureEditorProps, PictureRecord, PictureSaveResult, PictureSourceApi } from "./types.js";

type Fill = (w: number, h: number) => Uint8ClampedArray;

const solid =
  (byte: number): Fill =>
  (w, h) => {
    const data = new Uint8ClampedArray(w * h * 4).fill(byte);
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    return data;
  };

const gradient: Fill = (w, h) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? 255 : (i * 37) % 256;
  return data;
};

const faint: Fill = (w, h) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) {
    const v = 200 + ((p * 7) % 21);
    data.set([v, v, v, 255], 4 * p);
  }
  return data;
};

let fill: Fill;
let draws: { data: Uint8ClampedArray }[];
let picture: PictureRecord;
let save: ReturnType<typeof vi.fn<(patch: unknown) => Promise<PictureSaveResult>>>;

const context = {
  imageSmoothingQuality: "",
  drawImage() {},
  getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: fill(w, h) }),
  createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  putImageData(image: { data: Uint8ClampedArray }) {
    draws.push(image);
  },
};

function sourceApi(): PictureSourceApi {
  return {
    get: vi.fn(async () => picture),
    download: vi.fn(async () => ({
      url: MEDIA_SIGNED_URL,
      expires_at: "2026-12-02T12:00:00Z",
      edit_source: true,
    })),
  };
}

function defaultSave() {
  return vi.fn<(patch: unknown) => Promise<PictureSaveResult>>(async (patch) => ({
    ok: true as const,
    picture: { ...picture, ...(patch as object) },
  }));
}

function editor(overrides: Partial<PictureEditorProps> = {}) {
  return (
    <PictureEditor
      picture={picture}
      api={sourceApi()}
      kinds={PICTURE_KINDS}
      places={[]}
      canWrite
      renditions={null}
      save={save}
      onKind={vi.fn()}
      onClose={vi.fn()}
      initialMode="advanced"
      {...overrides}
    />
  );
}

async function renderEditor(overrides: Partial<PictureEditorProps> = {}) {
  render(editor(overrides));
  await screen.findByRole("img", { name: "Edited" });
}

function panel() {
  return within(document.querySelector("section.pk-inspector") as HTMLElement);
}

function status() {
  return screen.getAllByRole("status").find((el) => el.classList.contains("pk-status"))?.textContent;
}

function note() {
  const el = document.querySelector("section.pk-inspector [aria-live='polite']");
  if (!el) throw new Error("the inspector has no polite note");
  return el.textContent ?? "";
}

function zeroPoint(slider: HTMLElement) {
  return (slider.closest(".pk-range-scale") as HTMLElement).style.getPropertyValue("--pk-zero");
}

describe("the Adjust and Background inspectors", () => {
  const rect = { width: 600, height: 240 };

  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    fill = solid(255);
    draws = [];
    picture = mediaObject({ kind: "product_photo", width: 64, height: 48 });
    save = defaultSave();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 200, blob: async () => new Blob([]) })),
    );
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 64, height: 48, close() {} })),
    );
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      window.setTimeout(() => callback(0), 0),
    );
    vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      context as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const { width, height } = this.classList.contains("pk-viewport") ? rect : { width: 0, height: 0 };
      return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON() {} } as DOMRect;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("saves one tone control on its own", async () => {
    const user: UserEvent = userEvent.setup();
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    fireEvent.change(panel().getByRole("slider", { name: "Brightness" }), { target: { value: "40" } });
    expect(panel().getByRole("spinbutton", { name: "Brightness value" })).toHaveValue(40);
    const contrast = panel().getByRole("spinbutton", { name: "Contrast value" });
    await user.clear(contrast);
    await user.type(contrast, "-25{Enter}");
    expect(status()).toContain("Unsaved changes");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(status()).toContain("Saved"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ brightness: 40, contrast: -25 });
  });

  it.each([
    ["Adjust", "Brightness value", "250", 100],
    ["Adjust", "Brightness value", "-7.6", -8],
    ["Adjust", "Contrast value", "-0.2", 0],
    ["Background", "Tolerance value", "0", 0],
    ["Background", "Tolerance value", "100", 100],
    ["Background", "Tolerance value", "30.4", 30],
  ])("keeps a typed value inside its range in whole steps (%s, %s, %s)", async (tool, field, typed, shown) => {
    const user = userEvent.setup();
    await renderEditor();
    await user.click(screen.getByRole("button", { name: tool }));
    if (tool === "Background") await user.click(panel().getByRole("switch", { name: "Whiten background" }));
    const input = panel().getByRole("spinbutton", { name: field });
    await user.clear(input);
    await user.type(input, `${typed}{Enter}`);
    expect(input).toHaveValue(shown);
    const slider = panel().getByRole("slider", { name: field.replace(" value", "") }) as HTMLInputElement;
    expect(slider.value).toBe(String(shown));
  });

  it("changes nothing when a tone field is emptied", async () => {
    const user = userEvent.setup();
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    const brightness = panel().getByRole("spinbutton", { name: "Brightness value" });
    await user.clear(brightness);
    await user.type(brightness, "10{Enter}");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(status()).toContain("Saved"));
    await user.clear(brightness);
    await user.tab();
    expect(brightness).toHaveValue(10);
    expect(status()).toContain("Saved");
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("undoes a slider drag in one step", async () => {
    const user = userEvent.setup();
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    const slider = panel().getByRole("slider", { name: "Brightness" });
    fireEvent.change(slider, { target: { value: "10" } });
    fireEvent.change(slider, { target: { value: "20" } });
    fireEvent.change(slider, { target: { value: "30" } });
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(panel().getByRole("spinbutton", { name: "Brightness value" })).toHaveValue(0);
    expect(status()).toContain("No unsaved changes");
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  it("two separate drags of one slider are two undo steps", async () => {
    const user = userEvent.setup();
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    const slider = panel().getByRole("slider", { name: "Brightness" });
    fireEvent.change(slider, { target: { value: "30" } });
    fireEvent.pointerUp(slider);
    fireEvent.change(slider, { target: { value: "50" } });
    fireEvent.pointerUp(slider);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(panel().getByRole("spinbutton", { name: "Brightness value" })).toHaveValue(30);
  });

  it("resets both tone values in one step", async () => {
    const user = userEvent.setup();
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    const brightness = panel().getByRole("spinbutton", { name: "Brightness value" });
    const contrast = panel().getByRole("spinbutton", { name: "Contrast value" });
    await user.clear(brightness);
    await user.type(brightness, "30{Enter}");
    await user.clear(contrast);
    await user.type(contrast, "-20{Enter}");
    await user.click(panel().getByRole("button", { name: "Reset adjustments" }));
    expect(brightness).toHaveValue(0);
    expect(contrast).toHaveValue(0);
    expect(panel().getByRole("button", { name: "Reset adjustments" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(brightness).toHaveValue(30);
    expect(contrast).toHaveValue(-20);
  });

  it.each([
    ["Adjust", 120, [144, 144, 144, 255]],
    ["Background", 240, [255, 255, 255, 255]],
  ])("draws the draft on the %s tab's preview (fill %i)", async (tool, byte, first) => {
    const user = userEvent.setup();
    fill = solid(byte);
    await renderEditor();
    await user.click(screen.getByRole("button", { name: tool }));
    if (tool === "Adjust") {
      fireEvent.change(panel().getByRole("slider", { name: "Brightness" }), { target: { value: "40" } });
    } else {
      await user.click(panel().getByRole("switch", { name: "Whiten background" }));
    }
    await waitFor(() => expect([...draws.at(-1)!.data.slice(0, 4)]).toEqual(first));
  });

  it("holds every tone control while a save runs", async () => {
    const user = userEvent.setup();
    const pending = deferred<PictureSaveResult>();
    save = vi.fn(() => pending.promise);
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    fireEvent.change(panel().getByRole("slider", { name: "Brightness" }), { target: { value: "10" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    for (const control of [
      panel().getByRole("slider", { name: "Brightness" }),
      panel().getByRole("slider", { name: "Contrast" }),
      panel().getByRole("spinbutton", { name: "Brightness value" }),
      panel().getByRole("spinbutton", { name: "Contrast value" }),
      panel().getByRole("button", { name: "Reset adjustments" }),
    ]) {
      expect(control).toBeDisabled();
    }
    pending.resolve({ ok: true, picture: { ...picture, brightness: 10 } });
    await waitFor(() => expect(panel().getByRole("slider", { name: "Brightness" })).toBeEnabled());
    expect(panel().getByRole("spinbutton", { name: "Contrast value" })).toBeEnabled();
    expect(panel().getByRole("button", { name: "Reset adjustments" })).toBeEnabled();
  });

  it.each([
    ["Adjust"],
    ["Background"],
  ])("shows the %s controls read-only without write access", async (tool) => {
    const user = userEvent.setup();
    await renderEditor({ canWrite: false });
    await user.click(screen.getByRole("button", { name: tool }));
    const controls = [
      ...panel().queryAllByRole("slider"),
      ...panel().queryAllByRole("spinbutton"),
      ...panel().queryAllByRole("switch"),
      ...panel().queryAllByRole("button"),
    ];
    expect(controls.length).toBeGreaterThan(0);
    for (const control of controls) expect(control).toBeDisabled();
  });

  it.each([
    [false, "click", { whiten_background: true }],
    [false, "click-and-type", { whiten_background: true, whiten_tolerance: 28 }],
    [true, "click", { whiten_background: false }],
  ])("saves whitening and its tolerance (saved %s, %s)", async (saved, actions, patch) => {
    const user = userEvent.setup();
    picture = mediaObject({ kind: "product_photo", width: 64, height: 48, whiten_background: saved });
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Background" }));
    const whiten = panel().getByRole("switch", { name: "Whiten background" });
    await user.click(whiten);
    if (actions === "click-and-type") {
      const tolerance = panel().getByRole("spinbutton", { name: "Tolerance value" });
      await user.clear(tolerance);
      await user.type(tolerance, "40{Enter}");
    }
    expect(whiten).toHaveAttribute("aria-checked", String(patch.whiten_background));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(status()).toContain("Saved"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(patch);
  });

  it.each([
    ["0", 4],
    ["37", 26],
    ["100", 64],
  ])("stores a whole tolerance for a typed %s%%", async (typed, stored) => {
    const user = userEvent.setup();
    picture = mediaObject({ kind: "product_photo", width: 64, height: 48, whiten_background: false });
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Background" }));
    await user.click(panel().getByRole("switch", { name: "Whiten background" }));
    const tolerance = panel().getByRole("spinbutton", { name: "Tolerance value" });
    await user.clear(tolerance);
    await user.type(tolerance, `${typed}{Enter}`);
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(status()).toContain("Saved"));
    expect(save).toHaveBeenCalledWith({ whiten_background: true, whiten_tolerance: stored });
  });

  it("lets tolerance change only while whitening is on", async () => {
    const user = userEvent.setup();
    const help = "Higher values whiten more of the background.";
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Background" }));
    const slider = panel().getByRole("slider", { name: "Tolerance" });
    const field = panel().getByRole("spinbutton", { name: "Tolerance value" });
    expect(slider).toBeDisabled();
    expect(field).toBeDisabled();
    expect(panel().getByText("Turn on Whiten background to change tolerance.")).toBeInTheDocument();
    await user.click(panel().getByRole("switch", { name: "Whiten background" }));
    expect(slider).toBeEnabled();
    expect(field).toBeEnabled();
    expect(slider).toHaveAccessibleDescription(help);
    expect(field).toHaveAccessibleDescription(help);
  });

  it.each([
    ["solid", solid(255), true, ""],
    ["gradient", gradient, true, "The background is not plain enough to whiten. Try a higher tolerance."],
    ["gradient", gradient, false, ""],
  ])("says when the background is not plain enough (%s, whitening %s)", async (_name, byte, whiten, text) => {
    const user = userEvent.setup();
    fill = byte;
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Background" }));
    if (whiten) await user.click(panel().getByRole("switch", { name: "Whiten background" }));
    await waitFor(() => expect(note()).toBe(text));
  });

  it("reads the not-plain note from the draft's tolerance", async () => {
    const user = userEvent.setup();
    fill = faint;
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Background" }));
    await user.click(panel().getByRole("switch", { name: "Whiten background" }));
    const tolerance = panel().getByRole("spinbutton", { name: "Tolerance value" });
    await user.clear(tolerance);
    await user.type(tolerance, "100{Enter}");
    await waitFor(() => expect(note()).toBe(""));
    await user.clear(tolerance);
    await user.type(tolerance, "0{Enter}");
    await waitFor(() => expect(note()).toBe("The background is not plain enough to whiten. Try a higher tolerance."));
  });

  it("keeps one draft across tools and modes", async () => {
    const user = userEvent.setup();
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    const brightness = panel().getByRole("spinbutton", { name: "Brightness value" });
    await user.clear(brightness);
    await user.type(brightness, "25{Enter}");
    await user.click(screen.getByRole("button", { name: "Background" }));
    await user.click(panel().getByRole("switch", { name: "Whiten background" }));
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    expect(panel().getByRole("spinbutton", { name: "Brightness value" })).toHaveValue(25);
    await user.click(screen.getByRole("button", { name: "Simple" }));
    expect(panel().getByRole("switch", { name: "Whiten background" })).toHaveAttribute("aria-checked", "true");
    await user.click(panel().getByRole("button", { name: "Light and straighten" }));
    expect(panel().getByRole("spinbutton", { name: "Brightness value" })).toHaveValue(25);
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(status()).toContain("Saved"));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ brightness: 25, whiten_background: true });
  });

  it("shares the straighten angle set in Simple with Advanced", async () => {
    const user = userEvent.setup();
    await renderEditor({ initialMode: "simple" });
    await user.click(panel().getByRole("button", { name: "Light and straighten" }));
    const angle = panel().getByRole("spinbutton", { name: "Straighten (°)" });
    await user.clear(angle);
    await user.type(angle, "5{Enter}");
    await user.click(screen.getByRole("button", { name: "Advanced" }));
    await user.click(screen.getByRole("button", { name: "Crop" }));
    expect(screen.getByRole("spinbutton", { name: "Straighten (°)" })).toHaveValue(5);
  });

  it("scrolls the Light and straighten summary to the top when Simple's fold opens", async () => {
    const user = userEvent.setup();
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this);
    });
    await renderEditor({ initialMode: "simple" });
    await user.click(panel().getByRole("button", { name: "Light and straighten" }));
    expect(scrolled).toEqual([panel().getByRole("button", { name: "Light and straighten" })]);
  });

  it("scrolls the inspector so Simple's fold header is 12px from the top on phones", async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
    try {
      await renderEditor({ initialMode: "simple" });
      const inspector = document.querySelector<HTMLElement>("section.pk-inspector")!;
      let scrollTop = 0;
      Object.defineProperty(inspector, "clientHeight", { configurable: true, value: 300 });
      Object.defineProperty(inspector, "scrollHeight", { configurable: true, value: 600 });
      Object.defineProperty(inspector, "scrollTop", {
        configurable: true,
        get: () => scrollTop,
        set: (value: number) => {
          scrollTop = value;
        },
      });
      inspector.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
      const toggle = panel().getByRole("button", { name: "Light and straighten" });
      toggle.getBoundingClientRect = () => ({ top: 400 }) as DOMRect;
      await user.click(toggle);
      expect(scrollTop).toBe(388);
      expect(inspector.style.getPropertyValue("--pk-inspector-scroll-tail")).toBe("88px");
      expect(scrollIntoView).not.toHaveBeenCalled();
      await user.click(toggle);
      expect(inspector.style.getPropertyValue("--pk-inspector-scroll-tail")).toBe("");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("clears the scroll tail when Advanced replaces Simple's inspector on phones", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
    try {
      await renderEditor({ initialMode: "simple" });
      const inspector = document.querySelector<HTMLElement>("section.pk-inspector")!;
      Object.defineProperty(inspector, "clientHeight", { configurable: true, value: 300 });
      Object.defineProperty(inspector, "scrollHeight", { configurable: true, value: 600 });
      inspector.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
      const toggle = panel().getByRole("button", { name: "Light and straighten" });
      toggle.getBoundingClientRect = () => ({ top: 400 }) as DOMRect;
      await user.click(toggle);
      expect(inspector.style.getPropertyValue("--pk-inspector-scroll-tail")).toBe("88px");
      await user.click(screen.getByRole("button", { name: "Advanced" }));
      expect(inspector.style.getPropertyValue("--pk-inspector-scroll-tail")).toBe("");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows Straighten as a field label in Simple's fold, not a heading", async () => {
    const user = userEvent.setup();
    await renderEditor({ initialMode: "simple" });
    await user.click(panel().getByRole("button", { name: "Light and straighten" }));
    expect(panel().queryByRole("heading", { name: "Straighten" })).toBeNull();
    expect(panel().getByText("Straighten", { selector: "label.pk-field-label" })).toBeInTheDocument();
  });

  it("places Light and straighten inside the crop inspector in Simple", async () => {
    await renderEditor({ initialMode: "simple" });
    const crop = document.querySelector<HTMLElement>(".pk-crop-inspector");
    expect(crop).not.toBeNull();
    expect(within(crop!).getByRole("button", { name: "Light and straighten" })).toBeInTheDocument();
  });

  it("shows whitening and the light controls in Simple", async () => {
    const user = userEvent.setup();
    await renderEditor({ initialMode: "simple" });
    const toggle = panel().getByRole("button", { name: "Light and straighten" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(panel().getByRole("switch", { name: "Whiten background" })).toHaveAttribute("aria-checked", "false");
    expect(panel().queryByRole("slider", { name: "Tolerance" })).toBeNull();
    expect(panel().queryByRole("slider", { name: "Brightness" })).toBeNull();
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel().getByRole("slider", { name: "Brightness" })).toBeInTheDocument();
    expect(panel().getByRole("slider", { name: "Contrast" })).toBeInTheDocument();
    expect(panel().queryByRole("button", { name: "Reset adjustments" })).toBeNull();
    await user.click(panel().getByRole("switch", { name: "Whiten background" }));
    expect(panel().getByRole("slider", { name: "Tolerance" })).toBeInTheDocument();
    expect(panel().getByText("Higher values whiten more of the background.")).toBeInTheDocument();
  });

  it("starts unsigned ranges at 0px and signed ones at 50%", async () => {
    const user = userEvent.setup();
    await renderEditor();
    await user.click(screen.getByRole("button", { name: "Background" }));
    await user.click(panel().getByRole("switch", { name: "Whiten background" }));
    expect(zeroPoint(panel().getByRole("slider", { name: "Tolerance" }))).toBe("0px");
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    expect(zeroPoint(panel().getByRole("slider", { name: "Brightness" }))).toBe("50%");
  });
});
