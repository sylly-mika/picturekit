package picturekit

import (
	"bytes"
	"errors"
	"fmt"
	"image"
	"image/color"
	"io"
	"math"

	"github.com/gen2brain/webp"
	"golang.org/x/image/draw"
	xwebp "golang.org/x/image/webp"
)

// EncodeWebP writes img to w as a lossy WebP at WebPQuality that keeps its alpha and carries no metadata.
func EncodeWebP(w io.Writer, img image.Image) error {
	return EncodeWebPAt(w, img, WebPQuality)
}

// EncodeWebPAt writes img to w as a lossy WebP at the given quality that keeps its alpha and carries no metadata.
func EncodeWebPAt(w io.Writer, img image.Image, quality int) error {
	b := img.Bounds()
	dx, dy := b.Dx(), b.Dy()
	if dx <= 0 || dy <= 0 {
		return errors.New("imaging: encode webp: empty image")
	}
	src, ok := img.(*image.NRGBA)
	if !ok || b.Min != (image.Point{}) || src.Stride != 4*dx {
		// WHY: the WASM encoder reads Pix as straight RGBA rows of 4*width bytes; a premultiplied *image.RGBA or an offset sub-image would come out wrong.
		dst := image.NewNRGBA(image.Rect(0, 0, dx, dy))
		draw.Draw(dst, dst.Bounds(), img, b.Min, draw.Src)
		src = dst
	}
	// WHY: buffered, so a failed encode writes nothing and a failed write keeps its own cause.
	var buf bytes.Buffer
	if err := webp.Encode(&buf, src, webp.Options{Quality: quality, Method: 4, Lossless: false, Exact: false}); err != nil {
		return fmt.Errorf("imaging: encode webp: %w", err)
	}
	if _, err := w.Write(buf.Bytes()); err != nil {
		return fmt.Errorf("imaging: encode webp: %w", err)
	}
	return nil
}

// DecodeWebP decodes a WebP picture. x/image/webp reads the luma of a lossy picture in limited range (BT.601, 16 to 235) as full range, which lightens it; this converts it with limited range, so the pixels read back as libwebp and browsers show them.
func DecodeWebP(r io.Reader) (image.Image, error) {
	img, err := xwebp.Decode(r)
	if err != nil {
		return nil, err
	}
	switch m := img.(type) {
	case *image.YCbCr:
		return limitedRange(m, nil), nil
	case *image.NYCbCrA:
		return limitedRange(&m.YCbCr, m), nil
	}
	return img, nil
}

// limitedRange converts ycc to RGB with BT.601 limited-range luma; alpha, when set, supplies the alpha plane.
func limitedRange(ycc *image.YCbCr, alpha *image.NYCbCrA) *image.NRGBA {
	b := ycc.Bounds()
	dst := image.NewNRGBA(b)
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			luma := 1.164 * (float64(ycc.Y[ycc.YOffset(x, y)]) - 16)
			ci := ycc.COffset(x, y)
			cb := float64(ycc.Cb[ci]) - 128
			cr := float64(ycc.Cr[ci]) - 128
			a := uint8(255)
			if alpha != nil {
				a = alpha.A[alpha.AOffset(x, y)]
			}
			dst.SetNRGBA(x, y, color.NRGBA{clampByte(luma + 1.596*cr), clampByte(luma - 0.392*cb - 0.813*cr), clampByte(luma + 2.017*cb), a})
		}
	}
	return dst
}

func clampByte(v float64) uint8 {
	return uint8(math.Min(255, math.Max(0, math.Round(v))))
}
