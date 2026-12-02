// @vitest-environment node
import { describe, expect, it } from "vitest";
import { mediaObject } from "./testHelpers.js";
import type { EditDraftAction, EditDraftState, EditValues } from "./editDraft.js";
import { DEFAULT_EDIT, UNDO_DEPTH, editDraftReducer, fromMedia, initEditDraft, isDirty, toPatch } from "./editDraft.js";

const STORED = mediaObject({
  rotation: 90,
  flip: true,
  straighten: -7.5,
  crop: { left: 10, top: 20, width: 300, height: 200 },
  focal_x: 30,
  focal_y: 70,
  brightness: 40,
  contrast: -25,
  whiten_background: true,
  whiten_tolerance: 32,
});
const EDITED = fromMedia(STORED);
const C = { left: 10, top: 20, width: 300, height: 200 };
const UNDO: EditDraftAction = { type: "undo" };
const REDO: EditDraftAction = { type: "redo" };
const RESET: EditDraftAction = { type: "reset" };
const DISCARD: EditDraftAction = { type: "discard" };

function change(values: Partial<EditValues>, coalesceKey?: string): EditDraftAction {
  return coalesceKey === undefined ? { type: "set", values } : { type: "set", values, coalesceKey };
}

function run(state: EditDraftState, ...actions: EditDraftAction[]): EditDraftState {
  return actions.reduce(editDraftReducer, state);
}

describe("edit draft", () => {
  it("reads every stored edit in draft names", () => {
    expect(fromMedia(STORED)).toEqual({
      rotation: 90,
      flip: true,
      straighten: -7.5,
      crop: { left: 10, top: 20, width: 300, height: 200 },
      focalX: 30,
      focalY: 70,
      brightness: 40,
      contrast: -25,
      whitenBackground: true,
      whitenTolerance: 32,
    });
    expect(fromMedia(mediaObject())).toEqual(DEFAULT_EDIT);
  });

  it("reads a rotation the editor does not offer as 0", () => {
    expect(fromMedia(mediaObject({ rotation: 45 })).rotation).toBe(0);
  });

  it.each<[string, EditDraftAction[], boolean]>([
    ["no action", [], false],
    [
      "crop changed and changed back",
      [change({ crop: { left: 11, top: 20, width: 300, height: 200 } }), change({ crop: C })],
      false,
    ],
    ["straighten changed and changed back to the same tenth", [change({ straighten: 1 }), change({ straighten: -7.5 + 1e-9 })], false],
    ["brightness", [change({ brightness: 41 })], true],
    ["focalX", [change({ focalX: 31 })], true],
    ["crop cleared", [change({ crop: null })], true],
    ["whitenTolerance", [change({ whitenTolerance: 33 })], true],
  ])("a draft is dirty only when a value differs from the saved one: %s", (_name, actions, dirty) => {
    expect(isDirty(run(initEditDraft(EDITED), ...actions))).toBe(dirty);
  });

  it("each change without a key is its own undo step", () => {
    const changed = run(initEditDraft(EDITED), change({ brightness: 10 }), change({ contrast: 20 }));
    const once = editDraftReducer(changed, UNDO);
    expect(once.draft).toMatchObject({ brightness: 10, contrast: -25 });
    const twice = editDraftReducer(once, UNDO);
    expect(twice.draft).toEqual(EDITED);
    expect(editDraftReducer(twice, UNDO)).toBe(twice);
    const redone = editDraftReducer(twice, REDO);
    expect(redone.draft).toMatchObject({ brightness: 10, contrast: -25 });
    const redoneAll = editDraftReducer(redone, REDO);
    expect(redoneAll.draft).toMatchObject({ brightness: 10, contrast: 20 });
    expect(editDraftReducer(redoneAll, REDO)).toBe(redoneAll);
  });

  it("changes with one key in a row are one undo step", () => {
    const changed = run(
      initEditDraft(EDITED),
      change({ straighten: 1 }, "straighten"),
      change({ straighten: 2 }, "straighten"),
      change({ straighten: 3 }, "straighten"),
      change({ brightness: 0 }, "brightness"),
    );
    const once = editDraftReducer(changed, UNDO);
    expect(once.draft).toMatchObject({ straighten: 3, brightness: 40 });
    const twice = editDraftReducer(once, UNDO);
    expect(twice.draft).toMatchObject({ straighten: -7.5 });
    expect(twice.past).toEqual([]);
  });

  it("a coalesced change that ends where its step began leaves no undo step", () => {
    const changed = run(
      initEditDraft(EDITED),
      change({ brightness: 10 }, "brightness"),
      change({ brightness: 40 }, "brightness"),
    );
    expect(changed.draft).toEqual(EDITED);
    expect(changed.past).toEqual([]);
    expect(editDraftReducer(changed, UNDO)).toBe(changed);
  });

  it("a new change after undo drops the redo steps", () => {
    const changed = run(initEditDraft(EDITED), change({ brightness: 10 }), UNDO, change({ contrast: 5 }));
    expect(editDraftReducer(changed, REDO)).toBe(changed);
    expect(changed.draft).toMatchObject({ brightness: 40, contrast: 5 });
  });

  it("keeps the last 50 undo steps", () => {
    const steps = Array.from({ length: 55 }, (_, i) => change({ brightness: i + 1 }));
    let state = run(initEditDraft(DEFAULT_EDIT), ...steps);
    for (let i = 0; i < 50; i++) state = editDraftReducer(state, UNDO);
    expect(state.draft.brightness).toBe(5);
    expect(editDraftReducer(state, UNDO)).toBe(state);
  });

  it("a change to the same value adds no step", () => {
    const state = initEditDraft(EDITED);
    expect(editDraftReducer(state, change({ brightness: 40 }))).toBe(state);
    expect(editDraftReducer(state, change({ brightness: 40 }, "brightness"))).toBe(state);
  });

  it("a member given as undefined adds no undo step", () => {
    const state = initEditDraft(DEFAULT_EDIT);
    expect(editDraftReducer(state, change({ crop: undefined }))).toBe(state);
  });

  it("a member given as undefined is not sent to the API", () => {
    const changed = run(initEditDraft(DEFAULT_EDIT), change({ brightness: 10, crop: undefined }));
    expect(changed.draft.crop).toBeNull();
    expect(toPatch(DEFAULT_EDIT, changed.draft)).toEqual({ brightness: 10 });
  });

  it("reset brings the defaults in one undoable step and stays unsaved", () => {
    const reset = run(initEditDraft(EDITED), RESET);
    expect(reset.draft).toEqual(DEFAULT_EDIT);
    expect(reset.saved).toEqual(EDITED);
    expect(isDirty(reset)).toBe(true);
    expect(editDraftReducer(reset, UNDO).draft).toEqual(EDITED);
  });

  it("discard puts the saved values back and leaves nothing to undo", () => {
    const discarded = run(initEditDraft(EDITED), change({ brightness: 10 }), change({ contrast: 20 }), DISCARD);
    expect(discarded.draft).toEqual(EDITED);
    expect(isDirty(discarded)).toBe(false);
    expect(editDraftReducer(discarded, UNDO)).toBe(discarded);
  });

  it("saved takes the answer as both saved and draft", () => {
    const SAVED = fromMedia(
      mediaObject({ ...STORED, brightness: 10, crop: { left: 12, top: 20, width: 296, height: 200 } }),
    );
    const state = run(initEditDraft(EDITED), change({ brightness: 10 }), { type: "saved", values: SAVED });
    expect(state.draft).toEqual(SAVED);
    expect(isDirty(state)).toBe(false);
    expect(toPatch(state.saved, state.draft)).toBeNull();
    expect(editDraftReducer(state, UNDO)).toBe(state);
  });

  it.each<[string, Partial<EditValues>, unknown]>([
    ["no change", {}, null],
    ["brightness", { brightness: 0 }, { brightness: 0 }],
    ["contrast", { contrast: 10 }, { contrast: 10 }],
    ["whitenBackground", { whitenBackground: false }, { whiten_background: false }],
    ["whitenTolerance", { whitenTolerance: 4 }, { whiten_tolerance: 4 }],
    ["focus point", { focalX: 50, focalY: 50 }, { focal_x: 50, focal_y: 50 }],
    ["focus point cleared", { focalX: null, focalY: null }, { focal_x: null, focal_y: null }],
  ])("sends only the changed tone, background and focus fields in API names: %s", (_name, partial, body) => {
    expect(toPatch(EDITED, { ...EDITED, ...partial })).toEqual(body);
  });

  it.each<[string, Partial<EditValues>, unknown]>([
    ["rotation", { rotation: 0 }, { rotation: 0, crop: C, focal_x: 30, focal_y: 70 }],
    ["flip", { flip: false }, { flip: false, crop: C, focal_x: 30, focal_y: 70 }],
    ["straighten", { straighten: 3 }, { straighten: 3, crop: C, focal_x: 30, focal_y: 70 }],
    ["crop cleared", { crop: null }, { crop: null, focal_x: 30, focal_y: 70 }],
    [
      "rotation with crop and focus cleared",
      { rotation: 270, crop: null, focalX: null, focalY: null },
      { rotation: 270, crop: null, focal_x: null, focal_y: null },
    ],
  ])("a reframe always carries the crop and focus point the draft holds: %s", (_name, partial, body) => {
    expect(toPatch(EDITED, { ...EDITED, ...partial })).toEqual(body);
  });

  it("straighten goes in whole tenths", () => {
    expect(toPatch(DEFAULT_EDIT, { ...DEFAULT_EDIT, straighten: 0.1 + 0.2 })).toEqual({
      straighten: 0.3,
      crop: null,
      focal_x: null,
      focal_y: null,
    });
    expect(toPatch(DEFAULT_EDIT, { ...DEFAULT_EDIT, straighten: 7.4999999 })).toEqual({
      straighten: 7.5,
      crop: null,
      focal_x: null,
      focal_y: null,
    });
    expect(toPatch(DEFAULT_EDIT, { ...DEFAULT_EDIT, straighten: 0.04 })).toBeNull();
  });

  it("the defaults are no edit", () => {
    expect(DEFAULT_EDIT).toEqual({
      rotation: 0,
      flip: false,
      straighten: 0,
      crop: null,
      brightness: 0,
      contrast: 0,
      whitenBackground: false,
      whitenTolerance: 24,
      focalX: null,
      focalY: null,
    });
    expect(UNDO_DEPTH).toBe(50);
  });
});
