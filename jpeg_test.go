package picturekit_test

import (
	"bytes"
	"errors"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	"strings"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

func decodeJPEG(t *testing.T, b []byte) image.Image {
	t.Helper()
	img, err := jpeg.Decode(bytes.NewReader(b))
	if err != nil {
		t.Fatal(err)
	}
	return img
}

func jpegQuantFirst(t *testing.T, b []byte) (markers []byte, first map[byte]uint8) {
	t.Helper()
	if len(b) < 2 || b[0] != 0xFF || b[1] != 0xD8 {
		t.Fatal("output does not start with the JPEG start marker 0xFF 0xD8")
	}
	first = map[byte]uint8{}
	for i := 2; i+4 <= len(b); {
		if b[i] != 0xFF {
			t.Fatalf("marker expected at offset %d", i)
		}
		marker := b[i+1]
		n := int(b[i+2])<<8 | int(b[i+3])
		if i+2+n > len(b) {
			t.Fatalf("segment 0xFF%02X at offset %d runs past the end", marker, i)
		}
		markers = append(markers, marker)
		if marker == 0xDA {
			break
		}
		if marker == 0xDB {
			body := b[i+4 : i+2+n]
			for len(body) > 0 {
				if body[0]>>4 != 0 || len(body) < 65 {
					t.Fatal("quantization table is not 8-bit with 64 values")
				}
				first[body[0]&0x0F] = body[1]
				body = body[65:]
			}
		}
		i += 2 + n
	}
	return markers, first
}

func TestEncodeJPEGWritesAJPEGAtTheKitQuality(t *testing.T) {
	var buf bytes.Buffer
	if err := imaging.EncodeJPEG(&buf, gradientImage(64, 48)); err != nil {
		t.Fatal(err)
	}
	b := buf.Bytes()
	if !bytes.HasPrefix(b, []byte{0xFF, 0xD8}) || !bytes.HasSuffix(b, []byte{0xFF, 0xD9}) {
		t.Fatal("output is not a JPEG: it must start with 0xFF 0xD8 and end with 0xFF 0xD9")
	}
	if got := decodeJPEG(t, b).Bounds(); got != image.Rect(0, 0, 64, 48) {
		t.Errorf("decoded bounds %v, want %v", got, image.Rect(0, 0, 64, 48))
	}
	markers, first := jpegQuantFirst(t, b)
	for _, m := range markers {
		if m >= 0xE0 && m <= 0xEF {
			t.Errorf("output has an APP segment 0xFF%02X: no JFIF, EXIF or ICC metadata may be written", m)
		}
	}
	if first[0] != 6 || first[1] != 7 {
		t.Errorf("first quantizers are %d and %d, want 6 and 7 at quality %d", first[0], first[1], imaging.JPEGQuality)
	}
}

func TestEncodeJPEGFlattensTransparencyOnWhite(t *testing.T) {
	var buf bytes.Buffer
	if err := imaging.EncodeJPEG(&buf, transparencyFixture()); err != nil {
		t.Fatal(err)
	}
	got := decodeJPEG(t, buf.Bytes())
	near(t, "opaque red", nrgbaAt(got, 8, 32), color.NRGBA{200, 30, 30, 255}, 12)
	near(t, "half-transparent blue over white", nrgbaAt(got, 32, 32), color.NRGBA{142, 142, 227, 255}, 12)
	near(t, "transparent third is white", nrgbaAt(got, 56, 32), color.NRGBA{255, 255, 255, 255}, 6)
}

func TestEncodeJPEGTakesAnyImageType(t *testing.T) {
	premultiplied := image.NewRGBA(image.Rect(0, 0, 64, 64))
	draw.Draw(premultiplied, premultiplied.Bounds(), &image.Uniform{C: color.RGBA{100, 15, 15, 128}}, image.Point{}, draw.Src)

	framed := image.NewNRGBA(image.Rect(0, 0, 64, 64))
	for i := range framed.Pix {
		framed.Pix[i] = 255
	}
	for y := 16; y < 48; y++ {
		for x := 16; x < 48; x++ {
			framed.SetNRGBA(x, y, color.NRGBA{30, 160, 60, 255})
		}
	}
	sub := framed.SubImage(image.Rect(16, 16, 48, 48))

	ycc := ycbcrOf(64, 48, 40, 120, 200)

	gray := image.NewGray(image.Rect(0, 0, 40, 30))
	for i := range gray.Pix {
		gray.Pix[i] = 90
	}

	cases := []struct {
		name string
		img  image.Image
		size image.Point
		at   image.Point
		want color.NRGBA
	}{
		{"premultiplied RGBA", premultiplied, image.Pt(64, 64), image.Pt(32, 32), color.NRGBA{227, 142, 142, 255}},
		{"sub-image with an offset, top left", sub, image.Pt(32, 32), image.Pt(0, 0), color.NRGBA{30, 160, 60, 255}},
		{"sub-image with an offset, bottom right", sub, image.Pt(32, 32), image.Pt(31, 31), color.NRGBA{30, 160, 60, 255}},
		{"YCbCr 4:2:0", ycc, image.Pt(64, 48), image.Pt(32, 24), color.NRGBA{40, 120, 200, 255}},
		{"gray", gray, image.Pt(40, 30), image.Pt(20, 15), color.NRGBA{90, 90, 90, 255}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var buf bytes.Buffer
			if err := imaging.EncodeJPEG(&buf, c.img); err != nil {
				t.Fatal(err)
			}
			got := decodeJPEG(t, buf.Bytes())
			if got.Bounds().Size() != c.size {
				t.Fatalf("decoded size %v, want %v", got.Bounds().Size(), c.size)
			}
			near(t, c.name, nrgbaAt(got, c.at.X, c.at.Y), c.want, 8)
		})
	}
}

func TestEncodeJPEGLeavesTheSourceUntouched(t *testing.T) {
	img := transparencyFixture()
	before := bytes.Clone(img.Pix)
	var buf bytes.Buffer
	if err := imaging.EncodeJPEG(&buf, img); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(img.Pix, before) || img.Bounds() != image.Rect(0, 0, 64, 64) {
		t.Fatal("EncodeJPEG changed the source picture")
	}
	var enc bytes.Buffer
	if err := imaging.EncodeWebP(&enc, img); err != nil {
		t.Fatal(err)
	}
	decoded, err := imaging.DecodeWebP(&enc)
	if err != nil {
		t.Fatal(err)
	}
	if a := nrgbaAt(decoded, 56, 32).A; a != 0 {
		t.Errorf("transparent pixel decodes with alpha %d after a JPEG, want 0", a)
	}
	if a := nrgbaAt(decoded, 32, 32).A; diff(a, 128) > 4 {
		t.Errorf("half-transparent pixel decodes with alpha %d after a JPEG, want 128 within 4", a)
	}
}

func TestEncodeJPEGRefusesANilImage(t *testing.T) {
	var buf bytes.Buffer
	err := imaging.EncodeJPEG(&buf, nil)
	if err == nil || err.Error() != "imaging: encode jpeg: nil image" {
		t.Errorf("EncodeJPEG(nil) error = %v, want imaging: encode jpeg: nil image", err)
	}
	if buf.Len() != 0 {
		t.Errorf("EncodeJPEG(nil) wrote %d bytes, want 0", buf.Len())
	}
}

func TestEncodeJPEGRefusesAnImageUnder1x1(t *testing.T) {
	cases := []struct {
		name string
		img  image.Image
	}{
		{"0x0", image.NewNRGBA(image.Rect(0, 0, 0, 0))},
		{"5x0", image.NewNRGBA(image.Rect(0, 0, 5, 0))},
		{"0x5", image.NewNRGBA(image.Rect(0, 0, 0, 5))},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var buf bytes.Buffer
			err := imaging.EncodeJPEG(&buf, c.img)
			if err == nil || err.Error() != "imaging: encode jpeg: empty image" {
				t.Errorf("error = %v, want imaging: encode jpeg: empty image", err)
			}
			if buf.Len() != 0 {
				t.Errorf("wrote %d bytes, want 0", buf.Len())
			}
		})
	}
}

func TestEncodeJPEGKeepsAFailureUnderItsPrefix(t *testing.T) {
	t.Run("write failure", func(t *testing.T) {
		errWrite := errors.New("disk full")
		err := imaging.EncodeJPEG(failingWriter{errWrite}, gradientImage(32, 32))
		if err == nil || !errors.Is(err, errWrite) {
			t.Fatalf("error = %v, want one that wraps the writer's error", err)
		}
		if !strings.HasPrefix(err.Error(), "imaging: encode jpeg: ") {
			t.Errorf("error %q lacks the imaging: encode jpeg: prefix", err)
		}
	})
	t.Run("too large to encode", func(t *testing.T) {
		var buf bytes.Buffer
		err := imaging.EncodeJPEG(&buf, image.NewNRGBA(image.Rect(0, 0, 65536, 1)))
		if err == nil || !strings.HasPrefix(err.Error(), "imaging: encode jpeg: ") || !strings.Contains(err.Error(), "too large") {
			t.Errorf("error = %v, want an imaging: encode jpeg: error saying too large", err)
		}
		if buf.Len() != 0 {
			t.Errorf("wrote %d bytes, want 0", buf.Len())
		}
	})
}

func TestEncodeJPEGKeepsTheSizeOfSmallAndOddPictures(t *testing.T) {
	cases := []struct {
		w, h int
	}{
		{1, 1},
		{1, 40},
		{40, 1},
		{161, 93},
	}
	for _, c := range cases {
		var buf bytes.Buffer
		if err := imaging.EncodeJPEG(&buf, gradientImage(c.w, c.h)); err != nil {
			t.Fatalf("%dx%d: %v", c.w, c.h, err)
		}
		if got := decodeJPEG(t, buf.Bytes()).Bounds(); got != image.Rect(0, 0, c.w, c.h) {
			t.Errorf("%dx%d decodes as %v", c.w, c.h, got)
		}
	}
}
