import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type Ref,
} from "react";
import type { EditValues } from "./core/editDraft.js";
import { clampFocal, straightenFrame, turnedSize, uprightSize } from "./core/geometry.js";
import type { PictureMessages } from "./messages.js";
import type { PictureRecord } from "./types.js";

export const FOCUS_KEYS_STEP = "focus-keys";

export interface FocalValues {
  focalX: number | null;
  focalY: number | null;
}

interface FocalPoint {
  focalX: number;
  focalY: number;
}

export interface FocusFrameBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The crop, or the whole straightened picture, as percentages of that frame; null while the picture's size is unknown. */
export function focusFrameBox(edit: EditValues, picture: PictureRecord): FocusFrameBox | null {
  if (picture.width === null || picture.height === null) return null;
  const frame = straightenFrame(
    turnedSize(uprightSize(picture.width, picture.height, picture.orientation), edit.rotation),
    edit.straighten,
  );
  const { crop } = edit;
  if (crop === null) return { left: 0, top: 0, width: 100, height: 100 };
  return {
    left: (crop.left / frame.width) * 100,
    top: (crop.top / frame.height) * 100,
    width: (crop.width / frame.width) * 100,
    height: (crop.height / frame.height) * 100,
  };
}

const ARROW_MOVES: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function Reticle({ stroke, width }: { stroke: string; width: number }): ReactElement {
  return (
    <path
      d="M10 2v4m0 8v4M2 10h4m8 0h4M16 10a6 6 0 1 1-12 0 6 6 0 1 1 12 0"
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeLinecap="round"
    />
  );
}

export interface FocusLayerProps {
  edit: EditValues;
  picture: PictureRecord;
  placing: boolean;
  messages: PictureMessages;
  onSet(values: FocalValues, coalesceKey?: string): void;
  onDone(): void;
}

/** Draws the crop frame and the focus marker on the stage; while placing, a target over the whole picture takes the click and the arrow keys. */
export function FocusLayer({ edit, picture, placing, messages, onSet, onDone }: FocusLayerProps): ReactElement {
  const box = focusFrameBox(edit, picture);
  const keysId = useId();
  const targetRef = useRef<HTMLDivElement>(null);
  const committed: FocalPoint | null =
    edit.focalX !== null && edit.focalY !== null ? { focalX: edit.focalX, focalY: edit.focalY } : null;
  const [candidate, setCandidate] = useState<FocalPoint | null>(null);
  const [candidateFor, setCandidateFor] = useState(placing);
  // WHY: a candidate belongs to one placing session, so a new session starts without the last reticle; resetting during render avoids an effect.
  if (candidateFor !== placing) {
    setCandidateFor(placing);
    setCandidate(null);
  }
  const shown = (placing ? candidate : null) ?? committed;
  const frame = box ?? { left: 0, top: 0, width: 100, height: 100 };

  useEffect(() => {
    if (placing) targetRef.current?.focus();
  }, [placing]);

  function pointAt(event: MouseEvent<HTMLDivElement>): FocalPoint | null {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      focalX: clampFocal(((((event.clientX - rect.left) / rect.width) * 100 - frame.left) / frame.width) * 100),
      focalY: clampFocal(((((event.clientY - rect.top) / rect.height) * 100 - frame.top) / frame.height) * 100),
    };
  }

  function onClick(event: MouseEvent<HTMLDivElement>) {
    const point = pointAt(event);
    if (point === null) return;
    onSet(point);
    onDone();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onDone();
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onDone();
      return;
    }
    const move = ARROW_MOVES[event.key];
    if (move === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    const step = event.shiftKey ? 10 : 1;
    event.preventDefault();
    onSet(
      {
        focalX: clampFocal((edit.focalX ?? 50) + move[0] * step),
        focalY: clampFocal((edit.focalY ?? 50) + move[1] * step),
      },
      FOCUS_KEYS_STEP,
    );
  }

  return (
    <>
      {box && (
        <div
          className="pk-focus-frame"
          data-pk-focus-frame=""
          style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` }}
        />
      )}
      {shown && (
        <svg
          className="pk-focus-marker"
          data-pk-focus-marker=""
          viewBox="0 0 20 20"
          aria-hidden="true"
          style={{
            left: `${frame.left + (shown.focalX * frame.width) / 100}%`,
            top: `${frame.top + (shown.focalY * frame.height) / 100}%`,
          }}
        >
          <Reticle stroke="#111" width={4} />
          <Reticle stroke="#fff" width={2} />
        </svg>
      )}
      {placing && box && (
        <div
          ref={targetRef}
          className="pk-focus-target"
          role="group"
          aria-label={messages.focusPlace}
          aria-describedby={keysId}
          tabIndex={0}
          onClick={onClick}
          onMouseMove={(event) => setCandidate(pointAt(event))}
          onMouseLeave={() => setCandidate(null)}
          onKeyDown={onKeyDown}
        >
          <span id={keysId} className="pk-sr-only">
            {messages.focusKeys}
          </span>
        </div>
      )}
    </>
  );
}

function FocalField({
  label,
  value,
  disabled,
  onCommit,
}: {
  label: string;
  value: number | null;
  disabled: boolean;
  onCommit(next: number): void;
}): ReactElement {
  const shown = value === null ? "" : String(value);
  const [seen, setSeen] = useState(value);
  const [text, setText] = useState(shown);
  if (value !== seen) {
    setSeen(value);
    setText(shown);
  }

  function commit() {
    const parsed = Number(text);
    if (text.trim() === "" || !Number.isFinite(parsed)) {
      setText(shown);
      return;
    }
    const next = clampFocal(parsed);
    setText(String(next));
    if (next !== value) onCommit(next);
  }

  return (
    <label className="pk-field">
      {label}
      <div className="pk-number">
        <input
          type="number"
          min={0}
          max={100}
          step={1}
          disabled={disabled}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
          }}
        />
      </div>
    </label>
  );
}

export interface FocusSectionProps {
  edit: EditValues;
  placing: boolean;
  disabled: boolean;
  messages: PictureMessages;
  toggleRef: Ref<HTMLButtonElement>;
  onToggle(): void;
  onClear(): void;
  onSet(values: FocalValues): void;
}

function FocusGlyph(): ReactElement {
  return (
    <svg
      className="pk-glyph"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** The inspector's focus point rows and the shop's cropped boxes framed on the point. */
export function FocusSection({
  edit,
  placing,
  disabled,
  messages,
  toggleRef,
  onToggle,
  onClear,
  onSet,
}: FocusSectionProps): ReactElement {
  const id = useId();
  const { focalX, focalY } = edit;
  const hasPoint = focalX !== null && focalY !== null;
  const liveText = hasPoint
    ? messages.focusAt.replace("{x}", String(focalX)).replace("{y}", String(focalY))
    : messages.focusNone;

  return (
    <>
      <section className="pk-focus-section" aria-labelledby={`${id}-heading`}>
        <h3 id={`${id}-heading`}>{messages.focusHeading}</h3>
        <div className="pk-focus-actions">
          <button
            ref={toggleRef}
            type="button"
            className="pk-button"
            aria-pressed={placing}
            disabled={disabled}
            onClick={onToggle}
          >
            <FocusGlyph />
            {placing ? messages.focusCancel : hasPoint ? messages.focusMove : messages.focusSet}
          </button>
          {hasPoint && (
            <button
              type="button"
              className="pk-text-button"
              aria-label={messages.focusClear}
              disabled={disabled}
              onClick={onClear}
            >
              {messages.focusClearShort}
            </button>
          )}
        </div>
        {placing && <p className="pk-note">{messages.focusPlaceHint}</p>}
        <p aria-live="polite" className="pk-sr-only">
          {liveText}
        </p>
        {hasPoint && (
          <>
            <div className="pk-dim-grid">
              <FocalField
                label={messages.focusX}
                value={focalX}
                disabled={disabled}
                onCommit={(next) => onSet({ focalX: next, focalY })}
              />
              <FocalField
                label={messages.focusY}
                value={focalY}
                disabled={disabled}
                onCommit={(next) => onSet({ focalX, focalY: next })}
              />
            </div>
            <p className="pk-note">{messages.focusFrameNote}</p>
          </>
        )}
      </section>
    </>
  );
}
