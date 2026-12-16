export const defaultGalleryMessages = {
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
} as const;

export type GalleryMessages = { [K in keyof typeof defaultGalleryMessages]: string };

export function mergeGalleryMessages(overrides?: Partial<GalleryMessages>): GalleryMessages {
  const merged = { ...defaultGalleryMessages } as Record<keyof GalleryMessages, string>;
  for (const key of Object.keys(defaultGalleryMessages) as (keyof GalleryMessages)[]) {
    const value = overrides?.[key];
    if (typeof value === "string") merged[key] = value;
  }
  return merged;
}
