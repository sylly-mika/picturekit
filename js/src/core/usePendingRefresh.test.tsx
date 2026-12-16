import { act, cleanup, renderHook } from "@testing-library/react";
import { StrictMode, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GalleryItem, GalleryState } from "./gallery.js";
import { deferred } from "./testHelpers.js";
import { GALLERY_POLL_INTERVAL_MS, GALLERY_POLL_LIMIT, usePendingRefresh } from "./usePendingRefresh.js";

type Props = {
  items: GalleryItem[];
  refresh: (id: string) => Promise<GalleryItem>;
  onItem: (item: GalleryItem) => void;
};

const item = (id: string, state: GalleryState): GalleryItem => ({ id, name: id + ".jpg", media_type: "image/jpeg", renditions_state: state });
const flush = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

function mount(items: GalleryItem[], refresh: (id: string) => Promise<GalleryItem>, onItem: (item: GalleryItem) => void) {
  return renderHook((p: Props) => usePendingRefresh(p.items, p.refresh, p.onItem), { initialProps: { items, refresh, onItem } });
}

function Strict({ children }: { children: ReactNode }) {
  return <StrictMode>{children}</StrictMode>;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("usePendingRefresh", () => {
  it("asks for each pending picture after the interval and hands every answer to the app", async () => {
    expect(GALLERY_POLL_INTERVAL_MS).toBe(3000);
    expect(GALLERY_POLL_LIMIT).toBe(40);
    const items = [item("id-a", "pending"), item("id-b", "pending"), item("id-c", "ready"), item("id-d", "failed"), item("id-e", "none")];
    const answersB = [item("id-b", "pending"), item("id-b", "ready")];
    const refresh = vi.fn(async (id: string) => (id === "id-a" ? item("id-a", "ready") : answersB.shift()!));
    const onItem = vi.fn();
    mount(items, refresh, onItem);
    await flush(2999);
    expect(refresh).not.toHaveBeenCalled();
    await flush(1);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(refresh.mock.calls.map(([id]) => id).sort()).toEqual(["id-a", "id-b"]);
    expect(onItem).toHaveBeenCalledWith(item("id-a", "ready"));
    expect(onItem).toHaveBeenCalledWith(item("id-b", "pending"));
    await flush(3000);
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(refresh).toHaveBeenLastCalledWith("id-b");
    expect(onItem).toHaveBeenLastCalledWith(item("id-b", "ready"));
    await flush(30000);
    expect(refresh.mock.calls.map(([id]) => id)).toEqual(["id-a", "id-b", "id-b"]);
  });

  it("stops after the poll limit while the answer stays pending", async () => {
    const refresh = vi.fn(async (id: string) => item(id, "pending"));
    const onItem = vi.fn();
    const view = mount([item("id-a", "pending")], refresh, onItem);
    await flush(40 * GALLERY_POLL_INTERVAL_MS);
    expect(refresh).toHaveBeenCalledTimes(40);
    expect(onItem).toHaveBeenCalledTimes(40);
    view.rerender({ items: [item("id-a", "pending")], refresh, onItem });
    await flush(300000);
    expect(refresh).toHaveBeenCalledTimes(40);
  });

  it("waits for the answer before the next interval", async () => {
    const pending = deferred<GalleryItem>();
    const refresh = vi.fn(() => pending.promise);
    mount([item("id-a", "pending")], refresh, vi.fn());
    await flush(3000);
    expect(refresh).toHaveBeenCalledTimes(1);
    await flush(9000);
    expect(refresh).toHaveBeenCalledTimes(1);
    pending.resolve(item("id-a", "pending"));
    await flush(2999);
    expect(refresh).toHaveBeenCalledTimes(1);
    await flush(1);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  describe("counts a refused ask and asks again", () => {
    it("asks again after one refusal and hands over the next answer", async () => {
      let asks = 0;
      const refresh = vi.fn(async (id: string) => {
        asks += 1;
        if (asks === 1) throw new Error("down");
        return item(id, "ready");
      });
      const onItem = vi.fn();
      mount([item("id-a", "pending")], refresh, onItem);
      await flush(3000);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(onItem).not.toHaveBeenCalled();
      await flush(3000);
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(onItem).toHaveBeenCalledTimes(1);
      expect(onItem).toHaveBeenCalledWith(item("id-a", "ready"));
    });

    it("stops at the poll limit when every ask is refused", async () => {
      const refresh = vi.fn(async (): Promise<GalleryItem> => {
        throw new Error("down");
      });
      const onItem = vi.fn();
      mount([item("id-a", "pending")], refresh, onItem);
      await flush(40 * GALLERY_POLL_INTERVAL_MS + 30000);
      expect(refresh).toHaveBeenCalledTimes(40);
      expect(onItem).not.toHaveBeenCalled();
    });
  });

  describe("ends the run when the refresh or the app throws", () => {
    it("ends the run when refresh throws before it returns a promise", async () => {
      const refresh = vi.fn((): Promise<GalleryItem> => {
        throw new Error("down");
      });
      const onItem = vi.fn();
      mount([item("id-a", "pending")], refresh, onItem);
      await flush(40 * GALLERY_POLL_INTERVAL_MS);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(onItem).not.toHaveBeenCalled();
    });

    it("ends the run when onItem throws and does not ask again", async () => {
      const refresh = vi.fn(async (id: string) => item(id, "pending"));
      const onItem = vi.fn(() => {
        throw new Error("app failed");
      });
      mount([item("id-a", "pending")], refresh, onItem);
      await flush(40 * GALLERY_POLL_INTERVAL_MS);
      expect(onItem).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("runs once under React.StrictMode and stops on unmount", async () => {
    const refresh = vi.fn(async (id: string) => item(id, "pending"));
    const onItem = vi.fn();
    const view = renderHook((p: Props) => usePendingRefresh(p.items, p.refresh, p.onItem), {
      initialProps: { items: [item("id-a", "pending")], refresh, onItem },
      wrapper: Strict,
    });
    await flush(3000);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onItem).toHaveBeenCalledTimes(1);
    view.unmount();
    await flush(30000);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onItem).toHaveBeenCalledTimes(1);
  });

  describe("stops when the app's list no longer shows the picture pending", () => {
    it("stops when the list shows the picture ready", async () => {
      const refresh = vi.fn(async (id: string) => item(id, "pending"));
      const onItem = vi.fn();
      const view = mount([item("id-a", "pending")], refresh, onItem);
      await flush(1000);
      view.rerender({ items: [item("id-a", "ready")], refresh, onItem });
      await flush(30000);
      expect(refresh).not.toHaveBeenCalled();
    });

    it("drops an answer that arrives after the list dropped the picture", async () => {
      const pending = deferred<GalleryItem>();
      const refresh = vi.fn(() => pending.promise);
      const onItem = vi.fn();
      const view = mount([item("id-a", "pending")], refresh, onItem);
      await flush(3000);
      expect(refresh).toHaveBeenCalledTimes(1);
      view.rerender({ items: [], refresh, onItem });
      pending.resolve(item("id-a", "pending"));
      await flush(30000);
      expect(onItem).not.toHaveBeenCalled();
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it("drops an answer that arrives after unmount", async () => {
      const pending = deferred<GalleryItem>();
      const refresh = vi.fn(() => pending.promise);
      const onItem = vi.fn();
      const view = mount([item("id-a", "pending")], refresh, onItem);
      await flush(3000);
      expect(refresh).toHaveBeenCalledTimes(1);
      view.unmount();
      pending.resolve(item("id-a", "pending"));
      await flush(30000);
      expect(onItem).not.toHaveBeenCalled();
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  it("starts a fresh run when a picture becomes pending again", async () => {
    const refresh = vi.fn(async (id: string) => item(id, "pending"));
    const onItem = vi.fn();
    const view = mount([item("id-a", "pending")], refresh, onItem);
    await flush(40 * GALLERY_POLL_INTERVAL_MS);
    expect(refresh).toHaveBeenCalledTimes(40);
    view.rerender({ items: [item("id-a", "ready")], refresh, onItem });
    view.rerender({ items: [item("id-a", "pending")], refresh, onItem });
    await flush(GALLERY_POLL_INTERVAL_MS);
    expect(refresh).toHaveBeenCalledTimes(41);
  });

  it("asks through the latest callbacks without moving the timer", async () => {
    const items = [item("id-a", "pending")];
    const refresh1 = vi.fn(async (id: string) => item(id, "pending"));
    const onItem1 = vi.fn();
    const refresh2 = vi.fn(async (id: string) => item(id, "ready"));
    const onItem2 = vi.fn();
    const view = mount(items, refresh1, onItem1);
    await flush(1500);
    view.rerender({ items, refresh: refresh2, onItem: onItem2 });
    await flush(1500);
    expect(refresh2).toHaveBeenCalledTimes(1);
    expect(refresh2).toHaveBeenCalledWith("id-a");
    expect(refresh1).not.toHaveBeenCalled();
    expect(onItem2).toHaveBeenCalledWith(item("id-a", "ready"));
    expect(onItem1).not.toHaveBeenCalled();
  });
});
