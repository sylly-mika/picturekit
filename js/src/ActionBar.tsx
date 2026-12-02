import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode } from "react";
import type { PictureMessages } from "./messages.js";
import type { PictureDraft } from "./usePictureDraft.js";
import type { PictureEditorProps } from "./types.js";

export interface ActionBarProps {
  draft: PictureDraft;
  canWrite: boolean;
  renditions: PictureEditorProps["renditions"];
  messages: PictureMessages;
  small: string | null;
}

type SaveState = "saving" | "failed" | "dirty" | "saved" | "clean";

const RENDITION_KEYS: Record<NonNullable<PictureEditorProps["renditions"]>, keyof PictureMessages> = {
  pending: "renditionsPending",
  ready: "renditionsReady",
  failed: "renditionsFailed",
};

function saveStateOf(draft: PictureDraft, messages: PictureMessages): { state: SaveState; text: string } {
  if (draft.saving) return { state: "saving", text: messages.saving };
  if (draft.failure !== null && draft.dirty) return { state: "failed", text: messages.saveFailed };
  if (draft.dirty) return { state: "dirty", text: messages.unsaved };
  if (draft.savedOnce) return { state: "saved", text: messages.saved };
  return { state: "clean", text: messages.allSaved };
}

function ActionIcon({ children }: { children: ReactNode }) {
  return (
    <svg className="pk-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

export function ActionBar({ draft, canWrite, renditions, messages, small }: ActionBarProps): ReactElement {
  const id = useId();
  const menuId = `${id}-menu`;
  const hintId = `${id}-discard-hint`;
  const descId = `${id}-status-description`;
  const moreRef = useRef<HTMLButtonElement>(null);
  const moreWrapRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<"status" | "save" | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const idle = canWrite && !draft.saving;
  const { state, text } = saveStateOf(draft, messages);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && moreWrapRef.current?.contains(event.target)) return;
      setMenuOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [menuOpen]);

  useEffect(() => {
    if (draft.saving || pendingFocus.current === null) return;
    const target = pendingFocus.current === "status" ? statusRef.current : saveRef.current;
    pendingFocus.current = null;
    target?.focus();
  }, [draft.saving]);

  async function onSave(event: MouseEvent<HTMLButtonElement>) {
    const fromButton = document.activeElement === event.currentTarget;
    const outcome = await draft.save();
    if (!fromButton) return;
    if (outcome === "saved") pendingFocus.current = "status";
    if (outcome === "failed") pendingFocus.current = "save";
  }

  function reset() {
    draft.reset();
    setMenuOpen(false);
    moreRef.current?.focus();
  }

  function onMoreKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!menuOpen || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    setMenuOpen(false);
    moreRef.current?.focus();
  }

  return (
    <>
      <div role="group" aria-label={messages.history} className="pk-history">
        <button
          type="button"
          className="pk-icon-button"
          aria-label={messages.undo}
          disabled={!idle || !draft.canUndo}
          onClick={() => draft.undo()}
        >
          <ActionIcon>
            <path d="m9 6-5 5 5 5M4 11h10a5 5 0 0 1 5 5v2" />
          </ActionIcon>
        </button>
        <button
          type="button"
          className="pk-icon-button"
          aria-label={messages.redo}
          disabled={!idle || !draft.canRedo}
          onClick={() => draft.redo()}
        >
          <ActionIcon>
            <path d="m15 6 5 5-5 5m5-5H10a5 5 0 0 0-5 5v2" />
          </ActionIcon>
        </button>
        <div className="pk-more" ref={moreWrapRef} onKeyDown={onMoreKeyDown}>
          <button
            ref={moreRef}
            type="button"
            className="pk-icon-button"
            aria-label={messages.moreActions}
            aria-haspopup="true"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            disabled={!idle}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <ActionIcon>
              <circle cx="5" cy="12" r="1" />
              <circle cx="12" cy="12" r="1" />
              <circle cx="19" cy="12" r="1" />
            </ActionIcon>
          </button>
          <div className="pk-menu" id={menuId} hidden={!menuOpen}>
            <button type="button" className="pk-button" disabled={!idle || !draft.canReset} onClick={reset}>
              {messages.reset}
            </button>
          </div>
        </div>
      </div>
      <span
        ref={statusRef}
        className="pk-status"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        aria-describedby={descId}
        tabIndex={-1}
        data-state={state}
      >
        <span className="pk-status-save">{text}</span>
        {small !== null && <span className="pk-status-warning">{small}</span>}
        <span id={descId} className="pk-sr-only">
          {state === "failed" && draft.failure ? <span className="pk-status-detail">{draft.failure}</span> : null}
          {renditions !== null ? (
            <span className="pk-status-renditions">{messages[RENDITION_KEYS[renditions]]}</span>
          ) : null}
        </span>
      </span>
      <div className="pk-commit">
        <button
          type="button"
          className="pk-button"
          aria-describedby={hintId}
          disabled={!idle || !draft.dirty}
          onClick={() => draft.discard()}
        >
          {messages.discard}
        </button>
        <span id={hintId} className="pk-sr-only">
          {messages.discardHint}
        </span>
        <button
          ref={saveRef}
          type="button"
          className="pk-button pk-primary"
          disabled={!idle || !draft.dirty}
          onClick={(event) => void onSave(event)}
        >
          {draft.saving ? messages.saving : state === "failed" ? messages.retrySave : messages.save}
        </button>
      </div>
    </>
  );
}

export interface CloseGuardProps {
  open: boolean;
  messages: PictureMessages;
  onKeep(): void;
  onDiscard(): void;
}

export function CloseGuard({ open, messages, onKeep, onDiscard }: CloseGuardProps): ReactElement | null {
  const id = useId();
  const titleId = `${id}-title`;
  const textId = `${id}-text`;
  const keepRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    keepRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [open]);

  if (!open) return null;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onKeep();
  }

  return (
    <div className="pk-confirm-layer" onKeyDown={onKeyDown}>
      <section
        className="pk-confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
      >
        <h2 id={titleId}>{messages.closeTitle}</h2>
        <p id={textId}>{messages.closeText}</p>
        <div className="pk-confirm-actions">
          <button ref={keepRef} type="button" className="pk-button" onClick={onKeep}>
            {messages.keepEditing}
          </button>
          <button type="button" className="pk-button" onClick={onDiscard}>
            {messages.discard}
          </button>
        </div>
      </section>
    </div>
  );
}
