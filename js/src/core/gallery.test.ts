import { describe, expect, it } from "vitest";
import { galleryReducer, initGallery, moveId } from "./gallery.js";
import type { GalleryAction, GalleryCoreState } from "./gallery.js";

const IDS = ["a", "b", "c", "d"] as const;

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
  return state;
}

function run(state: GalleryCoreState, ...actions: GalleryAction[]): GalleryCoreState {
  let current = freeze(state);
  for (const action of actions) {
    if ("ids" in action) Object.freeze(action.ids);
    current = freeze(galleryReducer(current, action));
  }
  return current;
}

function grabbed(id = "b"): GalleryCoreState {
  return run(initGallery(), { type: "grab", ids: [...IDS], id });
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
});
