package picturekit_test

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"image/jpeg"
	"slices"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

func checkOriented(t *testing.T, got image.Image, want string) {
	t.Helper()
	if got.Bounds().Min != (image.Point{}) {
		t.Errorf("Bounds().Min = %v, want (0, 0)", got.Bounds().Min)
	}
	if g := sourceGrid(got); g != want {
		t.Errorf("got %s, want %s", g, want)
	}
}

func TestUprightTurnsEachExifOrientation(t *testing.T) {
	src := markedImage(3, 2)
	rows := []struct {
		name string
		img  image.Image
		o    int
		want string
		same bool
	}{
		{name: "orientation 0", img: src, o: 0, same: true},
		{name: "orientation 1", img: src, o: 1, same: true},
		{name: "orientation 2", img: src, o: 2, want: "20 10 00/21 11 01"},
		{name: "orientation 3", img: src, o: 3, want: "21 11 01/20 10 00"},
		{name: "orientation 4", img: src, o: 4, want: "01 11 21/00 10 20"},
		{name: "orientation 5", img: src, o: 5, want: "00 01/10 11/20 21"},
		{name: "orientation 6", img: src, o: 6, want: "01 00/11 10/21 20"},
		{name: "orientation 7", img: src, o: 7, want: "21 20/11 10/01 00"},
		{name: "orientation 8", img: src, o: 8, want: "20 21/10 11/00 01"},
		{name: "orientation 9", img: src, o: 9, same: true},
		{name: "sub-image origin", img: markedImage(4, 3).SubImage(image.Rect(1, 1, 4, 3)), o: 3, want: "32 22 12/31 21 11"},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			got := imaging.Upright(r.img, r.o)
			if r.same {
				if got != r.img {
					t.Errorf("got a new image, want the same image")
				}
				return
			}
			checkOriented(t, got, r.want)
		})
	}
}

func TestRotateTurnsClockwise(t *testing.T) {
	src := markedImage(3, 2)
	rows := []struct {
		name string
		d    int
		want string
		same bool
	}{
		{name: "0 degrees", d: 0, same: true},
		{name: "90 degrees", d: 90, want: "01 00/11 10/21 20"},
		{name: "180 degrees", d: 180, want: "21 11 01/20 10 00"},
		{name: "270 degrees", d: 270, want: "20 21/10 11/00 01"},
		{name: "45 degrees", d: 45, same: true},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			got := imaging.Rotate(src, r.d)
			if r.same {
				if got != src {
					t.Errorf("got a new image, want the same image")
				}
				return
			}
			checkOriented(t, got, r.want)
		})
	}
}

func TestCropCutsInsideTheFrame(t *testing.T) {
	src := markedImage(4, 3)
	sub := src.SubImage(image.Rect(1, 1, 4, 3))
	rows := []struct {
		name string
		img  image.Image
		r    image.Rectangle
		want string
		same bool
	}{
		{name: "inside the frame", img: src, r: image.Rect(1, 1, 3, 3), want: "11 21/12 22"},
		{name: "clipped at the frame edge", img: src, r: image.Rect(2, 1, 9, 9), want: "21 31/22 32"},
		{name: "no overlap", img: src, r: image.Rect(5, 5, 6, 6), same: true},
		{name: "frame starts at the sub-image origin", img: sub, r: image.Rect(0, 0, 2, 1), want: "11 21"},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			got := imaging.Crop(r.img, r.r)
			if r.same {
				if got != r.img {
					t.Errorf("got a new image, want the same image")
				}
				return
			}
			if g := sourceGrid(got); g != r.want {
				t.Errorf("got %s, want %s", g, r.want)
			}
		})
	}
}

func TestHasAlphaFindsAnyTranslucentPixel(t *testing.T) {
	translucent := markedImage(3, 2)
	translucent.SetNRGBA(2, 1, color.NRGBA{R: 2, G: 1, B: 0x80, A: 0xfe})

	r2 := image.Rect(0, 0, 2, 2)
	rgbaOpaque := image.NewRGBA(r2)
	for y := 0; y < 2; y++ {
		for x := 0; x < 2; x++ {
			rgbaOpaque.SetRGBA(x, y, color.RGBA{A: 0xff})
		}
	}
	rgbaTranslucent := image.NewRGBA(r2)
	copy(rgbaTranslucent.Pix, rgbaOpaque.Pix)
	rgbaTranslucent.SetRGBA(1, 1, color.RGBA{A: 0x80})
	palOpaque := image.NewPaletted(r2, color.Palette{color.NRGBA{A: 0xff}, color.NRGBA{}})
	palTranslucent := image.NewPaletted(r2, color.Palette{color.NRGBA{A: 0xff}, color.NRGBA{}})
	palTranslucent.SetColorIndex(1, 1, 1)
	nrgba64 := image.NewNRGBA64(r2)
	for y := 0; y < 2; y++ {
		for x := 0; x < 2; x++ {
			nrgba64.SetNRGBA64(x, y, color.NRGBA64{A: 0xffff})
		}
	}
	nrgba64.SetNRGBA64(0, 0, color.NRGBA64{A: 0xfffe})

	rows := []struct {
		name string
		img  image.Image
		want bool
	}{
		{"opaque NRGBA", markedImage(3, 2), false},
		{"translucent NRGBA", translucent, true},
		{"sub-image without the translucent pixel", translucent.SubImage(r2), false},
		{"zero RGBA", image.NewRGBA(r2), true},
		{"opaque RGBA", rgbaOpaque, false},
		{"translucent RGBA", rgbaTranslucent, true},
		{"YCbCr", image.NewYCbCr(r2, image.YCbCrSubsampleRatio420), false},
		{"Gray", image.NewGray(r2), false},
		{"CMYK", image.NewCMYK(r2), false},
		{"opaque paletted", palOpaque, false},
		{"paletted with a translucent index", palTranslucent, true},
		{"NRGBA64 with one translucent pixel", nrgba64, true},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			if got := imaging.HasAlpha(r.img); got != r.want {
				t.Errorf("got %v, want %v", got, r.want)
			}
		})
	}
}

func TestRenderUprightsThenRotatesThenCrops(t *testing.T) {
	src := markedImage(3, 2)
	cropped := image.Rectangle{Max: image.Pt(3, 1)}
	rotCrop := image.Rect(0, 1, 2, 3)
	flipCrop := image.Rect(0, 1, 2, 2)
	rows := []struct {
		name string
		e    imaging.Edit
		want string
		same bool
	}{
		{name: "empty edit", e: imaging.Edit{}, same: true},
		{name: "upright, rotate, crop", e: imaging.Edit{Orientation: 6, Rotation: 90, Crop: &cropped}, want: "21 11 01"},
		{name: "orientation only", e: imaging.Edit{Orientation: 8}, want: "20 21/10 11/00 01"},
		{name: "orientation 5 on a non-square source", e: imaging.Edit{Orientation: 5}, want: "00 01/10 11/20 21"},
		{name: "rotate then crop", e: imaging.Edit{Rotation: 270, Crop: &rotCrop}, want: "10 11/00 01"},
		{name: "flip only", e: imaging.Edit{Flip: true}, want: "20 10 00/21 11 01"},
		{name: "flip before the turn", e: imaging.Edit{Flip: true, Rotation: 90}, want: "21 20/11 10/01 00"},
		{name: "upright before the flip", e: imaging.Edit{Orientation: 6, Flip: true}, want: "00 01/10 11/20 21"},
		{name: "upright, flip, rotate, crop", e: imaging.Edit{Orientation: 6, Flip: true, Rotation: 90, Crop: &flipCrop}, want: "21 11"},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			got := imaging.Render(src, r.e)
			if r.same {
				if got != src {
					t.Errorf("got a new image, want the same image")
				}
				return
			}
			if g := sourceGrid(got); g != r.want {
				t.Errorf("got %s, want %s", g, r.want)
			}
		})
	}
}

func TestRenderStraightensAfterTheTurnAndCropsInTheFrame(t *testing.T) {
	src := gradientImage(64, 48)
	gray := image.NewGray(image.Rect(0, 0, 64, 48))
	for y := 0; y < 48; y++ {
		for x := 0; x < 64; x++ {
			gray.SetGray(x, y, color.Gray{Y: uint8(x*3 + y)})
		}
	}
	c1 := image.Rect(5, 4, 25, 20)
	c2 := image.Rect(40, 30, 90, 90)
	c3 := image.Rect(60, 60, 70, 70)
	rows := []struct {
		name string
		src  image.Image
		e    imaging.Edit
		want image.Image
	}{
		{name: "straighten only", src: src, e: imaging.Edit{Straighten: 7.5}, want: imaging.Straighten(src, 7.5)},
		{name: "flip before straighten", src: src, e: imaging.Edit{Flip: true, Straighten: 7.5}, want: imaging.Straighten(imaging.Flip(src), 7.5)},
		{
			name: "upright, turn, straighten, crop", src: src,
			e:    imaging.Edit{Orientation: 6, Rotation: 90, Straighten: -30, Crop: &c1},
			want: imaging.Crop(imaging.Straighten(imaging.Render(src, imaging.Edit{Orientation: 6, Rotation: 90}), -30), c1),
		},
		{
			name: "crop clipped at the straightened frame", src: src,
			e:    imaging.Edit{Straighten: 7.5, Crop: &c2},
			want: imaging.Crop(imaging.Straighten(src, 7.5), image.Rect(40, 30, 54, 41)),
		},
		{name: "crop outside the frame", src: src, e: imaging.Edit{Straighten: 7.5, Crop: &c3}, want: imaging.Straighten(src, 7.5)},
		{name: "a Gray source", src: gray, e: imaging.Edit{Straighten: 3}, want: imaging.Straighten(gray, 3)},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			sameNRGBA(t, imaging.Render(r.src, r.e), r.want.(*image.NRGBA))
		})
	}
}

func TestRenderFitsTheWholePictureWithAFill(t *testing.T) {
	type pixel struct {
		x, y int
		want color.NRGBA
	}
	solid := func(w, h int, c color.NRGBA) *image.NRGBA {
		img := image.NewNRGBA(image.Rect(0, 0, w, h))
		for y := range h {
			for x := range w {
				img.SetNRGBA(x, y, c)
			}
		}
		return img
	}
	hollow := solid(4, 8, color.NRGBA{200, 0, 0, 255})
	hollow.SetNRGBA(0, 0, color.NRGBA{200, 0, 0, 0})
	grey := solid(4, 8, color.NRGBA{100, 100, 100, 255})
	whitened := solid(8, 8, color.NRGBA{})
	for y := 2; y < 6; y++ {
		for x := 3; x < 5; x++ {
			whitened.SetNRGBA(x, y, color.NRGBA{40, 60, 120, 255})
		}
	}
	gradient := gradientImage(64, 48)
	straight := imaging.Straighten(gradient, 7.5)
	sidesCrop := image.Rect(-2, 0, 6, 8)
	whitenCrop := image.Rect(0, -2, 8, 10)
	straightCrop := image.Rect(0, -7, 54, 48)
	toned := imaging.ToneLUT(-60, 0)[100]
	rows := []struct {
		name    string
		src     image.Image
		e       imaging.Edit
		size    image.Point
		pixels  []pixel
		noAlpha bool
	}{
		{
			name: "transparent sides", src: hollow, e: imaging.Edit{Crop: &sidesCrop},
			size: image.Pt(8, 8),
			pixels: []pixel{
				{0, 0, color.NRGBA{}}, {1, 7, color.NRGBA{}}, {6, 0, color.NRGBA{}}, {7, 7, color.NRGBA{}},
				{2, 0, color.NRGBA{200, 0, 0, 0}}, {3, 1, color.NRGBA{200, 0, 0, 255}}, {5, 7, color.NRGBA{200, 0, 0, 255}},
			},
		},
		{
			name: "white sides after the tone", src: grey, e: imaging.Edit{Crop: &sidesCrop, Brightness: -60},
			size: image.Pt(8, 8),
			pixels: []pixel{
				{0, 0, color.NRGBA{255, 255, 255, 255}}, {7, 7, color.NRGBA{255, 255, 255, 255}},
				{3, 3, color.NRGBA{toned, toned, toned, 255}},
			},
		},
		{
			name: "a whitened picture fills white", src: whitened,
			e:    imaging.Edit{Crop: &whitenCrop, Whiten: true, WhitenTolerance: 24},
			size: image.Pt(8, 12),
			pixels: []pixel{
				{0, 0, color.NRGBA{255, 255, 255, 255}}, {7, 11, color.NRGBA{255, 255, 255, 255}},
				{0, 2, color.NRGBA{255, 255, 255, 255}}, {3, 4, color.NRGBA{40, 60, 120, 255}},
			},
			noAlpha: true,
		},
		{
			name: "a straightened frame", src: gradient,
			e:    imaging.Edit{Crop: &straightCrop, Straighten: 7.5},
			size: image.Pt(54, 55),
			pixels: []pixel{
				{0, 0, color.NRGBA{255, 255, 255, 255}}, {53, 6, color.NRGBA{255, 255, 255, 255}},
				{0, 48, color.NRGBA{255, 255, 255, 255}}, {53, 54, color.NRGBA{255, 255, 255, 255}},
				{10, 12, nrgbaAt(straight, 10, 5)}, {53, 47, nrgbaAt(straight, 53, 40)},
			},
		},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			got := imaging.Render(r.src, r.e)
			if got.Bounds().Size() != r.size {
				t.Fatalf("bounds %v, want size %v", got.Bounds(), r.size)
			}
			for _, p := range r.pixels {
				if c := nrgbaAt(got, p.x, p.y); c != p.want {
					t.Errorf("pixel (%d, %d) = %v, want %v", p.x, p.y, c, p.want)
				}
			}
			if r.noAlpha && imaging.HasAlpha(got) {
				t.Errorf("the fill is translucent, want opaque")
			}
		})
	}
}

func TestRenderTransposesASquareSource(t *testing.T) {
	got := imaging.Render(markedImage(2, 2), imaging.Edit{Orientation: 5})
	checkOriented(t, got, "00 01/10 11")
}

func TestTheTransformsKeepEachPixelsAlpha(t *testing.T) {
	src := image.NewNRGBA(image.Rect(0, 0, 2, 1))
	src.SetNRGBA(0, 0, color.NRGBA{200, 10, 30, 0x40})
	src.SetNRGBA(1, 0, color.NRGBA{1, 2, 3, 0xff})
	c := image.Rect(0, 1, 1, 2)

	got := imaging.Render(src, imaging.Edit{Orientation: 6, Rotation: 180, Crop: &c})
	n, ok := got.(*image.NRGBA)
	if !ok {
		t.Fatalf("got %T, want *image.NRGBA", got)
	}
	if n.Bounds() != image.Rect(0, 0, 1, 1) {
		t.Errorf("Bounds() = %v, want (0, 0)-(1, 1)", n.Bounds())
	}
	if px := n.NRGBAAt(0, 0); px != (color.NRGBA{200, 10, 30, 0x40}) {
		t.Errorf("got %v, want {200 10 30 64}", px)
	}
	if !imaging.HasAlpha(got) {
		t.Errorf("HasAlpha = false, want true")
	}
}

func TestRenderTonesAndWhitensAfterTheCrop(t *testing.T) {
	grey := color.NRGBA{240, 240, 240, 255}
	black := color.NRGBA{0, 0, 0, 255}
	blue := color.NRGBA{40, 60, 120, 255}
	white := color.NRGBA{255, 255, 255, 255}
	src := image.NewNRGBA(image.Rect(0, 0, 8, 8))
	for y := 0; y < 8; y++ {
		for x := 0; x < 8; x++ {
			c := grey
			switch {
			case x == 0 || x == 7 || y == 0 || y == 7:
				c = black
			case x >= 3 && x <= 4 && y >= 3 && y <= 4:
				c = blue
			}
			src.SetNRGBA(x, y, c)
		}
	}
	before := slices.Clone(src.Pix)
	crop := image.Rect(1, 1, 7, 7)

	type pixel struct {
		x, y int
		want color.NRGBA
	}
	rows := []struct {
		name   string
		e      imaging.Edit
		same   bool
		bounds image.Rectangle
		px     []pixel
	}{
		{name: "crop, tone, whiten", e: imaging.Edit{Crop: &crop, Brightness: -60, Whiten: true, WhitenTolerance: 24}, bounds: image.Rect(0, 0, 6, 6),
			px: []pixel{{0, 0, white}, {5, 5, white}, {2, 2, color.NRGBA{28, 42, 84, 255}}}},
		{name: "whiten after tone", e: imaging.Edit{Brightness: -60, Whiten: true, WhitenTolerance: 24}, bounds: image.Rect(0, 0, 8, 8),
			px: []pixel{{0, 0, white}, {1, 1, color.NRGBA{168, 168, 168, 255}}}},
		{name: "tone leaves the source alone", e: imaging.Edit{Contrast: 25}, bounds: image.Rect(0, 0, 8, 8),
			px: []pixel{{1, 1, color.NRGBA{254, 254, 254, 255}}}},
		{name: "tolerance alone is no edit", e: imaging.Edit{WhitenTolerance: 24}, same: true},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			got := imaging.Render(src, r.e)
			if r.same {
				if got != src {
					t.Errorf("got a new image, want the same image")
				}
				return
			}
			if got == src {
				t.Fatalf("got the same image, want a new one")
			}
			n, ok := got.(*image.NRGBA)
			if !ok {
				t.Fatalf("got %T, want *image.NRGBA", got)
			}
			if n.Bounds() != r.bounds {
				t.Errorf("Bounds() = %v, want %v", n.Bounds(), r.bounds)
			}
			for _, p := range r.px {
				if px := n.NRGBAAt(p.x, p.y); px != p.want {
					t.Errorf("(%d, %d) = %v, want %v", p.x, p.y, px, p.want)
				}
			}
			if !bytes.Equal(src.Pix, before) {
				t.Errorf("Render changed the source image")
			}
		})
	}

	t.Run("decoded JPEG", func(t *testing.T) {
		ycc := ycbcrOf(4, 4, 200, 100, 50)
		res := imaging.Render(ycc, imaging.Edit{Brightness: 40})
		n, ok := res.(*image.NRGBA)
		if !ok {
			t.Fatalf("got %T, want *image.NRGBA", res)
		}
		if n.Bounds() != image.Rect(0, 0, 4, 4) {
			t.Errorf("Bounds() = %v, want (0, 0)-(4, 4)", n.Bounds())
		}
		c := nrgbaAt(ycc, 0, 0)
		lut := imaging.ToneLUT(40, 0)
		near(t, "(0, 0)", n.NRGBAAt(0, 0), color.NRGBA{lut[c.R], lut[c.G], lut[c.B], 255}, 1)
	})
}

func TestUprightConvertsCMYKAnd16BitToNRGBA(t *testing.T) {
	cmyk := image.NewCMYK(image.Rect(0, 0, 2, 1))
	cmyk.SetCMYK(0, 0, color.CMYK{C: 0xff})
	cmyk.SetCMYK(1, 0, color.CMYK{})
	n64 := image.NewNRGBA64(image.Rect(0, 0, 2, 1))
	n64.SetNRGBA64(0, 0, color.NRGBA64{0xffff, 0x8080, 0, 0xffff})
	n64.SetNRGBA64(1, 0, color.NRGBA64{0, 0, 0, 0xffff})

	rows := []struct {
		name string
		img  image.Image
		at0  color.NRGBA
		at1  color.NRGBA
	}{
		{name: "CMYK", img: cmyk, at0: color.NRGBA{0xff, 0xff, 0xff, 0xff}, at1: color.NRGBA{0, 0xff, 0xff, 0xff}},
		{name: "16-bit NRGBA", img: n64, at0: color.NRGBA{0, 0, 0, 0xff}, at1: color.NRGBA{0xff, 0x80, 0, 0xff}},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			got, ok := imaging.Upright(r.img, 2).(*image.NRGBA)
			if !ok {
				t.Fatalf("got a non-NRGBA image, want *image.NRGBA")
			}
			if px := got.NRGBAAt(0, 0); px != r.at0 {
				t.Errorf("NRGBAAt(0, 0) = %v, want %v", px, r.at0)
			}
			if px := got.NRGBAAt(1, 0); px != r.at1 {
				t.Errorf("NRGBAAt(1, 0) = %v, want %v", px, r.at1)
			}
		})
	}
}

func TestAPhonePhotoTurnsUpright(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 32, 16))
	for y := 0; y < 16; y++ {
		for x := 0; x < 32; x++ {
			if x < 16 {
				img.SetNRGBA(x, y, color.NRGBA{255, 0, 0, 255})
			} else {
				img.SetNRGBA(x, y, color.NRGBA{0, 0, 255, 255})
			}
		}
	}
	b := jpegWithSegments(t, img, exifAPP1(binary.BigEndian, 6))
	o := imaging.ReadJPEGOrientation(bytes.NewReader(b))
	if o != 6 {
		t.Fatalf("orientation = %d, want 6", o)
	}
	dec, err := jpeg.Decode(bytes.NewReader(b))
	if err != nil {
		t.Fatal(err)
	}
	got := imaging.Render(dec, imaging.Edit{Orientation: o})
	if got.Bounds() != image.Rect(0, 0, 16, 32) {
		t.Fatalf("Bounds() = %v, want (0, 0)-(16, 32)", got.Bounds())
	}
	red := color.NRGBAModel.Convert(got.At(8, 4)).(color.NRGBA)
	if red.R <= 200 || red.B >= 60 {
		t.Errorf("(8, 4) = %v, want red", red)
	}
	blue := color.NRGBAModel.Convert(got.At(8, 27)).(color.NRGBA)
	if blue.B <= 200 || blue.R >= 60 {
		t.Errorf("(8, 27) = %v, want blue", blue)
	}
}
