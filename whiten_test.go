package picturekit_test

import (
	"bytes"
	"image"
	"image/color"
	"slices"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

func solidNRGBA(w, h int, c color.NRGBA) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for i := 0; i < len(img.Pix); i += 4 {
		img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = c.R, c.G, c.B, c.A
	}
	return img
}

// ring6 returns a 6×6 black image whose edge ring holds ring in the order top row, bottom row, left column, right column.
func ring6(ring [20]color.NRGBA) *image.NRGBA {
	img := solidNRGBA(6, 6, color.NRGBA{0, 0, 0, 255})
	i := 0
	put := func(x, y int) {
		img.SetNRGBA(x, y, ring[i])
		i++
	}
	for x := 0; x < 6; x++ {
		put(x, 0)
	}
	for x := 0; x < 6; x++ {
		put(x, 5)
	}
	for y := 1; y <= 4; y++ {
		put(0, y)
	}
	for y := 1; y <= 4; y++ {
		put(5, y)
	}
	return img
}

// repeat returns n copies of c.
func repeat(c color.NRGBA, n int) []color.NRGBA {
	s := make([]color.NRGBA, n)
	for i := range s {
		s[i] = c
	}
	return s
}

// ringOf joins the runs into the 20 ring pixels of a 6×6 image, in ring6's order.
func ringOf(runs ...[]color.NRGBA) [20]color.NRGBA {
	var ring [20]color.NRGBA
	copy(ring[:], slices.Concat(runs...))
	return ring
}

func TestIsPlainBackgroundCountsTheEdgeRing(t *testing.T) {
	grey := color.NRGBA{240, 240, 240, 255}
	black := color.NRGBA{0, 0, 0, 255}
	cases := []struct {
		name string
		img  *image.NRGBA
		tol  int
		want bool
	}{
		{
			name: "exactly 60%",
			img:  ring6(ringOf(repeat(grey, 12), repeat(black, 8))),
			tol:  24,
			want: true,
		},
		{
			name: "below 60%",
			img:  ring6(ringOf(repeat(grey, 11), repeat(black, 9))),
			tol:  24,
			want: false,
		},
		{
			name: "lower median",
			img: ring6(ringOf(
				repeat(color.NRGBA{200, 200, 200, 255}, 9),
				repeat(color.NRGBA{220, 220, 220, 255}, 1),
				repeat(color.NRGBA{250, 250, 250, 255}, 10),
			)),
			tol:  30,
			want: true,
		},
		{
			name: "empty",
			img:  image.NewNRGBA(image.Rect(0, 0, 0, 0)),
			tol:  24,
			want: false,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			before := slices.Clone(tc.img.Pix)
			if got := imaging.IsPlainBackground(tc.img, tc.tol); got != tc.want {
				t.Errorf("IsPlainBackground(tolerance %d) = %v, want %v", tc.tol, got, tc.want)
			}
			if !bytes.Equal(tc.img.Pix, before) {
				t.Error("IsPlainBackground wrote to the image")
			}
		})
	}
}

func TestWhitenFillsTheBackgroundAndFeathersItsEdge(t *testing.T) {
	grey := color.NRGBA{240, 240, 240, 255}
	blue := color.NRGBA{40, 60, 120, 255}
	img := solidNRGBA(12, 10, grey)
	for y := 3; y <= 6; y++ {
		for x := 4; x <= 7; x++ {
			img.SetNRGBA(x, y, blue)
		}
	}
	img.SetNRGBA(5, 4, grey)
	img.SetNRGBA(3, 4, color.NRGBA{210, 210, 210, 255})
	img.SetNRGBA(8, 4, color.NRGBA{240, 240, 200, 255})
	img.SetNRGBA(3, 5, color.NRGBA{180, 180, 180, 255})
	img.SetNRGBA(9, 8, color.NRGBA{230, 230, 230, 255})
	if !imaging.Whiten(img, 24) {
		t.Fatal("Whiten returned false for a plain background")
	}
	white := color.NRGBA{255, 255, 255, 255}
	cases := []struct {
		x, y int
		want color.NRGBA
	}{
		{0, 0, white},
		{11, 9, white},
		{2, 4, white},
		{9, 8, white},
		{5, 4, grey},
		{4, 3, blue},
		{7, 6, blue},
		{3, 4, color.NRGBA{244, 244, 244, 255}},
		{8, 4, color.NRGBA{245, 245, 218, 255}},
		{3, 5, color.NRGBA{180, 180, 180, 255}},
	}
	for _, tc := range cases {
		if got := nrgbaAt(img, tc.x, tc.y); got != tc.want {
			t.Errorf("pixel (%d, %d) = %v, want %v", tc.x, tc.y, got, tc.want)
		}
	}
}

func TestWhitenCompositesOverWhiteFirst(t *testing.T) {
	img := solidNRGBA(6, 6, color.NRGBA{0, 0, 0, 0})
	img.SetNRGBA(2, 2, color.NRGBA{1, 1, 1, 128})
	img.SetNRGBA(3, 3, color.NRGBA{200, 0, 0, 255})
	if !imaging.Whiten(img, 24) {
		t.Fatal("Whiten returned false for a plain background")
	}
	white := color.NRGBA{255, 255, 255, 255}
	cases := []struct {
		x, y int
		want color.NRGBA
	}{
		{0, 0, white},
		{5, 5, white},
		{2, 3, white},
		{2, 2, color.NRGBA{128, 128, 128, 255}},
		{3, 3, color.NRGBA{200, 0, 0, 255}},
	}
	for _, tc := range cases {
		if got := nrgbaAt(img, tc.x, tc.y); got != tc.want {
			t.Errorf("pixel (%d, %d) = %v, want %v", tc.x, tc.y, got, tc.want)
		}
	}
	if imaging.HasAlpha(img) {
		t.Error("HasAlpha is true after Whiten: a pixel kept its translucency")
	}
}

func TestWhitenLeavesABusyBackgroundUntouched(t *testing.T) {
	grey := color.NRGBA{240, 240, 240, 255}
	black := color.NRGBA{0, 0, 0, 255}
	img := ring6(ringOf(repeat(grey, 11), repeat(black, 9)))
	img.SetNRGBA(2, 2, color.NRGBA{1, 1, 1, 128})
	before := slices.Clone(img.Pix)
	if imaging.Whiten(img, 24) {
		t.Error("Whiten returned true for a busy background")
	}
	if !bytes.Equal(img.Pix, before) {
		t.Error("Whiten changed a pixel of a busy background")
	}
}
