import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";

export interface GalleryDragHandlers {
  ids: readonly string[];
  onGrab(id: string): boolean;
  onMove(id: string, to: number): void;
  onDrop(id: string): void;
  onCancel(id: string): void;
}
export interface GalleryTileDragProps {
  ref: (el: HTMLElement | null) => void;
  "data-pk-tile": string;
  "data-pk-dragging"?: "";
}
export interface GalleryGripDragProps {
  "data-pk-grip": "";
  onPointerDown(event: ReactPointerEvent<HTMLElement>): void;
}
export interface GalleryDrag {
  draggingId: string | null;
  tileProps(id: string): GalleryTileDragProps;
  gripProps(id: string): GalleryGripDragProps;
}

// WHY: the README Gallery section names this distance and the data-pk-grip, data-pk-tile and data-pk-dragging attributes as public hooks.
const DRAG_START_PX = 4;

interface Drag {
  id: string;
  grip: HTMLElement;
  x0: number;
  y0: number;
  active: boolean;
}

export function useGalleryDrag(handlers: GalleryDragHandlers): GalleryDrag {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const latest = useRef(handlers);
  const drag = useRef<Drag | null>(null);
  const tiles = useRef(new Map<string, HTMLElement>());
  const tileRefs = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const detach = useRef<(() => void) | null>(null);
  const swallow = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    return () => {
      detach.current?.();
      swallow.current?.();
      drag.current = null;
    };
  }, []);

  function tileRef(id: string) {
    let ref = tileRefs.current.get(id);
    if (!ref) {
      ref = (el) => {
        if (el) tiles.current.set(id, el);
        else tiles.current.delete(id);
      };
      tileRefs.current.set(id, ref);
    }
    return ref;
  }

  function hitTest(d: Drag, x: number, y: number) {
    const ids = latest.current.ids;
    for (const id of ids) {
      if (id === d.id) continue;
      const el = tiles.current.get(id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) {
        const to = ids.indexOf(id);
        if (to !== ids.indexOf(d.id)) latest.current.onMove(d.id, to);
        return;
      }
    }
  }

  function detachDrag() {
    detach.current?.();
    detach.current = null;
    drag.current = null;
  }

  function swallowNextClick(grip: HTMLElement) {
    swallow.current?.();
    const onClick = (event: MouseEvent) => {
      remove();
      if (event.target instanceof Node && grip.contains(event.target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const timer = window.setTimeout(remove, 0);
    function remove() {
      window.clearTimeout(timer);
      window.removeEventListener("click", onClick, { capture: true });
      swallow.current = null;
    }
    window.addEventListener("click", onClick, { capture: true });
    swallow.current = remove;
  }

  function endActive(d: Drag, dropped: boolean) {
    detachDrag();
    setDraggingId(null);
    if (dropped) {
      latest.current.onDrop(d.id);
      if (d.grip.isConnected) d.grip.focus({ preventScroll: true });
    } else {
      latest.current.onCancel(d.id);
    }
    swallowNextClick(d.grip);
  }

  function attach() {
    const end = (dropped: boolean) => {
      const current = drag.current;
      if (!current) return;
      if (current.active) endActive(current, dropped);
      else detachDrag();
    };
    const onMove = (event: PointerEvent) => {
      const current = drag.current;
      if (!current) return;
      if (!current.active) {
        if (Math.hypot(event.clientX - current.x0, event.clientY - current.y0) < DRAG_START_PX) return;
        current.active = true;
        // WHY: the hit test of this move reads the handlers, so the grab must be rendered before it.
        const grabbed = flushSync(() => latest.current.onGrab(current.id));
        if (!grabbed) {
          detachDrag();
          return;
        }
        current.grip.focus({ preventScroll: true });
        setDraggingId(current.id);
      }
      hitTest(current, event.clientX, event.clientY);
    };
    const onKey = (event: KeyboardEvent) => {
      if (!drag.current?.active) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") end(false);
    };
    const onUp = () => end(true);
    const onCancel = () => end(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("pointerdown", onCancel, { capture: true });
    detach.current = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("pointerdown", onCancel, { capture: true });
    };
  }

  function press(event: ReactPointerEvent<HTMLElement>, id: string) {
    if (event.button !== 0) return;
    event.preventDefault();
    detachDrag();
    drag.current = { id, grip: event.currentTarget, x0: event.clientX, y0: event.clientY, active: false };
    attach();
  }

  return {
    draggingId,
    tileProps(id) {
      return draggingId === id
        ? { ref: tileRef(id), "data-pk-tile": id, "data-pk-dragging": "" }
        : { ref: tileRef(id), "data-pk-tile": id };
    },
    gripProps(id) {
      return { "data-pk-grip": "", onPointerDown: (event) => press(event, id) };
    },
  };
}
