import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PictureEditor } from "./PictureEditor.js";
import { deferred, mediaObject } from "./core/testHelpers.js";
import type { PictureEditorProps, PictureSaveResult } from "./types.js";

function renderEditor(overrides: Partial<PictureEditorProps> = {}): PictureEditorProps {
  const props: PictureEditorProps = {
    picture: mediaObject({ brightness: 20 }),
    api: {
      get: vi.fn(() => new Promise<never>(() => {})),
      download: vi.fn(() => new Promise<never>(() => {})),
    },
    kinds: [],
    places: [],
    canWrite: true,
    renditions: null,
    save: vi.fn(),
    onKind: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<PictureEditor {...props} />);
  return props;
}

type User = ReturnType<typeof userEvent.setup>;

const root = () => screen.getByRole("dialog", { name: "Edit picture" });
const more = () => screen.getByRole("button", { name: "More editing actions" });
const reset = () => screen.getByRole("button", { name: "Reset picture edits" });
const save = () => screen.getByRole("button", { name: "Save" });
const discard = () => screen.getByRole("button", { name: "Discard" });
const history = () => within(screen.getByRole("group", { name: "Edit history" }));

function status(): HTMLElement {
  const found = screen.getAllByRole("status").find((el) => el.classList.contains("pk-status"));
  if (!found) throw new Error("the editor has no status");
  return found;
}

function description(): HTMLElement {
  const id = status().getAttribute("aria-describedby");
  const found = id === null ? null : document.getElementById(id);
  if (!found) throw new Error("the status has no description");
  return found;
}

async function makeDirty(user: User) {
  await user.click(more());
  await user.click(reset());
}

beforeEach(() => {
  localStorage.clear();
});

describe("the action bar", () => {
  it("starts clean with nothing to undo, discard or save", () => {
    renderEditor();
    expect(status()).toHaveAttribute("data-state", "clean");
    expect(status()).toHaveTextContent("No unsaved changes");
    expect(history().getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(history().getByRole("button", { name: "Redo" })).toBeDisabled();
    expect(discard()).toBeDisabled();
    expect(save()).toBeDisabled();
    expect(more()).toBeEnabled();
    expect(more()).toHaveAttribute("aria-expanded", "false");
    expect(description().querySelector(".pk-status-renditions")).toBeNull();
  });

  it("Reset picture edits is one undoable step and leaves the draft unsaved", async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(more());
    expect(more()).toHaveAttribute("aria-expanded", "true");
    await user.click(reset());
    expect(screen.queryByRole("button", { name: "Reset picture edits" })).toBeNull();
    expect(more()).toHaveFocus();
    expect(status()).toHaveTextContent("Unsaved changes");
    expect(history().getByRole("button", { name: "Undo" })).toBeEnabled();
    expect(history().getByRole("button", { name: "Redo" })).toBeDisabled();
    expect(discard()).toBeEnabled();
    expect(save()).toBeEnabled();
    await user.click(more());
    expect(reset()).toBeDisabled();
  });

  it("Escape closes the menu, not the editor", async () => {
    const user = userEvent.setup();
    const props = renderEditor();
    await user.click(more());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("button", { name: "Reset picture edits" })).toBeNull();
    expect(more()).toHaveFocus();
    expect(props.onClose).toHaveBeenCalledTimes(0);
  });

  it("Undo and Redo buttons walk the history", async () => {
    const user = userEvent.setup();
    renderEditor();
    await makeDirty(user);
    await user.click(history().getByRole("button", { name: "Undo" }));
    expect(status()).toHaveTextContent("No unsaved changes");
    expect(history().getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(history().getByRole("button", { name: "Redo" })).toBeEnabled();
    await user.click(history().getByRole("button", { name: "Redo" }));
    expect(status()).toHaveTextContent("Unsaved changes");
    expect(history().getByRole("button", { name: "Redo" })).toBeDisabled();
  });

  it.each([
    { keys: "{Control>}z{/Control}", undoFirst: false, text: "No unsaved changes" },
    { keys: "{Meta>}z{/Meta}", undoFirst: false, text: "No unsaved changes" },
    { keys: "{Control>}{Shift>}z{/Shift}{/Control}", undoFirst: true, text: "Unsaved changes" },
    { keys: "{Control>}y{/Control}", undoFirst: true, text: "Unsaved changes" },
  ])("history keys undo and redo: $keys", async ({ keys, undoFirst, text }) => {
    const user = userEvent.setup();
    renderEditor();
    await makeDirty(user);
    if (undoFirst) await user.click(history().getByRole("button", { name: "Undo" }));
    more().focus();
    await user.keyboard(keys);
    expect(status()).toHaveTextContent(text);
  });

  it("Save sends only the changed fields and the answer becomes the baseline", async () => {
    const user = userEvent.setup();
    const answer = deferred<PictureSaveResult>();
    const props = renderEditor({ save: vi.fn(() => answer.promise) });
    await makeDirty(user);
    await user.click(save());
    expect(props.save).toHaveBeenCalledTimes(1);
    expect(props.save).toHaveBeenCalledWith({ brightness: 0 });
    expect(status()).toHaveAttribute("data-state", "saving");
    expect(status()).toHaveTextContent("Saving…");
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(history().getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(more()).toBeDisabled();
    expect(discard()).toBeDisabled();
    answer.resolve({ ok: true, picture: mediaObject({ brightness: 0, revision: 2 }) });
    await waitFor(() => expect(status()).toHaveAttribute("data-state", "saved"));
    expect(status()).toHaveTextContent("Saved");
    expect(save()).toBeDisabled();
    expect(history().getByRole("button", { name: "Undo" })).toBeDisabled();
  });

  it.each<[string, () => Promise<PictureSaveResult>, string | null]>([
    ["a 422 with a message", () => Promise.resolve({ ok: false, status: 422, message: "Brightness is out of range." }), "Brightness is out of range."],
    ["a 403 with a message", () => Promise.resolve({ ok: false, status: 403, message: "You cannot edit media." }), "You cannot edit media."],
    ["a 0 with no message", () => Promise.resolve({ ok: false, status: 0, message: "" }), null],
    ["a rejected request", () => Promise.reject(new Error("offline")), "The server did not answer. Check the connection and try again."],
  ])("a failed save (%s) keeps the draft and offers Retry save", async (_label, respond, detail) => {
    const user = userEvent.setup();
    const props = renderEditor({ save: vi.fn(respond) });
    await makeDirty(user);
    await user.click(save());
    await waitFor(() => expect(status()).toHaveAttribute("data-state", "failed"));
    expect(status()).toHaveTextContent(/^Save failed\. Edits kept\./);
    if (detail === null) expect(description().querySelector(".pk-status-detail")).toBeNull();
    else expect(description().querySelector(".pk-status-detail")).toHaveTextContent(detail);
    expect(screen.getByRole("button", { name: "Retry save" })).toBeEnabled();
    expect(history().getByRole("button", { name: "Undo" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Retry save" }));
    expect(props.save).toHaveBeenCalledTimes(2);
    expect(props.save).toHaveBeenLastCalledWith({ brightness: 0 });
  });

  it("after a save from the Save button, focus moves to the status", async () => {
    const user = userEvent.setup();
    renderEditor({ save: vi.fn().mockResolvedValue({ ok: true, picture: mediaObject() }) });
    await makeDirty(user);
    await user.click(save());
    await waitFor(() => expect(status()).toHaveAttribute("data-state", "saved"));
    expect(document.activeElement).toBe(status());
  });

  it("Ctrl-s saves once while a save is running", async () => {
    const answer = deferred<PictureSaveResult>();
    const props = renderEditor({ save: vi.fn(() => answer.promise) });
    const user = userEvent.setup();
    await makeDirty(user);
    fireEvent.keyDown(root(), { key: "s", ctrlKey: true });
    fireEvent.keyDown(root(), { key: "s", ctrlKey: true });
    expect(props.save).toHaveBeenCalledTimes(1);
    expect(props.save).toHaveBeenCalledWith({ brightness: 0 });
  });

  it("Discard drops the draft and the failure", async () => {
    const user = userEvent.setup();
    renderEditor({ save: vi.fn().mockResolvedValue({ ok: false, status: 400, message: "Bad request." }) });
    await makeDirty(user);
    await user.click(save());
    await waitFor(() => expect(status()).toHaveAttribute("data-state", "failed"));
    await user.click(discard());
    expect(status()).toHaveTextContent("No unsaved changes");
    expect(save()).toBeDisabled();
    expect(history().getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(description().querySelector(".pk-status-detail")).toBeNull();
  });

  it.each([
    ["pending", "Making the web versions…"],
    ["ready", "The web versions are ready."],
    ["failed", "The web versions could not be made."],
  ] as const)("the status names the web versions state: %s", (renditions, text) => {
    renderEditor({ renditions });
    expect(description().querySelector(".pk-status-renditions")).toHaveTextContent(text);
  });

  it("the status shows no web versions state when renditions is null", () => {
    renderEditor({ renditions: null });
    expect(description().querySelector(".pk-status-renditions")).toBeNull();
  });

  it("read-only shows every action disabled and saves nothing", async () => {
    const props = renderEditor({ canWrite: false });
    const user = userEvent.setup();
    expect(history().getByRole("button", { name: "Undo" })).toBeDisabled();
    expect(history().getByRole("button", { name: "Redo" })).toBeDisabled();
    expect(more()).toBeDisabled();
    expect(discard()).toBeDisabled();
    expect(save()).toBeDisabled();
    fireEvent.keyDown(root(), { key: "s", ctrlKey: true });
    expect(props.save).toHaveBeenCalledTimes(0);
    await user.keyboard("{Escape}");
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("a mode change keeps the draft and its history", async () => {
    const user = userEvent.setup();
    renderEditor();
    await makeDirty(user);
    await user.click(screen.getByRole("button", { name: "Advanced" }));
    expect(status()).toHaveTextContent("Unsaved changes");
    expect(history().getByRole("button", { name: "Undo" })).toBeEnabled();
  });

  it("closing a clean editor closes at once", async () => {
    const user = userEvent.setup();
    const props = renderEditor();
    await user.keyboard("{Escape}");
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("closing with unsaved changes asks first; Keep editing keeps the draft", async () => {
    const user = userEvent.setup();
    const props = renderEditor();
    await makeDirty(user);
    await user.keyboard("{Escape}");
    const dialog = screen.getByRole("alertdialog", { name: "Discard unsaved changes?" });
    expect(dialog).toHaveAccessibleDescription("Your last saved picture edits will be kept.");
    const keep = within(dialog).getByRole("button", { name: "Keep editing" });
    expect(keep).toHaveFocus();
    expect(props.onClose).toHaveBeenCalledTimes(0);
    await user.click(keep);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(more()).toHaveFocus();
    expect(status()).toHaveTextContent("Unsaved changes");
  });

  it("Discard in the close dialog closes the editor", async () => {
    const user = userEvent.setup();
    const props = renderEditor();
    await makeDirty(user);
    await user.keyboard("{Escape}");
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Discard" }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape in the close dialog keeps editing", async () => {
    const user = userEvent.setup();
    const props = renderEditor();
    await makeDirty(user);
    await user.keyboard("{Escape}");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(props.onClose).toHaveBeenCalledTimes(0);
    expect(status()).toHaveTextContent("Unsaved changes");
  });

  it("a close while saving does nothing", async () => {
    const user = userEvent.setup();
    const answer = deferred<PictureSaveResult>();
    const props = renderEditor({ save: vi.fn(() => answer.promise) });
    await makeDirty(user);
    await user.click(save());
    fireEvent.keyDown(root(), { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(0);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
