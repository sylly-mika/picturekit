import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PictureLink as MediaLink, PictureRecord as MediaObject } from "../types.js";
import { COVER_MEDIA_ID, MEDIA_SIGNED_URL, deferred, mediaObject, mediaObjectDetail, problem } from "./testHelpers.js";
import { previewEdit, useEditSource } from "./useEditSource.js";
import type { PixelEdit, Raster } from "./pixels.js";

const ORIGINAL_URL = "https://objects.test/media/f1111111-original.jpg?sig=1a2b";

const link = (url: string, edit_source: boolean): MediaLink => ({
  url,
  expires_at: "2026-02-10T09:00:00Z",
  edit_source,
});

const raster = (width: number, height: number): Raster => ({
  width,
  height,
  data: new Uint8ClampedArray(width * height * 4),
});

const api = { get: vi.fn(), download: vi.fn() };
const load = vi.fn();

const flush = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

function render(object: MediaObject) {
  return renderHook(
    ({ obj }: { obj: MediaObject }) => useEditSource(api, obj, load),
    { initialProps: { obj: object } },
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  api.get.mockReset();
  api.download.mockReset();
  load.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useEditSource", () => {
  it.each([
    ["1", mediaObject(), raster(800, 533), 800 / 1200],
    ["6", mediaObject({ orientation: 6 }), raster(533, 800), 533 / 800],
  ])("previews the edit source at preview scale (orientation %s)", async (_name, object, loaded, scale) => {
    api.download.mockResolvedValue(link(MEDIA_SIGNED_URL, true));
    load.mockResolvedValue(loaded);
    const { result } = render(object);
    await flush();
    expect(result.current).toEqual({ status: "ready", raster: loaded, scale });
    expect(api.download.mock.calls).toEqual([[COVER_MEDIA_ID, undefined, true]]);
    expect(load.mock.calls).toEqual([[MEDIA_SIGNED_URL, 800]]);
    expect(api.get).not.toHaveBeenCalled();
  });

  it("waits while the edit source is prepared, then previews it", async () => {
    api.download
      .mockResolvedValueOnce(link(ORIGINAL_URL, false))
      .mockResolvedValueOnce(link(MEDIA_SIGNED_URL, true));
    api.get
      .mockResolvedValueOnce(mediaObjectDetail({ edit_source_ready: false }))
      .mockResolvedValueOnce(mediaObjectDetail({ edit_source_ready: true }));
    load.mockResolvedValue(raster(800, 533));
    const { result } = render(mediaObject({ edit_source_ready: false }));
    await flush();
    expect(result.current).toEqual({ status: "preparing" });
    expect(api.get).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
    await flush(1999);
    expect(api.get).not.toHaveBeenCalled();
    await flush(1);
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(result.current).toEqual({ status: "preparing" });
    await flush(2000);
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(api.download).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("ready");
    expect(load.mock.calls).toEqual([[MEDIA_SIGNED_URL, 800]]);
  });

  it.each([
    ["the file failed", "failed", 1],
    ["a minute passed", "pending", 30],
  ])("stops waiting when the file cannot be read (%s)", async (_name, state, polls) => {
    api.download.mockResolvedValue(link(ORIGINAL_URL, false));
    api.get.mockResolvedValue(mediaObjectDetail({ edit_source_ready: false, renditions_state: state as "failed" | "pending" }));
    const { result } = render(mediaObject({ edit_source_ready: false }));
    await flush();
    if (state === "failed") {
      await flush(2000);
      expect(result.current).toEqual({ status: "failed" });
      expect(api.get).toHaveBeenCalledTimes(1);
      await flush(10000);
      expect(api.get).toHaveBeenCalledTimes(1);
    } else {
      await flush(58000);
      expect(result.current).toEqual({ status: "preparing" });
      expect(api.get).toHaveBeenCalledTimes(polls - 1);
      await flush(2000);
      expect(result.current).toEqual({ status: "failed" });
      expect(api.get).toHaveBeenCalledTimes(polls);
      await flush(10000);
      expect(api.get).toHaveBeenCalledTimes(polls);
    }
    expect(load).not.toHaveBeenCalled();
  });

  it("stops waiting when the detail is ready but the download has no edit source", async () => {
    api.download.mockResolvedValue(link(ORIGINAL_URL, false));
    api.get.mockResolvedValue(mediaObjectDetail({ edit_source_ready: true, renditions_state: "pending" }));
    const { result } = render(mediaObject({ edit_source_ready: false, renditions_state: "pending" }));
    await flush();
    expect(result.current).toEqual({ status: "preparing" });
    await flush(58000);
    expect(result.current).toEqual({ status: "preparing" });
    expect(api.get).toHaveBeenCalledTimes(29);
    await flush(2000);
    expect(result.current).toEqual({ status: "failed" });
    expect(api.get).toHaveBeenCalledTimes(30);
    await flush(10000);
    expect(api.get).toHaveBeenCalledTimes(30);
    expect(load).not.toHaveBeenCalled();
  });

  it("does not wait at all for a picture whose file had failed", async () => {
    api.download.mockResolvedValue(link(ORIGINAL_URL, false));
    const { result } = render(mediaObject({ edit_source_ready: false, renditions_state: "failed" }));
    await flush();
    expect(result.current).toEqual({ status: "failed" });
    expect(api.get).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it("answers a failed read with a retry", async () => {
    api.download
      .mockRejectedValueOnce(problem(500))
      .mockResolvedValueOnce(link(MEDIA_SIGNED_URL, true));
    load.mockResolvedValue(raster(800, 533));
    const { result } = render(mediaObject());
    await flush();
    expect(result.current.status).toBe("error");
    act(() => {
      if (result.current.status === "error") result.current.retry();
    });
    await flush();
    expect(api.download).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("ready");
  });

  it("keeps the source across a saved edit and reloads it for a replaced file", async () => {
    api.download.mockResolvedValue(link(MEDIA_SIGNED_URL, true));
    const first = raster(800, 533);
    const second = raster(600, 400);
    load.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const { result, rerender } = render(mediaObject());
    await flush();
    expect(result.current).toEqual({ status: "ready", raster: first, scale: 800 / 1200 });
    rerender({ obj: mediaObject({ revision: 2 }) });
    await flush();
    expect(api.download).toHaveBeenCalledTimes(1);
    expect(result.current).toEqual({ status: "ready", raster: first, scale: 800 / 1200 });
    rerender({ obj: mediaObject({ revision: 3, content_sha256: "b".repeat(64) }) });
    await flush();
    expect(api.download).toHaveBeenCalledTimes(2);
    expect(result.current).toEqual({ status: "ready", raster: second, scale: 600 / 1200 });
  });

  it("drops a late answer for a replaced file", async () => {
    api.download.mockResolvedValue(link(MEDIA_SIGNED_URL, true));
    const late = deferred<Raster>();
    const second = raster(600, 400);
    load.mockReturnValueOnce(late.promise).mockResolvedValueOnce(second);
    const { result, rerender } = render(mediaObject());
    await flush();
    rerender({ obj: mediaObject({ content_sha256: "b".repeat(64) }) });
    await flush();
    expect(result.current).toEqual({ status: "ready", raster: second, scale: 600 / 1200 });
    late.resolve(raster(800, 533));
    await flush();
    expect(result.current).toEqual({ status: "ready", raster: second, scale: 600 / 1200 });
  });
});

describe("previewEdit", () => {
  const EDIT: PixelEdit = {
    rotation: 0,
    flip: false,
    straighten: 0,
    crop: null,
    brightness: 0,
    contrast: 0,
    whitenBackground: false,
    whitenTolerance: 24,
  };
  const picture: Raster = { width: 400, height: 600, data: new Uint8ClampedArray(4 * 400 * 600) };

  it("keeps a fitted crop past the frame", () => {
    expect(previewEdit({ ...EDIT, crop: { left: -200, top: 0, width: 1200, height: 1200 } }, 0.5, picture).crop).toEqual({
      left: -100,
      top: 0,
      width: 600,
      height: 600,
    });
    expect(previewEdit({ ...EDIT, crop: { left: 0, top: 200, width: 800, height: 800 } }, 0.5, picture).crop).toEqual({
      left: 0,
      top: 100,
      width: 400,
      height: 400,
    });
  });
});
