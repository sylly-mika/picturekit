import { useCallback, useEffect, useEffectEvent, useState } from "react";
import type { PictureRecord, PictureSourceApi } from "../types.js";
import { clampCropToFrame, straightenFrame, turnedSize, uprightSize } from "./geometry.js";
import type { PixelEdit, Raster } from "./pixels.js";

export const PREVIEW_MAX_SIDE = 800;
export const EDIT_SOURCE_POLL_INTERVAL_MS = 2000;
export const EDIT_SOURCE_POLL_LIMIT = 30;
export type RasterLoader = (url: string, maxSide: number) => Promise<Raster>;
export type EditSource =
  | { status: "loading" }
  | { status: "preparing" }
  | { status: "failed" }
  | { status: "error"; retry: () => void }
  | { status: "ready"; raster: Raster; scale: number };

/** Answers the picture's edit source, asking again every EDIT_SOURCE_POLL_INTERVAL_MS while the worker makes it. */
export function useEditSource(
  api: PictureSourceApi,
  object: PictureRecord,
  load: RasterLoader = loadRaster,
): EditSource {
  const { id, content_sha256: sha, width, height, orientation } = object;
  const [attempt, setAttempt] = useState(0);
  const [recorded, setRecorded] = useState<{ key: string; source: EditSource } | null>(null);
  const stateAtOpen = useEffectEvent(() => object.renditions_state);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const key = `${id}:${sha}:${attempt}`;

  useEffect(() => {
    if (width === null || height === null) return undefined;
    const upright = uprightSize(width, height, orientation).width;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let answers = 0;
    let state = stateAtOpen();
    const record = (source: EditSource) => setRecorded({ key, source });
    const fail = () => {
      if (!cancelled) record({ status: "error", retry });
    };
    const ask = () => {
      timer = setTimeout(() => {
        api.get(id).then((detail) => {
          if (cancelled) return;
          state = detail.renditions_state;
          if (detail.edit_source_ready) {
            download(true);
          } else if (detail.renditions_state === "failed") {
            record({ status: "failed" });
          } else {
            answers += 1;
            if (answers >= EDIT_SOURCE_POLL_LIMIT) record({ status: "failed" });
            else ask();
          }
        }, fail);
      }, EDIT_SOURCE_POLL_INTERVAL_MS);
    };
    const download = (fromDetail: boolean) => {
      api.download(id, undefined, true).then((link) => {
        if (cancelled) return;
        if (link.edit_source) {
          load(link.url, PREVIEW_MAX_SIDE).then((loaded) => {
            if (cancelled) return;
            record({ status: "ready", raster: loaded, scale: loaded.width / upright });
          }, fail);
        } else if (state === "failed") {
          record({ status: "failed" });
        } else {
          if (fromDetail) answers += 1;
          if (answers >= EDIT_SOURCE_POLL_LIMIT) record({ status: "failed" });
          else {
            record({ status: "preparing" });
            ask();
          }
        }
      }, fail);
    };
    download(false);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [api, load, id, sha, width, height, orientation, attempt, retry, key]);

  if (width === null || height === null) return { status: "failed" };
  if (recorded === null || recorded.key !== key) return { status: "loading" };
  return recorded.source;
}

export const loadRaster: RasterLoader = async (url, maxSide) => {
  const response = await fetch(url, { credentials: "omit" });
  if (!response.ok) throw new Error(`edit source answered ${response.status}`);
  const bitmap = await createImageBitmap(await response.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const f = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * f));
  const height = Math.max(1, Math.round(bitmap.height * f));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no 2d canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return { width, height, data: ctx.getImageData(0, 0, width, height).data };
};

export function previewEdit(edit: PixelEdit, scale: number, raster: Raster): PixelEdit {
  const { crop } = edit;
  if (crop === null || scale === 1) return edit;
  const scaled = {
    left: Math.round(crop.left * scale),
    top: Math.round(crop.top * scale),
    width: Math.max(1, Math.round(crop.width * scale)),
    height: Math.max(1, Math.round(crop.height * scale)),
  };
  const frame = straightenFrame(turnedSize({ width: raster.width, height: raster.height }, edit.rotation), edit.straighten);
  if (scaled.left < 0 || scaled.top < 0) {
    const held = { ...scaled };
    if (scaled.left < 0) {
      held.width = Math.max(scaled.width, frame.width - scaled.left);
    } else {
      held.width = Math.min(scaled.width, frame.width);
      held.left = Math.min(Math.max(scaled.left, 0), frame.width - held.width);
    }
    if (scaled.top < 0) {
      held.height = Math.max(scaled.height, frame.height - scaled.top);
    } else {
      held.height = Math.min(scaled.height, frame.height);
      held.top = Math.min(Math.max(scaled.top, 0), frame.height - held.height);
    }
    return { ...edit, crop: held };
  }
  return { ...edit, crop: clampCropToFrame(scaled, frame) };
}
