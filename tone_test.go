package picturekit_test

import (
	"image"
	"image/color"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

func TestToneLUTFollowsTheFormula(t *testing.T) {
	identity := imaging.ToneLUT(0, 0)
	for v := range 256 {
		if identity[v] != uint8(v) {
			t.Errorf("ToneLUT(0, 0)[%d] = %d, want %d", v, identity[v], v)
		}
	}
	cases := []struct {
		b, c, v int
		want    uint8
	}{
		{40, 25, 100, 119},
		{40, 25, 200, 254},
		{40, 25, 13, 2},
		{40, 25, 0, 0},
		{40, 25, 255, 255},
		{-60, -40, 101, 82},
		{-60, -40, 255, 168},
		{-60, -40, 7, 29},
		{100, 0, 103, 155},
		{-100, 0, 255, 128},
	}
	for _, tc := range cases {
		lut := imaging.ToneLUT(tc.b, tc.c)
		if got := lut[tc.v]; got != tc.want {
			t.Errorf("ToneLUT(%d, %d)[%d] = %d, want %d", tc.b, tc.c, tc.v, got, tc.want)
		}
	}
}

func TestToneMapsColourInsideTheBoundsAndKeepsAlpha(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 3, 2))
	for i := 0; i < len(img.Pix); i += 4 {
		img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = 100, 200, 13, 0x40
	}
	imaging.Tone(img.SubImage(image.Rect(1, 0, 3, 1)).(*image.NRGBA), 40, 25)
	plain := color.NRGBA{100, 200, 13, 0x40}
	toned := color.NRGBA{119, 254, 2, 0x40}
	for y := 0; y < 2; y++ {
		for x := 0; x < 3; x++ {
			want := plain
			if y == 0 && x > 0 {
				want = toned
			}
			if got := nrgbaAt(img, x, y); got != want {
				t.Errorf("pixel (%d, %d) = %v, want %v", x, y, got, want)
			}
		}
	}
}
