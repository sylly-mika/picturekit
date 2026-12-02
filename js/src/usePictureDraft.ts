import { useEffect, useReducer, useRef, useState } from "react";
import {
  DEFAULT_EDIT,
  editDraftReducer,
  fromMedia,
  initEditDraft,
  isDirty,
  sameValues,
  toPatch,
  type EditDraftState,
  type EditValues,
} from "./core/editDraft.js";
import type { PictureEditorProps, PictureMessages, PictureRecord, PictureSaveResult } from "./types.js";

export type SaveOutcome = "saved" | "failed" | "skipped";

export interface PictureDraft {
  state: EditDraftState;
  dirty: boolean;
  saving: boolean;
  failure: string | null;
  savedOnce: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canReset: boolean;
  set(values: Partial<EditValues>, coalesceKey?: string): void;
  endGesture(): void;
  undo(): void;
  redo(): void;
  reset(): void;
  discard(): void;
  save(): Promise<SaveOutcome>;
}

export function usePictureDraft(
  picture: PictureRecord,
  canWrite: boolean,
  save: PictureEditorProps["save"],
  messages: PictureMessages,
): PictureDraft {
  const [edit, dispatch] = useReducer(editDraftReducer, picture, (record) => initEditDraft(fromMedia(record)));
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [savedOnce, setSavedOnce] = useState(false);
  const savingRef = useRef(false);
  const activeRef = useRef(false);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  function editable(): boolean {
    return canWrite && !savingRef.current;
  }

  async function runSave(): Promise<SaveOutcome> {
    if (!editable()) return "skipped";
    const patch = toPatch(edit.saved, edit.draft);
    if (patch === null) return "skipped";
    savingRef.current = true;
    setSaving(true);
    setFailure(null);
    let result: PictureSaveResult;
    try {
      result = await save(patch);
    } catch {
      result = { ok: false, status: 0, message: messages.saveNoAnswer };
    }
    if (!activeRef.current) return result.ok ? "saved" : "failed";
    savingRef.current = false;
    setSaving(false);
    if (result.ok) {
      dispatch({ type: "saved", values: fromMedia(result.picture) });
      setSavedOnce(true);
      return "saved";
    }
    setFailure(result.message);
    return "failed";
  }

  return {
    state: edit,
    dirty: isDirty(edit),
    saving,
    failure,
    savedOnce,
    canUndo: edit.past.length > 0,
    canRedo: edit.future.length > 0,
    canReset: !sameValues(edit.draft, DEFAULT_EDIT),
    set(values, coalesceKey) {
      if (editable()) dispatch({ type: "set", values, coalesceKey });
    },
    endGesture() {
      dispatch({ type: "endGesture" });
    },
    undo() {
      if (editable()) dispatch({ type: "undo" });
    },
    redo() {
      if (editable()) dispatch({ type: "redo" });
    },
    reset() {
      if (editable()) dispatch({ type: "reset" });
    },
    discard() {
      if (!editable()) return;
      dispatch({ type: "discard" });
      setFailure(null);
      setSavedOnce(false);
    },
    save: runSave,
  };
}
