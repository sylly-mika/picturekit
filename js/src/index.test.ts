import { describe, expect, expectTypeOf, it } from "vitest";
import * as kit from "./index.js";
import type { PictureKind, PictureLink, PictureRecord, PictureSettingsPatch, PictureSourceApi } from "./index.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MODE_STORAGE_KEY } from "./mode.js";
import { PICTUREKIT_CSS } from "./styles.js";

const README = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../README.md"), "utf8");
const HOST_VARIABLES = [...new Set([...PICTUREKIT_CSS.matchAll(/var\((--[a-z0-9-]+)/g)].map((match) => match[1] ?? ""))]
  .filter((name) => name !== "" && !name.startsWith("--pk-"))
  .sort();

type HostKindName = "product_photo" | "category_image" | "banner" | "content_image" | "document";
type HostCrop = { left: number; top: number; width: number; height: number };
type HostMediaObject = {
  readonly id: string;
  readonly media_type: "image/jpeg" | "image/png" | "image/gif" | "image/webp" | "application/pdf";
  readonly byte_size: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly content_sha256: string;
  readonly kind: HostKindName;
  readonly title: string | null;
  readonly rotation: number;
  readonly orientation: number;
  readonly crop: HostCrop | null;
  readonly flip: boolean;
  readonly straighten: number;
  readonly focal_x: number | null;
  readonly focal_y: number | null;
  readonly brightness: number;
  readonly contrast: number;
  readonly whiten_background: boolean;
  readonly whiten_tolerance: number;
  readonly edit_source_ready: boolean;
  readonly revision: number;
  readonly renditions_state: "pending" | "ready" | "failed" | "none";
  readonly renditions: { width: number; height: number }[];
};
type HostMediaLink = { readonly url: string; readonly expires_at: string; readonly edit_source: boolean };
type HostMediaKind = { kind: HostKindName; label: string; guidance: string; min_width: number; min_height: number; aspect: { width: number; height: number } | null; background: string; media_types: string[]; max_bytes: number };
type HostUpdateRequest = { title?: string | null; alt?: { [key: string]: string }; kind?: HostKindName; rotation?: 0 | 90 | 180 | 270; crop?: HostCrop | null; flip?: boolean; straighten?: number; focal_x?: number | null; focal_y?: number | null; brightness?: number; contrast?: number; whiten_background?: boolean; whiten_tolerance?: number };
type HostApi = { get(id: string): Promise<HostMediaObject>; download(id: string, width?: number, editSource?: boolean): Promise<HostMediaLink> };

describe("package entry", () => {
  it("exports exactly the public names", () => {
    expect(Object.keys(kit).sort()).toEqual([
      "DEFAULT_EDIT",
      "EDIT_SOURCE_POLL_INTERVAL_MS",
      "EDIT_SOURCE_POLL_LIMIT",
      "GALLERY_POLL_INTERVAL_MS",
      "GALLERY_POLL_LIMIT",
      "PREVIEW_MAX_SIDE",
      "PictureEditor",
      "PictureGallery",
      "UNDO_DEPTH",
      "defaultGalleryMessages",
      "defaultPictureMessages",
      "editDraftReducer",
      "fromMedia",
      "galleryReducer",
      "isDirty",
      "moveId",
      "previewEdit",
      "renderEdit",
      "toPatch",
      "useEditSource",
      "usePendingRefresh",
      "usePicturekitStyles",
    ]);
  });

  it("takes the host's media shapes without casts", () => {
    expectTypeOf<HostMediaObject>().toExtend<PictureRecord>();
    expectTypeOf<HostMediaLink>().toExtend<PictureLink>();
    expectTypeOf<HostMediaKind>().toExtend<PictureKind>();
    expectTypeOf<HostApi>().toExtend<PictureSourceApi>();
    expectTypeOf<PictureSettingsPatch>().toExtend<HostUpdateRequest>();
  });
});

describe("README", () => {
  it.each([...HOST_VARIABLES, ...Object.keys(kit).sort(), MODE_STORAGE_KEY, "data-picturekit-styles"])("names %s", (name) => {
    expect(README).toContain("`" + name + "`");
  });
});
