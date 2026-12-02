/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { StrictMode, useEffect, useMemo, useState, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { PictureEditor } from "../src/PictureEditor.js";
import type {
  EditorMode, PictureKind, PictureKindName, PictureLink, PictureRecord,
  PictureSaveResult, PictureSettingsPatch, PictureSourceApi, PicturePlace,
} from "../src/types.js";

export interface HarnessFlags { mode: EditorMode | undefined; canWrite: boolean; dark: boolean; failSaves: boolean; delayMs: number }
export interface HarnessApi extends PictureSourceApi {
  save(patch: PictureSettingsPatch): Promise<PictureSaveResult>;
  onKind(kind: PictureKindName): Promise<PictureSaveResult>;
}
export const harnessPicture: PictureRecord = {
  id: "harness-picture", media_type: "image/png", width: 1600, height: 1200,
  content_sha256: "b".repeat(64), kind: "product_photo", rotation: 0, crop: null,
  orientation: 1, flip: false, straighten: 0, focal_x: null, focal_y: null,
  brightness: 0, contrast: 0, whiten_background: false, whiten_tolerance: 24,
  edit_source_ready: true, revision: 1, renditions_state: "ready",
};
export const harnessKinds: PictureKind[] = [
  { kind: "product_photo", label: "Product photo", guidance: "Square, at least 1200 × 1200 px, on white.",
    min_width: 1200, min_height: 1200, aspect: { width: 1, height: 1 }, background: "#ffffff",
    media_types: ["image/jpeg", "image/png", "image/webp"], max_bytes: 20971520 },
  { kind: "banner", label: "Banner", guidance: "Wide, at least 1920 × 640 px.",
    min_width: 1920, min_height: 640, aspect: { width: 3, height: 1 }, background: "#ffffff",
    media_types: ["image/jpeg", "image/png", "image/webp"], max_bytes: 20971520 },
];
export const harnessPlaces: PicturePlace[] = [
  { place: "product_card", labelKey: "placeProductCard", width: 600, height: 600, fit: "cover" },
  { place: "home_banner", labelKey: "placeHomeBanner", width: 1920, height: 640, fit: "cover" },
];
export function parseHarnessSearch(search: string): HarnessFlags {
  const params = new URLSearchParams(search);
  const mode = params.get("mode");
  return {
    mode: mode === "simple" || mode === "advanced" ? mode : undefined,
    canWrite: params.get("readonly") !== "1",
    dark: params.get("theme") === "dark",
    failSaves: params.get("save") === "fail",
    delayMs: 400,
  };
}

const CANNOT_DRAW = "The harness cannot draw its picture in this browser.";

const outlinedButton = { border: "1px solid var(--color-input, #d4d4d4)", borderRadius: 8 } as const;
const altTextArea = { minBlockSize: 54, resize: "vertical" } as const;
const wrapRow = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 } as const;

function drawPicture(): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 1200;
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error(CANNOT_DRAW));
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 1600, 1200);
  context.fillStyle = "#c0392b";
  context.beginPath();
  context.arc(800, 600, 360, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = "#2c3e50";
  context.fillRect(1040, 760, 360, 240);
  context.fillStyle = "#f1c40f";
  context.beginPath();
  context.arc(420, 340, 140, 0, Math.PI * 2);
  context.fill();
  return Promise.resolve(canvas.toDataURL("image/png"));
}

export function createHarnessApi(options: { delayMs: number; failSaves: boolean }): HarnessApi {
  let current: PictureRecord = { ...harnessPicture };
  let drawing: Promise<string> | null = null;
  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, options.delayMs));
  async function apply(patch: Partial<PictureRecord>): Promise<PictureSaveResult> {
    await wait();
    if (options.failSaves) {
      return { ok: false, status: 0, message: "Saving is switched off by ?save=fail." };
    }
    current = { ...current, ...patch, revision: current.revision + 1 };
    return { ok: true, picture: { ...current } };
  }
  return {
    async get() {
      await wait();
      return { ...current };
    },
    async download(_id: string, _width?: number, editSource?: boolean): Promise<PictureLink> {
      if (!drawing) drawing = drawPicture();
      const url = await drawing;
      await wait();
      return { url, expires_at: "2099-01-01T00:00:00Z", edit_source: editSource ?? false };
    },
    save(patch: PictureSettingsPatch) {
      return apply(patch);
    },
    onKind(kind: PictureKindName) {
      return apply({ kind });
    },
  };
}

export function HarnessApp(props: { search: string }): ReactElement {
  const flags = useMemo(() => parseHarnessSearch(props.search), [props.search]);
  const [api] = useState(() => createHarnessApi(flags));
  const [picture, setPicture] = useState<PictureRecord>(harnessPicture);
  const [open, setOpen] = useState(true);
  const [replacementName, setReplacementName] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", flags.dark);
    return () => root.classList.remove("dark");
  }, [flags.dark]);

  async function save(patch: PictureSettingsPatch): Promise<PictureSaveResult> {
    const result = await api.save(patch);
    if (result.ok) setPicture(result.picture);
    return result;
  }

  async function onKind(kind: PictureKindName): Promise<PictureSaveResult> {
    const result = await api.onKind(kind);
    if (result.ok) setPicture(result.picture);
    return result;
  }

  if (!open) {
    return (
      <main className="harness-closed">
        <button type="button" className="harness-open" onClick={() => setOpen(true)}>Open picture editor</button>
      </main>
    );
  }
  return (
    <PictureEditor
      picture={picture}
      api={api}
      kinds={harnessKinds}
      places={harnessPlaces}
      canWrite={flags.canWrite}
      renditions="ready"
      save={save}
      onKind={onKind}
      onClose={() => setOpen(false)}
      initialMode={flags.mode}
      details={
        <>
          <section className="pk-details-slot">
            <h3>Title and alt text</h3>
            <label className="pk-field">
              <span className="pk-field-label">Title</span>
              <input className="pk-input" type="text" />
            </label>
            <label className="pk-field">
              <span className="pk-field-label">Alt text, English</span>
              <textarea className="pk-input" rows={2} style={altTextArea} />
            </label>
            <label className="pk-field">
              <span className="pk-field-label">Alt text, Second language</span>
              <textarea className="pk-input" rows={2} style={altTextArea} />
            </label>
          </section>
          <section className="pk-details-slot">
            <h3>Replace file</h3>
            <div style={wrapRow}>
              <label className="pk-button" style={outlinedButton}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 16V4m-5 5 5-5 5 5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
                </svg>
                Choose file
                <input
                  type="file"
                  hidden
                  onChange={(event) => setReplacementName(event.target.files?.[0]?.name ?? null)}
                />
              </label>
              <span className="pk-file-line">{replacementName ?? "No file selected"}</span>
            </div>
            <p className="pk-file-line">Choose an image to replace this one.</p>
            <button type="button" className="pk-button" style={outlinedButton} disabled={replacementName === null}>
              Replace file
            </button>
          </section>
          <section className="pk-details-slot">
            <h3>File actions</h3>
            <div style={wrapRow}>
              <button type="button" className="pk-button" style={outlinedButton}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
                </svg>
                Download original
              </button>
              <button type="button" className="pk-button harness-destructive" style={outlinedButton}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6m5 4v7m4-7v7" />
                </svg>
                Delete image
              </button>
            </div>
          </section>
        </>
      }
    />
  );
}

const rootElement = document.getElementById("root");
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <HarnessApp search={window.location.search} />
    </StrictMode>,
  );
}
