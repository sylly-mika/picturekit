package picturekit

import (
	"image"
	"math"
)

// StraightenFrame returns the size of the largest rectangle of a w × h picture's aspect that fits inside it when turned by degrees, centred.
func StraightenFrame(w, h int, degrees float64) (int, int) {
	if degrees == 0 {
		return w, h
	}
	rad := degrees * math.Pi / 180
	c := math.Abs(math.Cos(rad))
	s := math.Abs(math.Sin(rad))
	k := math.Min(float64(w)/(float64(w)*c+float64(h)*s), float64(h)/(float64(w)*s+float64(h)*c))
	return int(math.Floor(float64(w)*k + 1e-6)), int(math.Floor(float64(h)*k + 1e-6))
}

// Straighten returns img turned clockwise by degrees about its centre and cut to StraightenFrame, sampled bilinearly.
func Straighten(img image.Image, degrees float64) *image.NRGBA {
	n := nrgbaRegion(img, img.Bounds())
	if degrees == 0 {
		return n
	}
	fw, fh := StraightenFrame(n.Bounds().Dx(), n.Bounds().Dy(), degrees)
	return straightenRect(n, degrees, fw, fh, image.Rect(0, 0, fw, fh))
}

// Flip returns img mirrored left to right.
func Flip(img image.Image) *image.NRGBA {
	return orientPixels(nrgbaRegion(img, img.Bounds()), 2)
}

// straightenRect samples the fw × fh frame centred on src, turned clockwise by degrees, over the rectangle r of the frame.
func straightenRect(src *image.NRGBA, degrees float64, fw, fh int, r image.Rectangle) *image.NRGBA {
	rad := degrees * math.Pi / 180
	sin, cos := math.Sin(rad), math.Cos(rad)
	b := src.Bounds()
	rw, rh := b.Dx(), b.Dy()
	off := func(x, y int) int { return src.PixOffset(b.Min.X+x, b.Min.Y+y) }
	dst := image.NewNRGBA(image.Rect(0, 0, r.Dx(), r.Dy()))
	for y := 0; y < r.Dy(); y++ {
		for x := 0; x < r.Dx(); x++ {
			px := float64(r.Min.X+x) + 0.5 - float64(fw)/2
			py := float64(r.Min.Y+y) + 0.5 - float64(fh)/2
			sx := px*cos + py*sin + float64(rw)/2
			sy := -px*sin + py*cos + float64(rh)/2
			fx, fy := sx-0.5, sy-0.5
			x0, y0 := int(math.Floor(fx)), int(math.Floor(fy))
			ax, ay := fx-float64(x0), fy-float64(y0)
			x1, y1 := clampIndex(x0+1, rw), clampIndex(y0+1, rh)
			x0, y0 = clampIndex(x0, rw), clampIndex(y0, rh)
			o00, o10 := off(x0, y0), off(x1, y0)
			o01, o11 := off(x0, y1), off(x1, y1)
			d := dst.PixOffset(x, y)
			for c := 0; c < 4; c++ {
				v := (float64(src.Pix[o00+c])*(1-ax)+float64(src.Pix[o10+c])*ax)*(1-ay) +
					(float64(src.Pix[o01+c])*(1-ax)+float64(src.Pix[o11+c])*ax)*ay
				dst.Pix[d+c] = uint8(math.Min(255, math.Max(0, math.Floor(v+0.5))))
			}
		}
	}
	return dst
}

func clampIndex(i, n int) int {
	if i < 0 {
		return 0
	}
	if i > n-1 {
		return n - 1
	}
	return i
}
