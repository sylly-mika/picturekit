# picturekit

picturekit is a picture editor for web apps. It has two halves, released
together under one version:

- **npm** `@sylly-mika/picturekit`: the React editor dialog and the picture
  gallery.
- **Go** `github.com/sylly-mika/picturekit`: the edit settings, their checks,
  the server-side rendering of an edited picture and the master of an upload.

The browser preview and the Go render agree: both run the shared cases in
`testdata/parity-v1.json`, and `testdata/golden-v1.json` holds the exact Go
render of every case, so a saved setting keeps rendering the same picture.

Status: pre-1.0. The API may change between minor versions.

## Install

Each app pins one exact version of both halves.

Go:

```sh
go get github.com/sylly-mika/picturekit@v0.3.0
```

`go.mod` then requires exactly that version:

```
require github.com/sylly-mika/picturekit v0.3.0
```

npm, from the tarball on the GitHub release (no registry, no token):

```sh
npm install --save-exact https://github.com/sylly-mika/picturekit/releases/download/v0.3.0/sylly-mika-picturekit-0.3.0.tgz
```

`package.json` then names that URL, and `package-lock.json` keeps it as the
entry's `resolved` URL with its `integrity`. React (`react` and `react-dom`
`^19.2.7`) is an optional peer, needed only for the editor and gallery
exports; the package installs nothing else.

## Upgrading

An upgrade is one pull request in each app:

1. Read `CHANGELOG.md` from your version up to the new one. Each entry has
   `npm:` lines for the package and `go:` lines for the module.
2. Go: `go get github.com/sylly-mika/picturekit@vX.Y.Z`, then `go mod tidy`.
   The pull request changes the `require` line and the module's two `go.sum`
   lines (`h1:` and `/go.mod`).
3. npm: run the `npm install --save-exact` line above with the new version in
   both places of the URL. The pull request changes the URL in `package.json`
   and the kit entry's `version`, `resolved` and `integrity` in
   `package-lock.json`.
4. Run the app's checks, then merge.

Versions are semver `vMAJOR.MINOR.PATCH`. The git tag is the Go version, and
`js/package.json` holds the same number without the `v`. Until 1.0 a minor
release may break the API. A change to the picture a saved setting renders is
breaking at any version.

## Working on the kit with an app

Link a local checkout of the kit while you work, and never commit the link.

- npm: in the kit, run `cd js && npm run build && npm link`; in the app, run
  `npm link @sylly-mika/picturekit`. Run `npm run build` in the kit after each
  change. Before you commit in the app, run `npm unlink @sylly-mika/picturekit`
  and `npm ci`, so the lock again resolves the release tarball.
- Go: in the app, run `go work init . <path to your kit checkout>`. Keep
  `go.work` and `go.work.sum` out of git (list them in `.git/info/exclude`),
  and build what you commit with `GOWORK=off`, so `go.mod` alone resolves the
  pinned version.

Never commit a `file:`, `link:` or path version in `package.json`, a lock entry
with `"link": true`, a `go.work`, a `go.work.sum` or a `replace` line in
`go.mod`.

## Using the editor

```tsx
import { PictureEditor } from "@sylly-mika/picturekit";

<PictureEditor
  picture={picture}
  api={api}
  kinds={kinds}
  places={places}
  canWrite={canWrite}
  renditions={renditions}
  save={(patch) => savePicture(picture.id, patch)}
  onKind={(kind) => changeKind(picture.id, kind)}
  onClose={close}
/>
```

`dist/index.js` starts with `"use client";`, so a server component file may
import the package too.

| prop | what it is |
|---|---|
| `picture` | the `PictureRecord`: the saved settings plus `id`, `revision`, `content_sha256`, `width`, `height`, `orientation`, `media_type`, `kind`, `edit_source_ready` and `renditions_state` |
| `api` | the `PictureSourceApi`: `get(id)` loads the record again, `download(id, width?, editSource?)` gives a `PictureLink` to the picture or its edit source |
| `kinds` | the `PictureKind` list: each kind's label, guidance, minimum size, aspect, background, media types and byte limit |
| `places` | the `PicturePlace` list: where the app shows the picture, each with its size and a `cover` or `contain` fit |
| `canWrite` | `false` opens the editor read-only |
| `renditions` | the app's renditions state after a save: `pending`, `ready`, `failed` or `null` |
| `save(patch)` | saves a `PictureSettingsPatch` that holds only the changed fields |
| `onKind(kind)` | changes the picture's kind |
| `onClose()` | closes the editor; with unsaved changes the editor asks first |
| `details` | optional content for the Details panel; inside it, the kit's classes `pk-field` (label), `pk-input` (text input) and `pk-button` (button) match the editor's controls |
| `messages` | optional text, see Text |
| `initialMode` | optional `simple` or `advanced`; wins over the remembered mode when the editor opens |
| `nonce` | optional CSP nonce for the editor's one `<style>` element |

Keys pressed in portalled host content do not reach the editor.

`save` and `onKind` resolve to a `PictureSaveResult`: `{ ok: true, picture }`
with the saved record, or `{ ok: false, status, message }` where `status` is
`0` (no answer), `400`, `401`, `403`, `404` or `422` and `message` is the
sentence for the user.

## Modes

The header toggle switches between Simple and Advanced. Simple shows one
panel with the everyday controls. Advanced adds the tool strip (Crop, Adjust,
Background), the zoom buttons, the focus section, the kind select, the flip
control and the exact controls. Switching keeps the draft, the undo history,
the zoom, the pan and the open tool, and a control the mode hides never
changes a value.

The choice is remembered per browser in `localStorage` under `picturekit.mode`
(`simple` or `advanced`; `simple` when the value is absent or unreadable).
`initialMode` wins over it when the editor opens.

## Checks

Checks are the editor's checks of the draft before saving; the server checks
the picture again when it saves.

## Background

A whitened picture is flattened onto white, and its feather is measured from
the detected background colour. The tolerance is a whole number from 4 to 64:
a percent maps to the nearest whole value, so a typed 1% may show back as 2%.

## Styles

The editor and the gallery call `usePicturekitStyles(nonce)` themselves. The
hook puts one `<style>` element, marked `data-picturekit-styles`, at the
start of `document.head`, once per page, with the `nonce` when given. The
rules sit in the CSS layer `picturekit` and use zero-specificity `:where()`
selectors on `pk-` class names, so any app rule wins. The package ships no
`.css` file.

The editor reads these app CSS variables, each with a built-in fallback, and
defines none of them:

- `--button-md-height`
- `--color-accent`
- `--color-border`
- `--color-card`
- `--color-card-foreground`
- `--color-destructive`
- `--color-destructive-foreground`: the text on a destructive fill, such as the failed badge.
- `--color-foreground`
- `--color-muted-foreground`
- `--color-primary`
- `--color-primary-foreground`
- `--color-ring`
- `--color-success`
- `--font-sans`
- `--font-sm`
- `--hit-target-min`
- `--radius-md`
- `--radius-sm`

Each fallback is set where the component that reads the variable is styled,
and the fallbacks that depend on the scheme use `light-dark()`. The editor is portalled to `document.body`, so a dark theme's
`color-scheme: dark` goes on `html` or `body`.

The picture stage's surround, the checkerboard and the crop colours are the
kit's own and do not follow the app's theme; the always-dark stage toolbar sets its own.

## Using the gallery

```tsx
import { PictureGallery, usePendingRefresh } from "@sylly-mika/picturekit";

usePendingRefresh(items, (id) => fetchPicture(id), (item) => replaceItem(item));

<PictureGallery
  items={items}
  canWrite={canWrite}
  renderThumbnail={(item) => <img src={thumbnailUrl(item.id)} alt="" />}
  onReorder={(ids) => saveOrder(ids)}
  onRemove={(id) => removePicture(id)}
  onUpload={(file) => uploadPicture(file)}
  onEdit={(id) => openEditor(id)}
/>
```

`PictureGallery` is a picture grid the app controls. The app owns `items`,
a list of `GalleryItem` in order, and changes it when a callback succeeds;
the first item is the main picture. `onReorder` and `onRemove` each return a
`Promise` of a `GalleryResult`, `{ ok: true }` or `{ ok: false, message }`;
`onUpload` returns a `Promise` of a `GalleryUploadResult`, `{ ok: true, id }`
or `{ ok: false, message }`; `onPickFromLibrary` and `onEdit` return nothing.
The gallery shows the message of a refusal.

| prop | what it does |
|---|---|
| `onReorder(ids)` | saves the whole new order, once per drop; Make main is a reorder with that id first |
| `onRemove(id)` | removes one picture |
| `onUpload(file)` | uploads one file and answers a `GalleryUploadResult` with the new id; without it there is no add button, no file drop and no paste |
| `onPickFromLibrary()` | opens the app's own picker; without it there is no library button |
| `onEdit(id)` | opens the app's editor; without it there is no Edit button, and a GIF tile shows it disabled |
| `addBlocked` | a text that refuses add, drop and paste and says why; it also disables the library button |
| `accept`, `maxBytes`, `maxItems` | the file types offered, the largest file and the most pictures |
| `canWrite` | false shows the pictures with no control that changes them |

Every tile has the same controls in the same places, except that the first
tile shows the main mark instead of a Make main button. A control that cannot
act is disabled, not hidden. A tile's grip reorders with a pointer or
the keyboard: Space or Enter picks the picture up, the arrow keys move it,
Home and End move it to either end, Space or Enter drops it and Escape puts
it back. A live region says each step. Files dropped on the gallery or
pasted into it are uploaded one at a time, with progress and a retry for a
file the app refused or failed, not for one over `maxBytes`.

The gallery never writes: it calls the app's callbacks, and the app owns every
write. A pointer drag starts after the pointer has moved 4 px. Each tile
carries `data-pk-tile` with its id, the grip carries `data-pk-grip`, and the
tile being dragged carries `data-pk-dragging`; an app may style them.

An item's `renditions_state` is a `GalleryState`: a `pending` item shows a
Processing badge and a `failed` one shows Copies not made.
`usePendingRefresh(items, refresh, onItem)` calls `refresh(id)` for each
`pending` item `GALLERY_POLL_INTERVAL_MS` (3000 ms) after it starts and again
3000 ms after each answer, at most `GALLERY_POLL_LIMIT` (40) times, and hands
each answer to `onItem`.

## Text

The editor's English text is `defaultPictureMessages`, a flat object of keys.
Pass `messages`, a `Partial<PictureMessages>`, to replace any key; keys you
leave out keep the English. Keep a key's `{name}` placeholders, such as
`{width}` and `{height}`, in your text: the editor fills them in.

The gallery's English text is `defaultGalleryMessages`, a flat object of keys.
Pass `messages`, a `Partial<GalleryMessages>`, to replace any key; keys you
leave out keep the English. Keep a key's `{name}` placeholders in your text:
the gallery fills them in.

## Pictures at several widths

An app that stores a picture at several widths picks one, and builds a
`srcset`, with `@sylly-mika/picturekit/images`. The subpath has no
`"use client"` line and imports no React, so a server component may use it.

```ts
import { pickRendition, renditionSrcSet } from "@sylly-mika/picturekit/images";

const widths = picture.renditions.map((rendition) => rendition.width);
const src = urlFor(pickRendition(widths, 960));
const srcSet = renditionSrcSet(widths, urlFor);
```

`pickRendition(widths, want)` answers the smallest stored width at least
`want`, else the widest, and `0` when no width is stored. A `want` under 1
counts as 1, and an entry that is not a whole number of at least 1 is ignored.
`renditionSrcSet(widths, href)` answers `<url> <width>w` for each stored width,
smallest first, joined by a comma and a space, and an empty string when no
width is stored; `href` takes a width and must give a URL with no whitespace.
The Go `PickRendition` follows the same rule: an entry that is not whole or is
below 1 is ignored. Both run the cases in `testdata/picker-v1.json`.

## Masters

An app stores an upload as its master. `MakeMaster(data, MasterPolicy{})`
caps a JPEG or PNG at 1920 px on its long edge (`DefaultMasterLongEdge`):
it turns the picture upright, scales it and encodes it again with no
metadata, a JPEG at quality 90 (`MasterJPEGQuality`) on white and a PNG
lossless. A GIF, a picture at or under the cap, and one whose short side
would fall under 16 px (`MinMasterSide`) are kept as received, metadata
included, and the `Master` has `Made` false. Set `LongEdge` for another cap,
or `KeepOriginal` to keep every upload as received. `ErrMasterFormat` means
the bytes are not a JPEG, PNG or GIF; `ErrMasterTooLarge` means a picture to
scale has more pixels than `MaxPixels`, and the app decides what to store.
The policy runs only at upload: a picture stored before it keeps its bytes.

## Memory

Measured with `-tags nodynamic` (the WASM WebP encoder) on 6 CPUs, a
4000x3000 landscape JPEG photo takes about 3 s from decode through `Upright`
and `MakeRenditions` to its eight renditions in WebP and JPEG, and a photo with
EXIF orientation 6 takes about 4 s. Its peak resident
memory is about 260 MiB as stored, and about 600 MiB when EXIF orientation 6
turns it. With a soft memory limit of 350 MiB (`GOMEMLIMIT=350MiB`) the turned
photo peaks at about 440 MiB. The numbers leave out the write to the store.

A process that makes renditions should:

- set that soft limit, with `GOMEMLIMIT=350MiB` or
  `debug.SetMemoryLimit(350 << 20)`;
- make one picture's renditions at a time;
- check a source's size with `image.DecodeConfig` before it decodes it.

`IMAGING_MEMORY_TEST=1 CGO_ENABLED=0 go test -tags nodynamic -count=1 -run TestMakeRenditionsMemoryAndTimeAt12MP .`
repeats the measurement under that limit and fails over 512 MiB or 4 minutes.

## API

npm, `@sylly-mika/picturekit`:

- Editor: `PictureEditor`, `usePicturekitStyles`, `defaultPictureMessages`.
- Gallery: `PictureGallery`, a picture grid the app controls: main mark,
  reorder by pointer, keyboard and buttons, add, edit, remove and a
  processing badge; `usePendingRefresh`, `GALLERY_POLL_INTERVAL_MS` and
  `GALLERY_POLL_LIMIT` poll the pictures still being processed.
- Core, for apps that render or poll on their own: `DEFAULT_EDIT`,
  `UNDO_DEPTH`, `editDraftReducer`, `fromMedia`, `isDirty`, `toPatch`,
  `renderEdit`, `previewEdit`, `PREVIEW_MAX_SIDE`, `useEditSource`,
  `EDIT_SOURCE_POLL_INTERVAL_MS`, `EDIT_SOURCE_POLL_LIMIT`.
- `defaultGalleryMessages`: the gallery's English texts, as a starting point for overrides.
- `galleryReducer`: the headless gallery state (grab, reorder, drop and cancel).
- `moveId`: returns a copy of an id list with one id moved to a new index.
- Images, from the subpath `@sylly-mika/picturekit/images` (no `"use client"`,
  no React): `pickRendition`, `renditionSrcSet`.
- Types: `PictureEditorProps`, `PictureRecord`, `PictureSettings`,
  `PictureSettingsPatch`, `PictureCrop`, `PictureRotation`, `PictureKind`,
  `PictureKindName`, `PictureLink`, `PictureSourceApi`, `PicturePlace`,
  `PictureSaveResult`, `PictureMessages`, `EditorMode`, `PictureGalleryProps`,
  `GalleryItem`, `GalleryState`, `GalleryResult`, `GalleryUploadResult`, `GalleryMessages`.

Go, `github.com/sylly-mika/picturekit`, package `picturekit`:

- Rendering: `Edit`, `Render`, `Upright`, `ReadJPEGOrientation`, `Rotate`,
  `Flip`, `Crop`, `Straighten`, `StraightenFrame`, `Tone`, `ToneLUT`, `Whiten`,
  `IsPlainBackground`, `HasAlpha`.
- Renditions: `RenditionWidths`, `PickRendition`, `RenditionSteps`,
  `MaxRenditionWidth`, `Resize`, `EncodeWebP`, `EncodeWebPAt`, `WebPQuality`,
  `DecodeWebP`, `EncodeJPEG`, `JPEGQuality`, `RenditionFormat`, `FormatWebP`,
  `FormatJPEG`, `FormatAVIF`.
  `EncodeWebP` uses the system libwebp when it is there and the built-in WASM
  encoder otherwise; build with `-tags nodynamic` to always use the WASM
  encoder, which gives the same bytes on every machine. `EncodeJPEG` is pure Go
  and writes a JPEG at `JPEGQuality` with no metadata; it flattens transparency
  on white, because JPEG has no alpha. `RenditionFormat` names the formats an
  app stores: `webp` for `FormatWebP`, `jpg` for `FormatJPEG`. `FormatAVIF`
  (`avif`) only reserves a name: this release has no AVIF encoder.
  The picker takes the widths an app has stored and the width it wants, and
  answers the smallest stored width at least that wide, else the widest.
- Making renditions: `MakeRenditions` renders the `RenditionWidths` of a
  picture, encodes each width in the formats of `RenditionOptions` and hands
  every encoded picture and its `Rendition` record to a `RenditionStore`. A
  format with no encoder returns `ErrNoEncoder`. It reads no EXIF: turn the
  picture with `Upright` first.
- Masters: `MakeMaster` turns an uploaded JPEG or PNG whose long edge is over
  the cap of a `MasterPolicy` into a `Master`: turned upright, scaled so its
  long edge is never above the cap and re-encoded in its own format with no metadata, a
  JPEG at `MasterJPEGQuality` and a PNG lossless. A GIF, a picture at or under
  the cap, and one whose short side would fall under `MinMasterSide` are kept
  as received. The cap is `DefaultMasterLongEdge` unless the policy sets one.
  Bytes that are not a JPEG, PNG or GIF return `ErrMasterFormat`; a picture to
  scale with more pixels than `MaxPixels` returns `ErrMasterTooLarge`.
- Checks on saved values: `ValidRotation`, `ValidStraighten`, `ValidFocal`,
  `ValidBrightness`, `ValidContrast`, `ValidWhitenTolerance`, `ValidCropSize`,
  `CropFits`, `CropBox`, `FrameOf`, `MaxPixels`, `MinCropSide`. Each check
  answers true or false; the app keeps its own refusal text.
- Saved settings: `Settings` holds the editor's saved settings in the JSON
  names the editor sends, with the crop as a `SettingsCrop`. `Settings.Edit`
  turns them into an `Edit` for a picture's EXIF orientation. `Settings.Check`
  answers the first field that fails and its code, `invalid_format` or
  `too_short`, or two empty strings.

## Releasing

1. In `js/`, run `npm version X.Y.Z --no-git-tag-version --ignore-scripts`. It
   sets `version` in `js/package.json` and `js/package-lock.json`;
   `TestPackageLockNamesTheJsVersion` fails when the two differ.
2. Add `## vX.Y.Z` at the top of `CHANGELOG.md`, with `npm:` and `go:` lines.
3. Change the version in this README's install lines.
4. Run the checks: `go vet ./...`, `go test -race -count=1 ./...`,
   `go test -tags nodynamic -count=1 ./...`, the memory test
   `IMAGING_MEMORY_TEST=1 CGO_ENABLED=0 go test -tags nodynamic -run TestMakeRenditionsMemoryAndTimeAt12MP -count=1 .`
   (without `IMAGING_MEMORY_TEST=1` the memory tests skip; with it, `-run Memory`
   runs all of them) and, in `js/`, `npm run lint`,
   `npm run typecheck`, `npm test`, `npm run build` and `npm run check:pack`.
   `go test ./...` also checks that the three files agree.
5. Merge to `main`, then push the tag `vX.Y.Z`. The release workflow refuses a
   tag that differs from the package version, checks and packs the package,
   and attaches `sylly-mika-picturekit-X.Y.Z.tgz` to the GitHub release.

## License

MIT, see `LICENSE`.
