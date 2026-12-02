import { useCallback, useState } from "react";
import type { EditorMode } from "./types.js";

export const MODE_STORAGE_KEY = "picturekit.mode";

export function readStoredMode(): EditorMode | null {
  try {
    const value = localStorage.getItem(MODE_STORAGE_KEY);
    return value === "simple" || value === "advanced" ? value : null;
  } catch {
    return null;
  }
}

export function storeMode(mode: EditorMode): void {
  try {
    localStorage.setItem(MODE_STORAGE_KEY, mode);
  } catch {
    // WHY: a storage that is blocked or full must not stop the mode from changing.
  }
}

export function useEditorMode(initialMode?: EditorMode): [EditorMode, (mode: EditorMode) => void] {
  const [mode, setMode] = useState<EditorMode>(() => initialMode ?? readStoredMode() ?? "simple");
  const changeMode = useCallback((next: EditorMode) => {
    setMode(next);
    storeMode(next);
  }, []);
  return [mode, changeMode];
}
