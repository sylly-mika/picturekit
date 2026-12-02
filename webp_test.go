package picturekit_test

import (
	"bytes"
	"encoding/binary"
	"errors"
	"image"
	"image/color"
	"slices"
	"strings"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

func riffChunks(t *testing.T, b []byte) (ids []string, vp8xFlags byte) {
	t.Helper()
	if len(b) < 12 || string(b[0:4]) != "RIFF" || string(b[8:12]) != "WEBP" {
		t.Fatalf("not a RIFF WEBP file: % x", b[:min(len(b), 12)])
	}
	if size := binary.LittleEndian.Uint32(b[4:8]); int(size) != len(b)-8 {
		t.Fatalf("RIFF size %d, want %d", size, len(b)-8)
	}
	for off := 12; off < len(b); {
		if off+8 > len(b) {
			t.Fatalf("chunk header at %d runs past the end", off)
		}
		id := string(b[off : off+4])
		size := int(binary.LittleEndian.Uint32(b[off+4 : off+8]))
		end := off + 8 + size
		if end > len(b) {
			t.Fatalf("chunk %q at %d runs past the end", id, off)
		}
		if id == "VP8X" && size > 0 {
			vp8xFlags = b[off+8]
		}
		ids = append(ids, id)
		off = end + size%2
	}
	return ids, vp8xFlags
}

func transparencyFixture() *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, 64, 64))
	for y := 0; y < 64; y++ {
		for x := 0; x < 64; x++ {
			switch {
			case x < 24:
				img.SetNRGBA(x, y, color.NRGBA{200, 30, 30, 255})
			case x < 40:
				img.SetNRGBA(x, y, color.NRGBA{30, 30, 200, 128})
			}
		}
	}
	return img
}

func TestEncodeWebPKeepsTransparency(t *testing.T) {
	var buf bytes.Buffer
	if err := imaging.EncodeWebP(&buf, transparencyFixture()); err != nil {
		t.Fatal(err)
	}
	got, err := imaging.DecodeWebP(bytes.NewReader(buf.Bytes()))
	if err != nil {
		t.Fatal(err)
	}
	if b := got.Bounds(); b.Dx() != 64 || b.Dy() != 64 {
		t.Fatalf("decoded bounds %v, want 64x64", b)
	}
	near(t, "opaque red", nrgbaAt(got, 8, 32), color.NRGBA{200, 30, 30, 255}, 24)
	if a := nrgbaAt(got, 32, 32).A; diff(a, 128) > 4 {
		t.Errorf("half-transparent alpha %d, want 128 within 4", a)
	}
	if a := nrgbaAt(got, 56, 32).A; a != 0 {
		t.Errorf("transparent alpha %d, want 0", a)
	}
	ids, _ := riffChunks(t, buf.Bytes())
	if !slices.Contains(ids, "ALPH") || !slices.Contains(ids, "VP8 ") || slices.Contains(ids, "VP8L") {
		t.Errorf("chunks %q: want ALPH and a lossy VP8 chunk, no VP8L", ids)
	}
}

func TestDecodeWebPReadsGreyAsEncoded(t *testing.T) {
	cases := []struct {
		name string
		grey uint8
	}{{"grey 190", 190}, {"grey 210", 210}}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			img := image.NewNRGBA(image.Rect(0, 0, 64, 64))
			for y := 0; y < 64; y++ {
				for x := 0; x < 64; x++ {
					img.SetNRGBA(x, y, color.NRGBA{c.grey, c.grey, c.grey, 255})
				}
			}
			var buf bytes.Buffer
			if err := imaging.EncodeWebP(&buf, img); err != nil {
				t.Fatal(err)
			}
			got, err := imaging.DecodeWebP(bytes.NewReader(buf.Bytes()))
			if err != nil {
				t.Fatal(err)
			}
			near(t, c.name, nrgbaAt(got, 32, 32), color.NRGBA{c.grey, c.grey, c.grey, 255}, 8)
		})
	}
}

func TestEncodeWebPTakesAnyImageType(t *testing.T) {
	premultiplied := image.NewRGBA(image.Rect(0, 0, 64, 64))
	for y := 0; y < 64; y++ {
		for x := 0; x < 64; x++ {
			premultiplied.SetRGBA(x, y, color.RGBA{100, 15, 15, 128})
		}
	}
	offset := image.NewNRGBA(image.Rect(0, 0, 64, 64))
	for y := 0; y < 64; y++ {
		for x := 0; x < 64; x++ {
			c := color.NRGBA{255, 255, 255, 255}
			if x >= 16 && x < 48 && y >= 16 && y < 48 {
				c = color.NRGBA{30, 160, 60, 255}
			}
			offset.SetNRGBA(x, y, c)
		}
	}
	gray := image.NewGray(image.Rect(0, 0, 40, 30))
	for i := range gray.Pix {
		gray.Pix[i] = 90
	}
	cases := []struct {
		name   string
		img    image.Image
		size   image.Point
		at     image.Point
		want   color.NRGBA
		opaque bool
	}{
		{"premultiplied RGBA", premultiplied, image.Pt(64, 64), image.Pt(32, 32), color.NRGBA{200, 30, 30, 128}, false},
		{"sub-image with an offset", offset.SubImage(image.Rect(16, 16, 48, 48)), image.Pt(32, 32), image.Pt(16, 16), color.NRGBA{30, 160, 60, 255}, false},
		{"sub-image origin", offset.SubImage(image.Rect(16, 16, 48, 48)), image.Pt(32, 32), image.Pt(0, 0), color.NRGBA{30, 160, 60, 255}, false},
		{"YCbCr 4:2:0", ycbcrOf(64, 48, 40, 120, 200), image.Pt(64, 48), image.Pt(32, 24), color.NRGBA{40, 120, 200, 255}, true},
		{"gray", gray, image.Pt(40, 30), image.Pt(20, 15), color.NRGBA{90, 90, 90, 255}, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var buf bytes.Buffer
			if err := imaging.EncodeWebP(&buf, c.img); err != nil {
				t.Fatal(err)
			}
			got, err := imaging.DecodeWebP(bytes.NewReader(buf.Bytes()))
			if err != nil {
				t.Fatal(err)
			}
			if b := got.Bounds(); b.Dx() != c.size.X || b.Dy() != c.size.Y {
				t.Fatalf("decoded bounds %v, want %dx%d", b, c.size.X, c.size.Y)
			}
			near(t, c.name, nrgbaAt(got, c.at.X, c.at.Y), c.want, 24)
			if c.opaque {
				ids, _ := riffChunks(t, buf.Bytes())
				if slices.Contains(ids, "ALPH") {
					t.Errorf("opaque image wrote an ALPH chunk: %q", ids)
				}
			}
		})
	}
}

func TestEncodeWebPWritesNoMetadata(t *testing.T) {
	images := []struct {
		name string
		img  image.Image
	}{
		{"transparent", transparencyFixture()},
		{"YCbCr", ycbcrOf(64, 48, 40, 120, 200)},
	}
	for _, c := range images {
		t.Run(c.name, func(t *testing.T) {
			var buf bytes.Buffer
			if err := imaging.EncodeWebP(&buf, c.img); err != nil {
				t.Fatal(err)
			}
			ids, flags := riffChunks(t, buf.Bytes())
			for _, id := range []string{"EXIF", "XMP ", "ICCP"} {
				if slices.Contains(ids, id) {
					t.Errorf("chunk %q written, want none (chunks %q)", id, ids)
				}
			}
			if flags&0x2c != 0 {
				t.Errorf("VP8X flags %#x, want the ICC, EXIF and XMP bits clear", flags)
			}
		})
	}
}

type failingWriter struct{ err error }

func (w failingWriter) Write([]byte) (int, error) { return 0, w.err }

func TestEncodeWebPRefusesAnEmptyImageAndKeepsAWriteFailure(t *testing.T) {
	t.Run("empty image", func(t *testing.T) {
		var buf bytes.Buffer
		err := imaging.EncodeWebP(&buf, image.NewNRGBA(image.Rect(0, 0, 0, 0)))
		if err == nil || err.Error() != "imaging: encode webp: empty image" {
			t.Errorf("error %v, want %q", err, "imaging: encode webp: empty image")
		}
		if buf.Len() != 0 {
			t.Errorf("wrote %d bytes for an empty image", buf.Len())
		}
	})
	t.Run("write failure", func(t *testing.T) {
		errWrite := errors.New("disk full")
		err := imaging.EncodeWebP(failingWriter{errWrite}, transparencyFixture())
		if !errors.Is(err, errWrite) || !strings.HasPrefix(err.Error(), "imaging: encode webp: ") {
			t.Errorf("error %v, want the writer's error under %q", err, "imaging: encode webp: ")
		}
	})
}
