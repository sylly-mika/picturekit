import {
  clampCrop,
  fitAspect,
  fitWhole,
  MIN_CROP_SIDE,
  sameCrop,
  type Crop,
  type Size,
} from "./core/cropGeometry.js";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { flushSync } from "react-dom";
import { formatMessage, type PictureMessages } from "./messages.js";

export type CropGrip = "n" | "e" | "s" | "w" | "nw" | "ne" | "sw" | "se";
export type Framing = "automatic" | "custom" | "fit";

export interface CropOverlayProps {
  frame: Size;
  aspect: Size | null;
  crop: Crop | null;
  scale: number;
  fill: "white" | "transparent";
  interactive: boolean;
  panning: boolean;
  messages: PictureMessages;
  targetMode: "move" | "resize";
  compactDisabled: boolean;
  onCrop(next: Crop | null, gesture: string): void;
  onCompact(compact: boolean): void;
}

export interface StageCaptionProps {
  frame: Size;
  aspect: Size | null;
  crop: Crop | null;
  fill: "white" | "transparent";
  messages: PictureMessages;
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const GRIPS: readonly CropGrip[] = ["n", "e", "s", "w", "nw", "ne", "sw", "se"];
const CORNERS: readonly CropGrip[] = ["nw", "ne", "sw", "se"];
const SHADES = ["top", "bottom", "left", "right"] as const;
const GRIP_LABEL: Record<CropGrip, keyof PictureMessages> = {
  n: "cropGripN",
  e: "cropGripE",
  s: "cropGripS",
  w: "cropGripW",
  nw: "cropGripNW",
  ne: "cropGripNE",
  sw: "cropGripSW",
  se: "cropGripSE",
};

let gestureCount = 0;

function nextGesture(prefix: string): string {
  gestureCount += 1;
  return `${prefix}-${gestureCount}`;
}

function percent(value: number, of: number): string {
  return `${(value / of) * 100}%`;
}

function edge(value: number, of: number): string {
  return `${clamp((value / of) * 100, 0, 100)}%`;
}

function boxStyle(box: Crop, frame: Size): CSSProperties {
  return {
    left: percent(box.left, frame.width),
    top: percent(box.top, frame.height),
    width: percent(box.width, frame.width),
    height: percent(box.height, frame.height),
  };
}

// WHY: the automatic guide is drawn 1px outside its box, so the stylesheet clamps its edges to 1px inside the raster; the drag hit area keeps the exact box.
function guideStyle(box: Crop, frame: Size): CSSProperties {
  return {
    "--pk-guide-left": percent(box.left, frame.width),
    "--pk-guide-top": percent(box.top, frame.height),
    "--pk-guide-right": percent(box.left + box.width, frame.width),
    "--pk-guide-bottom": percent(box.top + box.height, frame.height),
  } as CSSProperties;
}

function reachOf(frame: Size, aspect: Size | null, framing: Framing): Size | null {
  if (aspect === null || framing !== "fit") return null;
  const whole = fitWhole(frame, aspect);
  return { width: whole.width, height: whole.height };
}

function addedSpaceText(box: Crop, frame: Size, fill: "white" | "transparent", messages: PictureMessages): string {
  const sides = [
    { amount: -box.left, side: messages.cropSideLeft },
    { amount: box.left + box.width - frame.width, side: messages.cropSideRight },
    { amount: -box.top, side: messages.cropSideTop },
    { amount: box.top + box.height - frame.height, side: messages.cropSideBottom },
  ]
    .filter((s) => s.amount > 0)
    .map((s) => formatMessage(messages.cropAddedSide, { amount: s.amount, side: s.side }))
    .reduce((acc, next) => (acc === "" ? next : formatMessage(messages.cropAddedSides, { first: acc, second: next })), "");
  const parts = [formatMessage(messages.cropAddedSpace, { width: box.width, height: box.height, sides })];
  if (box.left < 0) parts.push(formatMessage(messages.cropAddedLeft, { n: -box.left }));
  if (box.top < 0) parts.push(formatMessage(messages.cropAddedTop, { n: -box.top }));
  parts.push(fill === "white" ? messages.cropAddedWhite : messages.cropAddedTransparent);
  return parts.join(" ");
}

function listenToDrag(move: (event: PointerEvent) => void, up: () => void, cancel: () => void): () => void {
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  return () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
  };
}

interface Drag {
  key: string;
  start: Crop;
  startCrop: Crop | null;
  x0: number;
  y0: number;
  grip: CropGrip | null;
  reach: Size | null;
  moved: boolean;
  called: boolean;
  stop(): void;
}

export function CropOverlay(props: CropOverlayProps): ReactElement {
  const { frame, aspect, crop, interactive, panning, messages, fill, targetMode, compactDisabled } = props;
  const id = useId();
  const hintId = `${id}-hint`;
  const addedId = `${id}-added`;
  const framing = framingOf(crop, frame);
  const current = crop ?? fitAspect(frame, aspect);
  const rootRef = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const drag = useRef<Drag | null>(null);
  const gesture = useRef<string | null>(null);
  const nudgeTimer = useRef<number | undefined>(undefined);
  const [dragging, setDragging] = useState(false);
  const [nudging, setNudging] = useState(false);
  const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse), (max-width: 767px)").matches;
  const compact = Math.min(current.width, current.height) * props.scale < (touch ? 88 : 48);

  useEffect(() => {
    latest.current.onCompact(compact);
  }, [compact]);

  useEffect(
    () => () => {
      drag.current?.stop();
      drag.current = null;
      window.clearTimeout(nudgeTimer.current);
      latest.current.onCompact(false);
    },
    [],
  );

  function endDrag(revert: boolean): void {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    active.stop();
    setDragging(false);
    if (revert && active.called) latest.current.onCrop(active.startCrop, active.key);
  }

  function moveDrag(event: PointerEvent): void {
    const active = drag.current;
    if (!active) return;
    const { frame: f, aspect: a, scale, crop: c, onCrop } = latest.current;
    const width = rootRef.current?.getBoundingClientRect().width ?? 0;
    const perPixel = width > 0 ? width / f.width : scale > 0 ? scale : 1;
    const dx = Math.round((event.clientX - active.x0) / perPixel);
    const dy = Math.round((event.clientY - active.y0) / perPixel);
    const next = active.grip
      ? resizeCrop(active.start, active.grip, dx, dy, f, a)
      : clampCrop({ ...active.start, left: active.start.left + dx, top: active.start.top + dy }, f, a, active.reach);
    if (!active.moved) {
      active.moved = true;
      setDragging(true);
    }
    if (sameCrop(next, c ?? fitAspect(f, a))) return;
    active.called = true;
    onCrop(next, active.key);
  }

  function nudge(): void {
    setNudging(true);
    window.clearTimeout(nudgeTimer.current);
    nudgeTimer.current = window.setTimeout(() => flushSync(() => setNudging(false)), 350);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (drag.current) {
      endDrag(true);
      return;
    }
    if (event.button !== 0 || latest.current.panning) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    const grip = ((event.target as Element).closest("[data-grip]")?.getAttribute("data-grip") ?? null) as CropGrip | null;
    const { frame: f, aspect: a, crop: c } = latest.current;
    drag.current = {
      key: nextGesture("crop-drag"),
      start: c ?? fitAspect(f, a),
      startCrop: c,
      x0: event.clientX,
      y0: event.clientY,
      grip,
      reach: reachOf(f, a, framingOf(c, f)),
      moved: false,
      called: false,
      stop: listenToDrag(moveDrag, () => endDrag(false), () => endDrag(true)),
    };
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>): void {
    if (drag.current && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      endDrag(true);
      return;
    }
    const arrow = ARROWS[event.key];
    if (!arrow || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    const { frame: f, aspect: a, crop: c, onCrop } = latest.current;
    const cur = c ?? fitAspect(f, a);
    const reach = reachOf(f, a, framingOf(c, f));
    const [dx, dy] = arrow;
    const step = event.shiftKey ? 10 : 1;
    const resizing = event.altKey || (compact && targetMode === "resize");
    let next: Crop;
    if (!resizing) {
      next = clampCrop({ ...cur, left: cur.left + dx * step, top: cur.top + dy * step }, f, a, reach);
    } else if (a === null) {
      next = clampCrop({ ...cur, width: cur.width + dx * step, height: cur.height + dy * step }, f, null, reach);
    } else {
      next = clampCrop({ ...cur, width: cur.width + (dx + dy) * step }, f, a, reach);
    }
    nudge();
    if (sameCrop(next, cur)) return;
    const key = gesture.current ?? nextGesture("crop-keys");
    gesture.current = key;
    onCrop(next, key);
  }

  const guides = dragging || nudging;
  const grips: readonly CropGrip[] = compact ? [] : aspect === null ? GRIPS : CORNERS;
  const frameName = compact
    ? targetMode === "move"
      ? messages.cropFrameMove
      : messages.cropFrameResize
    : framing === "automatic"
      ? messages.cropAutomaticGuide
      : messages.cropFrame;
  const rootStyle = {
    "--pk-crop-left": edge(current.left, frame.width),
    "--pk-crop-top": edge(current.top, frame.height),
    "--pk-crop-right": edge(current.left + current.width, frame.width),
    "--pk-crop-bottom": edge(current.top + current.height, frame.height),
  } as CSSProperties;

  return (
    <div ref={rootRef} className="pk-crop" data-pk-crop="" aria-hidden={interactive ? undefined : "true"} style={rootStyle}>
      {framing !== "automatic" &&
        SHADES.map((side) => <i key={side} className="pk-crop-shade" data-pk-crop-shade="" data-side={side} />)}
      {framing === "fit" && <i className="pk-crop-edges" data-pk-crop-edges="" />}
      <div
        className="pk-crop-frame"
        data-pk-crop-frame=""
        data-automatic={framing === "automatic" ? "" : undefined}
        style={framing === "automatic" ? guideStyle(current, frame) : boxStyle(current, frame)}
      >
        {framing === "automatic" && (
          <svg className="pk-crop-guide" aria-hidden="true" focusable="false">
            <rect className="pk-crop-guide-light" x="1.5" y="1.5" />
            <rect className="pk-crop-guide-dark" x="0.5" y="0.5" />
          </svg>
        )}
        {CORNERS.map((corner) => (
          <i key={corner} className="pk-crop-corner" data-corner={corner} />
        ))}
      </div>
      {interactive && (
        <div
          className="pk-crop-hit"
          role="group"
          tabIndex={0}
          aria-label={frameName}
          aria-describedby={framing === "fit" ? `${hintId} ${addedId}` : hintId}
          data-pan={panning ? "" : undefined}
          data-guides={guides ? "" : undefined}
          style={boxStyle(current, frame)}
          onPointerDown={onPointerDown}
          onKeyDown={onKeyDown}
          onFocus={() => {
            gesture.current = nextGesture("crop-keys");
          }}
        >
          {grips.map((grip) => (
            <span
              key={grip}
              className="pk-crop-grip"
              data-grip={grip}
              aria-hidden="true"
              aria-label={messages[GRIP_LABEL[grip]]}
            />
          ))}
          {compact && targetMode === "resize" && (
            <button
              type="button"
              className="pk-compact-resize"
              data-grip="se"
              tabIndex={-1}
              aria-hidden="true"
              disabled={compactDisabled}
              aria-label={messages.resizeCropCorner}
              style={{ left: "100%", top: "100%" }}
            >
              <span className="pk-resize-glyph" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {interactive && (
        <span id={hintId} className="pk-sr-only">
          {messages.cropHint}
        </span>
      )}
      {interactive && framing === "fit" && (
        <span id={addedId} className="pk-sr-only">
          {addedSpaceText(current, frame, fill, messages)}
        </span>
      )}
    </div>
  );
}

export function StageCaption({ frame, aspect, crop, fill, messages }: StageCaptionProps): ReactElement {
  const framing = framingOf(crop, frame);
  const current = crop ?? fitAspect(frame, aspect);
  const label =
    framing === "automatic" ? messages.captionAutomatic : framing === "custom" ? messages.captionCustom : messages.captionFit;
  return (
    <div className="pk-stage-caption">
      <span className="pk-stage-version">{messages.captionEdit}</span>
      <span className="pk-stage-caption-detail">
        <span className="pk-stage-divider" aria-hidden="true">
          {"· "}
        </span>
        <span>{label}</span>
        {framing === "automatic" && aspect !== null && <span> · {messages.captionCentred}</span>}
        <span> · {formatMessage(messages.captionSize, { width: current.width, height: current.height })}</span>
        {framing === "fit" && (
          <span> · {fill === "white" ? messages.captionWhiteFill : messages.captionTransparentFill}</span>
        )}
      </span>
    </div>
  );
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function framingOf(crop: Crop | null, frame: Size): Framing {
  if (crop === null) return "automatic";
  if (
    crop.left < 0 ||
    crop.top < 0 ||
    crop.left + crop.width > frame.width ||
    crop.top + crop.height > frame.height
  ) {
    return "fit";
  }
  return "custom";
}

export function resizeCrop(
  start: Crop,
  grip: CropGrip,
  dx: number,
  dy: number,
  frame: Size,
  aspect: Size | null,
): Crop {
  const x0 = Math.min(0, start.left);
  const y0 = Math.min(0, start.top);
  const x1 = Math.max(frame.width, start.left + start.width);
  const y1 = Math.max(frame.height, start.top + start.height);
  const right0 = start.left + start.width;
  const bottom0 = start.top + start.height;
  const west = grip.includes("w");
  const east = grip.includes("e");
  const north = grip.includes("n");
  const south = grip.includes("s");

  if (aspect === null) {
    const minW = Math.min(MIN_CROP_SIDE, x1 - x0);
    const minH = Math.min(MIN_CROP_SIDE, y1 - y0);
    const left = west ? clamp(start.left + dx, x0, right0 - minW) : start.left;
    const top = north ? clamp(start.top + dy, y0, bottom0 - minH) : start.top;
    const right = east ? clamp(right0 + dx, left + minW, x1) : right0;
    const bottom = south ? clamp(bottom0 + dy, top + minH, y1) : bottom0;
    return { left, top, width: right - left, height: bottom - top };
  }

  const isCorner = (west || east) && (north || south);
  if (!isCorner) return start;

  const aw = aspect.width;
  const ah = aspect.height;
  const xDelta = west ? -dx : dx;
  const yDelta = north ? -dy : dy;
  const wFromY = (yDelta * aw) / ah;
  const delta = Math.abs(xDelta) >= Math.abs(wFromY) ? xDelta : wFromY;
  const availW = west ? right0 - x0 : x1 - start.left;
  const availH = north ? bottom0 - y0 : y1 - start.top;
  const maxW = Math.min(availW, Math.floor((availH * aw) / ah));
  const minW = Math.min(maxW, Math.max(MIN_CROP_SIDE, Math.ceil((MIN_CROP_SIDE * aw) / ah)));
  const width = clamp(Math.round(start.width + delta), minW, maxW);
  const height = Math.round((width * ah) / aw);
  const left = west ? right0 - width : start.left;
  const top = north ? bottom0 - height : start.top;
  return { left, top, width, height };
}
