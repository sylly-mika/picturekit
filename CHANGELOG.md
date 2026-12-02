# Changelog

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
