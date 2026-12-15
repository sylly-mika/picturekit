package picturekit_test

import (
	"image"
	"image/color"
	"slices"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

func nrgbaAt(img image.Image, x, y int) color.NRGBA {
	return color.NRGBAModel.Convert(img.At(x, y)).(color.NRGBA)
}

func diff(a, b uint8) int {
	if a > b {
		return int(a - b)
	}
	return int(b - a)
}

func near(t *testing.T, label string, got, want color.NRGBA, tol int) {
	t.Helper()
	if diff(got.R, want.R) > tol || diff(got.G, want.G) > tol || diff(got.B, want.B) > tol || diff(got.A, want.A) > tol {
		t.Errorf("%s: got %v, want %v within %d", label, got, want, tol)
	}
}

func ycbcrOf(w, h int, r, g, b uint8) *image.YCbCr {
	img := image.NewYCbCr(image.Rect(0, 0, w, h), image.YCbCrSubsampleRatio420)
	y, cb, cr := color.RGBToYCbCr(r, g, b)
	for py := 0; py < h; py++ {
		for px := 0; px < w; px++ {
			img.Y[img.YOffset(px, py)] = y
			img.Cb[img.COffset(px, py)] = cb
			img.Cr[img.COffset(px, py)] = cr
		}
	}
	return img
}

func TestRenditionWidths(t *testing.T) {
	cases := []struct {
		width int
		want  []int
	}{
		{-5, []int{}},
		{0, []int{}},
		{1, []int{1}},
		{100, []int{100}},
		{160, []int{160}},
		{161, []int{160, 161}},
		{480, []int{160, 480}},
		{500, []int{160, 480, 500}},
		{1919, []int{160, 480, 960, 1919}},
		{1920, []int{160, 480, 960, 1920}},
		{1921, []int{160, 480, 960, 1920}},
		{2500, []int{160, 480, 960, 1920}},
		{3999, []int{160, 480, 960, 1920}},
		{7071, []int{160, 480, 960, 1920}},
	}
	for _, c := range cases {
		got := imaging.RenditionWidths(c.width)
		if !slices.Equal(got, c.want) {
			t.Errorf("RenditionWidths(%d) = %v, want %v", c.width, got, c.want)
		}
		for _, v := range got {
			if v > c.width {
				t.Errorf("RenditionWidths(%d) holds %d, above the source width", c.width, v)
			}
		}
	}
}

func TestRenditionFormatsAreTheStoredNames(t *testing.T) {
	cases := []struct {
		got  imaging.RenditionFormat
		want string
	}{
		{imaging.FormatWebP, "webp"},
		{imaging.FormatJPEG, "jpg"},
		{imaging.FormatAVIF, "avif"},
	}
	for _, c := range cases {
		if string(c.got) != c.want {
			t.Errorf("format is stored as %q, want %q", string(c.got), c.want)
		}
	}
}

func TestRenditionWidthsHandsOutAFreshSlice(t *testing.T) {
	a := imaging.RenditionWidths(4000)
	if len(a) == 0 {
		t.Fatal("RenditionWidths(4000) is empty")
	}
	a[0] = 1
	if want := []int{160, 480, 960, 1920}; !slices.Equal(imaging.RenditionSteps, want) {
		t.Errorf("RenditionSteps = %v after a caller wrote to its result, want %v", imaging.RenditionSteps, want)
	}
	if got, want := imaging.RenditionWidths(4000), []int{160, 480, 960, 1920}; !slices.Equal(got, want) {
		t.Errorf("RenditionWidths(4000) = %v, want %v", got, want)
	}
}

func TestResizeSetsTheHeightFromTheAspect(t *testing.T) {
	sub := image.NewNRGBA(image.Rect(0, 0, 300, 200)).SubImage(image.Rect(50, 50, 250, 150))
	cases := []struct {
		name  string
		src   image.Image
		width int
		want  image.Rectangle
	}{
		{"400x300 to 96", image.NewNRGBA(image.Rect(0, 0, 400, 300)), 96, image.Rect(0, 0, 96, 72)},
		{"1000x335 to 160 rounds up", image.NewNRGBA(image.Rect(0, 0, 1000, 335)), 160, image.Rect(0, 0, 160, 54)},
		{"3000x1 to 160 keeps one row", image.NewNRGBA(image.Rect(0, 0, 3000, 1)), 160, image.Rect(0, 0, 160, 1)},
		{"sub-image 200x100 to 100", sub, 100, image.Rect(0, 0, 100, 50)},
		{"YCbCr 640x480 to 480", image.NewYCbCr(image.Rect(0, 0, 640, 480), image.YCbCrSubsampleRatio420), 480, image.Rect(0, 0, 480, 360)},
		{"100x50 to 200 keeps the source size", image.NewNRGBA(image.Rect(0, 0, 100, 50)), 200, image.Rect(0, 0, 100, 50)},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := imaging.Resize(c.src, c.width).Bounds(); got != c.want {
				t.Errorf("Resize to %d: bounds %v, want %v", c.width, got, c.want)
			}
		})
	}
}

func TestResizeKeepsColourAndTransparency(t *testing.T) {
	half := image.NewNRGBA(image.Rect(0, 0, 400, 200))
	for y := 0; y < 200; y++ {
		for x := 0; x < 200; x++ {
			half.SetNRGBA(x, y, color.NRGBA{200, 30, 30, 255})
		}
	}
	translucent := image.NewNRGBA(image.Rect(0, 0, 64, 64))
	for y := 0; y < 64; y++ {
		for x := 0; x < 64; x++ {
			translucent.SetNRGBA(x, y, color.NRGBA{200, 30, 30, 128})
		}
	}
	cases := []struct {
		name  string
		src   image.Image
		width int
		at    image.Point
		want  color.NRGBA
		tol   int
	}{
		{"left half keeps its colour", half, 100, image.Pt(20, 25), color.NRGBA{200, 30, 30, 255}, 2},
		{"right half stays transparent", half, 100, image.Pt(80, 25), color.NRGBA{0, 0, 0, 0}, 0},
		{"translucent colour survives", translucent, 32, image.Pt(16, 16), color.NRGBA{200, 30, 30, 128}, 2},
		{"YCbCr colour survives", ycbcrOf(64, 64, 40, 120, 200), 32, image.Pt(16, 16), color.NRGBA{40, 120, 200, 255}, 3},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			out := imaging.Resize(c.src, c.width)
			near(t, c.name, nrgbaAt(out, c.at.X, c.at.Y), c.want, c.tol)
		})
	}
}

func TestResizeKeepsALineInPlaceAfterHalving(t *testing.T) {
	src := image.NewNRGBA(image.Rect(0, 0, 4000, 40))
	for i := range src.Pix {
		src.Pix[i] = 255
	}
	for y := 0; y < 40; y++ {
		src.SetNRGBA(2000, y, color.NRGBA{0, 0, 0, 255})
	}
	out := imaging.Resize(src, 480)
	if got := out.Bounds(); got != image.Rect(0, 0, 480, 5) {
		t.Fatalf("bounds %v, want 480x5", got)
	}
	dark := 0
	for x := 1; x < 480; x++ {
		if nrgbaAt(out, x, 2).R < nrgbaAt(out, dark, 2).R {
			dark = x
		}
	}
	if d := dark - 240; d < -1 || d > 1 {
		t.Errorf("darkest column is %d, want 240 within 1", dark)
	}
}

func TestResizeClipsTheOddEdges(t *testing.T) {
	out := imaging.Resize(ycbcrOf(201, 101, 40, 120, 200), 100)
	if got := out.Bounds(); got != image.Rect(0, 0, 100, 50) {
		t.Fatalf("bounds %v, want 100x50", got)
	}
	near(t, "bottom-right corner keeps its colour", nrgbaAt(out, 99, 49), color.NRGBA{40, 120, 200, 255}, 3)
}

func blackAndWhiteSource() *image.NRGBA {
	src := image.NewNRGBA(image.Rect(0, 0, 200, 2))
	for y := 0; y < 2; y++ {
		for x := 0; x < 200; x++ {
			c := color.NRGBA{0, 0, 0, 255}
			if x >= 100 {
				c = color.NRGBA{255, 255, 255, 255}
			}
			src.SetNRGBA(x, y, c)
		}
	}
	return src
}

func TestResizeHalvesOnceAtTwiceTheWidth(t *testing.T) {
	out := imaging.Resize(blackAndWhiteSource(), 100)
	near(t, "last black column", nrgbaAt(out, 49, 0), color.NRGBA{0, 0, 0, 255}, 2)
	near(t, "first white column", nrgbaAt(out, 50, 0), color.NRGBA{255, 255, 255, 255}, 2)
}

func TestResizeBlendsAnEdgeWhenScaling(t *testing.T) {
	out := imaging.Resize(blackAndWhiteSource(), 75)
	if r := nrgbaAt(out, 37, 0).R; r < 16 || r > 240 {
		t.Errorf("edge pixel red %d, want a blend between black and white", r)
	}
}

func TestResizePanicsOnAnEmptySource(t *testing.T) {
	cases := []struct {
		name string
		src  image.Image
	}{
		{"zero width", image.NewNRGBA(image.Rect(0, 0, 0, 10))},
		{"zero height", image.NewNRGBA(image.Rect(0, 0, 10, 0))},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var got any
			func() {
				defer func() { got = recover() }()
				imaging.Resize(c.src, 10)
			}()
			if want := "imaging: resize source must be at least 1x1"; got != want {
				t.Errorf("Resize panicked with %v, want %q", got, want)
			}
		})
	}
}
