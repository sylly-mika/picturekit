import { useId, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import {
  clampCrop,
  fitAspect,
  fitWhole,
  rotateBy,
  sameCrop,
  type Crop,
  type Rotation,
  type Size,
} from "./core/cropGeometry.js";
import {
  clampCropToFrame,
  mirrorHorizontal,
  mirrorVertical,
  straightenFrame,
  turnedSize,
  uprightSize,
} from "./core/geometry.js";
import { framingOf, type Framing } from "./CropOverlay.js";
import { formatMessage, type PictureMessages } from "./messages.js";
import { RangeField } from "./RangeField.js";
import type { PictureDraft } from "./usePictureDraft.js";
import type { EditorMode, PictureKind, PictureKindName, PictureRecord } from "./types.js";

export interface CropInspectorProps {
  picture: PictureRecord;
  kind: PictureKind | null;
  mode: EditorMode;
  draft: PictureDraft;
  locked: boolean;
  fill: "white" | "transparent";
  dimensionsOpen: boolean;
  messages: PictureMessages;
  onDimensionsOpen(open: boolean): void;
  onExactCrop(): void;
  trailing?: ReactNode;
}

export interface KindFieldProps {
  kinds: PictureKind[];
  kindName: PictureKindName;
  disabled: boolean;
  busy: boolean;
  dirty: boolean;
  error: string | null;
  messages: PictureMessages;
  onChange(kind: PictureKindName): void;
}

export function KindField({
  kinds,
  kindName,
  disabled,
  busy,
  dirty,
  error,
  messages,
  onChange,
}: KindFieldProps): ReactElement {
  const id = useId();
  return (
    <>
      <label className="pk-field">
        {messages.kind}
        <select
          className="pk-select"
          value={kindName}
          disabled={disabled || busy || dirty}
          aria-describedby={dirty ? `${id}-kind-locked` : undefined}
          onChange={(event) => onChange(event.target.value as PictureKindName)}
        >
          {kinds
            .filter((option) => option.kind !== "document")
            .map((option) => (
              <option key={option.kind} value={option.kind}>
                {option.label}
              </option>
            ))}
        </select>
      </label>
      {dirty && (
        <p className="pk-muted" id={`${id}-kind-locked`}>
          {messages.kindLocked}
        </p>
      )}
      {error !== null && (
        <p className="pk-alert" role="alert">
          {formatMessage(messages.kindFailed, { message: error }).trim()}
        </p>
      )}
    </>
  );
}

function Glyph({ children }: { children: ReactNode }): ReactElement {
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
      {children}
    </svg>
  );
}

export function cropFrame(picture: PictureRecord, values: { rotation: Rotation; straighten: number }): Size | null {
  if (picture.width === null || picture.height === null) return null;
  const upright = uprightSize(picture.width, picture.height, picture.orientation);
  return straightenFrame(turnedSize(upright, values.rotation), values.straighten);
}

function statusText(messages: PictureMessages, framing: Framing, dims: Size | null): string {
  if (dims === null) return messages.framingAutoUnknown;
  const size = { width: dims.width, height: dims.height };
  if (framing === "fit") return formatMessage(messages.framingFitStatus, size);
  if (framing === "custom") return formatMessage(messages.framingCustomStatus, size);
  return formatMessage(messages.framingAutoStatus, size);
}

const SIDE_LABEL: Record<keyof Crop, keyof PictureMessages> = {
  left: "cropNameLeft",
  top: "cropNameTop",
  width: "cropNameWidth",
  height: "cropNameHeight",
};

interface CropSideFieldProps {
  label: string;
  value: number;
  disabled: boolean;
  notice: string | null;
  onCommit(value: number): void;
}

function CropSideField({ label, value, disabled, notice, onCommit }: CropSideFieldProps): ReactElement {
  const [text, setText] = useState<string | null>(null);
  const noticeId = useId();

  function commit() {
    if (text === null) return;
    setText(null);
    const parsed = Number(text);
    if (text.trim() !== "" && Number.isFinite(parsed)) onCommit(parsed);
  }

  return (
    <div>
      <label className="pk-field">
        {label}
        <div className="pk-number">
          <input
            type="number"
            inputMode="numeric"
            step={1}
            disabled={disabled}
            value={text ?? value}
            aria-describedby={notice === null ? undefined : noticeId}
            onChange={(event) => setText(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") commit();
            }}
          />
        </div>
      </label>
      <p id={noticeId} className="pk-muted" aria-live="polite">
        {notice}
      </p>
    </div>
  );
}

export function CropInspector(props: CropInspectorProps): ReactElement {
  const { picture, kind, mode, draft, locked, fill, messages, dimensionsOpen, trailing } = props;
  const id = useId();
  const [notice, setNotice] = useState<{ field: keyof Crop; text: string } | null>(null);
  const sideNotice = (field: keyof Crop) => (notice?.field === field ? notice.text : null);
  const values = draft.state.draft;
  const { crop, rotation, straighten, flip } = values;
  const upright = uprightSize(picture.width ?? 0, picture.height ?? 0, picture.orientation);
  const frame = cropFrame(picture, values);
  const aspect = kind?.aspect ?? null;
  const auto = frame === null ? null : fitAspect(frame, aspect);
  const whole = frame === null || aspect === null ? null : fitWhole(frame, aspect);
  const fitChanges =
    whole !== null && frame !== null && !sameCrop(whole, { left: 0, top: 0, width: frame.width, height: frame.height });
  const framing: Framing =
    frame === null ? (crop === null ? "automatic" : "custom") : framingOf(crop, frame);
  const ratio = aspect === null ? null : `${aspect.width}:${aspect.height}`;
  const shapeValue = kind === null ? messages.shapeFree : `${kind.label} · ${ratio ?? messages.shapeFree}`;
  const minimum =
    kind === null || (kind.min_width === 0 && kind.min_height === 0)
      ? null
      : kind.min_height <= 16
        ? formatMessage(messages.shapeMinimumWide, { width: kind.min_width })
        : formatMessage(messages.shapeMinimum, { width: kind.min_width, height: kind.min_height });
  const dims = framing === "fit" ? (whole ?? crop) : framing === "custom" ? crop : auto;
  const hint =
    framing === "automatic"
      ? aspect === null
        ? null
        : messages.framingAutoHint
      : framing === "custom"
        ? messages.framingCustomHint
        : fill === "white"
          ? messages.framingFitWhiteHint
          : messages.framingFitClearHint;
  const shown = crop ?? auto;

  function setSide(field: keyof Crop, value: number) {
    if (shown === null || frame === null) return;
    const next: Crop = { ...shown, [field]: Math.round(value) };
    if (field === "height" && aspect !== null) next.width = Math.round((value * aspect.width) / aspect.height);
    const clamped = clampCrop(next, frame, aspect);
    draft.set({ crop: clamped });
    const applied = clamped[field];
    if (applied === next[field]) {
      setNotice(null);
      return;
    }
    const template = applied > next[field] ? messages.cropSideAtLeast : messages.cropSideAtMost;
    setNotice({ field, text: formatMessage(template, { side: messages[SIDE_LABEL[field]], value: applied }) });
  }

  function turn(step: 90 | -90) {
    const rotated = rotateBy(rotation, step);
    const next = cropFrame(picture, { rotation: rotated, straighten });
    let nextCrop: Crop | null = null;
    if (next !== null && aspect !== null && framing === "fit") nextCrop = fitWhole(next, aspect);
    else if (next !== null && aspect !== null && framing === "custom") nextCrop = fitAspect(next, aspect);
    draft.set({ rotation: rotated, crop: nextCrop, focalX: null, focalY: null });
  }

  function flipBy(axis: "horizontal" | "vertical") {
    const mirrored = axis === "horizontal" ? mirrorHorizontal(values, upright) : mirrorVertical(values, upright);
    const mirroredFrame = cropFrame(picture, mirrored);
    const nextCrop =
      framing === "fit" && aspect !== null && mirroredFrame !== null ? fitWhole(mirroredFrame, aspect) : mirrored.crop;
    draft.set({
      rotation: mirrored.rotation,
      flip: mirrored.flip,
      straighten: mirrored.straighten,
      crop: nextCrop,
      focalX: mirrored.focalX,
      focalY: mirrored.focalY,
    });
  }

  const resetButton = (
    <button type="button" className="pk-text-button" disabled={locked} onClick={() => draft.set({ crop: null })}>
      {messages.resetCrop}
    </button>
  );

  return (
    <div className="pk-crop-inspector">
      <section className="pk-group" aria-labelledby={`${id}-shape`}>
        <div className="pk-shape-head">
          <h3 id={`${id}-shape`}>{messages.shape}</h3>
          <div className="pk-shape-meta">
            <p className="pk-shape-value">{shapeValue}</p>
            {minimum !== null && <p className="pk-muted">{minimum}</p>}
          </div>
        </div>
        <div className="pk-segment" role="group" aria-label={messages.framingGroup}>
          <button
            type="button"
            className="pk-choice"
            aria-pressed={framing === "automatic"}
            disabled={locked}
            onClick={() => draft.set({ crop: null })}
          >
            {messages.framingAuto}
          </button>
          <button
            type="button"
            className="pk-choice"
            aria-pressed={framing === "custom"}
            disabled={locked || frame === null}
            onClick={() => {
              if (framing !== "custom" && auto !== null) draft.set({ crop: auto });
            }}
          >
            {messages.framingCustom}
          </button>
          <button
            type="button"
            className="pk-choice"
            aria-pressed={framing === "fit"}
            disabled={locked || frame === null || !fitChanges}
            onClick={() => {
              if (whole !== null) draft.set({ crop: whole, focalX: null, focalY: null });
            }}
          >
            {messages.framingFit}
          </button>
        </div>
        <div className="pk-crop-result">
          <p className="pk-framing-status">{statusText(messages, framing, dims)}</p>
          {hint !== null && <p className="pk-muted">{hint}</p>}
          {mode === "simple" ? (
            framing !== "automatic" && (
              <div className="pk-framing-actions">
                {resetButton}
                {framing === "custom" && (
                  <button
                    type="button"
                    className="pk-text-button"
                    disabled={locked}
                    onClick={() => props.onExactCrop()}
                  >
                    {messages.cropDimensionsInAdvanced}
                  </button>
                )}
              </div>
            )
          ) : (
            framing !== "automatic" && resetButton
          )}
        </div>
      </section>
      {mode === "advanced" && framing !== "fit" && frame !== null && shown !== null && (
        <details className="pk-group pk-fold pk-dimensions" open={dimensionsOpen}>
          <summary
            onClick={(event) => {
              event.preventDefault();
              props.onDimensionsOpen(!dimensionsOpen);
            }}
          >
            {messages.cropDimensions}
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </summary>
          <div className="pk-dim-grid">
            <CropSideField
              label={messages.cropLeft}
              value={shown.left}
              disabled={locked}
              notice={sideNotice("left")}
              onCommit={(value) => setSide("left", value)}
            />
            <CropSideField
              label={messages.cropTop}
              value={shown.top}
              disabled={locked}
              notice={sideNotice("top")}
              onCommit={(value) => setSide("top", value)}
            />
            <CropSideField
              label={messages.cropWidth}
              value={shown.width}
              disabled={locked}
              notice={sideNotice("width")}
              onCommit={(value) => setSide("width", value)}
            />
            <CropSideField
              label={messages.cropHeight}
              value={shown.height}
              disabled={locked}
              notice={sideNotice("height")}
              onCommit={(value) => setSide("height", value)}
            />
          </div>
          {ratio !== null && <p className="pk-muted">{formatMessage(messages.cropKeepsShape, { ratio })}</p>}
        </details>
      )}
      <section className="pk-group" aria-labelledby={`${id}-orientation`}>
        <h3 id={`${id}-orientation`}>{mode === "advanced" ? messages.orientation : messages.rotate}</h3>
        <div className="pk-orientation">
          <button type="button" className="pk-button" aria-label={messages.rotateLeft} disabled={locked} onClick={() => turn(-90)}>
            <Glyph>
              <path d="M18 5h-2A10 10 0 0 0 6 15v4m-4-4 4 4 4-4" />
            </Glyph>
            {mode === "advanced" ? messages.rotateLeftText : messages.rotateLeftShort}
          </button>
          <button type="button" className="pk-button" aria-label={messages.rotateRight} disabled={locked} onClick={() => turn(90)}>
            <Glyph>
              <path d="M18 5h-2A10 10 0 0 0 6 15v4m-4-4 4 4 4-4" transform="translate(24 0) scale(-1 1)" />
            </Glyph>
            {mode === "advanced" ? messages.rotateRightText : messages.rotateRightShort}
          </button>
          {mode === "advanced" && (
            <>
              <button
                type="button"
                className="pk-button pk-flip"
                aria-pressed={flip}
                disabled={locked}
                onClick={() => flipBy("horizontal")}
              >
                <Glyph>
                  <path d="M12 2v20M8 5 3 19h5V5Zm8 0 5 14h-5V5Z" />
                </Glyph>
                {messages.flipHorizontal}
                <span className="pk-flip-state">
                  <svg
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
                    <path d="m5 12 4 4L19 6" />
                  </svg>
                </span>
              </button>
              <button type="button" className="pk-button" disabled={locked} onClick={() => flipBy("vertical")}>
                <Glyph>
                  <path d="M2 12h20M5 8l14-5v5H5Zm0 8 14 5v-5H5Z" />
                </Glyph>
                {messages.flipVertical}
              </button>
            </>
          )}
        </div>
      </section>
      {mode === "advanced" && (
        <StraightenField picture={picture} kind={kind} draft={draft} locked={locked} messages={messages} />
      )}
      {trailing}
    </div>
  );
}

export interface StraightenFieldProps {
  picture: PictureRecord;
  kind: PictureKind | null;
  draft: PictureDraft;
  locked: boolean;
  messages: PictureMessages;
  simple?: boolean;
}

export function StraightenField({ picture, kind, draft, locked, messages, simple = false }: StraightenFieldProps): ReactElement {
  const id = useId();
  const values = draft.state.draft;
  const { crop, rotation, straighten } = values;
  const frame = cropFrame(picture, values);
  const aspect = kind?.aspect ?? null;
  const framing: Framing = frame === null ? (crop === null ? "automatic" : "custom") : framingOf(crop, frame);

  function setStraighten(value: number) {
    const degrees = Math.min(45, Math.max(-45, Math.round(value * 10) / 10));
    const next = cropFrame(picture, { rotation, straighten: degrees });
    const nextCrop =
      next === null || framing === "automatic"
        ? null
        : framing === "fit" && aspect !== null
          ? fitWhole(next, aspect)
          : clampCropToFrame(crop, next);
    draft.set({ straighten: degrees, crop: nextCrop }, "straighten");
  }

  function nudgeAngle(event: KeyboardEvent<HTMLInputElement>) {
    const step = event.shiftKey ? 1 : 0.1;
    let delta: number;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") delta = step;
    else if (event.key === "ArrowDown" || event.key === "ArrowLeft") delta = -step;
    else return;
    event.preventDefault();
    setStraighten(straighten + delta);
  }

  const field = (
    <RangeField
      id={`${id}-straighten`}
      label={simple ? messages.straighten : undefined}
      sliderLabel={messages.straightenSlider}
      valueLabel={messages.straightenField}
      min={-45}
      max={45}
      step={0.1}
      value={straighten}
      unit="°"
      scaleLabels={["−45°", "0.0°", "+45°"]}
      signed
      disabled={locked}
      onSlide={setStraighten}
      onCommit={setStraighten}
      onKeyDown={nudgeAngle}
    />
  );
  if (simple) return field;
  return (
    <section className="pk-group">
      <h3>
        <label htmlFor={`${id}-straighten`}>{messages.straighten}</label>
      </h3>
      {field}
    </section>
  );
}
