import { useEffect, useLayoutEffect, useRef } from "react";
import type { GalleryItem } from "./gallery.js";

export const GALLERY_POLL_INTERVAL_MS = 3000;
export const GALLERY_POLL_LIMIT = 40;

interface Run {
  count: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  live: boolean;
}

/** Asks the app again for each pending picture every GALLERY_POLL_INTERVAL_MS, at most GALLERY_POLL_LIMIT times, and hands each answer to onItem. */
export function usePendingRefresh(
  items: GalleryItem[],
  refresh: (id: string) => Promise<GalleryItem>,
  onItem: (item: GalleryItem) => void,
): void {
  const refreshRef = useRef(refresh);
  const onItemRef = useRef(onItem);
  const runs = useRef(new Map<string, Run>());
  const pendingKey = items
    .filter((item) => item.renditions_state === "pending")
    .map((item) => item.id)
    .join("\n");

  useLayoutEffect(() => {
    refreshRef.current = refresh;
    onItemRef.current = onItem;
  });

  function schedule(id: string, run: Run) {
    run.timer = setTimeout(() => ask(id, run), GALLERY_POLL_INTERVAL_MS);
  }

  function ask(id: string, run: Run) {
    run.timer = undefined;
    let asked: Promise<GalleryItem>;
    try {
      asked = refreshRef.current(id);
    } catch {
      finish(id, run, false);
      return;
    }
    asked.then(
      (item) => {
        if (!run.live) return;
        try {
          onItemRef.current(item);
        } catch {
          finish(id, run, false);
          return;
        }
        finish(id, run, item.renditions_state === "pending");
      },
      () => {
        if (run.live) finish(id, run, true);
      },
    );
  }

  function finish(id: string, run: Run, again: boolean) {
    run.count += 1;
    if (again && run.count < GALLERY_POLL_LIMIT) schedule(id, run);
    else run.live = false;
  }

  function start(id: string) {
    const run: Run = { count: 0, timer: undefined, live: true };
    runs.current.set(id, run);
    schedule(id, run);
  }

  function stop(run: Run) {
    run.live = false;
    clearTimeout(run.timer);
    run.timer = undefined;
  }

  useEffect(() => {
    const ids = pendingKey === "" ? [] : pendingKey.split("\n");
    for (const [id, run] of runs.current) {
      if (!ids.includes(id)) {
        stop(run);
        runs.current.delete(id);
      }
    }
    for (const id of ids) {
      if (!runs.current.has(id)) start(id);
    }
  }, [pendingKey]);

  useEffect(
    () => () => {
      for (const run of runs.current.values()) stop(run);
      runs.current.clear();
    },
    [],
  );
}
