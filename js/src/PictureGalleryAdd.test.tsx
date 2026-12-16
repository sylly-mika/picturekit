import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { GalleryItem, GalleryResult, GalleryUploadResult } from "./core/gallery.js";
import { PictureGallery, type PictureGalleryProps } from "./PictureGallery.js";

const BLOCKED = "Save the product first.";

let seq = 0;
const uploadOk: (file: File) => Promise<GalleryUploadResult> = () => {
  seq += 1;
  return Promise.resolve<GalleryUploadResult>({ ok: true, id: `new-${seq}` });
};

function item(id: string, name: string): GalleryItem {
  return { id, name, media_type: "image/jpeg", renditions_state: "ready" };
}

function fileOf(name: string, size = 10): File {
  const file = new File(["x"], name, { type: "image/jpeg" });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function element(overrides: Partial<PictureGalleryProps> = {}) {
  return (
    <PictureGallery
      items={[item("m1", "a.jpg"), item("m2", "b.jpg")]}
      canWrite
      renderThumbnail={() => null}
      onReorder={vi.fn(async (): Promise<GalleryResult> => ({ ok: true }))}
      onRemove={vi.fn(async (): Promise<GalleryResult> => ({ ok: true }))}
      {...overrides}
    />
  );
}

function gallery(overrides: Partial<PictureGalleryProps> = {}) {
  return render(element(overrides));
}

function fileInput(container: HTMLElement): HTMLInputElement | null {
  return container.querySelector<HTMLInputElement>('input[type="file"]');
}

function root(container: HTMLElement): HTMLElement {
  return container.querySelector<HTMLElement>(".pk-gallery")!;
}

function filesEvent(files: File[], types = ["Files"]) {
  return { dataTransfer: { files, types } };
}

function leave(target: HTMLElement, relatedTarget: Element) {
  const event = createEvent.dragLeave(target);
  Object.defineProperty(event, "relatedTarget", { value: relatedTarget });
  fireEvent(target, event);
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  { label: "canWrite without either callback", canWrite: true, callbacks: false },
  { label: "no canWrite with both callbacks", canWrite: false, callbacks: true },
])("shows no add controls without onUpload or without canWrite: $label", ({ canWrite, callbacks }) => {
  const onUpload = vi.fn(uploadOk);
  const onPickFromLibrary = vi.fn();
  const { container } = gallery({ canWrite, ...(callbacks ? { onUpload, onPickFromLibrary } : {}) });
  expect(screen.queryByRole("button", { name: "Add pictures" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Choose from library" })).toBeNull();
  expect(fileInput(container)).toBeNull();
  expect(screen.queryByText("Drop pictures here or paste them.")).toBeNull();
  expect(fireEvent.dragOver(root(container), filesEvent([fileOf("a.jpg")]))).toBe(true);
  expect(fireEvent.drop(root(container), filesEvent([fileOf("a.jpg")]))).toBe(true);
  expect(onUpload).not.toHaveBeenCalled();
  expect(onPickFromLibrary).not.toHaveBeenCalled();
});

it("opens the file chooser from Add pictures", () => {
  const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
  const { container } = gallery({ onUpload: vi.fn(uploadOk), accept: "image/jpeg,image/png" });
  const input = fileInput(container)!;
  expect(input.multiple).toBe(true);
  expect(input.accept).toBe("image/jpeg,image/png");
  fireEvent.click(screen.getByRole("button", { name: "Add pictures" }));
  expect(click).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Drop pictures here or paste them.")).toBeTruthy();
});

it("sends chosen files in natural name order, one at a time", async () => {
  const first = deferred<GalleryUploadResult>();
  const second = deferred<GalleryUploadResult>();
  const onUpload = vi.fn(uploadOk).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const { container } = gallery({ onUpload });
  fireEvent.change(fileInput(container)!, { target: { files: [fileOf("10.jpg"), fileOf("2.jpg")] } });
  expect(onUpload).toHaveBeenCalledTimes(1);
  expect(onUpload.mock.calls[0][0].name).toBe("2.jpg");
  expect(screen.getByText("Uploading 0 of 2")).toBeTruthy();
  await act(async () => {
    first.resolve({ ok: true, id: "n1" });
  });
  await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
  expect(onUpload.mock.calls[1][0].name).toBe("10.jpg");
  expect(screen.getByText("Uploading 1 of 2")).toBeTruthy();
  await act(async () => {
    second.resolve({ ok: true, id: "n2" });
  });
  await waitFor(() => expect(screen.queryByText(/Uploading/)).toBeNull());
  expect(container.querySelector(".pk-gallery-notices li")).toBeNull();
});

it("uploads a file dropped on a tile without a reorder", async () => {
  const dropped = fileOf("c.jpg");
  const onUpload = vi.fn(uploadOk).mockResolvedValue({ ok: true, id: "n1" });
  const onReorder = vi.fn(async (): Promise<GalleryResult> => ({ ok: true }));
  const onRemove = vi.fn(async (): Promise<GalleryResult> => ({ ok: true }));
  const { container } = gallery({ onUpload, onReorder, onRemove });
  const grip = screen.getByLabelText("Reorder b.jpg");
  expect(fireEvent.dragOver(grip, filesEvent([dropped]))).toBe(false);
  expect(root(container).hasAttribute("data-pk-dropping")).toBe(true);
  expect(fireEvent.drop(grip, filesEvent([dropped]))).toBe(false);
  expect(root(container).hasAttribute("data-pk-dropping")).toBe(false);
  await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
  expect(onUpload.mock.calls[0][0]).toBe(dropped);
  expect(onReorder).not.toHaveBeenCalled();
  expect(onRemove).not.toHaveBeenCalled();
});

it("leaves a drag without files alone", () => {
  const onUpload = vi.fn(uploadOk);
  const { container } = gallery({ onUpload });
  expect(fireEvent.dragOver(root(container), filesEvent([], ["text/plain"]))).toBe(true);
  expect(root(container).hasAttribute("data-pk-dropping")).toBe(false);
  expect(fireEvent.drop(root(container), filesEvent([], ["text/plain"]))).toBe(true);
  expect(onUpload).not.toHaveBeenCalled();
});

it.each([
  { label: "a picture", clipboard: { files: [fileOf("p.png")], types: ["Files"] }, returned: false, sent: 1 },
  { label: "text only", clipboard: { files: [] as File[], types: ["text/plain"] }, returned: true, sent: 0 },
])("uploads pasted files and ignores a paste with none: $label", async ({ clipboard, returned, sent }) => {
  const onUpload = vi.fn(uploadOk);
  gallery({ onUpload });
  const result = fireEvent.paste(screen.getByLabelText("Reorder a.jpg"), { clipboardData: clipboard });
  expect(result).toBe(returned);
  if (sent === 1) {
    await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(1));
    expect(onUpload.mock.calls[0][0]).toBe(clipboard.files[0]);
  } else {
    expect(onUpload).not.toHaveBeenCalled();
  }
});

it.each([
  ["resolves a failure", () => Promise.resolve<GalleryUploadResult>({ ok: false, message: "server said no" }), "server said no"],
  ["rejects", () => Promise.reject(new Error("network down")), "network down"],
  [
    "throws",
    (): Promise<GalleryUploadResult> => {
      throw new Error("boom");
    },
    "boom",
  ],
])("lists a failed file with Retry and goes on: %s", async (_label, first, reason) => {
  const onUpload = vi.fn(uploadOk).mockImplementationOnce(first).mockResolvedValueOnce({ ok: true, id: "n2" });
  const { container } = gallery({ onUpload });
  fireEvent.drop(root(container), filesEvent([fileOf("x.jpg"), fileOf("y.jpg")]));
  await waitFor(() => expect(screen.getByText(`x.jpg was not added: ${reason}`)).toBeTruthy());
  expect(screen.getByRole("button", { name: "Retry x.jpg" })).toBeTruthy();
  await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
  expect(onUpload.mock.calls[1][0].name).toBe("y.jpg");
  await waitFor(() => expect(screen.queryByText(/Uploading/)).toBeNull());
  expect(screen.queryByText(/y\.jpg/)).toBeNull();
});

it("retries the same file and keeps the other failures", async () => {
  const x = fileOf("x.jpg");
  const z = fileOf("z.jpg");
  const onUpload = vi
    .fn(uploadOk)
    .mockResolvedValueOnce({ ok: false, message: "no" })
    .mockResolvedValueOnce({ ok: false, message: "no" })
    .mockResolvedValueOnce({ ok: true, id: "n3" });
  const { container } = gallery({ onUpload });
  fireEvent.drop(root(container), filesEvent([x, z]));
  await waitFor(() => expect(screen.getByText("z.jpg was not added: no")).toBeTruthy());
  fireEvent.click(screen.getByRole("button", { name: "Retry x.jpg" }));
  await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(3));
  expect(onUpload.mock.calls[2][0]).toBe(x);
  await waitFor(() => expect(screen.queryByText(/Uploading/)).toBeNull());
  expect(screen.queryByText("x.jpg was not added: no")).toBeNull();
  expect(screen.getByText("z.jpg was not added: no")).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add pictures" }));
});

it("clears earlier notices when a new batch starts while idle", async () => {
  const onUpload = vi.fn(uploadOk).mockResolvedValueOnce({ ok: false, message: "no" });
  const { container } = gallery({ onUpload });
  fireEvent.drop(root(container), filesEvent([fileOf("x.jpg")]));
  await waitFor(() => expect(screen.getByText("x.jpg was not added: no")).toBeTruthy());
  fireEvent.drop(root(container), filesEvent([fileOf("w.jpg")]));
  await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByText(/Uploading/)).toBeNull());
  expect(screen.queryByText("x.jpg was not added: no")).toBeNull();
});

it("adds a batch dropped during a run to the same run", async () => {
  const d1 = deferred<GalleryUploadResult>();
  const d2 = deferred<GalleryUploadResult>();
  const d3 = deferred<GalleryUploadResult>();
  const onUpload = vi
    .fn(uploadOk)
    .mockReturnValueOnce(d1.promise)
    .mockReturnValueOnce(d2.promise)
    .mockReturnValueOnce(d3.promise);
  const { container } = gallery({ onUpload });
  fireEvent.drop(root(container), filesEvent([fileOf("a1.jpg"), fileOf("a2.jpg")]));
  fireEvent.drop(root(container), filesEvent([fileOf("b1.jpg")]));
  expect(screen.getByText("Uploading 0 of 3")).toBeTruthy();
  expect(onUpload).toHaveBeenCalledTimes(1);
  await act(async () => {
    d1.resolve({ ok: true, id: "k1" });
  });
  await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
  await act(async () => {
    d2.resolve({ ok: true, id: "k2" });
  });
  await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(3));
  await act(async () => {
    d3.resolve({ ok: true, id: "k3" });
  });
  expect(onUpload.mock.calls.map((call) => call[0].name)).toEqual(["a1.jpg", "a2.jpg", "b1.jpg"]);
});

it("reports each queued file when the upload callback goes away", async () => {
  const running = deferred<GalleryUploadResult>();
  const onUpload = vi.fn(uploadOk).mockReturnValueOnce(running.promise);
  const { container, rerender } = gallery({ onUpload });
  fireEvent.drop(root(container), filesEvent([fileOf("r.jpg")]));
  fireEvent.drop(root(container), filesEvent([fileOf("a2.jpg"), fileOf("a1.jpg")]));
  rerender(element({ onUpload: undefined }));
  await act(async () => {
    running.resolve({ ok: true, id: "n1" });
  });
  await waitFor(() => expect(screen.getByText("a1.jpg was not added: uploading is not available right now")).toBeTruthy());
  expect(screen.getByText("a2.jpg was not added: uploading is not available right now")).toBeTruthy();
  expect(container.querySelectorAll(".pk-gallery-notices li")).toHaveLength(2);
  expect(onUpload).toHaveBeenCalledTimes(1);
});

it.each([
  { names: ["d.jpg"], id: "m1", dup: "d.jpg" },
  { names: ["d1.jpg", "d2.jpg"], id: "n9", dup: "d2.jpg" },
])("notes a duplicate instead of a failure: $dup", async ({ names, id, dup }) => {
  const onUpload = vi.fn(uploadOk).mockResolvedValue({ ok: true, id });
  const { container } = gallery({ onUpload });
  fireEvent.drop(
    root(container),
    filesEvent(names.map((name) => fileOf(name))),
  );
  await waitFor(() => expect(screen.getByText(`${dup} is already in the gallery`)).toBeTruthy());
  for (const name of names.filter((n) => n !== dup)) {
    expect(screen.queryByText(`${name} is already in the gallery`)).toBeNull();
  }
  expect(screen.queryByRole("button", { name: /^Retry/ })).toBeNull();
  expect(screen.queryByText(/was not added/)).toBeNull();
});

it.each([
  { maxBytes: 16777216, size: 16777217, sent: ["fit.jpg"], notice: "big.jpg was not added: the file is larger than 16 MiB" },
  { maxBytes: 1572864, size: 1572865, sent: ["fit.jpg"], notice: "big.jpg was not added: the file is larger than 1.5 MiB" },
  { maxBytes: undefined, size: 16777217, sent: ["big.jpg", "fit.jpg"], notice: null },
])("refuses a file over maxBytes before sending it: $maxBytes", async ({ maxBytes, size, sent, notice }) => {
  const onUpload = vi.fn(uploadOk);
  const { container } = gallery({ onUpload, maxBytes });
  fireEvent.drop(root(container), filesEvent([fileOf("big.jpg", size), fileOf("fit.jpg", maxBytes ?? 10)]));
  await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(sent.length));
  expect(onUpload.mock.calls.map((call) => call[0].name)).toEqual(sent);
  await waitFor(() => expect(screen.queryByText(/Uploading/)).toBeNull());
  if (notice === null) {
    expect(screen.queryByText(/was not added/)).toBeNull();
  } else {
    expect(screen.getByText(notice)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry big.jpg" })).toBeNull();
  }
});

it("refuses files past maxItems and sends them on Retry once there is room", async () => {
  const onUpload = vi.fn(uploadOk).mockResolvedValueOnce({ ok: true, id: "n1" });
  const { container, rerender } = gallery({ onUpload, maxItems: 3 });
  fireEvent.drop(root(container), filesEvent([fileOf("c.jpg"), fileOf("d.jpg"), fileOf("e.jpg")]));
  await waitFor(() =>
    expect(screen.getByText("e.jpg was not added: the gallery holds at most 3 pictures")).toBeTruthy(),
  );
  expect(onUpload).toHaveBeenCalledTimes(1);
  expect(onUpload.mock.calls[0][0].name).toBe("c.jpg");
  expect(screen.getByText("d.jpg was not added: the gallery holds at most 3 pictures")).toBeTruthy();
  rerender(element({ onUpload, maxItems: 3, items: [item("m1", "a.jpg")] }));
  fireEvent.click(screen.getByRole("button", { name: "Retry d.jpg" }));
  await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
  expect(onUpload.mock.calls[1][0].name).toBe("d.jpg");
});

it.each([
  ["a click on Add pictures", (): boolean => fireEvent.click(screen.getByRole("button", { name: "Add pictures" })), true],
  ["a file drop", (c: HTMLElement): boolean => fireEvent.drop(root(c), filesEvent([fileOf("a.jpg")])), false],
  [
    "a paste with files",
    (c: HTMLElement): boolean => fireEvent.paste(root(c), { clipboardData: { files: [fileOf("a.jpg")], types: ["Files"] } }),
    false,
  ],
])("refuses add, drop and paste while addBlocked is set: %s", (_label, refuse, returned) => {
  const click = vi.spyOn(HTMLInputElement.prototype, "click");
  const onUpload = vi.fn(uploadOk);
  const { container } = gallery({ onUpload, addBlocked: BLOCKED });
  expect(screen.getByText(BLOCKED)).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByText("Drop pictures here or paste them.")).toBeNull();
  expect(refuse(container)).toBe(returned);
  expect(onUpload).not.toHaveBeenCalled();
  expect(click).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toBe(BLOCKED);
});

it("refuses Retry while addBlocked is set and keeps the failure", async () => {
  const onUpload = vi.fn(uploadOk).mockResolvedValueOnce({ ok: false, message: "no" });
  const { container, rerender } = gallery({ onUpload });
  fireEvent.drop(root(container), filesEvent([fileOf("x.jpg")]));
  await waitFor(() => expect(screen.getByText("x.jpg was not added: no")).toBeTruthy());
  rerender(element({ onUpload, addBlocked: BLOCKED }));
  fireEvent.click(screen.getByRole("button", { name: "Retry x.jpg" }));
  expect(onUpload).toHaveBeenCalledTimes(1);
  expect(screen.getByText("x.jpg was not added: no")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toBe(BLOCKED);
});

it("disables the library button while addBlocked is set", () => {
  const onPickFromLibrary = vi.fn();
  gallery({ onUpload: vi.fn(uploadOk), onPickFromLibrary, addBlocked: BLOCKED });
  const button = screen.getByRole("button", { name: "Choose from library" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(onPickFromLibrary).not.toHaveBeenCalled();
});

it.each([true, false])("shows the library button only with onPickFromLibrary: %s", (set) => {
  const onPickFromLibrary = vi.fn();
  gallery(set ? { onPickFromLibrary } : {});
  expect(screen.queryByRole("button", { name: "Add pictures" })).toBeNull();
  const button = screen.queryByRole("button", { name: "Choose from library" });
  if (!set) {
    expect(button).toBeNull();
    return;
  }
  fireEvent.click(button!);
  expect(onPickFromLibrary).toHaveBeenCalledTimes(1);
  expect(onPickFromLibrary.mock.calls[0]).toEqual([]);
});

it("sends nothing more after unmount", async () => {
  const first = deferred<GalleryUploadResult>();
  const onUpload = vi.fn(uploadOk).mockReturnValueOnce(first.promise);
  const { container, unmount } = gallery({ onUpload });
  fireEvent.drop(root(container), filesEvent([fileOf("a.jpg"), fileOf("b.jpg")]));
  expect(onUpload).toHaveBeenCalledTimes(1);
  unmount();
  await act(async () => {
    first.resolve({ ok: true, id: "n1" });
  });
  await act(async () => {});
  expect(onUpload).toHaveBeenCalledTimes(1);
});

it("chooses the same file twice", async () => {
  const onUpload = vi.fn(uploadOk);
  const { container } = gallery({ onUpload });
  const input = fileInput(container)!;
  const set = vi.fn();
  Object.defineProperty(input, "value", { set, get: () => "", configurable: true });
  fireEvent.change(input, { target: { files: [fileOf("a.jpg")] } });
  expect(set).toHaveBeenCalledWith("");
  fireEvent.change(input, { target: { files: [fileOf("a.jpg")] } });
  await waitFor(() => expect(onUpload).toHaveBeenCalledTimes(2));
});

it("keeps the drop highlight until the drag leaves the gallery", () => {
  const { container } = gallery({ onUpload: vi.fn(uploadOk) });
  const el = root(container);
  fireEvent.dragOver(el, filesEvent([fileOf("a.jpg")]));
  expect(el.hasAttribute("data-pk-dropping")).toBe(true);
  leave(el, screen.getByLabelText("Reorder a.jpg"));
  expect(el.hasAttribute("data-pk-dropping")).toBe(true);
  leave(el, document.body);
  expect(el.hasAttribute("data-pk-dropping")).toBe(false);
});
