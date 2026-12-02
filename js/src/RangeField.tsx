import { useId, useState, type CSSProperties, type KeyboardEvent, type ReactElement } from "react";

export interface RangeFieldProps {
  label?: string;
  sliderLabel?: string;
  id?: string;
  valueLabel: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  unit: string;
  scaleLabels: string[];
  signed?: boolean;
  disabled: boolean;
  describedBy?: string;
  onSlide: (value: number) => void;
  onCommit: (value: number) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onGestureEnd?: () => void;
}

export function RangeField(props: RangeFieldProps): ReactElement {
  const {
    label,
    sliderLabel,
    id,
    valueLabel,
    min,
    max,
    step = 1,
    value,
    unit,
    scaleLabels,
    signed = false,
    disabled,
    describedBy,
    onSlide,
    onCommit,
    onKeyDown,
    onGestureEnd,
  } = props;
  const generated = useId();
  const sliderId = id ?? generated;
  const [edit, setEdit] = useState<{ base: number; text: string } | null>(null);
  // WHY: a typed edit belongs to the value it started from, so an outside change drops it without an effect.
  const text = edit !== null && edit.base === value ? edit.text : null;
  const setText = (next: string | null) => setEdit(next === null ? null : { base: value, text: next });

  const fill = (value - min) / (max - min);
  const scaleStyle = {
    "--pk-zero": signed ? "50%" : "0px",
    "--pk-fill": String(fill),
  } as CSSProperties;

  function commit() {
    const raw = text ?? String(value);
    setText(null);
    if (raw.trim() === "" || !Number.isFinite(Number(raw))) return;
    onCommit(Number(raw));
  }

  return (
    <div className="pk-range-group">
      {label !== undefined && (
        <label className="pk-field-label" htmlFor={sliderId}>
          {label}
        </label>
      )}
      <div className="pk-range-line">
        <div className={signed ? "pk-range-scale pk-signed" : "pk-range-scale"} style={scaleStyle}>
          <input
            id={sliderId}
            className="pk-range"
            type="range"
            min={min}
            max={max}
            step={step}
            aria-label={sliderLabel ?? label}
            aria-describedby={describedBy}
            disabled={disabled}
            value={value}
            onChange={(event) => onSlide(Number(event.target.value))}
            onKeyDown={onKeyDown}
            onKeyUp={onGestureEnd}
            onPointerUp={onGestureEnd}
            onPointerCancel={onGestureEnd}
            onBlur={onGestureEnd}
          />
        </div>
        <div className="pk-number">
          <input
            type="number"
            inputMode="decimal"
            min={min}
            max={max}
            step={step}
            aria-label={valueLabel}
            aria-describedby={describedBy}
            disabled={disabled}
            value={text ?? (step < 1 ? value.toFixed(1) : String(value))}
            onChange={(event) => setText(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                commit();
              } else onKeyDown?.(event);
            }}
          />
          {unit !== "" && <span className="pk-unit" aria-hidden="true">{unit}</span>}
        </div>
        <div className={signed ? "pk-scale-labels pk-scale-signed" : "pk-scale-labels"} aria-hidden="true">
          {scaleLabels.map((text) => (
            <span key={text}>{text}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
