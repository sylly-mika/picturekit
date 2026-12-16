import { expect, it } from "vitest";
import { defaultGalleryMessages, mergeGalleryMessages } from "./galleryMessages.js";
import type { GalleryMessages } from "./galleryMessages.js";

it("gives the English gallery messages", () => {
  expect(defaultGalleryMessages).toEqual({
    list: "Pictures",
    main: "Main picture",
    makeMain: "Make {name} the main picture",
    grab: "Reorder {name}",
    grabHint: "Press Space or Enter to pick up, the arrow keys to move, Space or Enter to drop, Escape to cancel.",
    moveEarlier: "Move {name} earlier",
    moveLater: "Move {name} later",
    edit: "Edit {name}",
    remove: "Remove {name}",
    pickedUp: "{name} picked up, position {position} of {count}.",
    moved: "{name} moved to position {position} of {count}.",
    dropped: "{name} dropped at position {position} of {count}.",
    cancelled: "Reorder cancelled. {name} is back at position {position} of {count}.",
    add: "Add pictures",
    fromLibrary: "Choose from library",
    dropHint: "Drop pictures here or paste them.",
    progress: "Uploading {done} of {total}",
    failed: "{name} was not added: {reason}",
    retry: "Retry {name}",
    tooLarge: "the file is larger than {max}",
    full: "the gallery holds at most {max} pictures",
    uploadUnavailable: "uploading is not available right now",
    duplicate: "{name} is already in the gallery",
    processing: "Processing",
    processingFailed: "Copies not made",
    empty: "No pictures yet.",
  });
  expect(Object.keys(defaultGalleryMessages)).toEqual([
    "list",
    "main",
    "makeMain",
    "grab",
    "grabHint",
    "moveEarlier",
    "moveLater",
    "edit",
    "remove",
    "pickedUp",
    "moved",
    "dropped",
    "cancelled",
    "add",
    "fromLibrary",
    "dropHint",
    "progress",
    "failed",
    "retry",
    "tooLarge",
    "full",
    "uploadUnavailable",
    "duplicate",
    "processing",
    "processingFailed",
    "empty",
  ]);
});

it.each<[Partial<GalleryMessages>, keyof GalleryMessages, string]>([
  [{ grab: "Ordnen {name}" }, "grab", "Ordnen {name}"],
  [{ grab: "Ordnen {name}" }, "remove", "Remove {name}"],
  [{ remove: "" }, "remove", ""],
  [{ remove: 5 } as unknown as Partial<GalleryMessages>, "remove", "Remove {name}"],
])("merges the app's messages over the English", (overrides, key, value) => {
  expect(mergeGalleryMessages(overrides)[key]).toBe(value);
});

it("merges the app's messages over the English", () => {
  expect(mergeGalleryMessages()).toEqual(defaultGalleryMessages);
  expect(mergeGalleryMessages()).not.toBe(defaultGalleryMessages);
  expect(mergeGalleryMessages({ extra: "x" } as unknown as Partial<GalleryMessages>)).not.toHaveProperty("extra");
});
