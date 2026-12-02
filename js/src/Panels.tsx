import { useEffect, useId, useRef, type ReactElement, type ReactNode } from "react";
import { framingOf } from "./CropOverlay.js";
import { fitAspect, type Crop, type Size } from "./core/cropGeometry.js";
import type { EditValues } from "./core/editDraft.js";
import { renderEdit } from "./core/pixels.js";
import { previewEdit, type EditSource } from "./core/useEditSource.js";
import { formatMessage, type PictureMessages } from "./messages.js";
import type { PictureKind, PictureRecord, PicturePlace } from "./types.js";

export type CheckCode = "too_small" | "wrong_shape";

export const ASPECT_TOLERANCE = 0.02;

function differsFrom(size: Size, aspect: Size): boolean {
  return Math.abs(size.width / size.height / (aspect.width / aspect.height) - 1) > ASPECT_TOLERANCE;
}

export function outputChecks(input: {
  frame: Size | null;
  aspect: Size | null;
  crop: Crop | null;
  kind: PictureKind | null;
}): CheckCode[] {
  const { frame, aspect, crop, kind } = input;
  if (frame === null || kind === null) return [];
  const output = crop ?? fitAspect(frame, aspect);
  const codes: CheckCode[] = [];
  if (output.width < kind.min_width || output.height < kind.min_height) codes.push("too_small");
  if (crop !== null && kind.aspect !== null && differsFrom(output, kind.aspect)) codes.push("wrong_shape");
  return codes;
}

export function tooSmallShortText(
  input: { frame: Size | null; aspect: Size | null; crop: Crop | null; kind: PictureKind | null },
  messages: PictureMessages,
): string | null {
  const { frame, kind } = input;
  if (frame === null || kind === null || !outputChecks(input).includes("too_small")) return null;
  return formatMessage(messages.statusTooSmall, {
    minWidth: kind.min_width,
    minHeight: kind.min_height,
  });
}

export function tooSmallText(
  input: { frame: Size | null; aspect: Size | null; crop: Crop | null; kind: PictureKind | null },
  messages: PictureMessages,
): string | null {
  const { frame, aspect, crop, kind } = input;
  if (frame === null || kind === null || !outputChecks(input).includes("too_small")) return null;
  const output = crop ?? fitAspect(frame, aspect);
  return formatMessage(messages.checkTooSmallText, {
    width: output.width,
    height: output.height,
    minWidth: kind.min_width,
    minHeight: kind.min_height,
  });
}

export interface ChecksPanelProps {
  frame: Size | null;
  aspect: Size | null;
  crop: Crop | null;
  kind: PictureKind | null;
  messages: PictureMessages;
  places: PicturePlace[];
  edit: EditValues;
  source: EditSource;
  onAdjustCrop(): void;
  onReviewFraming(): void;
}

export function ChecksPanel({
  frame,
  aspect,
  crop,
  kind,
  messages,
  places,
  edit,
  source,
  onAdjustCrop,
  onReviewFraming,
}: ChecksPanelProps): ReactElement {
  if (frame === null) return <p>{messages.checksUnknown}</p>;
  const output = crop ?? fitAspect(frame, aspect);
  const framing = { automatic: messages.captionAutomatic, custom: messages.captionCustom, fit: messages.captionFit }[
    framingOf(crop, frame)
  ];
  const codes = outputChecks({ frame, aspect, crop, kind });
  const cards: ReactNode[] = [];
  if (kind !== null && codes.includes("too_small")) {
    cards.push(
      <li key="too_small">
        <h3>{messages.checkTooSmall}</h3>
        <p>
          {formatMessage(messages.checkTooSmallText, {
            width: output.width,
            height: output.height,
            minWidth: kind.min_width,
            minHeight: kind.min_height,
          })}
        </p>
        {frame.width >= kind.min_width && frame.height >= kind.min_height ? (
          <button type="button" className="pk-button" onClick={onAdjustCrop}>
            {messages.checkAdjustCrop}
          </button>
        ) : null}
      </li>,
    );
  }
  if (kind?.aspect && codes.includes("wrong_shape")) {
    cards.push(
      <li key="wrong_shape">
        <h3>{messages.checkWrongShape}</h3>
        <p>{formatMessage(messages.checkWrongShapeText, { ratio: `${kind.aspect.width}:${kind.aspect.height}` })}</p>
        <button type="button" className="pk-button" onClick={onAdjustCrop}>
          {messages.checkAdjustShape}
        </button>
      </li>,
    );
  }
  const advisory =
    kind?.aspect && differsFrom(frame, kind.aspect) ? (
      <section className="pk-advisory">
        <span className="pk-advisory-glyph" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5M12 8h.01" />
          </svg>
        </span>
        <div className="pk-advisory-body">
          <h3>{messages.checkSourceShapeTitle}</h3>
          <p>{formatMessage(messages.checkSourceShapeText, { width: frame.width, height: frame.height })}</p>
          <button type="button" className="pk-button" onClick={onReviewFraming}>
            {messages.checkReviewFraming}
          </button>
        </div>
      </section>
    ) : null;
  return (
    <>
      <p className="pk-check-summary">
        {formatMessage(messages.checksFraming, { framing, width: output.width, height: output.height })}
      </p>
      {kind === null ? <p>{messages.checksUnknown}</p> : null}
      {cards.length > 0 ? <ul className="pk-checks">{cards}</ul> : null}
      {kind !== null && cards.length === 0 ? <p className="pk-check-none">{messages.checksNone}</p> : null}
      {advisory}
      <PlacesSection places={places} edit={edit} source={source} messages={messages} />
    </>
  );
}

function PlaceBox({ place, edit, source }: { place: PicturePlace; edit: EditValues; source: EditSource }): ReactElement {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const raster = source.status === "ready" ? source.raster : null;
  const scale = source.status === "ready" ? source.scale : 1;

  useEffect(() => {
    if (raster === null) return;
    const frame = window.requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      const out = renderEdit(raster, previewEdit(edit, scale, raster));
      canvas.width = out.width;
      canvas.height = out.height;
      const image = context.createImageData(out.width, out.height);
      image.data.set(out.data);
      context.putImageData(image, 0, 0);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [raster, scale, edit]);

  const position = edit.focalX === null || edit.focalY === null ? "50% 50%" : `${edit.focalX}% ${edit.focalY}%`;
  return (
    <figure className="pk-place">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          width: `${place.width}px`,
          maxWidth: "100%",
          aspectRatio: `${place.width} / ${place.height}`,
          objectFit: "cover",
          objectPosition: position,
        }}
      />
      <figcaption>{place.labelKey}</figcaption>
    </figure>
  );
}

function PlacesSection({
  places,
  edit,
  source,
  messages,
}: {
  places: PicturePlace[];
  edit: EditValues;
  source: EditSource;
  messages: PictureMessages;
}): ReactElement {
  const id = useId();
  const cropping = places.filter((place) => place.fit === "cover");
  return (
    <section className="pk-places-section" aria-labelledby={`${id}-places`}>
      <h3 id={`${id}-places`}>{messages.placesHeading}</h3>
      {cropping.length === 0 ? (
        <p className="pk-note">{messages.placesNone}</p>
      ) : (
        <div className="pk-places">
          {cropping.map((place) => (
            <PlaceBox key={place.place} place={place} edit={edit} source={source} />
          ))}
        </div>
      )}
    </section>
  );
}

export interface DetailsPanelProps {
  picture: PictureRecord;
  format: string;
  kinds: PictureKind[];
  messages: PictureMessages;
  kindField?: ReactNode;
  details?: ReactNode;
}

export function DetailsPanel({ picture, format, kinds, messages, kindField, details }: DetailsPanelProps): ReactElement {
  const kind = kinds.find((entry) => entry.kind === picture.kind);
  return (
    <>
      <section className="pk-file">
        <h3>{messages.detailsFile}</h3>
        <p className="pk-file-line">
          {picture.width !== null && picture.height !== null
            ? `${format} · ${formatMessage(messages.captionSize, { width: picture.width, height: picture.height })}`
            : format}
        </p>
        {kindField === undefined && (
          <dl className="pk-kind">
            <dt>{messages.detailsKind}</dt>
            <dd>{kind?.label ?? picture.kind}</dd>
          </dl>
        )}
        {kindField}
      </section>
      {details}
    </>
  );
}
