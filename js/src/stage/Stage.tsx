import {
  Fragment,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { CropOverlay, StageCaption } from "../CropOverlay.js";
import { fitAspect, fitWhole, sameCrop, type Crop, type Size } from "../core/cropGeometry.js";
import { hasAlpha, renderEdit, type PixelEdit, type Raster } from "../core/pixels.js";
import { previewEdit, type EditSource } from "../core/useEditSource.js";
import { formatMessage } from "../messages.js";
import type { EditorMode, PictureMessages } from "../types.js";

export type StageView = "edit" | "original" | "output";

export interface StageOverlay {
  frame: Size;
  aspect: Size | null;
  crop: Crop | null;
  fill: "white" | "transparent";
  interactive: boolean;
  onCrop(next: Crop | null, gesture: string): void;
}

export interface StageProps {
  source: EditSource;
  edit: PixelEdit;
  mode: EditorMode;
  messages: PictureMessages;
  overlay?: StageOverlay | null;
  canWrite?: boolean;
  saving?: boolean;
  focus?: ReactNode;
}

type Zoom = "fit" | number;
type Point = { x: number; y: number };
type Box = { width: number; height: number; insetX: number; insetY: number };
type Drawn = { width: number; height: number; alpha: boolean };
type Drag = { id: number; start: Point; pan0: Point };
type Pinch = { ids: [number, number]; mid0: Point; d0: number; scale0: number; pan0: Point; box: DOMRect };

const ZOOM_OPTIONS: Zoom[] = ["fit", 0.5, 1, 2];

const ICON = {
  minus: "M5 12h14",
  plus: "M5 12h14m-7-7v14",
  check: "m5 12 4 4L19 6",
  chevron: "m6 9 6 6 6-6",
  hand: "M18 11V7a2 2 0 0 0-4 0v3-6a2 2 0 0 0-4 0v6-4a2 2 0 0 0-4 0v8l-1.6-1.6a2 2 0 0 0-2.8 2.8l4.8 4.9A7 7 0 0 0 11.4 22H14a6 6 0 0 0 6-6v-5a1 1 0 0 0-2 0Z",
};

export function Stage({
  source,
  edit,
  mode,
  messages,
  overlay,
  canWrite = true,
  saving = false,
  focus = null,
}: StageProps): ReactElement {
  return (
    <div className="pk-stage-body">
      {source.status === "ready" ? (
        <ReadyStage
          raster={source.raster}
          sourceScale={source.scale}
          edit={edit}
          mode={mode}
          messages={messages}
          overlay={overlay}
          canWrite={canWrite}
          saving={saving}
          focus={focus}
        />
      ) : (
        <SourceMessage source={source} messages={messages} />
      )}
    </div>
  );
}

function SourceMessage({
  source,
  messages,
}: {
  source: Exclude<EditSource, { status: "ready" }>;
  messages: PictureMessages;
}): ReactElement {
  if (source.status === "preparing") {
    return <p role="status" className="pk-stage-message">{messages.stagePreparing}</p>;
  }
  if (source.status === "failed") {
    return <p role="alert" className="pk-stage-message">{messages.stageUnreadable}</p>;
  }
  if (source.status === "error") {
    return (
      <div role="alert" className="pk-stage-message">
        <p>{messages.stageLoadFailed}</p>
        <button type="button" onClick={() => source.retry()}>
          {messages.stageRetry}
        </button>
      </div>
    );
  }
  return <div className="pk-stage-message" aria-busy="true" />;
}

function ReadyStage({
  raster,
  sourceScale,
  edit,
  mode,
  messages,
  overlay,
  canWrite,
  saving,
  focus,
}: {
  raster: Raster;
  sourceScale: number;
  edit: PixelEdit;
  mode: EditorMode;
  messages: PictureMessages;
  focus: ReactNode;
  overlay: StageOverlay | null | undefined;
  canWrite: boolean;
  saving: boolean;
}): ReactElement {
  const menuId = useId();
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const zoomButtonRef = useRef<HTMLButtonElement>(null);
  const currentOptionRef = useRef<HTMLButtonElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<Drag | null>(null);
  const pinch = useRef<Pinch | null>(null);

  const [box, setBox] = useState<Box | null>(null);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [zoom, setZoomState] = useState<Zoom>("fit");
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [menuOpen, setMenuOpen] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [spacePan, setSpacePan] = useState(false);
  const [targetMode, setTargetMode] = useState<"move" | "resize">("move");
  const [compact, setCompact] = useState(false);
  const [view, setView] = useState<StageView>("edit");
  const stageLabel =
    view === "original" ? messages.stageOriginal : view === "output" ? messages.stageOutput : messages.stageEdited;

  const pw = drawn ? drawn.width / sourceScale : 0;
  const ph = drawn ? drawn.height / sourceScale : 0;
  const fit = box && drawn ? fitScale(box, pw, ph) : null;
  const scale = zoom === "fit" ? fit : zoom;
  const percent = percentOf(scale ?? 1);
  const label = fill(zoom === "fit" ? messages.zoomLevelFit : messages.zoomLevel, percent);
  const zoomIn = scale === null ? null : stepZoom(scale, fit, 1);
  const zoomOut = scale === null ? null : stepZoom(scale, fit, -1);

  function changeZoom(next: Zoom, anchor: Point = { x: 0, y: 0 }) {
    if (next === "fit") {
      setPan({ x: 0, y: 0 });
      setZoomState("fit");
      return;
    }
    const m = next / (scale ?? next);
    setPan({ x: anchor.x - (anchor.x - pan.x) * m, y: anchor.y - (anchor.y - pan.y) * m });
    setZoomState(next);
  }

  function stepTo(next: Zoom | null) {
    if (next !== null) changeZoom(next);
  }

  function choose(option: Zoom) {
    changeZoom(option);
    setMenuOpen(false);
    zoomButtonRef.current?.focus();
  }

  function zoomToCrop() {
    if (!overlay?.crop || !box || !drawn) return;
    const { crop, frame } = overlay;
    const k = Math.max(
      0.001,
      Math.min(
        ((box.width - 2 * box.insetX) * frame.width) / (pw * crop.width),
        ((box.height - 2 * box.insetY) * frame.width) / (pw * crop.height),
      ),
    );
    const cx = (crop.left + crop.width / 2) * ((pw * k) / frame.width);
    const cy = (crop.top + crop.height / 2) * ((ph * k) / frame.height);
    setPan({ x: (pw * k) / 2 - cx, y: (ph * k) / 2 - cy });
    setZoomState(k);
  }

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const measure = () => setBox(readBox(viewport));
    measure();
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(viewport);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, []);

  const framingKind =
    overlay?.crop === null || !overlay
      ? "automatic"
      : overlay.aspect !== null && sameCrop(overlay.crop, fitWhole(overlay.frame, overlay.aspect))
        ? "fit"
        : "custom";

  const [framedAs, setFramedAs] = useState(framingKind);
  if (framedAs !== framingKind) {
    setFramedAs(framingKind);
    if (framingKind !== "custom") {
      setPan({ x: 0, y: 0 });
      setZoomState("fit");
    }
  }

  const overlayCrop = overlay?.crop;
  const overlayFrame = overlay?.frame;
  const overlayAspect = overlay?.aspect ?? null;

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const outputEdit = overlayFrame ? { ...edit, crop: overlayCrop ?? fitAspect(overlayFrame, overlayAspect) } : edit;
      const out =
        view === "original"
          ? raster
          : renderEdit(raster, previewEdit(view === "edit" ? edit : outputEdit, sourceScale, raster));
      canvas.width = out.width;
      canvas.height = out.height;
      const context = canvas.getContext("2d");
      if (!context) return;
      const image = context.createImageData(out.width, out.height);
      image.data.set(out.data);
      context.putImageData(image, 0, 0);
      const alpha = hasAlpha(out);
      setDrawn((prev) =>
        prev && prev.width === out.width && prev.height === out.height && prev.alpha === alpha
          ? prev
          : { width: out.width, height: out.height, alpha },
      );
    });
    return () => window.cancelAnimationFrame(frame);
  }, [raster, sourceScale, edit, view, overlayCrop, overlayFrame, overlayAspect]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const scope: Element | Document = viewportRef.current?.closest("dialog, [role=dialog]") ?? document;
    if (!scope.contains(target) || target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if ((event.key === "b" || event.key === "B") && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      setView((v) => (v === "edit" ? "output" : "edit"));
      return;
    }
    if (mode !== "advanced" || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === " ") {
      if (target.closest("button, a, summary")) return;
      event.preventDefault();
      setSpacePan(true);
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      stepTo(zoomIn);
    } else if (event.key === "-" || event.key === "−") {
      event.preventDefault();
      stepTo(zoomOut);
    } else if (event.key === "0") {
      event.preventDefault();
      changeZoom("fit");
    }
  });

  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => onKey(event);
    const keyUp = (event: KeyboardEvent) => {
      if (event.key === " ") setSpacePan(false);
    };
    const blur = () => setSpacePan(false);
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
    };
  }, []);

  useEffect(() => {
    if (menuOpen) currentOptionRef.current?.focus();
  }, [menuOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && readoutRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  function onMenuKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    setMenuOpen(false);
    zoomButtonRef.current?.focus();
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const viewport = event.currentTarget;
    const here = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, here);
    if (pointers.current.size === 2) {
      const [[idA, a], [idB, b]] = Array.from(pointers.current);
      drag.current = null;
      pinch.current = {
        ids: [idA, idB],
        mid0: centre(a, b, viewport.getBoundingClientRect()),
        d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        scale0: scale ?? 1,
        pan0: pan,
        box: viewport.getBoundingClientRect(),
      };
      return;
    }
    if (pointers.current.size === 1 && (panMode || spacePan) && event.button === 0) {
      drag.current = { id: event.pointerId, start: here, pan0: pan };
      // WHY: jsdom has no setPointerCapture.
      viewport.setPointerCapture?.(event.pointerId);
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const id = event.pointerId;
    if (pointers.current.has(id)) pointers.current.set(id, { x: event.clientX, y: event.clientY });
    const pinching = pinch.current;
    if (pinching && pinching.ids.includes(id)) {
      const a = pointers.current.get(pinching.ids[0]);
      const b = pointers.current.get(pinching.ids[1]);
      if (!a || !b) return;
      const mid = centre(a, b, pinching.box);
      const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const next = clamp(pinching.scale0 * d / pinching.d0, 0.02, 2);
      const m = next / pinching.scale0;
      setZoomState(next);
      setPan({
        x: mid.x - (pinching.mid0.x - pinching.pan0.x) * m,
        y: mid.y - (pinching.mid0.y - pinching.pan0.y) * m,
      });
      return;
    }
    const current = drag.current;
    if (current && current.id === id) {
      setPan({
        x: current.pan0.x + (event.clientX - current.start.x),
        y: current.pan0.y + (event.clientY - current.start.y),
      });
    }
  }

  function onPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (pinch.current && pointers.current.size < 2) pinch.current = null;
    if (drag.current?.id === event.pointerId) drag.current = null;
  }

  const sized = drawn !== null && box !== null && scale !== null;
  const pictureStyle = sized
    ? {
        left: (box.width - pw * scale) / 2 + pan.x,
        top: (box.height - ph * scale) / 2 + pan.y,
        width: pw * scale,
        height: ph * scale,
      }
    : undefined;

  return (
    <>
      <div
        ref={viewportRef}
        className="pk-viewport"
        data-pan={panMode || spacePan ? "" : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
      >
        <div className="pk-picture" style={pictureStyle} data-alpha={drawn?.alpha ? "" : undefined}>
          <canvas ref={canvasRef} role="img" aria-label={stageLabel} />
          {pictureStyle && overlay && view === "edit" && (
            <CropOverlay
              frame={overlay.frame}
              aspect={overlay.aspect}
              crop={overlay.crop}
              scale={pictureStyle.width / overlay.frame.width}
              fill={overlay.fill}
              interactive={overlay.interactive}
              panning={panMode || spacePan}
              messages={messages}
              targetMode={targetMode}
              compactDisabled={!canWrite || saving}
              onCrop={overlay.onCrop}
              onCompact={setCompact}
            />
          )}
          {focus}
        </div>
      </div>
      <div role="toolbar" aria-label={messages.zoomControls} className="pk-stage-toolbar">
        {overlay && view !== "original" && (
          <StageCaption
            frame={overlay.frame}
            aspect={overlay.aspect}
            crop={overlay.crop}
            fill={overlay.fill}
            messages={view === "output" ? { ...messages, captionEdit: messages.captionOutput } : messages}
          />
        )}
        {view === "original" && (
          <div className="pk-stage-caption">
            <span className="pk-stage-version">{messages.captionOriginal}</span>
            <span className="pk-stage-caption-detail">
              <span className="pk-stage-divider" aria-hidden="true">
                {"· "}
              </span>
              <span>
                {formatMessage(messages.captionSize, {
                  width: Math.round(raster.width / sourceScale),
                  height: Math.round(raster.height / sourceScale),
                })}
              </span>
            </span>
          </div>
        )}
        <div className="pk-stage-options">
          <div className="pk-zoom-group">
            {mode === "advanced" && (
              <button
                type="button"
                className="pk-zoom-step"
                aria-label={messages.zoomOut}
                disabled={zoomOut === null}
                onClick={() => stepTo(zoomOut)}
              >
                <Icon path={ICON.minus} />
              </button>
            )}
            <div className="pk-zoom-readout" ref={readoutRef}>
              <button
                type="button"
                ref={zoomButtonRef}
                className="pk-zoom-button"
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? menuId : undefined}
                aria-label={label}
                onClick={() => setMenuOpen((open) => !open)}
              >
                {zoom === "fit" ? (
                  <span>
                    {messages.zoomFitView}{" "}
                    <span className="pk-zoom-percent" aria-hidden="true">
                      {percent}
                    </span>
                  </span>
                ) : (
                  percent
                )}
                <Icon path={ICON.chevron} />
              </button>
              {menuOpen && (
                <div
                  role="group"
                  id={menuId}
                  aria-label={messages.zoomControls}
                  className="pk-zoom-menu"
                  onKeyDown={onMenuKey}
                >
                  {ZOOM_OPTIONS.map((option, index) => {
                    const current = option === zoom;
                    return (
                      <Fragment key={String(option)}>
                        <button
                          type="button"
                          ref={current ? currentOptionRef : undefined}
                          aria-current={current ? "true" : undefined}
                          onClick={() => choose(option)}
                        >
                          {typeof option === "number" ? percentOf(option) : messages.zoomFitView}
                          {current && <Icon path={ICON.check} />}
                        </button>
                        {index === 0 && overlay && (
                          <button
                            type="button"
                            disabled={overlay.crop === null}
                            onClick={() => {
                              zoomToCrop();
                              setMenuOpen(false);
                              zoomButtonRef.current?.focus();
                            }}
                          >
                            {messages.zoomToCrop}
                          </button>
                        )}
                      </Fragment>
                    );
                  })}
                </div>
              )}
            </div>
            {mode === "advanced" && (
              <button
                type="button"
                className="pk-zoom-step"
                aria-label={messages.zoomIn}
                disabled={zoomIn === null}
                onClick={() => stepTo(zoomIn)}
              >
                <Icon path={ICON.plus} />
              </button>
            )}
            <button
              type="button"
              className="pk-zoom-pan"
              aria-pressed={panMode}
              aria-label={messages.zoomPan}
              onClick={() => setPanMode((on) => !on)}
            >
              <Icon path={ICON.hand} />
              {panMode && <Icon path={ICON.check} size={12} className="pk-zoom-pan-check" />}
            </button>
          </div>
          <div role="group" aria-label={messages.stageView} className="pk-view-switch">
            <button
              type="button"
              className="pk-choice"
              aria-pressed={view === "edit"}
              aria-keyshortcuts="B"
              onClick={() => setView("edit")}
            >
              {messages.viewEdit}
            </button>
            <button
              type="button"
              className="pk-choice"
              aria-pressed={view === "original"}
              onClick={() => setView("original")}
            >
              {messages.viewOriginal}
            </button>
            <button
              type="button"
              className="pk-choice"
              aria-pressed={view === "output"}
              aria-keyshortcuts="B"
              onClick={() => setView("output")}
            >
              {messages.viewOutput}
            </button>
          </div>
        </div>
      </div>
      {compact && (
        <div className="pk-crop-compact" role="group" aria-label={messages.smallCropControls}>
          <button
            type="button"
            className="pk-compact-toggle"
            aria-pressed={targetMode === "move"}
            disabled={!canWrite || saving}
            onClick={() => setTargetMode("move")}
          >
            {messages.moveCrop}
            <span className="pk-compact-check">
              <Icon path={ICON.check} size={12} />
            </span>
          </button>
          <button
            type="button"
            className="pk-compact-toggle"
            aria-pressed={targetMode === "resize"}
            disabled={!canWrite || saving}
            onClick={() => setTargetMode("resize")}
          >
            {messages.resizeCrop}
            <span className="pk-compact-check">
              <Icon path={ICON.check} size={12} />
            </span>
          </button>
          <button type="button" className="pk-compact-toggle" disabled={!overlay?.crop} onClick={zoomToCrop}>
            {messages.zoomToCrop}
          </button>
        </div>
      )}
    </>
  );
}

function Icon({
  path,
  size = 16,
  className,
}: {
  path: string;
  size?: number;
  className?: string;
}): ReactElement {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

function readBox(viewport: HTMLElement): Box {
  const rect = viewport.getBoundingClientRect();
  const style = getComputedStyle(viewport);
  return {
    width: rect.width,
    height: rect.height,
    insetX: parseFloat(style.paddingLeft) || 0,
    insetY: parseFloat(style.paddingTop) || 0,
  };
}

function fitScale(box: Box, pw: number, ph: number): number {
  return clamp(
    Math.min((box.width - 2 * box.insetX) / pw, (box.height - 2 * box.insetY) / ph),
    0.01,
    2,
  );
}

function stepZoom(scale: number, fit: number | null, direction: 1 | -1): Zoom | null {
  let best: { zoom: Zoom; scale: number } | null = null;
  for (const option of ZOOM_OPTIONS) {
    const value = option === "fit" ? fit : option;
    if (value === null) continue;
    const ahead = direction > 0 ? value > scale + 0.0001 : value < scale - 0.0001;
    if (!ahead) continue;
    if (best === null || (direction > 0 ? value < best.scale : value > best.scale)) {
      best = { zoom: option, scale: value };
    }
  }
  return best?.zoom ?? null;
}

function centre(a: Point, b: Point, box: DOMRect): Point {
  return {
    x: (a.x + b.x) / 2 - box.left - box.width / 2,
    y: (a.y + b.y) / 2 - box.top - box.height / 2,
  };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function percentOf(scale: number): string {
  return `${Math.round(scale * 100)}%`;
}

function fill(text: string, percent: string): string {
  return text.replace("{percent}", percent);
}
