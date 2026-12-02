package picturekit

import (
	"image"
	"image/color"
	"image/draw"
)

// Edit is a stored image edit: an EXIF orientation, a left-right flip, a clockwise rotation in degrees, a clockwise straighten in degrees, an optional crop, a brightness and contrast, and whitening of a plain background with its tolerance.
type Edit struct {
	Orientation, Rotation int
	Crop                  *image.Rectangle
	Flip                  bool
	Straighten            float64
	Brightness, Contrast  int
	Whiten                bool
	WhitenTolerance       int
}

// Upright returns img turned by its EXIF orientation so the pixels read the right way up.
func Upright(img image.Image, orientation int) image.Image {
	if orientation < 2 || orientation > 8 {
		return img
	}
	return orientPixels(nrgbaRegion(img, img.Bounds()), orientation)
}

// Rotate returns img turned clockwise by degrees, which must be 0, 90, 180 or 270.
func Rotate(img image.Image, degrees int) image.Image {
	return Upright(img, rotationOrientation(degrees))
}

// Crop returns the part of img inside r, with r counted from the top-left of img's frame.
func Crop(img image.Image, r image.Rectangle) image.Image {
	abs := r.Add(img.Bounds().Min).Intersect(img.Bounds())
	if abs.Empty() {
		return img
	}
	return nrgbaRegion(img, abs)
}

// HasAlpha reports whether any pixel of img is translucent.
func HasAlpha(img image.Image) bool {
	b := img.Bounds()
	switch im := img.(type) {
	case *image.YCbCr, *image.Gray, *image.CMYK:
		return false
	case *image.NRGBA:
		for y := b.Min.Y; y < b.Max.Y; y++ {
			for x := b.Min.X; x < b.Max.X; x++ {
				if im.Pix[im.PixOffset(x, y)+3] < 0xff {
					return true
				}
			}
		}
		return false
	case *image.RGBA:
		for y := b.Min.Y; y < b.Max.Y; y++ {
			for x := b.Min.X; x < b.Max.X; x++ {
				if im.Pix[im.PixOffset(x, y)+3] < 0xff {
					return true
				}
			}
		}
		return false
	}
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			if _, _, _, a := img.At(x, y).RGBA(); a < 0xffff {
				return true
			}
		}
	}
	return false
}

// Render returns src with the orientation, flip, rotation, straighten, crop, tone and whitening of e applied, in that order.
// A crop that reaches past the picture on an axis where it holds the whole side is filled outside the picture.
func Render(src image.Image, e Edit) image.Image {
	g := renderGeometry(src, e)
	size, at, fit := fitPlacement(src, e)
	if e.Brightness == 0 && e.Contrast == 0 && !e.Whiten && !fit {
		return g
	}
	n, ok := g.(*image.NRGBA)
	if !ok || g == src || n.Bounds().Min != (image.Point{}) {
		n = image.NewNRGBA(image.Rect(0, 0, g.Bounds().Dx(), g.Bounds().Dy()))
		draw.Draw(n, n.Bounds(), g, g.Bounds().Min, draw.Src)
	}
	Tone(n, e.Brightness, e.Contrast)
	if e.Whiten {
		Whiten(n, e.WhitenTolerance)
	}
	if fit {
		return fillCanvas(n, size, at)
	}
	return n
}

// fitPlacement reports whether e.Crop is a fit: it reaches past the frame on an axis where it holds the whole frame side.
// For a fit it returns the crop's size and where the picture sits inside it.
func fitPlacement(src image.Image, e Edit) (size, at image.Point, ok bool) {
	if src.Bounds().Empty() || e.Crop == nil {
		return image.Point{}, image.Point{}, false
	}
	frame := renderFrame(src, e)
	in := e.Crop.Intersect(frame)
	if in.Empty() || in == *e.Crop {
		return image.Point{}, image.Point{}, false
	}
	if in.Dx() != e.Crop.Dx() && in.Dx() != frame.Dx() {
		return image.Point{}, image.Point{}, false
	}
	if in.Dy() != e.Crop.Dy() && in.Dy() != frame.Dy() {
		return image.Point{}, image.Point{}, false
	}
	return e.Crop.Size(), in.Min.Sub(e.Crop.Min), true
}

// renderFrame returns the upright frame that e's geometry is cut from: src turned by its orientation, rotation and straighten.
func renderFrame(src image.Image, e Edit) image.Rectangle {
	w, h := src.Bounds().Dx(), src.Bounds().Dy()
	if e.Orientation >= 5 && e.Orientation <= 8 {
		w, h = h, w
	}
	if rc := rotationOrientation(e.Rotation); rc == 6 || rc == 8 {
		w, h = h, w
	}
	if e.Straighten != 0 {
		w, h = StraightenFrame(w, h, e.Straighten)
	}
	return image.Rect(0, 0, w, h)
}

// fillCanvas returns a size canvas with n placed at at. The canvas is transparent when n has a translucent pixel, else white.
func fillCanvas(n *image.NRGBA, size, at image.Point) *image.NRGBA {
	dst := image.NewNRGBA(image.Rect(0, 0, size.X, size.Y))
	if !HasAlpha(n) {
		for i := range dst.Pix {
			dst.Pix[i] = 0xff
		}
	}
	rowBytes := 4 * n.Bounds().Dx()
	for y := range n.Bounds().Dy() {
		d := dst.PixOffset(at.X, at.Y+y)
		s := n.PixOffset(0, y)
		copy(dst.Pix[d:d+rowBytes], n.Pix[s:s+rowBytes])
	}
	return dst
}

func renderGeometry(src image.Image, e Edit) image.Image {
	if src.Bounds().Empty() {
		return src
	}
	if e.Straighten == 0 {
		return renderTurned(src, e, e.Crop)
	}
	turned := renderTurned(src, e, nil)
	n := nrgbaRegion(turned, turned.Bounds())
	fw, fh := StraightenFrame(n.Bounds().Dx(), n.Bounds().Dy(), e.Straighten)
	r := image.Rect(0, 0, fw, fh)
	if e.Crop != nil {
		if c := e.Crop.Intersect(r); !c.Empty() {
			r = c
		}
	}
	return straightenRect(n, e.Straighten, fw, fh, r)
}

func renderTurned(src image.Image, e Edit, crop *image.Rectangle) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	o := e.Orientation
	if o < 2 || o > 8 {
		o = 1
	}
	uw, uh := w, h
	if o >= 5 {
		uw, uh = h, w
	}
	rc := rotationOrientation(e.Rotation)
	rw, rh := uw, uh
	if rc == 6 || rc == 8 {
		rw, rh = uh, uw
	}
	frame := image.Rect(0, 0, rw, rh)
	r := frame
	if crop != nil {
		if c := crop.Intersect(frame); !c.Empty() {
			r = c
		}
	}
	at := func(x, y int) (int, int) {
		qx, qy := pullBack(rc, r.Min.X+x, r.Min.Y+y, uw, uh)
		if e.Flip {
			qx = uw - 1 - qx
		}
		sx, sy := pullBack(o, qx, qy, w, h)
		return b.Min.X + sx, b.Min.Y + sy
	}
	if crop == nil && rw == w && rh == h {
		fixed := func(x, y int) bool {
			sx, sy := at(x, y)
			return sx == b.Min.X+x && sy == b.Min.Y+y
		}
		if fixed(0, 0) && fixed(w-1, 0) && fixed(0, h-1) {
			return src
		}
	}
	dst := image.NewNRGBA(image.Rect(0, 0, r.Dx(), r.Dy()))
	n, isNRGBA := src.(*image.NRGBA)
	for y := 0; y < dst.Bounds().Dy(); y++ {
		for x := 0; x < dst.Bounds().Dx(); x++ {
			sx, sy := at(x, y)
			if isNRGBA {
				d, s := dst.PixOffset(x, y), n.PixOffset(sx, sy)
				copy(dst.Pix[d:d+4], n.Pix[s:s+4])
				continue
			}
			dst.SetNRGBA(x, y, color.NRGBAModel.Convert(src.At(sx, sy)).(color.NRGBA))
		}
	}
	return dst
}

func rotationOrientation(degrees int) int {
	switch degrees {
	case 90:
		return 6
	case 180:
		return 3
	case 270:
		return 8
	}
	return 1
}

func pullBack(o, x, y, w, h int) (int, int) {
	switch o {
	case 2:
		return w - 1 - x, y
	case 3:
		return w - 1 - x, h - 1 - y
	case 4:
		return x, h - 1 - y
	case 5:
		return y, x
	case 6:
		return y, h - 1 - x
	case 7:
		return w - 1 - y, h - 1 - x
	case 8:
		return w - 1 - y, x
	}
	return x, y
}

func orientPixels(src *image.NRGBA, orientation int) *image.NRGBA {
	w, h := src.Bounds().Dx(), src.Bounds().Dy()
	dw, dh := w, h
	if orientation >= 5 {
		dw, dh = h, w
	}
	dst := image.NewNRGBA(image.Rect(0, 0, dw, dh))
	for y := 0; y < dh; y++ {
		for x := 0; x < dw; x++ {
			sx, sy := pullBack(orientation, x, y, w, h)
			d, s := dst.PixOffset(x, y), src.PixOffset(sx, sy)
			copy(dst.Pix[d:d+4], src.Pix[s:s+4])
		}
	}
	return dst
}

func nrgbaRegion(img image.Image, r image.Rectangle) *image.NRGBA {
	if n, ok := img.(*image.NRGBA); ok {
		if r == n.Bounds() && r.Min == (image.Point{}) {
			return n
		}
		dst := image.NewNRGBA(image.Rect(0, 0, r.Dx(), r.Dy()))
		rowBytes := 4 * r.Dx()
		for y := 0; y < r.Dy(); y++ {
			s := n.PixOffset(r.Min.X, r.Min.Y+y)
			d := dst.PixOffset(0, y)
			copy(dst.Pix[d:d+rowBytes], n.Pix[s:s+rowBytes])
		}
		return dst
	}
	dst := image.NewNRGBA(image.Rect(0, 0, r.Dx(), r.Dy()))
	draw.Draw(dst, dst.Bounds(), img, r.Min, draw.Src)
	return dst
}
