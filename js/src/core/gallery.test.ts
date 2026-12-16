import { describe, expect, it } from "vitest";
import { galleryReducer, initGallery, moveId } from "./gallery.js";
import type { GalleryAction, GalleryCoreState } from "./gallery.js";

const IDS = ["a", "b", "c", "d"] as const;

function pic(name: string, size = 10): File {
  return new File([new Uint8Array(size)], name, { type: "image/jpeg" });
}

function freeze<T>(state: T): T {
  const s = state as unknown as GalleryCoreState;
  Object.freeze(s);
  if (s.grab) {
    Object.freeze(s.grab);
    Object.freeze(s.grab.from);
    Object.freeze(s.grab.order);
  }
  if (s.settled) {
    Object.freeze(s.settled);
    Object.freeze(s.settled.order);
  }
  Object.freeze(s.uploads);
  for (const upload of s.uploads) {
    Object.freeze(upload);
    Object.freeze(upload.before);
  }
  Object.freeze(s.notices);
  for (const notice of s.notices) Object.freeze(notice);
  Object.freeze(s.added);
  return state;
}

function run(state: GalleryCoreState, ...actions: GalleryAction[]): GalleryCoreState {
  let current = freeze(state);
  for (const action of actions) {
    if ("ids" in action) Object.freeze(action.ids);
    if ("files" in action) Object.freeze(action.files);
    current = freeze(galleryReducer(current, action));
  }
  return current;
}

function queue(state: GalleryCoreState): string[] {
  return state.uploads.map((u) => `${u.key} ${u.file.name} ${u.status} ${u.reason ?? "-"}`);
}

function grabbed(id = "b"): GalleryCoreState {
  return run(initGallery(), { type: "grab", ids: [...IDS], id });
}

function afterFailure(): GalleryCoreState {
  return run(
    initGallery(),
    { type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS] },
    { type: "uploaded", key: 1, result: { ok: false, message: "server said no" }, ids: [...IDS] },
  );
}

describe("gallery core", () => {
  it.each<[string, number, string[]]>([
    ["a", 2, ["b", "c", "a", "d"]],
    ["d", 0, ["d", "a", "b", "c"]],
    ["b", 1, ["a", "b", "c", "d"]],
    ["d", -1, ["d", "a", "b", "c"]],
    ["a", 99, ["b", "c", "d", "a"]],
    ["a", Infinity, ["b", "c", "d", "a"]],
    ["c", -Infinity, ["c", "a", "b", "d"]],
    ["a", 1.7, ["b", "a", "c", "d"]],
    ["a", NaN, ["a", "b", "c", "d"]],
    ["x", 1, ["a", "b", "c", "d"]],
  ])("moveId puts the id at the clamped index and returns a new array", (id, to, expected) => {
    const ids = Object.freeze([...IDS]);
    const moved = moveId(ids, id, to);
    expect(moved).toEqual(expected);
    expect(moved).not.toBe(ids);
  });

  it("moveId moves one occurrence of a repeated id and keeps the others", () => {
    expect(moveId(["a", "b", "a", "c"], "a", 1)).toEqual(["b", "a", "a", "c"]);
  });

  it("moveId of an empty order is empty", () => {
    expect(moveId([], "a", 0)).toEqual([]);
  });

  it("grab copies the ids and clears the settled drop", () => {
    const ids: string[] = [...IDS];
    const s = galleryReducer(initGallery(), { type: "grab", ids, id: "b" });
    ids.push("e");
    expect(s.grab).toEqual({ id: "b", from: ["a", "b", "c", "d"], order: ["a", "b", "c", "d"] });
    expect(s.uploads).toEqual([]);
    const next = run(grabbed(), { type: "drop" }, { type: "grab", ids: [...IDS], id: "c" });
    expect(next.settled).toBeNull();
    expect(next.grab?.id).toBe("c");
  });

  it.each<[string, GalleryCoreState, GalleryAction]>([
    ["grab while held", grabbed("b"), { type: "grab", ids: [...IDS], id: "c" }],
    ["grab an id not in the list", initGallery(), { type: "grab", ids: [...IDS], id: "x" }],
    ["move with no grab", initGallery(), { type: "move", to: 1 }],
    ["drop with no grab", initGallery(), { type: "drop" }],
    ["cancel with no grab", initGallery(), { type: "cancel" }],
    ["sync with no grab", initGallery(), { type: "sync", ids: [...IDS] }],
    ["move to its own clamped place", grabbed("a"), { type: "move", to: -5 }],
    ["add with no files", initGallery(), { type: "add", files: [], ids: [...IDS] }],
  ])("answers the same state for an action that changes nothing", (_label, state, action) => {
    expect(galleryReducer(state, action)).toBe(state);
  });

  it("move reorders the held order and keeps the order at pick-up", () => {
    const moved = run(grabbed("b"), { type: "move", to: 3 });
    expect(moved.grab).toEqual({ id: "b", from: ["a", "b", "c", "d"], order: ["a", "c", "d", "b"] });
    const again = run(moved, { type: "move", to: 0 });
    expect(again.grab).toEqual({ id: "b", from: ["a", "b", "c", "d"], order: ["b", "a", "c", "d"] });
  });

  it.each<[string, GalleryAction[], GalleryCoreState["settled"]]>([
    [
      "drop with a moved order",
      [{ type: "move", to: 3 }, { type: "drop" }],
      { kind: "dropped", id: "b", order: ["a", "c", "d", "b"], changed: true },
    ],
    [
      "drop back at the start",
      [{ type: "move", to: 3 }, { type: "move", to: 1 }, { type: "drop" }],
      { kind: "dropped", id: "b", order: ["a", "b", "c", "d"], changed: false },
    ],
    [
      "cancel",
      [{ type: "move", to: 3 }, { type: "cancel" }],
      { kind: "cancelled", id: "b", order: ["a", "b", "c", "d"], changed: false },
    ],
  ])("drop and cancel settle the grab", (_label, actions, settled) => {
    const s = run(grabbed("b"), ...actions);
    expect(s.grab).toBeNull();
    expect(s.settled).toEqual(settled);
  });

  it("sync follows the list under a held grab", () => {
    const moved = run(grabbed("b"), { type: "move", to: 3 }, { type: "sync", ids: ["a", "b", "c", "d", "e"] });
    expect(moved.grab).toEqual({ id: "b", from: ["a", "b", "c", "d", "e"], order: ["a", "c", "d", "b", "e"] });
    const gone = run(grabbed("b"), { type: "sync", ids: ["a", "c", "d"] });
    expect(gone.grab).toBeNull();
    expect(gone.settled).toBeNull();
  });

  it("add queues the files and uploads only the first", () => {
    const prev = grabbed("b");
    const s = run(prev, { type: "add", files: [pic("x.jpg"), pic("y.jpg")], ids: [...IDS] });
    expect(queue(s)).toEqual(["1 x.jpg uploading -", "2 y.jpg queued -"]);
    expect(s.uploads[0].before).toEqual(["a", "b", "c", "d"]);
    expect(s.uploads[1].before).toEqual([]);
    expect(s.done).toBe(0);
    expect(s.total).toBe(2);
    expect(s.nextKey).toBe(3);
    expect(s.grab).toBe(prev.grab);
  });

  it("add refuses a file over maxBytes and takes one of exactly maxBytes", () => {
    const s = run(initGallery(), {
      type: "add",
      files: [pic("big.jpg", 11), pic("edge.jpg", 10)],
      ids: [...IDS],
      maxBytes: 10,
    });
    expect(queue(s)).toEqual(["1 big.jpg failed tooLarge", "2 edge.jpg uploading -"]);
    expect(s.total).toBe(1);
  });

  it.each<[GalleryAction[], string[], number]>([
    [
      [{ type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS], maxItems: 5 }],
      ["1 p.jpg uploading -", "2 q.jpg failed full"],
      1,
    ],
    [[{ type: "add", files: [pic("p.jpg")], ids: [...IDS], maxItems: 4 }], ["1 p.jpg failed full"], 0],
    [
      [{ type: "add", files: [pic("big.jpg", 11), pic("p.jpg"), pic("q.jpg"), pic("r.jpg")], ids: [...IDS], maxBytes: 10, maxItems: 6 }],
      ["1 big.jpg failed tooLarge", "2 p.jpg uploading -", "3 q.jpg queued -", "4 r.jpg failed full"],
      2,
    ],
    [
      [
        { type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS] },
        { type: "add", files: [pic("r.jpg")], ids: [...IDS], maxItems: 6 },
      ],
      ["1 p.jpg uploading -", "2 q.jpg queued -", "3 r.jpg failed full"],
      2,
    ],
  ])("add refuses the files beyond maxItems", (actions, queued, total) => {
    const s = run(initGallery(), ...actions);
    expect(queue(s)).toEqual(queued);
    expect(s.total).toBe(total);
  });

  it("add during a batch extends it", () => {
    const s = run(
      initGallery(),
      { type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS] },
      { type: "add", files: [pic("r.jpg")], ids: [...IDS] },
    );
    expect(queue(s)).toEqual(["1 p.jpg uploading -", "2 q.jpg queued -", "3 r.jpg queued -"]);
    expect(s.done).toBe(0);
    expect(s.total).toBe(3);
  });

  it("a finished upload starts the next and a new add starts a new batch", () => {
    const first = run(
      initGallery(),
      { type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS] },
      { type: "uploaded", key: 1, result: { ok: true, id: "n1" }, ids: [...IDS, "n1"] },
    );
    expect(queue(first)).toEqual(["2 q.jpg uploading -"]);
    expect(first.uploads[0].before).toEqual(["a", "b", "c", "d", "n1"]);
    expect(first.done).toBe(1);
    expect(first.total).toBe(2);
    expect(first.added).toEqual(["n1"]);
    expect(first.notices).toEqual([]);
    const second = run(first, { type: "uploaded", key: 2, result: { ok: true, id: "n2" }, ids: [...IDS, "n1", "n2"] });
    expect(second.uploads).toEqual([]);
    expect(second.done).toBe(2);
    expect(second.total).toBe(2);
    const third = run(second, { type: "add", files: [pic("r.jpg")], ids: [...IDS, "n1", "n2"] });
    expect(queue(third)).toEqual(["3 r.jpg uploading -"]);
    expect(third.done).toBe(0);
    expect(third.total).toBe(1);
    expect(third.added).toEqual([]);
  });

  it("ignores a result, retry or dismiss for an entry in the wrong status", () => {
    const s = run(initGallery(), { type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS] });
    expect(galleryReducer(s, { type: "uploaded", key: 2, result: { ok: true, id: "n2" }, ids: [...IDS] })).toBe(s);
    expect(galleryReducer(s, { type: "uploaded", key: 9, result: { ok: true, id: "n9" }, ids: [...IDS] })).toBe(s);
    expect(galleryReducer(s, { type: "retry", key: 1, ids: [...IDS] })).toBe(s);
    expect(galleryReducer(s, { type: "dismiss", key: 1 })).toBe(s);
    expect(galleryReducer(s, { type: "dismiss", key: 2 })).toBe(s);
  });

  it.each<[GalleryAction[], GalleryCoreState["notices"], GalleryCoreState["added"]]>([
    [
      [
        { type: "add", files: [pic("p.jpg")], ids: [...IDS] },
        { type: "uploaded", key: 1, result: { ok: true, id: "a" }, ids: [...IDS] },
      ],
      [{ key: 1, name: "p.jpg" }],
      ["a"],
    ],
    [
      [
        { type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS] },
        { type: "uploaded", key: 1, result: { ok: true, id: "n1" }, ids: [...IDS] },
        { type: "uploaded", key: 2, result: { ok: true, id: "n1" }, ids: [...IDS] },
      ],
      [{ key: 2, name: "q.jpg" }],
      ["n1"],
    ],
    [
      [
        { type: "add", files: [pic("p.jpg")], ids: [...IDS] },
        { type: "uploaded", key: 1, result: { ok: true, id: "n1" }, ids: [...IDS] },
      ],
      [],
      ["n1"],
    ],
  ])("notices an upload that returns an id already held", (actions, notices, added) => {
    const s = run(initGallery(), ...actions);
    expect(s.notices).toEqual(notices);
    expect(s.added).toEqual(added);
  });

  it("a failed upload keeps its place and the queue goes on", () => {
    const s = afterFailure();
    expect(queue(s)).toEqual(["1 p.jpg failed upload", "2 q.jpg uploading -"]);
    expect(s.uploads[0].message).toBe("server said no");
    expect(s.done).toBe(1);
    expect(s.total).toBe(2);
  });

  it.each<[string, GalleryAction[], string[], number, number]>([
    [
      "a retry after the other file finished starts the failed file at once",
      [
        { type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS] },
        { type: "uploaded", key: 1, result: { ok: false, message: "server said no" }, ids: [...IDS] },
        { type: "uploaded", key: 2, result: { ok: true, id: "n2" }, ids: [...IDS, "n2"] },
        { type: "retry", key: 1, ids: [...IDS, "n2"] },
      ],
      ["1 p.jpg uploading -"],
      0,
      1,
    ],
    [
      "a retry while the other file is still uploading queues the failed file behind it",
      [
        { type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS] },
        { type: "uploaded", key: 1, result: { ok: false, message: "server said no" }, ids: [...IDS] },
        { type: "retry", key: 1, ids: [...IDS] },
      ],
      ["1 p.jpg queued -", "2 q.jpg uploading -"],
      1,
      3,
    ],
    [
      "a retry at the item limit keeps the file failed as full",
      [
        { type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS] },
        { type: "uploaded", key: 1, result: { ok: false, message: "server said no" }, ids: [...IDS] },
        { type: "uploaded", key: 2, result: { ok: true, id: "n2" }, ids: [...IDS, "n2"] },
        { type: "retry", key: 1, ids: [...IDS, "n2"], maxItems: 4 },
      ],
      ["1 p.jpg failed full"],
      2,
      2,
    ],
    [
      "a retry of a file still uploading with room left changes nothing",
      [
        { type: "add", files: [pic("p.jpg")], ids: [...IDS], maxItems: 4 },
        { type: "retry", key: 1, ids: ["a"], maxItems: 4 },
      ],
      ["1 p.jpg uploading -"],
      0,
      1,
    ],
  ])("%s", (_title, actions, queued, done, total) => {
    const s = run(initGallery(), ...actions);
    expect(queue(s)).toEqual(queued);
    expect(s.uploads[0].message).toBe("");
    expect(s.done).toBe(done);
    expect(s.total).toBe(total);
  });

  it("a retry is refused for a file that is still uploading or is too large", () => {
    const full = run(initGallery(), { type: "add", files: [pic("p.jpg")], ids: [...IDS], maxItems: 4 });
    expect(run(full, { type: "retry", key: 1, ids: [...IDS], maxItems: 4 })).toBe(full);
    const tooLarge = run(initGallery(), { type: "add", files: [pic("big.jpg", 11)], ids: [...IDS], maxBytes: 10 });
    expect(run(tooLarge, { type: "retry", key: 1, ids: [...IDS] })).toBe(tooLarge);
  });

  it("a retry queues the failed file again where retry is offered", () => {
    const s = run(afterFailure(), { type: "retry", key: 1, ids: [...IDS] });
    expect(queue(s)).toEqual(["1 p.jpg queued -", "2 q.jpg uploading -"]);
    expect(s.uploads[0].message).toBe("");
    expect(s.done).toBe(1);
    expect(s.total).toBe(3);
  });

  it("dismiss removes a failure or a notice", () => {
    const s = run(
      initGallery(),
      { type: "add", files: [pic("p.jpg"), pic("q.jpg")], ids: [...IDS] },
      { type: "uploaded", key: 1, result: { ok: false, message: "server said no" }, ids: [...IDS] },
      { type: "uploaded", key: 2, result: { ok: true, id: "a" }, ids: [...IDS] },
    );
    const failedGone = run(s, { type: "dismiss", key: 1 });
    expect(failedGone.uploads).toEqual([]);
    expect(failedGone.notices).toEqual([{ key: 2, name: "q.jpg" }]);
    const noticeGone = run(failedGone, { type: "dismiss", key: 2 });
    expect(noticeGone.notices).toEqual([]);
    expect(run(noticeGone, { type: "dismiss", key: 7 })).toBe(noticeGone);
  });
});
