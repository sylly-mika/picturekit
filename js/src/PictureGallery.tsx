import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import {
  galleryReducer,
  initGallery,
  moveId,
  sameOrder,
  type GalleryCoreState,
  type GalleryGrab,
  type GalleryItem,
  type GalleryResult,
  type GalleryUploadResult,
} from "./core/gallery.js";
import { mergeGalleryMessages, type GalleryMessages } from "./galleryMessages.js";
import { formatMessage } from "./messages.js";
import { usePicturekitStyles } from "./styles.js";
import { useGalleryDrag } from "./useGalleryDrag.js";
import { useGalleryUpload } from "./useGalleryUpload.js";

export interface PictureGalleryProps {
  items: GalleryItem[];
  canWrite: boolean;
  renderThumbnail(item: GalleryItem): ReactNode;
  onReorder(ids: string[]): Promise<GalleryResult>;
  onRemove(id: string): Promise<GalleryResult>;
  onUpload?(file: File): Promise<GalleryUploadResult>;
  onPickFromLibrary?(): void;
  onEdit?(id: string): void;
  addBlocked?: string;
  accept?: string;
  maxBytes?: number;
  maxItems?: number;
  messages?: Partial<GalleryMessages>;
  nonce?: string;
}

interface Held {
  ids: string[];
  base: string;
}

interface Removal {
  id: string;
  index: number;
}

interface FocusTarget {
  id: string;
  control: "grip" | "earlier" | "later";
}

async function settle(call: () => Promise<GalleryResult>): Promise<GalleryResult> {
  try {
    return await call();
  } catch (error) {
    return { ok: false, message: String(error) };
  }
}

export function PictureGallery(props: PictureGalleryProps): ReactElement {
  usePicturekitStyles(props.nonce);
  const messages = mergeGalleryMessages(props.messages);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const addRef = useRef<HTMLButtonElement | null>(null);
  const upload = useGalleryUpload({
    items: props.items,
    canWrite: props.canWrite,
    onUpload: props.onUpload,
    addBlocked: props.addBlocked,
    maxBytes: props.maxBytes,
    maxItems: props.maxItems,
    messages,
    inputRef,
    addRef,
  });
  const hintId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const removal = useRef<Removal | null>(null);
  const [core, setCore] = useState<GalleryCoreState>(initGallery);
  const [held, setHeld] = useState<Held | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);
  const [syncedKey, setSyncedKey] = useState<string | null>(null);

  const itemsKey = JSON.stringify(props.items.map((item) => item.id));
  const itemIds = useMemo<string[]>(() => JSON.parse(itemsKey), [itemsKey]);
  const grab = core.grab;
  const shownIds: readonly string[] = grab ? grab.order : held && held.base === itemsKey ? held.ids : itemIds;
  const shown = shownIds.flatMap((id) => props.items.filter((item) => item.id === id));
  const drag = useGalleryDrag({
    ids: shownIds,
    onGrab: pickUp,
    onMove(id, to) {
      if (grab && grab.id === id) moveGrab(grab, to);
    },
    onDrop(id) {
      if (grab && grab.id === id) drop(grab);
    },
    onCancel(id) {
      if (grab && grab.id === id) cancelFromGrip(grab);
    },
  });

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  if (syncedKey !== itemsKey) {
    setSyncedKey(itemsKey);
    setCore((state) => galleryReducer(state, { type: "sync", ids: itemIds }));
  }

  useLayoutEffect(() => {
    const pending = removal.current;
    if (!pending || itemIds.includes(pending.id)) return;
    removal.current = null;
    const root = rootRef.current;
    const tiles = root ? Array.from(root.querySelectorAll<HTMLLIElement>(".pk-gallery-tile")) : [];
    const tile = tiles[Math.min(pending.index, tiles.length - 1)];
    const grip = tile?.querySelector<HTMLButtonElement>(".pk-gallery-grip");
    (grip ?? root)?.focus();
  }, [itemIds]);

  const shownRef = useRef(shownIds);
  useLayoutEffect(() => {
    shownRef.current = shownIds;
  });

  useLayoutEffect(() => {
    if (!focusTarget || !rootRef.current) return;
    const tile = Array.from(rootRef.current.querySelectorAll<HTMLLIElement>(".pk-gallery-tile"))[shownRef.current.indexOf(focusTarget.id)];
    const buttons = tile ? Array.from(tile.querySelectorAll<HTMLButtonElement>(".pk-gallery-actions button")) : [];
    const control = focusTarget.control === "earlier" ? buttons[1] : focusTarget.control === "later" ? buttons[2] : buttons[0];
    (control && !control.disabled ? control : buttons[0])?.focus();
  }, [focusTarget]);

  function nameOf(id: string): string {
    return props.items.find((item) => item.id === id)?.name ?? id;
  }

  function say(template: string, id: string, order: readonly string[]) {
    setAnnouncement(formatMessage(template, { name: nameOf(id), position: order.indexOf(id) + 1, count: order.length }));
  }

  function pickUp(id: string): boolean {
    if (grab) return false;
    setError(null);
    setCore(galleryReducer(core, { type: "grab", ids: shownIds, id }));
    say(messages.pickedUp, id, shownIds);
    return true;
  }

  function moveGrab(grabbed: GalleryGrab, to: number) {
    const next = galleryReducer(core, { type: "move", to });
    if (next === core) return;
    setCore(next);
    say(messages.moved, grabbed.id, next.grab?.order ?? grabbed.order);
    setFocusTarget({ id: grabbed.id, control: "grip" });
  }

  function drop(grabbed: GalleryGrab) {
    const order = [...grabbed.order];
    const changed = !sameOrder(grabbed.order, grabbed.from);
    setCore(galleryReducer(core, { type: "drop" }));
    say(messages.dropped, grabbed.id, order);
    setFocusTarget({ id: grabbed.id, control: "grip" });
    if (changed) send(order);
    else setHeld({ ids: order, base: itemsKey });
  }

  function cancelGrab(grabbed: GalleryGrab) {
    setCore(galleryReducer(core, { type: "cancel" }));
    setHeld({ ids: [...grabbed.from], base: itemsKey });
    say(messages.cancelled, grabbed.id, grabbed.from);
  }

  function cancelFromGrip(grabbed: GalleryGrab) {
    cancelGrab(grabbed);
    setFocusTarget({ id: grabbed.id, control: "grip" });
  }

  function send(ids: string[]) {
    setHeld({ ids, base: itemsKey });
    void settle(() => props.onReorder(ids)).then((result) => {
      if (!alive.current || result.ok) return;
      setHeld(null);
      setError(result.message);
    });
  }

  function onGripKey(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (!grab) {
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        pickUp(id);
      }
      return;
    }
    if (event.key !== "Tab") event.preventDefault();
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowUp":
        moveGrab(grab, grab.order.indexOf(grab.id) - 1);
        break;
      case "ArrowRight":
      case "ArrowDown":
        moveGrab(grab, grab.order.indexOf(grab.id) + 1);
        break;
      case "Home":
        moveGrab(grab, 0);
        break;
      case "End":
        moveGrab(grab, grab.order.length - 1);
        break;
      case " ":
      case "Enter":
        drop(grab);
        break;
      case "Escape":
      case "Tab":
        cancelFromGrip(grab);
        break;
    }
  }

  function pressMove(item: GalleryItem, edge: "main" | "earlier" | "later") {
    setError(null);
    const base = grab ? [...grab.from] : [...shownIds];
    if (grab) cancelGrab(grab);
    const index = base.indexOf(item.id);
    const ids = moveId(base, item.id, edge === "main" ? 0 : edge === "earlier" ? index - 1 : index + 1);
    if (sameOrder(ids, base)) return;
    say(messages.moved, item.id, ids);
    setFocusTarget({ id: item.id, control: edge === "main" ? "grip" : edge });
    send(ids);
  }

  function removeItem(id: string, index: number) {
    setError(null);
    if (grab) cancelGrab(grab);
    removal.current = { id, index };
    void settle(() => props.onRemove(id)).then((result) => {
      if (!alive.current || result.ok) return;
      if (removal.current?.id === id) removal.current = null;
      setError(result.message);
    });
  }

  function editItem(id: string) {
    setError(null);
    if (grab) cancelGrab(grab);
    props.onEdit?.(id);
  }

  return (
    <div
      className="pk-gallery"
      ref={rootRef}
      tabIndex={-1}
      data-pk-dropping={upload.dropping ? "" : undefined}
      onDragEnter={upload.onDragOver}
      onDragOver={upload.onDragOver}
      onDragLeave={upload.onDragLeave}
      onDrop={upload.onDrop}
      onPaste={upload.onPaste}
    >
      <span id={hintId} className="pk-sr-only">
        {messages.grabHint}
      </span>
      {props.items.length === 0 ? (
        <p className="pk-gallery-empty">{messages.empty}</p>
      ) : (
        <ul className="pk-gallery-grid" aria-label={messages.list}>
          {shown.map((item, index) => (
            <li
              className="pk-gallery-tile"
              key={item.id}
              {...drag.tileProps(item.id)}
              data-main={index === 0 ? "" : undefined}
              data-grabbed={grab?.id === item.id ? "" : undefined}
            >
              <div className="pk-gallery-thumb">{props.renderThumbnail(item)}</div>
              {item.renditions_state === "pending" && (
                <span className="pk-gallery-badge" data-state="pending">
                  {messages.processing}
                </span>
              )}
              {item.renditions_state === "failed" && (
                <span className="pk-gallery-badge" data-state="failed">
                  {messages.processingFailed}
                </span>
              )}
              <div className="pk-gallery-corner">
                {index === 0 ? (
                  <span className="pk-gallery-main">{messages.main}</span>
                ) : (
                  props.canWrite && (
                    <button
                      type="button"
                      aria-label={formatMessage(messages.makeMain, { name: item.name })}
                      onClick={() => pressMove(item, "main")}
                    >
                      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
                        <path
                          d="M12 4l2.3 4.7 5.2.8-3.8 3.7.9 5.2L12 15.8l-4.6 2.6.9-5.2-3.8-3.7 5.2-.8z"
                          stroke="currentColor"
                          fill="none"
                          strokeWidth="1.5"
                        />
                      </svg>
                    </button>
                  )
                )}
              </div>
              {props.canWrite && (
                <div className="pk-gallery-actions">
                  <button
                    type="button"
                    className="pk-gallery-grip"
                    aria-label={formatMessage(messages.grab, { name: item.name })}
                    aria-describedby={hintId}
                    aria-pressed={grab?.id === item.id}
                    onKeyDown={(event) => onGripKey(event, item.id)}
                    {...drag.gripProps(item.id)}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
                      <circle cx="9" cy="6" r="1.5" fill="currentColor" />
                      <circle cx="15" cy="6" r="1.5" fill="currentColor" />
                      <circle cx="9" cy="12" r="1.5" fill="currentColor" />
                      <circle cx="15" cy="12" r="1.5" fill="currentColor" />
                      <circle cx="9" cy="18" r="1.5" fill="currentColor" />
                      <circle cx="15" cy="18" r="1.5" fill="currentColor" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label={formatMessage(messages.moveEarlier, { name: item.name })}
                    disabled={index === 0}
                    onClick={() => pressMove(item, "earlier")}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
                      <path d="M15 6l-6 6 6 6" stroke="currentColor" fill="none" strokeWidth="1.5" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label={formatMessage(messages.moveLater, { name: item.name })}
                    disabled={index === shown.length - 1}
                    onClick={() => pressMove(item, "later")}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
                      <path d="M9 6l6 6-6 6" stroke="currentColor" fill="none" strokeWidth="1.5" />
                    </svg>
                  </button>
                  {props.onEdit && (
                    <button
                      type="button"
                      aria-label={formatMessage(messages.edit, { name: item.name })}
                      disabled={item.media_type === "image/gif"}
                      onClick={() => editItem(item.id)}
                    >
                      <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
                        <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" stroke="currentColor" fill="none" strokeWidth="1.5" />
                      </svg>
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={formatMessage(messages.remove, { name: item.name })}
                    onClick={() => removeItem(item.id, index)}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
                      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" fill="none" strokeWidth="1.5" />
                    </svg>
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {props.canWrite && (props.onUpload || props.onPickFromLibrary) && (
        <div className="pk-gallery-add">
          {props.onUpload && (
            <>
              <button type="button" className="pk-gallery-add-button" ref={addRef} onClick={upload.openChooser}>
                {messages.add}
              </button>
              <input
                ref={inputRef}
                type="file"
                multiple
                hidden
                tabIndex={-1}
                accept={props.accept}
                onChange={upload.onInputChange}
              />
            </>
          )}
          {props.onPickFromLibrary && (
            <button type="button" disabled={Boolean(props.addBlocked)} onClick={() => props.onPickFromLibrary?.()}>
              {messages.fromLibrary}
            </button>
          )}
          {props.onUpload &&
            (props.addBlocked ? (
              <p key={upload.refusals} className="pk-gallery-blocked" role={upload.refusals > 0 ? "alert" : undefined}>
                {props.addBlocked}
              </p>
            ) : (
              <p className="pk-gallery-hint">{messages.dropHint}</p>
            ))}
        </div>
      )}
      {props.canWrite && (
        <>
          <p className="pk-gallery-progress" aria-live="polite">
            {upload.progress}
          </p>
          <div className="pk-gallery-notices" aria-live="polite">
            {upload.notices.length > 0 && (
              <ul>
                {upload.notices.map((notice) => (
                  <li key={notice.key}>
                    {notice.text}
                    {notice.retryName !== null && (
                      <button type="button" onClick={() => upload.retry(notice.key)}>
                        {formatMessage(messages.retry, { name: notice.retryName })}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
      {error !== null && (
        <p className="pk-gallery-error" role="alert">
          {error}
        </p>
      )}
      <p className="pk-sr-only" role="status">
        {announcement}
      </p>
    </div>
  );
}
