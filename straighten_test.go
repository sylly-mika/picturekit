package picturekit_test

import (
	"bytes"
	"image"
	"image/color"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

func gradientImage(w, h int) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetNRGBA(x, y, color.NRGBA{R: uint8((4 * x) % 256), G: uint8((5 * y) % 256), B: uint8((3 * (x + y)) % 256), A: 255})
		}
	}
	return img
}

func sameNRGBA(t *testing.T, got image.Image, want *image.NRGBA) {
	t.Helper()
	g, ok := got.(*image.NRGBA)
	if !ok {
		t.Fatalf("got %T, want *image.NRGBA", got)
	}
	if g.Bounds() != want.Bounds() {
		t.Fatalf("bounds %v, want %v", g.Bounds(), want.Bounds())
	}
	rowBytes := 4 * want.Bounds().Dx()
	for y := want.Bounds().Min.Y; y < want.Bounds().Max.Y; y++ {
		gs, ws := g.PixOffset(g.Bounds().Min.X, y), want.PixOffset(want.Bounds().Min.X, y)
		if bytes.Equal(g.Pix[gs:gs+rowBytes], want.Pix[ws:ws+rowBytes]) {
			continue
		}
		for x := want.Bounds().Min.X; x < want.Bounds().Max.X; x++ {
			gp, wp := g.PixOffset(x, y), want.PixOffset(x, y)
			if !bytes.Equal(g.Pix[gp:gp+4], want.Pix[wp:wp+4]) {
				t.Fatalf("pixel (%d, %d) = %v, want %v", x, y, g.NRGBAAt(x, y), want.NRGBAAt(x, y))
			}
		}
	}
}

func TestStraightenFrameIsTheLargestCentredRectangle(t *testing.T) {
	rows := []struct {
		w, h    int
		degrees float64
		wantW   int
		wantH   int
	}{
		{64, 48, 0, 64, 48},
		{64, 48, 7.5, 54, 41},
		{64, 48, -7.5, 54, 41},
		{64, 48, -30, 41, 31},
		{48, 64, 3, 44, 59},
		{100, 100, 45, 70, 70},
		{3000, 4000, -45, 1818, 2424},
		{4000, 3000, 0.1, 3990, 2993},
	}
	for _, r := range rows {
		gotW, gotH := imaging.StraightenFrame(r.w, r.h, r.degrees)
		if gotW != r.wantW || gotH != r.wantH {
			t.Errorf("StraightenFrame(%d, %d, %v) = (%d, %d), want (%d, %d)", r.w, r.h, r.degrees, gotW, gotH, r.wantW, r.wantH)
		}
	}
}

func TestStraightenTurnsClockwise(t *testing.T) {
	src := image.NewNRGBA(image.Rect(0, 0, 64, 48))
	for y := 0; y < 48; y++ {
		for x := 0; x < 64; x++ {
			c := color.NRGBA{255, 255, 255, 255}
			if y < 24 {
				c = color.NRGBA{0, 0, 0, 255}
			}
			src.SetNRGBA(x, y, c)
		}
	}
	rows := []struct {
		name        string
		degrees     float64
		right, left uint8
	}{
		{name: "10 degrees", degrees: 10, right: 0, left: 255},
		{name: "-10 degrees", degrees: -10, right: 255, left: 0},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			got := imaging.Straighten(src, r.degrees)
			if want := image.Rect(0, 0, 52, 39); got.Bounds() != want {
				t.Fatalf("bounds %v, want %v", got.Bounds(), want)
			}
			if v := got.NRGBAAt(49, 19).R; v != r.right {
				t.Errorf("R at (49, 19) = %d, want %d", v, r.right)
			}
			if v := got.NRGBAAt(2, 19).R; v != r.left {
				t.Errorf("R at (2, 19) = %d, want %d", v, r.left)
			}
		})
	}
	t.Run("0 degrees keeps the pixels", func(t *testing.T) {
		got := imaging.Straighten(markedImage(4, 3).SubImage(image.Rect(1, 1, 4, 3)), 0)
		checkOriented(t, got, "11 21 31/12 22 32")
	})
}

func TestStraightenSamplesBilinearlyAboutPixelCentres(t *testing.T) {
	got := imaging.Straighten(gradientImage(64, 48), 7.5)
	if want := image.Rect(0, 0, 54, 41); got.Bounds() != want {
		t.Fatalf("bounds %v, want %v", got.Bounds(), want)
	}
	rows := []struct {
		x, y int
		want color.NRGBA
	}{
		{0, 0, color.NRGBA{10, 36, 29, 255}},
		{10, 5, color.NRGBA{53, 54, 72, 255}},
		{27, 20, color.NRGBA{128, 117, 166, 255}},
		{53, 40, color.NRGBA{242, 199, 45, 255}},
	}
	for _, r := range rows {
		if g := got.NRGBAAt(r.x, r.y); g != r.want {
			t.Errorf("pixel (%d, %d) = %v, want %v", r.x, r.y, g, r.want)
		}
	}
}

func TestStraightenInterpolatesWithoutPremultiplying(t *testing.T) {
	src := image.NewNRGBA(image.Rect(0, 0, 16, 16))
	for y := 0; y < 16; y++ {
		for x := 0; x < 16; x++ {
			c := color.NRGBA{0, 0, 200, 255}
			if x < 8 {
				c = color.NRGBA{200, 0, 0, 0}
			}
			src.SetNRGBA(x, y, c)
		}
	}
	got := imaging.Straighten(src, 5)
	if want := image.Rect(0, 0, 14, 14); got.Bounds() != want {
		t.Fatalf("bounds %v, want %v", got.Bounds(), want)
	}
	translucent := false
	for y := 0; y < 14; y++ {
		for x := 0; x < 14; x++ {
			c := got.NRGBAAt(x, y)
			if sum := int(c.R) + int(c.B); sum < 199 || sum > 201 {
				t.Fatalf("pixel (%d, %d) = %v: R+B = %d, want 199..201", x, y, c, sum)
			}
			if c.A > 0 && c.A < 255 {
				translucent = true
			}
		}
	}
	if !translucent {
		t.Errorf("no translucent pixel in the straightened picture")
	}
}

func TestFlipMirrorsLeftToRight(t *testing.T) {
	src := markedImage(3, 2)
	checkOriented(t, imaging.Flip(src), "20 10 00/21 11 01")
	if g := sourceGrid(src); g != "00 10 20/01 11 21" {
		t.Errorf("source changed to %s", g)
	}
	checkOriented(t, imaging.Flip(markedImage(4, 3).SubImage(image.Rect(1, 1, 4, 3))), "31 21 11/32 22 12")
	pair := image.NewNRGBA(image.Rect(0, 0, 2, 1))
	pair.SetNRGBA(0, 0, color.NRGBA{200, 10, 30, 0x40})
	pair.SetNRGBA(1, 0, color.NRGBA{1, 2, 3, 0xff})
	if g := imaging.Flip(pair).NRGBAAt(1, 0); g != (color.NRGBA{200, 10, 30, 64}) {
		t.Errorf("pixel (1, 0) = %v, want {200 10 30 64}", g)
	}
}
