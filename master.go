package picturekit

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	_ "image/gif"
	"image/png"
)

// DefaultMasterLongEdge is the long edge, in pixels, MakeMaster scales a picture to when its policy sets none: Full HD.
const DefaultMasterLongEdge = 1920

// MasterJPEGQuality is the quality a JPEG master is encoded at, one step above JPEGQuality, so a rendition made from the master loses little more.
const MasterJPEGQuality = 90

// MinMasterSide is the shortest side, in pixels, MakeMaster scales a picture to; a picture whose short side would fall under it is kept as received.
const MinMasterSide = 16

// MasterPolicy says how MakeMaster treats an upload: LongEdge caps its long edge in pixels (DefaultMasterLongEdge when 0 or less), and KeepOriginal keeps every upload as received.
type MasterPolicy struct {
	LongEdge     int
	KeepOriginal bool
}

// Master is the picture an app stores for an upload: its bytes, media type and sides, and Made, true when MakeMaster scaled and re-encoded it and false when Data is the upload as received.
type Master struct {
	Data          []byte
	MediaType     string
	Width, Height int
	Made          bool
}

// ErrMasterFormat is returned for bytes that are not a JPEG, PNG or GIF.
var ErrMasterFormat = errors.New("picturekit: master: not a jpeg, png or gif")

// ErrMasterTooLarge is returned, before any decode, for a picture MakeMaster would scale that has more pixels than MaxPixels.
var ErrMasterTooLarge = errors.New("picturekit: master: more pixels than MaxPixels")

// MakeMaster returns the master of an uploaded picture. A JPEG or PNG whose long edge is over the policy's cap is turned upright by its EXIF orientation, scaled so its long edge is never above the cap and re-encoded in its own format with no metadata: a JPEG at MasterJPEGQuality, flattened on white, or a lossless PNG that keeps its alpha. A GIF, a picture at or under the cap, one whose short side would fall under MinMasterSide, and every picture when KeepOriginal is set are returned as received, with their stored sides. The same bytes and policy always give the same master.
func MakeMaster(data []byte, p MasterPolicy) (Master, error) {
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return Master{}, ErrMasterFormat
	}
	var mediaType string
	switch format {
	case "jpeg":
		mediaType = "image/jpeg"
	case "png":
		mediaType = "image/png"
	case "gif":
		mediaType = "image/gif"
	default:
		// WHY: webp.go imports golang.org/x/image/webp, which registers the webp format, so DecodeConfig reads a WebP; it is refused here.
		return Master{}, ErrMasterFormat
	}
	if cfg.Width < 1 || cfg.Height < 1 {
		return Master{}, ErrMasterFormat
	}

	limit := p.LongEdge
	if limit <= 0 {
		limit = DefaultMasterLongEdge
	}

	o := 1
	if format == "jpeg" {
		o = ReadJPEGOrientation(bytes.NewReader(data))
	}
	uw, uh := cfg.Width, cfg.Height
	if o >= 5 && o <= 8 {
		uw, uh = uh, uw
	}
	long := uw
	if uh > long {
		long = uh
	}
	sw, sh := masterSides(uw, uh, limit)
	short := sw
	if sh < short {
		short = sh
	}

	if p.KeepOriginal || format == "gif" || long <= limit || short < MinMasterSide {
		return Master{Data: data, MediaType: mediaType, Width: cfg.Width, Height: cfg.Height, Made: false}, nil
	}
	if int64(cfg.Width)*int64(cfg.Height) > MaxPixels {
		return Master{}, ErrMasterTooLarge
	}

	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return Master{}, fmt.Errorf("picturekit: master: decode: %w", err)
	}
	src := Upright(img, o)
	w, _ := masterSides(uw, uh, limit)
	out := Resize(src, w)

	var buf bytes.Buffer
	if format == "jpeg" {
		err = encodeJPEGAt(&buf, out, MasterJPEGQuality)
	} else {
		err = (&png.Encoder{CompressionLevel: png.DefaultCompression}).Encode(&buf, out)
	}
	if err != nil {
		return Master{}, fmt.Errorf("picturekit: master: encode: %w", err)
	}
	return Master{Data: buf.Bytes(), MediaType: mediaType, Width: out.Bounds().Dx(), Height: out.Bounds().Dy(), Made: true}, nil
}

func masterSides(w, h, limit int) (int, int) {
	if w >= h {
		return limit, resizeHeight(w, h, limit)
	}
	tw := w * limit / h
	return tw, resizeHeight(w, h, tw)
}
