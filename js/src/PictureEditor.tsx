import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ActionBar, CloseGuard } from "./ActionBar.js";
import { CropInspector, KindField, StraightenField } from "./CropInspector.js";
import { FocusLayer, FocusSection } from "./FocusPoint.js";
import type { Crop } from "./core/cropGeometry.js";
import { straightenFrame, turnedSize, uprightSize } from "./core/geometry.js";
import { hasAlpha, isPlainBackground } from "./core/pixels.js";
import { useEditSource } from "./core/useEditSource.js";
import { formatMessage, mergePictureMessages, type PictureMessages } from "./messages.js";
import { useEditorMode } from "./mode.js";
import { ChecksPanel, DetailsPanel, outputChecks, tooSmallShortText } from "./Panels.js";
import { Stage } from "./stage/Stage.js";
import { useMediaQuery } from "./useMediaQuery.js";
import { usePicturekitStyles } from "./styles.js";
import { AdjustPanel, BackgroundPanel, SimpleLight } from "./ToneInspectors.js";
import { usePictureDraft } from "./usePictureDraft.js";
import type { EditorMode, PictureEditorProps, PictureKindName, PictureRecord } from "./types.js";

export type PictureTool = "crop" | "adjust" | "background";
export const PICTURE_TOOLS: readonly PictureTool[] = ["crop", "adjust", "background"];
const PHONE_QUERY = "(max-width: 767px)";

const CLOSE_ICON = <path d="m6 6 12 12M18 6 6 18" />;
const BACK_ICON = <path d="m12 19-7-7 7-7M5 12h14" />;
const CHECKLIST_ICON =<path d="M10 6h10M10 12h10M10 18h10M3 6l1 1 2-2m-3 7 1 1 2-2m-3 7 1 1 2-2" />;
const INFO_ICON = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 16v-4m0-4h.01" />
  </>
);
const IMAGE_ICON = (
  <>
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <circle cx="8.5" cy="8.5" r="1.5" />
    <path d="m21 15-5-5L5 21" />
  </>
);
const TOOL_ICONS: Record<PictureTool, ReactNode> = {
  crop: <path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14" />,
  adjust: <path d="M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M2 14h4m4-6h4m4 8h4" />,
  background: (
    <>
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M3 15 15 3M5 21 21 5m-8 16 8-8" />
    </>
  ),
};
const TOOL_LABELS: Record<PictureTool, keyof PictureMessages> = {
  crop: "toolCrop",
  adjust: "toolAdjust",
  background: "toolBackground",
};
const TOOL_SHORTCUTS: Record<PictureTool, string> = { crop: "C", adjust: "A", background: "W" };
const TOOL_KEYS = new Map<string, PictureTool>([
  ["c", "crop"],
  ["a", "adjust"],
  ["w", "background"],
]);
const FORMAT_NAMES = new Map<string, string>([
  ["image/jpeg", "JPEG"],
  ["image/png", "PNG"],
  ["image/webp", "WebP"],
  ["image/gif", "GIF"],
]);
const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
const EDITABLE = 'input, textarea, select, [contenteditable="true"]';

function isPictureTool(value: string | null): value is PictureTool {
  return PICTURE_TOOLS.some((tool) => tool === value);
}

function formatName(mediaType: string): string {
  return FORMAT_NAMES.get(mediaType) ?? mediaType.slice(mediaType.indexOf("/") + 1).toUpperCase();
}

function fileFacts(picture: PictureRecord): string {
  const format = formatName(picture.media_type);
  if (picture.width === null || picture.height === null) return format;
  return `${format} · ${picture.width} × ${picture.height} px`;
}

function Icon({ children }: { children: ReactNode }) {
  return (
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
      {children}
    </svg>
  );
}

// WHY: an inert region stays in the DOM, so its controls must not be the trap's ends.
function isHiddenIn(el: HTMLElement, dialog: HTMLElement): boolean {
  const hidden = el.closest('[inert], [aria-hidden="true"]');
  return hidden !== null && dialog.contains(hidden);
}

function trapTab(event: KeyboardEvent<HTMLDivElement>, title: HTMLElement | null) {
  const dialog = event.currentTarget;
  const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !isHiddenIn(el, dialog));
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) {
    event.preventDefault();
    return;
  }
  const active = document.activeElement;
  if (event.shiftKey && (active === first || active === title)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

function isTextEntry(target: EventTarget): boolean {
  return (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLInputElement && target.type !== "range")
  );
}

function hasMoreBelow(element: HTMLElement): boolean {
  const tail = parseFloat(element.style.getPropertyValue("--pk-inspector-scroll-tail")) || 0;
  return element.scrollTop + element.clientHeight < element.scrollHeight - tail - 1;
}

export function PictureEditor(props: PictureEditorProps): ReactElement {
  usePicturekitStyles(props.nonce);
  const messages = mergePictureMessages(props.messages);
  const [mode, changeMode] = useEditorMode(props.initialMode);
  const draft = usePictureDraft(props.picture, props.canWrite, props.save, messages);
  const source = useEditSource(props.api, props.picture);
  const [tool, setTool] = useState<PictureTool>("crop");
  const [placingFor, setPlacingFor] = useState<string | null>(null);
  const focusToggleRef = useRef<HTMLButtonElement>(null);
  const scope = `${mode}:${tool}`;
  const focusOpen = mode === "advanced" && tool === "crop";
  const placing = placingFor === scope && props.canWrite && !draft.saving;
  if (placingFor !== null && (placingFor !== scope || draft.saving)) setPlacingFor(null);
  const { picture } = props;
  const { rotation, straighten, crop, whitenBackground, whitenTolerance } = draft.state.draft;
  const frame = useMemo(
    () =>
      picture.width === null || picture.height === null
        ? null
        : straightenFrame(
            turnedSize(uprightSize(picture.width, picture.height, picture.orientation), rotation),
            straighten,
          ),
    [picture.width, picture.height, picture.orientation, rotation, straighten],
  );
  const raster = source.status === "ready" ? source.raster : null;
  const fill = useMemo<"white" | "transparent">(
    () =>
      raster !== null && hasAlpha(raster) && !(whitenBackground && isPlainBackground(raster, whitenTolerance))
        ? "transparent"
        : "white",
    [raster, whitenBackground, whitenTolerance],
  );
  const [kindName, setKindName] = useState<PictureKindName>(props.picture.kind);
  const [kindBusy, setKindBusy] = useState(false);
  const [kindError, setKindError] = useState<string | null>(null);
  const aspect = props.kinds.find((kind) => kind.kind === kindName)?.aspect ?? null;
  const interactive = props.canWrite && (mode === "simple" || tool === "crop") && !placing;
  const overlay =
    frame === null
      ? null
      : {
          frame,
          aspect,
          crop,
          fill,
          interactive,
          onCrop: (next: Crop | null, gesture: string) => draft.set({ crop: next }, gesture),
        };
  const id = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = `${id}-title`;
  const dockTitleId = `${id}-dock`;
  const inspectorId = `${id}-inspector`;
  const inspectorRef = useRef<HTMLElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const [inspectorHasMore, setInspectorHasMore] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [dimensionsOpen, setDimensionsOpen] = useState(false);
  const [panel, setPanel] = useState<"checks" | "details" | null>(null);
  const panelId = `${id}-panel`;
  const checksRef = useRef<HTMLButtonElement>(null);
  const detailsRef = useRef<HTMLButtonElement>(null);
  const dockHeadingRef = useRef<HTMLHeadingElement>(null);
  const pictureKind = props.kinds.find((entry) => entry.kind === picture.kind) ?? null;
  const warnings = outputChecks({ frame, aspect, crop, kind: pictureKind }).length;
  const smallNote = tooSmallShortText({ frame, aspect, crop, kind: pictureKind }, messages);
  const checksLabel =
    warnings === 0
      ? messages.checks
      : warnings === 1
        ? messages.checksOne
        : formatMessage(messages.checksMany, { count: warnings });

  useEffect(() => {
    if (panel !== null) dockHeadingRef.current?.focus();
  }, [panel]);

  useEffect(() => {
    const inspector = inspectorRef.current;
    if (!inspector || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setInspectorHasMore(hasMoreBelow(inspector)));
    observer.observe(inspector);
    for (const child of Array.from(inspector.children)) observer.observe(child);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const inspector = inspectorRef.current;
    if (!inspector) return;
    setInspectorHasMore(hasMoreBelow(inspector));
    if (dimensionsOpen) inspector.querySelector("details.pk-fold")?.scrollIntoView({ block: "nearest" });
  }, [dimensionsOpen]);

  useEffect(() => {
    const editor = editorRef.current;
    const visual = window.visualViewport;
    if (!editor) return;
    let frame = 0;
    // WHY: the on-screen keyboard shrinks the visual viewport but not the layout viewport, so the editor follows the visual height.
    const fit = () => {
      const limited = visual?.scale === 1 && visual.height < window.innerHeight - 1;
      editor.style.height = limited ? `${visual.height}px` : "";
      const inspector = inspectorRef.current;
      if (limited && inspector?.contains(document.activeElement)) {
        frame = requestAnimationFrame(() => {
          if (inspector.contains(document.activeElement)) {
            document.activeElement?.scrollIntoView({ block: "nearest", inline: "nearest" });
          }
        });
      }
    };
    fit();
    visual?.addEventListener("resize", fit);
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(frame);
      visual?.removeEventListener("resize", fit);
      window.removeEventListener("resize", fit);
    };
  }, []);

  useEffect(() => {
    const opener = document.activeElement;
    titleRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  async function changeKind(next: PictureKindName): Promise<void> {
    setKindBusy(true);
    setKindError(null);
    const result = await props.onKind(next).catch(() => ({ ok: false as const, message: "" }));
    setKindBusy(false);
    if (result.ok) setKindName(result.picture.kind);
    else setKindError(result.message);
  }

  function chooseMode(next: EditorMode) {
    if (next !== mode) changeMode(next);
  }

  function toggleFocus() {
    if (placing) endFocus();
    else setPlacingFor(scope);
  }

  function endFocus() {
    setPlacingFor(null);
    focusToggleRef.current?.focus();
  }

  function clearFocus() {
    setPlacingFor(null);
    draft.set({ focalX: null, focalY: null });
    focusToggleRef.current?.focus();
  }

  function exactCrop() {
    chooseMode("advanced");
    setTool("crop");
    setDimensionsOpen(true);
  }

  function togglePanel(next: "checks" | "details") {
    setPanel(panel === next ? null : next);
  }

  function backToEditing() {
    const closed = panel;
    setPanel(null);
    (closed === "details" ? detailsRef : checksRef).current?.focus();
  }

  function adjustCrop() {
    setPanel(null);
    exactCrop();
  }

  function reviewFraming() {
    setPanel(null);
    chooseMode("advanced");
    setTool("crop");
  }

  function requestClose() {
    if (draft.saving) return;
    if (draft.dirty) setCloseOpen(true);
    else props.onClose();
  }

  function openTool(next: PictureTool, dialog: HTMLElement) {
    setTool(next);
    dialog.querySelector<HTMLElement>(`[data-pk-tool="${next}"]`)?.focus();
  }

  function onEditKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!props.canWrite || draft.saving || closeOpen) return;
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) draft.redo();
      else draft.undo();
    } else if (key === "y") {
      event.preventDefault();
      draft.redo();
    } else if (key === "s") {
      event.preventDefault();
      if (!event.repeat) void draft.save();
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || !editorRef.current?.contains(event.target as Node)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      requestClose();
      return;
    }
    if (event.key === "Tab") {
      trapTab(event, titleRef.current);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !isTextEntry(event.target)) {
      onEditKey(event);
      return;
    }
    const target = event.target;
    const dialog = event.currentTarget;
    const toolName = target instanceof HTMLElement ? target.getAttribute("data-pk-tool") : null;
    if (isPictureTool(toolName) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const index = PICTURE_TOOLS.indexOf(toolName);
      const count = PICTURE_TOOLS.length;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        event.preventDefault();
        openTool(PICTURE_TOOLS[(index + 1) % count], dialog);
        return;
      }
      if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        event.preventDefault();
        openTool(PICTURE_TOOLS[(index + count - 1) % count], dialog);
        return;
      }
    }
    if (
      mode === "advanced" &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !(target instanceof Element && target.closest(EDITABLE))
    ) {
      const letterTool = TOOL_KEYS.get(event.key.toLowerCase());
      if (letterTool) {
        event.preventDefault();
        openTool(letterTool, dialog);
      }
    }
  }

  const toolTitle = mode === "advanced" ? messages[TOOL_LABELS[tool]] : messages.simplePanel;
  const dockTitle = panel === null ? toolTitle : panel === "checks" ? messages.checksTitle : messages.details;

  const phone = useMediaQuery(PHONE_QUERY);
  const modeSwitch = (
    <div className="pk-mode-switch" role="group" aria-label={messages.modeGroup}>
      <button
        type="button"
        className="pk-choice"
        aria-pressed={mode === "simple"}
        onClick={() => chooseMode("simple")}
      >
        {messages.modeSimple}
      </button>
      <button
        type="button"
        className="pk-choice"
        aria-pressed={mode === "advanced"}
        onClick={() => chooseMode("advanced")}
      >
        {messages.modeAdvanced}
      </button>
    </div>
  );
  const checksButton = (
    <button
      type="button"
      className="pk-button"
      ref={checksRef}
      aria-pressed={panel === "checks"}
      aria-controls={panel === "checks" ? panelId : undefined}
      aria-label={checksLabel}
      onClick={() => togglePanel("checks")}
    >
      <Icon>{CHECKLIST_ICON}</Icon>
      {messages.checks}
      <span className="pk-count" data-clear={warnings === 0 ? "" : undefined} aria-hidden="true">
        {warnings}
      </span>
    </button>
  );
  const detailsButton = (
    <button
      type="button"
      className="pk-button"
      ref={detailsRef}
      aria-pressed={panel === "details"}
      aria-controls={panel === "details" ? panelId : undefined}
      onClick={() => togglePanel("details")}
    >
      <Icon>{INFO_ICON}</Icon>
      {messages.details}
    </button>
  );
  const closeButton = (
    <button
      type="button"
      className="pk-icon-button"
      aria-label={messages.close}
      title={messages.closeHint}
      onClick={() => requestClose()}
    >
      <Icon>{CLOSE_ICON}</Icon>
    </button>
  );

  return createPortal(
    <div className="pk-backdrop">
      <div
        className="pk-editor"
        ref={editorRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-mode={mode}
        onKeyDown={onKeyDown}
      >
        <div className="pk-header" inert={closeOpen}>
          <div className="pk-source">
            <svg
              className="pk-source-mark"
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
              {IMAGE_ICON}
            </svg>
            <h1 id={titleId} className="pk-title" tabIndex={-1} ref={titleRef}>
              {messages.title}
            </h1>
            <span className="pk-meta">{fileFacts(props.picture)}</span>
          </div>
          {phone ? (
            <>
              {detailsButton}
              {closeButton}
              {modeSwitch}
              {checksButton}
            </>
          ) : (
            <>
              {modeSwitch}
              <div className="pk-header-actions">
                {checksButton}
                {detailsButton}
                {closeButton}
              </div>
            </>
          )}
        </div>
        {mode === "advanced" && (
          <nav className="pk-tools" aria-label={messages.tools} inert={draft.saving || closeOpen}>
            {PICTURE_TOOLS.map((name) => (
              <button
                key={name}
                type="button"
                className="pk-choice"
                data-pk-tool={name}
                aria-pressed={tool === name}
                aria-controls={inspectorId}
                aria-keyshortcuts={TOOL_SHORTCUTS[name]}
                onClick={() => setTool(name)}
              >
                <Icon>{TOOL_ICONS[name]}</Icon>
                <span>{messages[TOOL_LABELS[name]]}</span>
              </button>
            ))}
          </nav>
        )}
        <section
          className="pk-stage"
          role="region"
          aria-label={messages.stage}
          inert={draft.saving || closeOpen}
        >
          <Stage
            source={source}
            edit={{ ...draft.state.draft, crop: null }}
            mode={mode}
            messages={messages}
            overlay={overlay}
            canWrite={props.canWrite}
            saving={draft.saving}
            focus={
              focusOpen ? (
                <FocusLayer
                  edit={draft.state.draft}
                  picture={picture}
                  placing={placing}
                  messages={messages}
                  onSet={(values, coalesceKey) => draft.set(values, coalesceKey)}
                  onDone={endFocus}
                />
              ) : null
            }
          />
        </section>
        <div className="pk-dock" inert={closeOpen}>
          <div className="pk-dock-heading">
            <h2 id={dockTitleId} tabIndex={-1} ref={dockHeadingRef}>
              {dockTitle}
            </h2>
            {panel !== null && (
              <button type="button" className="pk-button" onClick={backToEditing}>
                <Icon>{BACK_ICON}</Icon>
                {messages.backToEditing}
              </button>
            )}
          </div>
          <section
            ref={inspectorRef}
            id={inspectorId}
            className="pk-inspector"
            role="region"
            aria-labelledby={dockTitleId}
            hidden={panel !== null}
            inert={draft.saving}
            onScroll={(event) => setInspectorHasMore(hasMoreBelow(event.currentTarget))}
          >
            {(mode === "simple" || tool === "crop") && (
              <CropInspector
                picture={picture}
                kind={props.kinds.find((kind) => kind.kind === kindName) ?? null}
                mode={mode}
                draft={draft}
                locked={!props.canWrite || draft.saving}
                fill={fill}
                dimensionsOpen={dimensionsOpen}
                messages={messages}
                onDimensionsOpen={setDimensionsOpen}
                onExactCrop={exactCrop}
                trailing={
                  mode === "simple" ? (
                    <SimpleLight
                      values={draft.state.draft}
                      onSet={draft.set}
                      onGestureEnd={draft.endGesture}
                      disabled={!props.canWrite || draft.saving}
                      messages={messages}
                      source={source}
                      straighten={
                        <StraightenField
                          picture={picture}
                          kind={props.kinds.find((kind) => kind.kind === kindName) ?? null}
                          draft={draft}
                          locked={!props.canWrite || draft.saving}
                          messages={messages}
                          simple
                        />
                      }
                    />
                  ) : undefined
                }
              />
            )}
            {focusOpen && (
              <FocusSection
                edit={draft.state.draft}
                placing={placing}
                disabled={!props.canWrite || draft.saving}
                messages={messages}
                toggleRef={focusToggleRef}
                onToggle={toggleFocus}
                onClear={clearFocus}
                onSet={(values) => draft.set(values)}
              />
            )}
            {mode === "advanced" && tool === "adjust" && (
              <AdjustPanel
                values={draft.state.draft}
                onSet={draft.set}
                onGestureEnd={draft.endGesture}
                disabled={!props.canWrite || draft.saving}
                messages={messages}
              />
            )}
            {mode === "advanced" && tool === "background" && (
              <BackgroundPanel
                values={draft.state.draft}
                onSet={draft.set}
                onGestureEnd={draft.endGesture}
                disabled={!props.canWrite || draft.saving}
                messages={messages}
                source={source}
              />
            )}
          </section>
          {panel !== null && (
            <section id={panelId} className="pk-panel" role="region" aria-labelledby={dockTitleId}>
              {panel === "checks" ? (
                <ChecksPanel
                  frame={frame}
                  aspect={aspect}
                  crop={crop}
                  kind={pictureKind}
                  messages={messages}
                  places={props.places}
                  edit={draft.state.draft}
                  source={source}
                  onAdjustCrop={adjustCrop}
                  onReviewFraming={reviewFraming}
                />
              ) : (
                <DetailsPanel
                  picture={picture}
                  format={formatName(picture.media_type)}
                  kinds={props.kinds}
                  messages={messages}
                  kindField={
                    mode === "advanced" && picture.kind !== "document" ? (
                      <KindField
                        kinds={props.kinds}
                        kindName={kindName}
                        disabled={!props.canWrite || draft.saving}
                        busy={kindBusy}
                        dirty={draft.dirty}
                        error={kindError}
                        messages={messages}
                        onChange={changeKind}
                      />
                    ) : undefined
                  }
                  details={props.details}
                />
              )}
            </section>
          )}
          <div className="pk-inspector-fade" aria-hidden="true" hidden={!inspectorHasMore} />
        </div>
        <div className="pk-footer" role="group" aria-label={messages.actions} inert={closeOpen}>
          <ActionBar
            draft={draft}
            canWrite={props.canWrite}
            renditions={props.renditions}
            messages={messages}
            small={smallNote}
          />
        </div>
        <CloseGuard
          open={closeOpen}
          messages={messages}
          onKeep={() => setCloseOpen(false)}
          onDiscard={() => {
            draft.discard();
            setCloseOpen(false);
            props.onClose();
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
