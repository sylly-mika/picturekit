package picturekit

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"io"

	"golang.org/x/image/draw"
)

// JPEGQuality is the quality every JPEG rendition is encoded at.
const JPEGQuality = 80

// EncodeJPEG writes img to w as a JPEG at JPEGQuality that carries no metadata; a translucent pixel is flattened on white and img is not changed.
// After an error, the bytes already written to w are undefined; pass a buffer.
func EncodeJPEG(w io.Writer, img image.Image) error {
	return encodeJPEGAt(w, img, JPEGQuality)
}

func encodeJPEGAt(w io.Writer, img image.Image, quality int) error {
	if img == nil {
		return errors.New("imaging: encode jpeg: nil image")
	}
	b := img.Bounds()
	dx, dy := b.Dx(), b.Dy()
	if dx <= 0 || dy <= 0 {
		return errors.New("imaging: encode jpeg: empty image")
	}
	// WHY: jpeg.Encode refuses a side of 65536 pixels or more, so the refusal comes before the canvas below is allocated.
	if dx >= 1<<16 || dy >= 1<<16 {
		return errors.New("imaging: encode jpeg: jpeg: image is too large to encode")
	}
	// WHY: a fresh opaque white canvas, so draw.Over blends a translucent pixel with white and the caller's picture is never written to.
	flat := image.NewRGBA(image.Rect(0, 0, dx, dy))
	for i := range flat.Pix {
		flat.Pix[i] = 0xff
	}
	draw.Draw(flat, flat.Bounds(), img, b.Min, draw.Over)
	// WHY: buffered, so a failed encode writes nothing and a failed write keeps its own cause.
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, flat, &jpeg.Options{Quality: quality}); err != nil {
		return fmt.Errorf("imaging: encode jpeg: %w", err)
	}
	if _, err := w.Write(buf.Bytes()); err != nil {
		return fmt.Errorf("imaging: encode jpeg: %w", err)
	}
	return nil
}
