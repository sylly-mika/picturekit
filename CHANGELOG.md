# Changelog

## v0.2.0

Renditions: an app can store a picture at several widths in WebP and JPEG and pick the width it needs. A saved setting renders the same picture as in v0.1.0: `testdata/golden-v1.json` and `testdata/parity-v1.json` are unchanged.

- go: `MakeRenditions` renders the `RenditionWidths` of a picture, encodes each width in the formats of `RenditionOptions` (WebP and JPEG when none are named) and hands each encoded picture with its `Rendition` record (width, height, format, size and SHA-256) to the app's `RenditionStore`. A format with no encoder returns `ErrNoEncoder`. It reads no EXIF: turn the picture with `Upright` first.
- go: `EncodeJPEG` writes a JPEG at `JPEGQuality` (80) with no metadata and flattens transparency on white.
- go: `RenditionFormat` names the stored formats: `FormatWebP` (`webp`), `FormatJPEG` (`jpg`) and `FormatAVIF` (`avif`). `FormatAVIF` only reserves the name: this release has no AVIF encoder.
- go: `PickRendition` answers the smallest stored width at least the wanted one, else the widest, and 0 when no width is stored.
- go: the `MaxPixels` doc now says it limits a crop that reaches past its frame; a caller checks a source with `image.DecodeConfig` before decoding it.
- go: `testdata/golden-renditions-v1.json` holds the exact renditions of the named cases, and `testdata/picker-v1.json` holds the picker cases the Go and npm tests both run.
- npm: the subpath `@sylly-mika/picturekit/images` with `pickRendition` and `renditionSrcSet`. It has no `"use client"` line and imports no React, so a server component may use it. The root entry is unchanged.

## v0.1.0

The first release.

- npm: `PictureEditor`, the picture editor dialog: crop with shape and framing (automatic, custom crop or fit whole picture), orientation and flip, straighten, focus point, brightness and contrast, background whitening, Compare, Details and Checks, with undo, redo, reset, a close guard and a phone layout.
- npm: Simple and Advanced modes, switched in the header and remembered per browser.
- npm: `usePicturekitStyles`: one `<style>` element in the CSS layer `picturekit` that reads the app's CSS variables, each with a fallback.
- npm: `defaultPictureMessages` (English) and the `messages` prop for the app's own text.
- npm: the core the editor runs on: `editDraftReducer`, `renderEdit`, `previewEdit`, `useEditSource`, their constants and the picture types.
- go: the module `github.com/sylly-mika/picturekit`, package `picturekit`: `Render` and its steps, the rendition widths, resizing and WebP encoding.
- go: the checks on saved settings: `ValidRotation`, `ValidStraighten`, `ValidFocal`, `ValidBrightness`, `ValidContrast`, `ValidWhitenTolerance`, `ValidCropSize`, `CropFits`, `FrameOf`, `MaxPixels`, `MinCropSide`.
- go: `testdata/golden-v1.json` and `testdata/parity-v1.json`: the exact render of every case, shared by the Go and browser tests.
