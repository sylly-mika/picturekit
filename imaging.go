package picturekit

import (
	"image"
	"image/color"

	"golang.org/x/image/draw"
)

// MaxRenditionWidth is the widest rendition made; wider sources are not upscaled or kept at full size.
const MaxRenditionWidth = 1920

// RenditionSteps are the fixed widths every rendition set starts from.
var RenditionSteps = []int{160, 480, 960, 1920}

// WebPQuality is the lossy quality every rendition is encoded at.
const WebPQuality = 80

// RenditionFormat names a stored rendition format; its value is the file extension and the name an app keeps for it.
type RenditionFormat string

const (
	// FormatWebP is lossy WebP, made by EncodeWebP.
	FormatWebP RenditionFormat = "webp"
	// FormatJPEG is JPEG, made by EncodeJPEG.
	FormatJPEG RenditionFormat = "jpg"
	// FormatAVIF names AVIF; this release has no AVIF encoder.
	FormatAVIF RenditionFormat = "avif"
)

// RenditionWidths returns the widths to make for a source of the given width, ascending and never above it.
func RenditionWidths(width int) []int {
	if width < 1 {
		return nil
	}
	var out []int
	for _, s := range RenditionSteps {
		if s <= width {
			out = append(out, s)
		}
	}
	if width < MaxRenditionWidth && (len(out) == 0 || out[len(out)-1] != width) {
		out = append(out, width)
	}
	return out
}

// Resize returns src scaled to the given width, keeping its aspect ratio; a width above the source's width returns a copy at the source size.
func Resize(src image.Image, width int) *image.NRGBA {
	sw, sh := src.Bounds().Dx(), src.Bounds().Dy()
	if sw < 1 || sh < 1 {
		panic("imaging: resize source must be at least 1x1")
	}
	if width < 1 {
		panic("imaging: resize width must be at least 1")
	}
	if width > sw {
		width = sw
	}
	return resize(src, width, resizeHeight(sw, sh, width))
}

func resizeHeight(sw, sh, width int) int {
	h := (sh*width + sw/2) / sw
	if h < 1 {
		h = 1
	}
	return h
}

func resize(src image.Image, width, h int) *image.NRGBA {
	var halved image.Image = src
	for halved.Bounds().Dx() >= 2*width {
		halved = halve(halved)
	}
	dst := image.NewNRGBA(image.Rect(0, 0, width, h))
	draw.CatmullRom.Scale(dst, dst.Bounds(), halved, halved.Bounds(), draw.Src, nil)
	return dst
}

func halve(src image.Image) *image.NRGBA {
	b := src.Bounds()
	w, h := (b.Dx()+1)/2, (b.Dy()+1)/2
	dst := image.NewNRGBA(image.Rect(0, 0, w, h))
	at := pixelReader(src)
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			var r, g, bl, a uint64
			for sy := 2 * y; sy < min(2*y+2, b.Dy()); sy++ {
				for sx := 2 * x; sx < min(2*x+2, b.Dx()); sx++ {
					cr, cg, cb, ca := at(b.Min.X+sx, b.Min.Y+sy)
					r += uint64(cr)
					g += uint64(cg)
					bl += uint64(cb)
					a += uint64(ca)
				}
			}
			if a == 0 {
				continue
			}
			n := uint64(min(2*y+2, b.Dy())-2*y) * uint64(min(2*x+2, b.Dx())-2*x)
			o := dst.PixOffset(x, y)
			dst.Pix[o+0] = uint8((r * 0xffff / a) >> 8)
			dst.Pix[o+1] = uint8((g * 0xffff / a) >> 8)
			dst.Pix[o+2] = uint8((bl * 0xffff / a) >> 8)
			dst.Pix[o+3] = uint8((a / n) >> 8)
		}
	}
	return dst
}

// WHY: At boxes every pixel into a color.Color, which allocates; reading the decoders' pixel slices into the same concrete colour gives the same values without it.
func pixelReader(src image.Image) func(x, y int) (r, g, b, a uint32) {
	switch s := src.(type) {
	case *image.YCbCr:
		return func(x, y int) (r, g, b, a uint32) {
			ci := s.COffset(x, y)
			return color.YCbCr{Y: s.Y[s.YOffset(x, y)], Cb: s.Cb[ci], Cr: s.Cr[ci]}.RGBA()
		}
	case *image.RGBA:
		return func(x, y int) (r, g, b, a uint32) {
			p := s.Pix[s.PixOffset(x, y):]
			return color.RGBA{R: p[0], G: p[1], B: p[2], A: p[3]}.RGBA()
		}
	case *image.NRGBA:
		return func(x, y int) (r, g, b, a uint32) {
			p := s.Pix[s.PixOffset(x, y):]
			return color.NRGBA{R: p[0], G: p[1], B: p[2], A: p[3]}.RGBA()
		}
	case *image.Gray:
		return func(x, y int) (r, g, b, a uint32) {
			return color.Gray{Y: s.Pix[s.PixOffset(x, y)]}.RGBA()
		}
	}
	return func(x, y int) (r, g, b, a uint32) {
		return src.At(x, y).RGBA()
	}
}
