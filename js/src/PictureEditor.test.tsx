import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent, type UserEvent } from "@testing-library/user-event";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PictureEditor } from "./PictureEditor.js";
import { MEDIA_SIGNED_URL, PICTURE_KINDS, mediaObject } from "./core/testHelpers.js";
import type { PictureEditorProps, PictureKind, PictureRecord, PictureSourceApi } from "./types.js";

function editor(overrides: Partial<PictureEditorProps> = {}) {
  return (
    <PictureEditor
      picture={mediaObject()}
      api={{ get: vi.fn(), download: vi.fn(() => new Promise<never>(() => {})) }}
      kinds={[]}
      places={[]}
      canWrite
      renditions={null}
      save={vi.fn()}
      onKind={vi.fn()}
      onClose={vi.fn()}
      {...overrides}
    />
  );
}

const pressed = (name: string) => screen.getByRole("button", { name, pressed: true });
const title = () => screen.getByRole("heading", { level: 1, name: "Edit picture" });
const sheetText = () => document.querySelector("style[data-picturekit-styles]")?.textContent ?? "";

async function openCloseGuard(user: UserEvent): Promise<HTMLElement> {
  await user.click(screen.getByRole("button", { name: "More editing actions" }));
  await user.click(screen.getByRole("button", { name: "Reset picture edits" }));
  await user.keyboard("{Escape}");
  return screen.getByRole("alertdialog", { name: "Discard unsaved changes?" });
}

function splitTopLevel(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("PictureEditor", () => {
  it("opens a modal dialog named by its title", () => {
    const { container } = render(editor());
    const dialog = screen.getByRole("dialog", { name: "Edit picture" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(container).not.toContainElement(dialog);
    expect(document.body).toContainElement(dialog);
  });

  it.each([
    ["image/jpeg", 1200, 800, "JPEG · 1200 × 800 px"],
    ["image/png", 1600, 1200, "PNG · 1600 × 1200 px"],
    ["image/webp", 640, 480, "WebP · 640 × 480 px"],
    ["image/gif", 32, 32, "GIF · 32 × 32 px"],
    ["image/jpeg", null, 800, "JPEG"],
  ])("shows the file format and size for %s %s × %s", (media_type, width, height, text) => {
    render(editor({ picture: mediaObject({ media_type, width, height }) }));
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("focuses the title on open and the opener after close", () => {
    render(<button type="button">Open</button>);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    const { unmount } = render(editor());
    expect(title()).toHaveFocus();
    unmount();
    expect(opener).toHaveFocus();
  });

  it("asks to close on Escape and on the Close button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(editor({ onClose }));
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("gives the Close button the Esc hint as its title", () => {
    render(editor());
    expect(screen.getByRole("button", { name: "Close" })).toHaveAttribute("title", "Close (Esc)");
  });

  it("keeps Tab inside the dialog", async () => {
    const user = userEvent.setup();
    render(<button type="button">Host</button>);
    render(editor());
    const close = screen.getByRole("button", { name: "Close" });
    const more = screen.getByRole("button", { name: "More editing actions" });
    close.focus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Automatic" })).toHaveFocus();
    await user.tab({ shift: true });
    expect(close).toHaveFocus();
    title().focus();
    await user.tab({ shift: true });
    expect(more).toHaveFocus();
  });

  it("wraps Tab from the last focusable to the first", async () => {
    const user = userEvent.setup();
    render(<button type="button">Host</button>);
    render(editor());
    const simple = screen.getByRole("button", { name: "Simple" });
    screen.getByRole("button", { name: "More editing actions" }).focus();
    await user.tab();
    expect(simple).toHaveFocus();
  });

  it("wraps Tab from the close guard's last button to its first", async () => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject({ brightness: 20 }) }));
    const alert = await openCloseGuard(user);
    const keep = within(alert).getByRole("button", { name: "Keep editing" });
    within(alert).getByRole("button", { name: "Discard" }).focus();
    await user.tab();
    expect(keep).toHaveFocus();
  });

  it("wraps Shift+Tab from the close guard's first button to its last", async () => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject({ brightness: 20 }) }));
    const alert = await openCloseGuard(user);
    const keep = within(alert).getByRole("button", { name: "Keep editing" });
    expect(keep).toHaveFocus();
    await user.tab({ shift: true });
    expect(within(alert).getByRole("button", { name: "Discard" })).toHaveFocus();
  });

  it("keeps Ctrl+S and Ctrl+Z off while the close guard is open", async () => {
    const user = userEvent.setup();
    const save = vi.fn();
    render(editor({ picture: mediaObject({ brightness: 20 }), save }));
    await openCloseGuard(user);
    await user.keyboard("{Control>}s{/Control}");
    expect(save).toHaveBeenCalledTimes(0);
    await user.keyboard("{Control>}z{/Control}");
    expect(
      within(screen.getByRole("group", { name: "Edit history" })).getByRole("button", { name: "Undo" }),
    ).toBeEnabled();
  });

  it("opens in Simple with one panel for a new browser", () => {
    render(editor());
    pressed("Simple");
    expect(screen.queryByRole("navigation", { name: "Editing tools" })).toBeNull();
    expect(screen.getByRole("region", { name: "Picture edits" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Picture stage" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Picture actions" })).toBeInTheDocument();
    expect(localStorage.getItem("picturekit.mode")).toBeNull();
  });

  it("remembers the mode the user picks", async () => {
    const user = userEvent.setup();
    const { unmount } = render(editor());
    await user.click(screen.getByRole("button", { name: "Advanced" }));
    expect(localStorage.getItem("picturekit.mode")).toBe("advanced");
    unmount();
    render(editor());
    pressed("Advanced");
    expect(screen.getByRole("navigation", { name: "Editing tools" })).toBeInTheDocument();
  });

  it.each([
    ["an unknown stored value", () => localStorage.setItem("picturekit.mode", "expert")],
    [
      "a storage that throws",
      () => {
        vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
          throw new Error("denied");
        });
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
          throw new Error("denied");
        });
      },
    ],
  ])("falls back to Simple when the stored mode is unusable: %s", async (_label, setup) => {
    const user = userEvent.setup();
    setup();
    render(editor());
    pressed("Simple");
    await user.click(screen.getByRole("button", { name: "Advanced" }));
    pressed("Advanced");
  });

  it("lets initialMode win on mount without storing it", () => {
    localStorage.setItem("picturekit.mode", "simple");
    render(editor({ initialMode: "advanced" }));
    pressed("Advanced");
    expect(localStorage.getItem("picturekit.mode")).toBe("simple");
  });

  it("shows the three Advanced tools with Crop open", async () => {
    const user = userEvent.setup();
    render(editor({ initialMode: "advanced" }));
    const nav = screen.getByRole("navigation", { name: "Editing tools" });
    const tools = within(nav).getAllByRole("button");
    expect(tools.map((button) => button.textContent)).toEqual(["Crop", "Adjust", "Background"]);
    pressed("Crop");
    const inspector = screen.getByRole("region", { name: "Crop" });
    for (const tool of tools) expect(tool).toHaveAttribute("aria-controls", inspector.id);
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    pressed("Adjust");
    screen.getByRole("region", { name: "Adjust" });
    expect(screen.queryByRole("region", { name: "Crop" })).toBeNull();
  });

  it("shows the inspector fade only while more content is below", () => {
    render(editor({ initialMode: "advanced" }));
    const inspector = screen.getByRole("region", { name: "Crop" });
    const fade = document.querySelector<HTMLElement>(".pk-inspector-fade");
    Object.defineProperty(inspector, "scrollHeight", { configurable: true, value: 400 });
    Object.defineProperty(inspector, "clientHeight", { configurable: true, value: 200 });
    Object.defineProperty(inspector, "scrollTop", { configurable: true, value: 0 });
    fireEvent.scroll(inspector);
    expect(fade?.hidden).toBe(false);
    Object.defineProperty(inspector, "scrollTop", { configurable: true, value: 200 });
    fireEvent.scroll(inspector);
    expect(fade?.hidden).toBe(true);
  });

  it("does not count the phone scroll tail as content below", () => {
    render(editor({ initialMode: "advanced" }));
    const inspector = screen.getByRole("region", { name: "Crop" });
    const fade = document.querySelector<HTMLElement>(".pk-inspector-fade");
    Object.defineProperty(inspector, "scrollHeight", { configurable: true, value: 500 });
    Object.defineProperty(inspector, "clientHeight", { configurable: true, value: 200 });
    Object.defineProperty(inspector, "scrollTop", { configurable: true, value: 200 });
    inspector.style.setProperty("--pk-inspector-scroll-tail", "100px");
    fireEvent.scroll(inspector);
    expect(fade?.hidden).toBe(true);
  });

  it("keeps the open tool across mode changes", async () => {
    const user = userEvent.setup();
    render(editor({ initialMode: "advanced" }));
    await user.click(screen.getByRole("button", { name: "Background" }));
    await user.click(screen.getByRole("button", { name: "Simple" }));
    screen.getByRole("region", { name: "Picture edits" });
    await user.click(screen.getByRole("button", { name: "Advanced" }));
    pressed("Background");
    screen.getByRole("region", { name: "Background" });
  });

  it.each([
    ["{ArrowDown}", "Adjust"],
    ["{ArrowRight}", "Adjust"],
    ["{ArrowUp}", "Background"],
    ["{ArrowLeft}", "Background"],
  ])("moves between tools with %s from Crop", async (key, tool) => {
    const user = userEvent.setup();
    render(editor({ initialMode: "advanced" }));
    const crop = screen.getByRole("button", { name: "Crop" });
    crop.focus();
    await user.keyboard(key);
    expect(pressed(tool)).toHaveFocus();
  });

  it.each([
    ["w", "Background"],
    ["a", "Adjust"],
    ["{Shift>}W{/Shift}", "Background"],
  ])("opens a tool with the letter %s in Advanced", async (keys, tool) => {
    const user = userEvent.setup();
    render(editor({ initialMode: "advanced" }));
    title().focus();
    await user.keyboard(keys);
    expect(pressed(tool)).toHaveFocus();
  });

  it("ignores the tool letters with Control held", async () => {
    const user = userEvent.setup();
    render(editor({ initialMode: "advanced" }));
    title().focus();
    await user.keyboard("{Control>}a{/Control}");
    pressed("Crop");
  });

  it("ignores the tool letters in Simple", async () => {
    const user = userEvent.setup();
    render(editor());
    title().focus();
    await user.keyboard("a");
    expect(screen.queryByRole("navigation", { name: "Editing tools" })).toBeNull();
    pressed("Simple");
    await user.click(screen.getByRole("button", { name: "Advanced" }));
    pressed("Crop");
  });

  it("injects one nonce-carrying style sheet first in head", () => {
    document.querySelectorAll("style[data-picturekit-styles]").forEach((style) => style.remove());
    const host = document.createElement("style");
    host.id = "host";
    document.head.append(host);
    const first = render(editor({ nonce: "n0nce" }));
    const second = render(editor({ nonce: "n0nce" }));
    first.unmount();
    second.unmount();
    render(editor({ nonce: "n0nce" }));
    const sheets = document.querySelectorAll("style[data-picturekit-styles]");
    expect(sheets).toHaveLength(1);
    expect(document.head.firstElementChild).toBe(sheets[0]);
    expect(sheets[0]).toHaveAttribute("nonce", "n0nce");
  });

  it("puts the look in layer picturekit with zero-specificity selectors", () => {
    const css = sheetText();
    const header = "@layer theme, base, picturekit, components, utilities;";
    expect(css.startsWith(header)).toBe(true);
    const rest = css.slice(header.length).trim();
    expect(rest.startsWith("@layer picturekit {")).toBe(true);
    expect(rest.endsWith("}")).toBe(true);
    const body = rest
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "")
      .replace(/@media[^{]*\{/g, "");
    const selectors = [...body.matchAll(/([^{}]+)\{[^{}]*\}/g)]
      .flatMap(([, list]) => splitTopLevel(list))
      .map((selector) => selector.trim())
      .filter(Boolean);
    expect(selectors.length).toBeGreaterThanOrEqual(20);
    for (const selector of selectors) expect(selector.startsWith(":where(")).toBe(true);
  });

  it("shows the dock heading on a phone while a panel is open, so Back to editing stays reachable", () => {
    const css = sheetText();
    const hidden = ":where(.pk-dock-heading) { display: none; }";
    const shown = /:where\(\.pk-dock:has\(> \.pk-inspector\[hidden\]\) > \.pk-dock-heading\) \{[^}]*display: flex;/;
    expect(css).toContain(hidden);
    expect(css.search(shown)).toBeGreaterThan(css.indexOf(hidden));
  });

  it("reads host variables only with fallbacks and only by known names", () => {
    const known = new Set([
      "--button-md-height",
      "--color-accent",
      "--color-border",
      "--color-card",
      "--color-card-foreground",
      "--color-destructive",
      "--color-destructive-foreground",
      "--color-foreground",
      "--color-muted-foreground",
      "--color-primary",
      "--color-primary-foreground",
      "--color-ring",
      "--color-success",
      "--font-base",
      "--font-lg",
      "--font-sans",
      "--font-sm",
      "--hit-target-min",
      "--radius-md",
      "--radius-sm",
      "--space-xl",
    ]);
    const hostNames = new Set<string>();
    for (const [, name, rest] of sheetText().matchAll(/var\(--([\w-]+)([^)]*)\)/g)) {
      if (name.startsWith("pk-")) continue;
      expect(rest.trimStart().startsWith(",")).toBe(true);
      hostNames.add(`--${name}`);
    }
    expect(hostNames.size).toBeGreaterThan(0);
    for (const name of hostNames) expect(known.has(name)).toBe(true);
  });

  it("draws every icon aria-hidden on the 24-unit grid with a currentColor stroke", () => {
    render(editor());
    const icons = Array.from(document.querySelectorAll("svg")).filter((svg) => !svg.classList.contains("pk-focus-marker"));
    expect(icons.length).toBeGreaterThan(0);
    for (const svg of icons) {
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(svg.getAttribute("stroke")).toBe("currentColor");
      expect(svg.getAttribute("stroke-width")).toBe("1.5");
    }
  });

  it("merges host messages key by key over the English defaults", () => {
    render(editor({ messages: { close: "Sulge", title: undefined, modeSimple: "Lihtne" } }));
    screen.getByRole("button", { name: "Sulge" });
    expect(screen.getByRole("dialog", { name: "Edit picture" })).toBeInTheDocument();
    pressed("Lihtne");
  });

  it("keeps the frame usable read-only", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(editor({ canWrite: false, initialMode: "advanced", onClose }));
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    pressed("Adjust");
    await user.click(screen.getByRole("button", { name: "Simple" }));
    pressed("Simple");
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("the stage's edit source", () => {
  const rect = { width: 600, height: 240 };
  const context = {
    imageSmoothingQuality: "",
    drawImage() {},
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4).fill(255),
    }),
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {},
  };

  function sourceApi(picture: PictureRecord): PictureSourceApi {
    return {
      get: vi.fn(async () => picture),
      download: vi.fn(async () => ({
        url: MEDIA_SIGNED_URL,
        expires_at: "2026-12-02T12:00:00Z",
        edit_source: true,
      })),
    };
  }

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 200, blob: async () => new Blob([]) })),
    );
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 8, height: 4, close() {} })),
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

  it("loads the edit source and shows it on the stage", async () => {
    const picture = mediaObject({ width: 8, height: 4 });
    render(editor({ picture, api: sourceApi(picture) }));
    expect(await screen.findByRole("img", { name: "Edited" })).toBeInTheDocument();
    expect(screen.getByRole("toolbar", { name: "Zoom and pan" })).toBeInTheDocument();
  });

  it("says the edit source is preparing while it is made", async () => {
    const picture = mediaObject({ width: 8, height: 4, edit_source_ready: false, renditions_state: "pending" });
    const api = sourceApi(picture);
    api.download = vi.fn(async () => ({ url: MEDIA_SIGNED_URL, expires_at: "2026-12-02T12:00:00Z", edit_source: false }));
    render(editor({ picture, api }));
    expect(await screen.findByText("Preparing the picture for editing…")).toHaveAttribute("role", "status");
    expect(screen.queryByRole("img", { name: "Edited" })).toBeNull();
  });

  it("keeps the stage's zoom when the mode toggles", async () => {
    const user = userEvent.setup();
    const picture = mediaObject({ width: 8, height: 4 });
    render(editor({ picture, api: sourceApi(picture), initialMode: "advanced" }));
    await screen.findByRole("button", { name: "Zoom level, fit view at 200%" });
    await user.click(screen.getByRole("button", { name: "Zoom out" }));
    expect(screen.getByRole("button", { name: "Zoom level, 100%" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Simple" }));
    expect(screen.getByRole("button", { name: "Zoom level, 100%" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zoom out" })).toBeNull();
  });

  it("nudges the automatic crop into a custom one and undoes it in one step", async () => {
    const user = userEvent.setup();
    const picture = mediaObject({ kind: "product_photo" });
    const kinds: PictureKind[] = [
      {
        kind: "product_photo",
        label: "Product photo",
        guidance: "",
        min_width: 1,
        min_height: 1,
        max_bytes: 10485760,
        aspect: { width: 1, height: 1 },
        background: "white",
        media_types: ["image/jpeg"],
      },
    ];
    render(editor({ picture, api: sourceApi(picture), kinds }));
    await screen.findByRole("img", { name: "Edited" });
    const detail = () => document.querySelector(".pk-stage-caption-detail")?.textContent;
    expect(document.querySelector(".pk-stage-version")).toHaveTextContent("Edit preview");
    expect(detail()).toBe("· Automatic crop · centred · 800 × 800 px");
    (await screen.findByRole("group", { name: "Automatic crop guide, move with arrow keys" })).focus();
    await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
    expect(detail()).toBe("· Custom crop · 800 × 800 px");
    screen.getByRole("group", { name: "Crop frame" });
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(detail()).toBe("· Automatic crop · centred · 800 × 800 px");
  });

  it.each([
    { name: "Adjust in Advanced", canWrite: true, advanced: true },
    { name: "read-only", canWrite: false, advanced: false },
  ])("shows the caption but no crop controls when $name", async ({ canWrite, advanced }) => {
    const user = userEvent.setup();
    const picture = mediaObject({ width: 8, height: 4 });
    render(editor({ picture, api: sourceApi(picture), canWrite }));
    await screen.findByRole("img", { name: "Edited" });
    if (advanced) {
      await user.click(screen.getByRole("button", { name: "Advanced" }));
      await user.click(screen.getByRole("button", { name: "Adjust" }));
    }
    await waitFor(() => expect(document.querySelector("[data-pk-crop]")).not.toBeNull());
    expect(screen.queryByRole("group", { name: /^Crop frame/ })).toBeNull();
    expect(screen.queryByRole("group", { name: /^Automatic crop guide/ })).toBeNull();
    await waitFor(() => expect(document.querySelector("[data-pk-crop-frame]")).not.toBeNull());
    expect(document.querySelector(".pk-stage-version")).toHaveTextContent("Edit preview");
  });

  it("shows in Advanced the straighten angle set in Simple", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const user = userEvent.setup();
    const picture = mediaObject({ width: 8, height: 4 });
    render(editor({ picture, api: sourceApi(picture) }));
    await screen.findByRole("img", { name: "Edited" });
    await user.click(screen.getByRole("button", { name: "Light and straighten" }));
    const simpleAngle = screen.getByRole("spinbutton", { name: "Straighten (°)" });
    await user.clear(simpleAngle);
    await user.type(simpleAngle, "5{Enter}");
    await user.click(screen.getByRole("button", { name: "Advanced" }));
    await user.click(screen.getByRole("button", { name: "Crop" }));
    expect(screen.getByRole("spinbutton", { name: "Straighten (°)" })).toHaveValue(5);
  });

  it("undoes the straighten angle in Advanced and redoes it after switching back to Simple", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const user = userEvent.setup();
    const picture = mediaObject({ width: 8, height: 4 });
    render(editor({ picture, api: sourceApi(picture) }));
    await screen.findByRole("img", { name: "Edited" });
    await user.click(screen.getByRole("button", { name: "Light and straighten" }));
    const simpleAngle = screen.getByRole("spinbutton", { name: "Straighten (°)" });
    await user.clear(simpleAngle);
    await user.type(simpleAngle, "5{Enter}");
    await user.click(screen.getByRole("button", { name: "Advanced" }));
    await user.click(screen.getByRole("button", { name: "Crop" }));
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("spinbutton", { name: "Straighten (°)" })).toHaveValue(0);
    await user.click(screen.getByRole("button", { name: "Simple" }));
    await user.click(screen.getByRole("button", { name: "Light and straighten" }));
    expect(screen.getByRole("spinbutton", { name: "Straighten (°)" })).toHaveValue(0);
    await user.click(screen.getByRole("button", { name: "Redo" }));
    expect(screen.getByRole("spinbutton", { name: "Straighten (°)" })).toHaveValue(5);
  });
});

describe("the checks and details panels", () => {
  const dock = (name: string) => screen.getByRole("region", { name });
  const tooSmall = (width: number, height: number, minWidth: number, minHeight: number) =>
    `The output is ${width} × ${height} px; this kind needs at least ${minWidth} × ${minHeight} px. You can still save this image.`;
  const checkRow = (item: HTMLElement) => item.querySelector("h3")?.textContent;

  it("opens Checks and Details in the dock and goes back to editing", async () => {
    const user = userEvent.setup();
    render(editor({ kinds: PICTURE_KINDS }));
    expect(screen.getByRole("button", { name: "Checks" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Details" })).toHaveAttribute("aria-pressed", "false");
    await user.click(screen.getByRole("button", { name: "Checks" }));
    expect(pressed("Checks")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Things to check" })).toHaveFocus();
    expect(document.querySelector(".pk-inspector")).toHaveAttribute("hidden");
    const back = screen.getByRole("button", { name: "Back to editing" });
    expect(document.querySelector(".pk-dock-heading")).toContainElement(back);
    expect(back.querySelector("svg")).toHaveAttribute("width", "16");
    await user.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByRole("button", { name: "Checks" })).toHaveAttribute("aria-pressed", "false");
    expect(pressed("Details")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Details" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.queryByRole("region", { name: "Details" })).toBeNull();
    expect(document.querySelector(".pk-inspector")).not.toHaveAttribute("hidden");
    await user.click(screen.getByRole("button", { name: "Details" }));
    await user.click(screen.getByRole("button", { name: "Back to editing" }));
    expect(document.querySelector(".pk-inspector")).not.toHaveAttribute("hidden");
    expect(screen.getByRole("button", { name: "Details" })).toHaveFocus();
  });

  type PanelCase = {
    name: string;
    overrides: Partial<PictureRecord>;
    button: string;
    summary: string;
    rows: string[];
    texts: string[];
    adjust?: boolean;
  };
  const panelCases: PanelCase[] = [
    {
      name: "a clean automatic output",
      overrides: {},
      button: "Checks",
      summary: "Automatic crop · 1200 × 800 px",
      rows: [],
      texts: ["No output warnings."],
    },
    {
      name: "a product photo smaller than its kind",
      overrides: { kind: "product_photo" },
      button: "Checks, 1 warning",
      summary: "Automatic crop · 800 × 800 px",
      rows: ["Too small"],
      texts: [tooSmall(800, 800, 1200, 1200)],
      adjust: false,
    },
    {
      name: "a custom crop smaller than its kind",
      overrides: {
        width: 2000,
        height: 1500,
        kind: "category_image",
        crop: { left: 0, top: 0, width: 800, height: 600 },
      },
      button: "Checks, 1 warning",
      summary: "Custom crop · 800 × 600 px",
      rows: ["Too small"],
      texts: [tooSmall(800, 600, 1200, 900)],
      adjust: true,
    },
    {
      name: "a custom crop in the wrong shape",
      overrides: {
        width: 2000,
        height: 1500,
        kind: "category_image",
        crop: { left: 0, top: 0, width: 2000, height: 1000 },
      },
      button: "Checks, 1 warning",
      summary: "Custom crop · 2000 × 1000 px",
      rows: ["Wrong shape"],
      texts: ["The output is not 4:3, the shape this kind asks for. Fit the whole picture or crop it to that shape."],
    },
    {
      name: "a custom crop that is both",
      overrides: { kind: "product_photo", crop: { left: 0, top: 0, width: 1200, height: 800 } },
      button: "Checks, 2 warnings",
      summary: "Custom crop · 1200 × 800 px",
      rows: ["Too small", "Wrong shape"],
      texts: [],
      adjust: false,
    },
  ];
  it.each(panelCases)("lists the output warnings for $name", async (c) => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject(c.overrides), kinds: PICTURE_KINDS }));
    await user.click(screen.getByRole("button", { name: c.button }));
    expect(pressed(c.button)).toBeInTheDocument();
    expect(document.querySelector(".pk-check-summary")?.textContent).toBe(c.summary);
    expect(within(dock("Things to check")).queryAllByRole("listitem").map(checkRow)).toEqual(c.rows);
    for (const text of c.texts) expect(within(dock("Things to check")).getByText(text)).toBeInTheDocument();
    const warned = c.rows.length > 0;
    expect(within(dock("Things to check")).queryByText("No output warnings.") !== null).toBe(!warned);
    if (c.adjust !== undefined) {
      const adjust = within(dock("Things to check")).queryByRole("button", { name: "Adjust crop size" });
      expect(adjust !== null).toBe(c.adjust);
    }
  });

  it("lists no warning cards when the kind is not in the list", async () => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject({ kind: "product_photo" }), kinds: [] }));
    await user.click(screen.getByRole("button", { name: "Checks" }));
    expect(within(dock("Things to check")).getByText("Output size not known yet.")).toBeInTheDocument();
    expect(within(dock("Things to check")).queryAllByRole("listitem")).toEqual([]);
  });

  it.each([
    ["the output size is not known", { width: null, height: null }, PICTURE_KINDS],
    ["the kind is not in the list", { kind: "product_photo" as const }, []],
  ])("says the output size is not known yet when %s", async (_name, overrides, kinds) => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject(overrides), kinds }));
    await user.click(screen.getByRole("button", { name: "Checks" }));
    expect(within(dock("Things to check")).getByText("Output size not known yet.")).toBeInTheDocument();
    expect(within(dock("Things to check")).queryByText("No output warnings.")).toBeNull();
  });

  it("takes Adjust crop size to the crop tool", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const user = userEvent.setup();
    const picture = mediaObject({
      width: 2000,
      height: 1500,
      kind: "category_image",
      crop: { left: 0, top: 0, width: 800, height: 600 },
    });
    render(editor({ picture, kinds: PICTURE_KINDS, initialMode: "advanced" }));
    await user.click(screen.getByRole("button", { name: "Adjust" }));
    await user.click(screen.getByRole("button", { name: "Checks, 1 warning" }));
    await user.click(screen.getByRole("button", { name: "Adjust crop size" }));
    expect(screen.queryByRole("region", { name: "Things to check" })).toBeNull();
    expect(pressed("Crop")).toBeInTheDocument();
    expect(document.querySelector(".pk-inspector")).not.toHaveAttribute("hidden");
  });

  it("shows the file facts and the host details", async () => {
    const user = userEvent.setup();
    render(editor({ kinds: PICTURE_KINDS, details: <p>Host metadata</p> }));
    await user.click(screen.getByRole("button", { name: "Details" }));
    const facts = within(dock("Details"));
    expect(facts.getByRole("heading", { level: 3, name: "File" })).toBeInTheDocument();
    expect(facts.getByText("JPEG · 1200 × 800 px")).toBeInTheDocument();
    expect(facts.queryByText("Format")).toBeNull();
    expect(facts.getByText("Kind").nextElementSibling).toHaveTextContent("Content image");
    expect(facts.getByText("Host metadata")).toBeInTheDocument();
  });

  it("drops the shape warning on reset and brings it back on undo", async () => {
    const user = userEvent.setup();
    const picture = mediaObject({
      width: 2000,
      height: 1500,
      kind: "category_image",
      crop: { left: 0, top: 0, width: 2000, height: 1000 },
    });
    render(editor({ picture, kinds: PICTURE_KINDS }));
    await user.click(screen.getByRole("button", { name: "Checks, 1 warning" }));
    expect(within(dock("Things to check")).getByRole("heading", { level: 3, name: "Wrong shape" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More editing actions" }));
    await user.click(screen.getByRole("button", { name: "Reset picture edits" }));
    expect(within(dock("Things to check")).queryAllByRole("listitem").map(checkRow)).toEqual([
    ]);
    expect(within(dock("Things to check")).getByText("No output warnings.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Checks" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(within(dock("Things to check")).queryAllByRole("listitem").map(checkRow)).toEqual([
      "Wrong shape",
    ]);
    expect(screen.getByRole("button", { name: "Checks, 1 warning" })).toBeInTheDocument();
  });

  it("shows the source-shape advisory for a fixed-shape kind and opens the crop tool from Review framing", async () => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject({ kind: "product_photo" }), kinds: PICTURE_KINDS }));
    await user.click(screen.getByRole("button", { name: "Checks, 1 warning" }));
    expect(
      within(dock("Things to check")).getByText("The source is 1200 × 800 px. Fit whole picture keeps the full image."),
    ).toBeInTheDocument();
    await user.click(within(dock("Things to check")).getByRole("button", { name: "Review framing" }));
    expect(screen.queryByRole("region", { name: "Things to check" })).toBeNull();
    expect(pressed("Crop")).toBeInTheDocument();
  });

  it("titles the source-shape advisory Source shape differs from shop shape", async () => {
    const user = userEvent.setup();
    render(editor({ picture: mediaObject({ kind: "product_photo" }), kinds: PICTURE_KINDS }));
    await user.click(screen.getByRole("button", { name: "Checks, 1 warning" }));
    expect(
      within(dock("Things to check")).getByRole("heading", { name: "Source shape differs from shop shape" }),
    ).toBeInTheDocument();
  });

  it("takes Adjust crop shape to the crop tool with Crop dimensions open", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const user = userEvent.setup();
    const picture = mediaObject({
      width: 2000,
      height: 1500,
      kind: "category_image",
      crop: { left: 0, top: 0, width: 2000, height: 1000 },
    });
    render(editor({ picture, kinds: PICTURE_KINDS }));
    await user.click(screen.getByRole("button", { name: "Checks, 1 warning" }));
    await user.click(within(dock("Things to check")).getByRole("button", { name: "Adjust crop shape" }));
    expect(screen.queryByRole("region", { name: "Things to check" })).toBeNull();
    expect(pressed("Crop")).toBeInTheDocument();
    expect(document.querySelector(".pk-crop-inspector details.pk-fold")).toHaveAttribute("open");
  });
});

describe("the phone layout", () => {
  it("stacks the editor into one column with the stage track at 192 px", () => {
    render(editor());
    const css = sheetText();
    const phone = css.slice(css.lastIndexOf("@media (max-width: 767px) {"));
    expect(phone).toContain(":where(.pk-editor)");
    expect(phone).toContain("grid-template: auto auto var(--pk-phone-stage) auto auto minmax(0, 1fr) auto / minmax(0, 1fr);");
    expect(phone).toContain("--pk-phone-stage: 192px;");
    expect(phone).toMatch(/\.pk-stage-toolbar\)\s*\{[^}]*justify-content: flex-start/);
    expect(phone).toMatch(/\.pk-choice\)[^{]*\{[^}]*min-height: 44px/);
  });

  it("places the phone header in two rows: title, Details and Close, then the mode switch with Checks at its end", () => {
    render(editor());
    const css = sheetText();
    const phone = css.slice(css.lastIndexOf("@media (max-width: 767px) {"));
    expect(phone).toMatch(/\.pk-header\)\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\) auto 44px;/);
    expect(phone).not.toContain(".pk-header-actions");
    expect(phone).toMatch(/\.pk-header > \.pk-button:nth-child\(2\)\)\s*\{\s*grid-area: 1 \/ 2;/);
    expect(phone).toMatch(/\.pk-header > \.pk-icon-button\)\s*\{\s*grid-area: 1 \/ 3;/);
    expect(phone).toMatch(/\.pk-header > \.pk-button:last-child\)\s*\{\s*grid-area: 2 \/ 2 \/ 3 \/ 4;\s*justify-self: end;/);
    expect(phone).toMatch(/\.pk-mode-switch\)\s*\{[^}]*grid-row: 2;\s*grid-column: 1;/);
  });

  it("lays each phone tool tile out with its glyph beside its label", () => {
    render(editor());
    const css = sheetText();
    const phone = css.slice(css.lastIndexOf("@media (max-width: 767px) {"));
    expect(phone).toMatch(/\.pk-tools > \.pk-choice\)\s*\{[^}]*flex-direction: row/);
  });
});

describe("the header's tab order", () => {
  const headerOrder = () =>
    Array.from(document.querySelectorAll(".pk-header button"), (button) => button.getAttribute("aria-label") ?? button.textContent?.trim());
  const phoneMedia = (matches: () => boolean, listeners: Array<() => void> = []) =>
    vi.fn(() => ({
      get matches() {
        return matches();
      },
      addEventListener(_type: string, listener: () => void) {
        listeners.push(listener);
      },
      removeEventListener() {},
    }));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists the phone header's controls in visual order so tab order follows the screen", () => {
    vi.stubGlobal("matchMedia", phoneMedia(() => true));
    render(editor());
    expect(headerOrder()).toEqual(["Details", "Close", "Simple", "Advanced", "Checks"]);
  });

  it("keeps the desktop header order: mode switch, Checks, Details, Close", () => {
    render(editor());
    expect(headerOrder()).toEqual(["Simple", "Advanced", "Checks", "Details", "Close"]);
  });

  it("moves the header controls when the viewport crosses the phone breakpoint", () => {
    let phone = true;
    const listeners: Array<() => void> = [];
    vi.stubGlobal("matchMedia", phoneMedia(() => phone, listeners));
    render(editor());
    expect(headerOrder()).toEqual(["Details", "Close", "Simple", "Advanced", "Checks"]);
    phone = false;
    act(() => {
      for (const listener of listeners) listener();
    });
    expect(headerOrder()).toEqual(["Simple", "Advanced", "Checks", "Details", "Close"]);
  });
});

describe("the on-screen keyboard", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "visualViewport");
    vi.unstubAllGlobals();
  });

  it("caps the editor at the visual viewport height while the keyboard is open", () => {
    const viewport = Object.assign(new EventTarget(), { height: 400, scale: 1 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
    render(editor());
    const dialog = screen.getByRole("dialog");
    expect(dialog.style.height).toBe("400px");
    viewport.height = window.innerHeight;
    viewport.dispatchEvent(new Event("resize"));
    expect(dialog.style.height).toBe("");
  });

  it("scrolls the focused dock field into view when the keyboard shrinks the viewport", () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, scale: 1 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
    const scrolled: Element[] = [];
    Element.prototype.scrollIntoView = vi.fn(function (this: Element) {
      scrolled.push(this);
    });
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 0;
    });
    render(editor());
    const field = screen.getByRole("region", { name: "Picture edits" }).querySelector<HTMLElement>("button");
    expect(field).not.toBeNull();
    field?.focus();
    viewport.height = 400;
    viewport.dispatchEvent(new Event("resize"));
    expect(scrolled).toContain(field);
  });

  it("cancels the scroll frame it scheduled when the editor unmounts", () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, scale: 1 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
    const cancelled: number[] = [];
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 7));
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      cancelled.push(id);
    });
    const { unmount } = render(editor());
    screen.getByRole("region", { name: "Picture edits" }).querySelector<HTMLElement>("button")?.focus();
    viewport.height = 400;
    viewport.dispatchEvent(new Event("resize"));
    unmount();
    expect(cancelled).toEqual([7]);
  });

  it("stops following the viewport after the editor unmounts", () => {
    const viewport = Object.assign(new EventTarget(), { height: 400, scale: 1 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
    const { unmount } = render(editor());
    const dialog = screen.getByRole("dialog");
    expect(dialog.style.height).toBe("400px");
    unmount();
    viewport.height = window.innerHeight;
    viewport.dispatchEvent(new Event("resize"));
    expect(dialog.style.height).toBe("400px");
  });
});

describe("the header", () => {
  it("shows a glyph on Checks and Details and a count badge at zero", () => {
    render(editor());
    expect(screen.getByRole("button", { name: "Checks" }).querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Details" }).querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Checks" }).querySelector(".pk-count")).toHaveTextContent("0");
    expect(screen.getByRole("button", { name: "Checks" }).querySelector(".pk-count")).toHaveAttribute("data-clear");
  });

  it("marks the source glyph aria-hidden and puts it before the title", () => {
    render(editor());
    expect(document.querySelector(".pk-source > svg.pk-source-mark")).toHaveAttribute("aria-hidden", "true");
    expect(document.querySelector(".pk-source > svg.pk-source-mark + .pk-title")).not.toBeNull();
  });
});

describe("the status line and the more dots", () => {
  it("repeats the too-small warning under the save status", () => {
    render(editor({ picture: mediaObject({ kind: "product_photo" }), kinds: PICTURE_KINDS }));
    expect(document.querySelector(".pk-status .pk-status-warning")).toHaveTextContent("Below 1200 × 1200 px");
    expect(document.querySelector(".pk-status .pk-status-warning")).not.toHaveTextContent("You can still save this image.");
  });

  it("shows no status warning when the output fits its kind", () => {
    render(editor({ kinds: PICTURE_KINDS }));
    expect(document.querySelector(".pk-status-warning")).toBeNull();
  });

  it("draws the more dots with the shared icon stroke", () => {
    render(editor());
    const dots = screen.getByRole("button", { name: "More editing actions" }).querySelectorAll("circle");
    expect(dots).toHaveLength(3);
    for (const dot of dots) {
      expect(dot).not.toHaveAttribute("stroke");
      expect(dot).not.toHaveAttribute("fill");
    }
  });
});

describe("keys from host content", () => {
  function HostConfirm() {
    return createPortal(
      <div>
        <button type="button">Confirm host</button>
      </div>,
      document.body,
    );
  }

  function HostEscape() {
    return (
      <div
        onKeyDown={(event) => {
          if (event.key === "Escape") event.preventDefault();
        }}
      >
        <button type="button">Host field</button>
      </div>
    );
  }

  async function makeDirty(user: UserEvent) {
    await user.click(screen.getByRole("button", { name: "More editing actions" }));
    await user.click(screen.getByRole("button", { name: "Reset picture edits" }));
  }

  async function focusInDetails(user: UserEvent, name: string) {
    await user.click(screen.getByRole("button", { name: "Details" }));
    const button = screen.getByRole("button", { name });
    act(() => button.focus());
    expect(button).toHaveFocus();
  }

  it("ignores Escape pressed in a portalled host button", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(editor({ picture: mediaObject({ brightness: 20 }), onClose, details: <HostConfirm /> }));
    await makeDirty(user);
    await focusInDetails(user, "Confirm host");
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog", { name: "Discard unsaved changes?" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Edit picture" })).toBeInTheDocument();
  });

  it("ignores Ctrl+S pressed in a portalled host button", async () => {
    const user = userEvent.setup();
    const save = vi.fn();
    render(editor({ picture: mediaObject({ brightness: 20 }), save, details: <HostConfirm /> }));
    await makeDirty(user);
    await focusInDetails(user, "Confirm host");
    await user.keyboard("{Control>}s{/Control}");
    expect(save).toHaveBeenCalledTimes(0);
  });

  it("keeps the editor open when a host button in the slot prevents Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(editor({ onClose, details: <HostEscape /> }));
    await focusInDetails(user, "Host field");
    await user.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Edit picture" })).toBeInTheDocument();
  });
});

describe("aria-controls in the editor", () => {
  function expectControlsResolve(state: string) {
    const controls = Array.from(document.querySelectorAll("[aria-controls]"));
    expect(controls.length, state).toBeGreaterThan(0);
    for (const control of controls) {
      for (const id of control.getAttribute("aria-controls")?.split(/\s+/) ?? []) {
        expect(document.getElementById(id), `${state}: ${control.textContent} names ${id}`).not.toBeNull();
      }
    }
  }

  it("names only rendered elements in every editor state", async () => {
    const user = userEvent.setup();
    render(editor({ kinds: PICTURE_KINDS, initialMode: "simple" }));
    expectControlsResolve("Simple");
    await user.click(screen.getByRole("button", { name: "Advanced" }));
    expectControlsResolve("Advanced");
    const nav = screen.getByRole("navigation", { name: "Editing tools" });
    for (const tool of ["Crop", "Adjust", "Background"]) {
      await user.click(within(nav).getByRole("button", { name: tool }));
      expectControlsResolve(`tool ${tool}`);
    }
    for (const panel of ["Details", "Checks"]) {
      await user.click(screen.getByRole("button", { name: panel }));
      expectControlsResolve(`${panel} open`);
      await user.click(screen.getByRole("button", { name: panel }));
      expectControlsResolve(`${panel} closed`);
    }
  });
});
