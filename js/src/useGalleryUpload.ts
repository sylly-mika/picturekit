import { useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent, type RefObject } from "react";
import type { GalleryItem, GalleryUploadResult } from "./core/gallery.js";
import type { GalleryMessages } from "./galleryMessages.js";
import { formatMessage } from "./messages.js";

export interface GalleryUploadOptions {
  items: GalleryItem[];
  canWrite: boolean;
  onUpload?: (file: File) => Promise<GalleryUploadResult>;
  addBlocked?: string;
  maxBytes?: number;
  maxItems?: number;
  messages: GalleryMessages;
  inputRef: RefObject<HTMLInputElement | null>;
  addRef: RefObject<HTMLButtonElement | null>;
}
export interface GalleryNotice { key: number; text: string; retryName: string | null }
export interface GalleryUpload {
  dropping: boolean;
  progress: string;
  notices: GalleryNotice[];
  refusals: number;
  openChooser(): void;
  onInputChange(): void;
  onDragOver(event: DragEvent<HTMLElement>): void;
  onDragLeave(event: DragEvent<HTMLElement>): void;
  onDrop(event: DragEvent<HTMLElement>): void;
  onPaste(event: ClipboardEvent<HTMLElement>): void;
  retry(key: number): void;
}

interface Run {
  done: number;
  total: number;
  added: string[];
}

interface Notice extends GalleryNotice {
  file: File | null;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${Number((n / 1024).toFixed(1))} KiB`;
  return `${Number((n / 1048576).toFixed(1))} MiB`;
}

function hasFiles(data: DataTransfer | null | undefined): boolean {
  return Array.from(data?.types ?? []).includes("Files");
}

// WHY: the send-time check reads the latest items, so the upload queue is owned by the hook that holds them.
export function useGalleryUpload(options: GalleryUploadOptions): GalleryUpload {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  const mounted = useRef(false);
  const queue = useRef<File[]>([]);
  const sending = useRef(false);
  const run = useRef<Run | null>(null);
  const keys = useRef(0);
  const [view, setView] = useState<{ done: number; total: number } | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [refusals, setRefusals] = useState(0);
  const [dropping, setDropping] = useState(false);
  const blocked = Boolean(options.addBlocked);
  const [wasBlocked, setWasBlocked] = useState(blocked);
  if (blocked !== wasBlocked) {
    setWasBlocked(blocked);
    if (!blocked) setRefusals(0);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function publish(): void {
    const current = run.current;
    setView(current === null ? null : { done: current.done, total: current.total });
  }

  function addNotice(text: string, file: File | null): void {
    keys.current += 1;
    const key = keys.current;
    setNotices((prev) => [...prev, { key, text, retryName: file === null ? null : file.name, file }]);
  }

  function failedText(file: File, reason: string): string {
    return formatMessage(latest.current.messages.failed, { name: file.name, reason });
  }

  function accepts(): boolean {
    return latest.current.canWrite && latest.current.onUpload !== undefined;
  }

  function enqueue(files: File[], clear: boolean): void {
    if (!mounted.current) return;
    const batch = [...files].sort((a, b) => collator.compare(a.name, b.name));
    let current = run.current;
    if (current === null) {
      current = { done: 0, total: 0, added: [] };
      run.current = current;
      if (clear) setNotices([]);
    }
    current.total += batch.length;
    queue.current.push(...batch);
    publish();
    next();
  }

  function skip(current: Run, file: File, reason: string, retry: File | null): void {
    current.done += 1;
    addNotice(failedText(file, reason), retry);
    publish();
  }

  function next(): void {
    const current = run.current;
    if (!mounted.current || sending.current || current === null) return;
    const file = queue.current.shift();
    if (file === undefined) {
      run.current = null;
      publish();
      return;
    }
    const { items, maxBytes, maxItems, messages, onUpload } = latest.current;
    if (maxBytes !== undefined && file.size > maxBytes) {
      skip(current, file, formatMessage(messages.tooLarge, { max: formatBytes(maxBytes) }), null);
      next();
      return;
    }
    if (maxItems !== undefined) {
      const added = current.added.filter((id) => !items.some((item) => item.id === id));
      if (items.length + added.length >= maxItems) {
        skip(current, file, formatMessage(messages.full, { max: maxItems }), file);
        next();
        return;
      }
    }
    if (onUpload === undefined) {
      // WHY: a file that leaves the queue without a notice would look added, so each queued file is reported first.
      for (const queued of [file, ...queue.current]) skip(current, queued, messages.uploadUnavailable, queued);
      queue.current = [];
      run.current = null;
      publish();
      return;
    }
    sending.current = true;
    const before = items.map((item) => item.id);
    new Promise<GalleryUploadResult>((resolve) => resolve(onUpload(file))).then(
      (result) => settle(current, file, before, result),
      (error: unknown) =>
        settle(current, file, before, { ok: false, message: error instanceof Error ? error.message : String(error) }),
    );
  }

  function settle(current: Run, file: File, before: readonly string[], result: GalleryUploadResult): void {
    sending.current = false;
    if (!mounted.current) return;
    current.done += 1;
    if (!result.ok) {
      addNotice(failedText(file, result.message), file);
    } else if (before.includes(result.id) || current.added.includes(result.id)) {
      addNotice(formatMessage(latest.current.messages.duplicate, { name: file.name }), null);
    } else {
      current.added.push(result.id);
    }
    publish();
    next();
  }

  function addFiles(files: File[]): void {
    if (files.length === 0) return;
    if (latest.current.addBlocked) {
      setRefusals((n) => n + 1);
      return;
    }
    enqueue(files, true);
  }

  function openChooser(): void {
    if (latest.current.addBlocked) {
      setRefusals((n) => n + 1);
      return;
    }
    latest.current.inputRef.current?.click();
  }

  function onInputChange(): void {
    const input = latest.current.inputRef.current;
    if (input === null) return;
    const files = Array.from(input.files ?? []);
    input.value = "";
    addFiles(files);
  }

  function onDragOver(event: DragEvent<HTMLElement>): void {
    if (!accepts() || !hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    setDropping(true);
  }

  function onDragLeave(event: DragEvent<HTMLElement>): void {
    const related = event.relatedTarget;
    if (related instanceof Node && event.currentTarget.contains(related)) return;
    setDropping(false);
  }

  function onDrop(event: DragEvent<HTMLElement>): void {
    if (!accepts() || !hasFiles(event.dataTransfer)) return;
    event.preventDefault();
    setDropping(false);
    addFiles(Array.from(event.dataTransfer.files));
  }

  function onPaste(event: ClipboardEvent<HTMLElement>): void {
    if (!accepts()) return;
    const files = Array.from(event.clipboardData?.files ?? []);
    if (files.length === 0) return;
    event.preventDefault();
    addFiles(files);
  }

  function retry(key: number): void {
    const notice = notices.find((item) => item.key === key);
    if (notice === undefined || notice.file === null) return;
    if (latest.current.addBlocked) {
      setRefusals((n) => n + 1);
      return;
    }
    const file = notice.file;
    setNotices((prev) => prev.filter((item) => item.key !== key));
    enqueue([file], false);
    latest.current.addRef.current?.focus();
  }

  return {
    dropping,
    progress: view === null ? "" : formatMessage(options.messages.progress, { done: view.done, total: view.total }),
    notices,
    refusals,
    openChooser,
    onInputChange,
    onDragOver,
    onDragLeave,
    onDrop,
    onPaste,
    retry,
  };
}
