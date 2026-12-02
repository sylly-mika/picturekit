import type { ReactNode } from "react";
import type { PictureMessages } from "./messages.js";

export type PictureRotation = 0 | 90 | 180 | 270;
export interface PictureCrop {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface PictureSettings {
  rotation: PictureRotation;
  flip: boolean;
  straighten: number;
  crop: PictureCrop | null;
  focal_x: number | null;
  focal_y: number | null;
  brightness: number;
  contrast: number;
  whiten_background: boolean;
  whiten_tolerance: number;
}
export type PictureSettingsPatch = Partial<PictureSettings>;
export type PictureKindName = "product_photo" | "category_image" | "banner" | "content_image" | "document";
export interface PictureKind {
  kind: PictureKindName;
  label: string;
  guidance: string;
  min_width: number;
  min_height: number;
  aspect: { width: number; height: number } | null;
  background: string;
  media_types: string[];
  max_bytes: number;
}
export interface PictureRecord extends Omit<PictureSettings, "rotation"> {
  id: string;
  revision: number;
  content_sha256: string;
  width: number | null;
  height: number | null;
  orientation: number;
  rotation: number;
  media_type: string;
  kind: PictureKindName;
  edit_source_ready: boolean;
  renditions_state: "pending" | "ready" | "failed" | "none";
}
export interface PictureLink {
  url: string;
  expires_at: string;
  edit_source: boolean;
}
export interface PictureSourceApi {
  get(id: string): Promise<PictureRecord>;
  download(id: string, width?: number, editSource?: boolean): Promise<PictureLink>;
}
export interface PicturePlace {
  place: string;
  labelKey: string;
  width: number;
  height: number;
  fit: "cover" | "contain";
}
export type PictureSaveResult =
  | { ok: true; picture: PictureRecord }
  | { ok: false; status: 0 | 400 | 401 | 403 | 404 | 422; message: string };
export type EditorMode = "simple" | "advanced";
export type { PictureMessages };
export interface PictureEditorProps {
  picture: PictureRecord;
  api: PictureSourceApi;
  kinds: PictureKind[];
  places: PicturePlace[];
  canWrite: boolean;
  renditions: "pending" | "ready" | "failed" | null;
  save(patch: PictureSettingsPatch): Promise<PictureSaveResult>;
  onKind(kind: PictureKindName): Promise<PictureSaveResult>;
  onClose(): void;
  details?: ReactNode;
  messages?: Partial<PictureMessages>;
  initialMode?: EditorMode;
  nonce?: string;
}
