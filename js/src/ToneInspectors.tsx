import { useEffect, useId, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import type { EditValues } from "./core/editDraft.js";
import { isPlainBackground, renderEdit } from "./core/pixels.js";
import { previewEdit, type EditSource } from "./core/useEditSource.js";
import type { PictureMessages } from "./messages.js";
import { RangeField } from "./RangeField.js";

interface Range {
  min: number;
  max: number;
}

const TONE: Range = { min: -100, max: 100 };
const TOLERANCE: Range = { min: 4, max: 64 };
const PERCENT: Range = { min: 0, max: 100 };

export interface ToneProps {
  values: EditValues;
  disabled: boolean;
  messages: PictureMessages;
  onSet: (values: Partial<EditValues>, coalesceKey?: string) => void;
  onGestureEnd?: () => void;
}

export type WhitenProps = ToneProps & { source: EditSource };

// WHY: Math.round(-0.2) is -0; the `|| 0` keeps a typed zero stored as plain 0.
function clamp(value: number, range: Range): number {
  return Math.min(range.max, Math.max(range.min, Math.round(value))) || 0;
}

export function useNotPlain(source: EditSource, values: EditValues): boolean {
  return useMemo(() => {
    if (!values.whitenBackground || source.status !== "ready") return false;
    const probe = renderEdit(
      source.raster,
      previewEdit({ ...values, whitenBackground: false }, source.scale, source.raster),
    );
    return !isPlainBackground(probe, values.whitenTolerance);
  }, [source, values]);
}

function ToneRanges({ values, disabled, messages, onSet, onGestureEnd }: ToneProps): ReactElement {
  const percent = messages.unitPercent;
  return (
    <>
      <RangeField
        label={messages.brightness}
        valueLabel={messages.brightnessValue}
        min={TONE.min}
        max={TONE.max}
        value={values.brightness}
        unit={percent}
        scaleLabels={["−100" + percent, "0" + percent, "+100" + percent]}
        signed
        disabled={disabled}
        onSlide={(value) => onSet({ brightness: clamp(value, TONE) }, "brightness")}
        onCommit={(value) => onSet({ brightness: clamp(value, TONE) })}
        onGestureEnd={onGestureEnd}
      />
      <RangeField
        label={messages.contrast}
        valueLabel={messages.contrastValue}
        min={TONE.min}
        max={TONE.max}
        value={values.contrast}
        unit={percent}
        scaleLabels={["−100" + percent, "0" + percent, "+100" + percent]}
        signed
        disabled={disabled}
        onSlide={(value) => onSet({ contrast: clamp(value, TONE) }, "contrast")}
        onCommit={(value) => onSet({ contrast: clamp(value, TONE) })}
        onGestureEnd={onGestureEnd}
      />
    </>
  );
}

// WHY: the stored tolerance keeps its 4–64 range; the field shows that same span as 0–100%.
function tolerancePercent(value: number): number {
  return Math.round(((value - TOLERANCE.min) * 100) / (TOLERANCE.max - TOLERANCE.min));
}

// WHY: the API takes a whole tolerance, so a percent rounds to the nearest one before it is stored or sent.
function toleranceValue(percent: number): number {
  return Math.round(clamp(TOLERANCE.min + (clamp(percent, PERCENT) * (TOLERANCE.max - TOLERANCE.min)) / 100, TOLERANCE));
}

function ToleranceField({ values, disabled, messages, onSet, onGestureEnd, describedBy }: ToneProps & { describedBy: string }) {
  const percent = messages.unitPercent;
  return (
    <RangeField
      label={messages.tolerance}
      valueLabel={messages.toleranceValue}
      min={PERCENT.min}
      max={PERCENT.max}
      value={tolerancePercent(values.whitenTolerance)}
      unit={percent}
      scaleLabels={["0" + percent, "100" + percent]}
      disabled={disabled || !values.whitenBackground}
      describedBy={describedBy}
      onSlide={(value) => onSet({ whitenTolerance: toleranceValue(value) }, "tolerance")}
      onCommit={(value) => onSet({ whitenTolerance: toleranceValue(value) })}
      onGestureEnd={onGestureEnd}
    />
  );
}

function WhitenSwitch({
  id,
  values,
  disabled,
  messages,
  onSet,
  describedBy,
}: ToneProps & { id: string; describedBy?: string }) {
  return (
    <button
      type="button"
      id={id}
      role="switch"
      className="pk-switch"
      aria-checked={values.whitenBackground}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onSet({ whitenBackground: !values.whitenBackground })}
    >
      <span className="pk-field-label">{messages.whitenBackground}</span>
      <span className="pk-switch-track" aria-hidden="true" />
    </button>
  );
}

export function AdjustPanel(props: ToneProps): ReactElement {
  const { values, disabled, messages, onSet } = props;
  return (
    <section className="pk-group" aria-label={messages.adjustments}>
      <ToneRanges {...props} />
      <button
        type="button"
        className="pk-button pk-reset-tone"
        disabled={disabled || (values.brightness === 0 && values.contrast === 0)}
        onClick={() => onSet({ brightness: 0, contrast: 0 })}
      >
        {messages.resetAdjustments}
      </button>
    </section>
  );
}

export function BackgroundPanel(props: WhitenProps): ReactElement {
  const { values, disabled, messages, onSet, onGestureEnd, source } = props;
  const switchId = useId();
  const hintId = useId();
  const helpId = useId();
  const notPlain = useNotPlain(source, values);
  return (
    <>
      <section className="pk-group" aria-labelledby={switchId}>
        <WhitenSwitch
          id={switchId}
          describedBy={hintId}
          values={values}
          disabled={disabled}
          messages={messages}
          onSet={onSet}
        />
        <p id={hintId} className="pk-muted">
          {messages.whitenHint}
        </p>
      </section>
      <section className="pk-group" aria-label={messages.tolerance}>
        <ToleranceField
          values={values}
          disabled={disabled}
          messages={messages}
          onSet={onSet}
          onGestureEnd={onGestureEnd}
          describedBy={helpId}
        />
        <p id={helpId} className="pk-muted pk-tolerance-help">
          {values.whitenBackground ? messages.toleranceHelp : messages.toleranceOff}
        </p>
        {/* WHY: the live region stays in the tree when empty, but out of the grid so it adds no gap. */}
        <p className={notPlain ? "pk-muted" : "pk-sr-only"} aria-live="polite">
          {notPlain ? messages.notPlain : ""}
        </p>
      </section>
    </>
  );
}

export function SimpleLight(props: WhitenProps & { straighten?: ReactNode }): ReactElement {
  const { values, disabled, messages, onSet, onGestureEnd, source, straighten } = props;
  const switchId = useId();
  const helpId = useId();
  const foldId = useId();
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const notPlain = useNotPlain(source, values);
  useEffect(() => {
    const toggle = toggleRef.current;
    const inspector = toggle?.closest<HTMLElement>(".pk-inspector");
    if (!toggle || !open) {
      inspector?.style.removeProperty("--pk-inspector-scroll-tail");
      return;
    }
    if (inspector && window.matchMedia?.("(max-width: 767px)").matches) {
      inspector.style.removeProperty("--pk-inspector-scroll-tail");
      const offset = toggle.getBoundingClientRect().top - inspector.getBoundingClientRect().top + inspector.scrollTop;
      const target = Math.max(0, offset - 12);
      const maxScroll = inspector.scrollHeight - inspector.clientHeight;
      inspector.style.setProperty("--pk-inspector-scroll-tail", `${Math.max(0, target - maxScroll)}px`);
      inspector.scrollTop = target;
      return () => {
        inspector.style.removeProperty("--pk-inspector-scroll-tail");
      };
    }
    toggle.scrollIntoView({ block: "start" });
  }, [open]);
  return (
    <div className="pk-group">
      <section aria-labelledby={switchId}>
        <WhitenSwitch id={switchId} values={values} disabled={disabled} messages={messages} onSet={onSet} />
        {values.whitenBackground && (
          <>
            <ToleranceField
              values={values}
              disabled={disabled}
              messages={messages}
              onSet={onSet}
              onGestureEnd={onGestureEnd}
              describedBy={helpId}
            />
            <p id={helpId} className="pk-muted pk-tolerance-help">
              {messages.toleranceHelp}
            </p>
            <p className={notPlain ? "pk-muted" : "pk-sr-only"} aria-live="polite">
              {notPlain ? messages.notPlain : ""}
            </p>
          </>
        )}
      </section>
      <button
        type="button"
        ref={toggleRef}
        className="pk-fold-toggle"
        aria-expanded={open}
        aria-controls={open ? foldId : undefined}
        onClick={() => setOpen(!open)}
      >
        {messages.lightAndStraighten}
        <svg
          className="pk-icon"
          viewBox="0 0 24 24"
          width={16}
          height={16}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div id={foldId} className="pk-light-controls">
          <ToneRanges values={values} disabled={disabled} messages={messages} onSet={onSet} onGestureEnd={onGestureEnd} />
          {straighten}
        </div>
      )}
    </div>
  );
}
