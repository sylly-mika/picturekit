package picturekit

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"io"
	"slices"
)

// ErrNoEncoder is returned by MakeRenditions for a format that has no encoder: FormatAVIF, or a format the caller gave none for.
var ErrNoEncoder = errors.New("picturekit: no encoder for this rendition format")

// Rendition describes one stored picture: its size in pixels, its format, the byte length of what was stored and the lowercase hex SHA-256 of those bytes.
type Rendition struct {
	Width, Height int
	Format        RenditionFormat
	Size          int64
	SHA256        string
}

// RenditionStore is where MakeRenditions puts each encoded picture; the app keeps the bytes and the record, and may keep data.
type RenditionStore interface {
	PutRendition(ctx context.Context, r Rendition, data []byte) error
}

// RenditionOptions chooses the formats and the encoders of MakeRenditions; a nil Formats means webp then jpg, and a nil or missing Encode entry means EncodeWebP for FormatWebP or EncodeJPEG for FormatJPEG; any other format with no encoder returns ErrNoEncoder.
type RenditionOptions struct {
	Formats []RenditionFormat
	Encode  map[RenditionFormat]func(io.Writer, image.Image) error
}

// MakeRenditions renders the RenditionWidths of src, encodes each width in the formats of opts and hands each encoded picture and its Rendition record to store, widths ascending and the formats of a width in their order. The caller turns the picture with Upright first, because it reads no EXIF; and the caller checks a source with image.DecodeConfig against MaxPixels before decoding and refuses an oversized one. The JPEG format refuses a side of 65,536 pixels or more. ctx must not be nil. The first failure stops the run and returns the renditions stored so far with the error.
func MakeRenditions(ctx context.Context, src image.Image, opts RenditionOptions, store RenditionStore) ([]Rendition, error) {
	if src == nil || src.Bounds().Dx() < 1 || src.Bounds().Dy() < 1 {
		return nil, errors.New("picturekit: make renditions: the source picture is empty")
	}
	if store == nil {
		return nil, errors.New("picturekit: make renditions: no store")
	}
	formats := opts.Formats
	if formats == nil {
		formats = []RenditionFormat{FormatWebP, FormatJPEG}
	}
	if len(formats) == 0 {
		return nil, errors.New("picturekit: make renditions: no formats")
	}
	for i, f := range formats {
		if slices.Contains(formats[:i], f) {
			return nil, fmt.Errorf("picturekit: make renditions: format %q listed twice", string(f))
		}
	}
	encoders := make([]func(io.Writer, image.Image) error, len(formats))
	for i, f := range formats {
		enc, err := renditionEncoder(opts, f)
		if err != nil {
			return nil, err
		}
		encoders[i] = enc
	}
	widths := RenditionWidths(src.Bounds().Dx())
	if err := ctx.Err(); err != nil {
		return []Rendition{}, fmt.Errorf("picturekit: make renditions: %w", err)
	}
	pics := renditionPictures(src, widths)
	out := make([]Rendition, 0, len(widths)*len(formats))
	for k, width := range widths {
		if err := ctx.Err(); err != nil {
			return out, fmt.Errorf("picturekit: make renditions: %w", err)
		}
		pic := pics[k]
		pics[k] = nil
		for i, format := range formats {
			var buf bytes.Buffer
			if err := encoders[i](&buf, pic); err != nil {
				return out, fmt.Errorf("picturekit: encode the %s rendition at width %d: %w", format, width, err)
			}
			if buf.Len() == 0 {
				return out, fmt.Errorf("picturekit: encode the %s rendition at width %d: the encoder wrote no bytes", format, width)
			}
			data := buf.Bytes()
			sum := sha256.Sum256(data)
			r := Rendition{
				Width:  width,
				Height: pic.Bounds().Dy(),
				Format: format,
				Size:   int64(len(data)),
				SHA256: hex.EncodeToString(sum[:]),
			}
			if err := store.PutRendition(ctx, r, data); err != nil {
				return out, fmt.Errorf("picturekit: store the %s rendition at width %d: %w", format, width, err)
			}
			out = append(out, r)
		}
	}
	return out, nil
}

// WHY: each smaller width is scaled from the previous larger picture, so the full source is read once; the heights still come from the source.
func renditionPictures(src image.Image, widths []int) []*image.NRGBA {
	sw, sh := src.Bounds().Dx(), src.Bounds().Dy()
	pics := make([]*image.NRGBA, len(widths))
	var from image.Image = src
	for k := len(widths) - 1; k >= 0; k-- {
		width := min(widths[k], sw)
		pics[k] = resize(from, width, resizeHeight(sw, sh, width))
		from = pics[k]
	}
	return pics
}

func renditionEncoder(opts RenditionOptions, format RenditionFormat) (func(io.Writer, image.Image) error, error) {
	if enc := opts.Encode[format]; enc != nil {
		return enc, nil
	}
	switch format {
	case FormatWebP:
		return EncodeWebP, nil
	case FormatJPEG:
		return EncodeJPEG, nil
	}
	return nil, fmt.Errorf("%w: %q", ErrNoEncoder, string(format))
}
