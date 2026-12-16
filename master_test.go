package picturekit_test

import (
	"bytes"
	"encoding/binary"
	"errors"
	"hash/crc32"
	"image"
	"image/color"
	"image/gif"
	"image/png"
	"reflect"
	"strings"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

func masterPNG(t *testing.T, img image.Image) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func masterGIF(t *testing.T, w, h int) []byte {
	t.Helper()
	img := image.NewPaletted(image.Rect(0, 0, w, h), color.Palette{color.Black, color.White})
	for y := 0; y < h; y++ {
		for x := 0; x < w/2; x++ {
			img.SetColorIndex(x, y, 1)
		}
	}
	var buf bytes.Buffer
	if err := gif.Encode(&buf, img, nil); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func masterHalves(w, h int, left, right color.NRGBA) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			c := right
			if x < w/2 {
				c = left
			}
			img.SetNRGBA(x, y, c)
		}
	}
	return img
}

func masterWithSides(t *testing.T, b []byte, w, h int) []byte {
	t.Helper()
	out := append([]byte(nil), b...)
	if bytes.HasPrefix(b, []byte("GIF8")) {
		binary.LittleEndian.PutUint16(out[6:], uint16(w))
		binary.LittleEndian.PutUint16(out[8:], uint16(h))
		return out
	}
	if bytes.HasPrefix(b, []byte("\x89PNG\r\n\x1a\n")) {
		binary.BigEndian.PutUint32(out[16:], uint32(w))
		binary.BigEndian.PutUint32(out[20:], uint32(h))
		binary.BigEndian.PutUint32(out[29:], crc32.ChecksumIEEE(out[12:29]))
		return out
	}
	i := bytes.Index(b, []byte{0xFF, 0xC0})
	if i < 0 {
		t.Fatal("no SOF0 marker in the JPEG")
	}
	binary.BigEndian.PutUint16(out[i+5:], uint16(h))
	binary.BigEndian.PutUint16(out[i+7:], uint16(w))
	return out
}

func masterCheck(t *testing.T, m imaging.Master, made bool, mediaType string, w, h int) {
	t.Helper()
	if m.Made != made {
		t.Errorf("Made = %v, want %v", m.Made, made)
	}
	if m.MediaType != mediaType {
		t.Errorf("MediaType = %q, want %q", m.MediaType, mediaType)
	}
	if m.Width != w || m.Height != h {
		t.Errorf("sides = %dx%d, want %dx%d", m.Width, m.Height, w, h)
	}
}

func TestMakeMasterScalesTheLongEdgeToTheCap(t *testing.T) {
	cases := []struct {
		name       string
		srcW, srcH int
		isPNG      bool
		w, h       int
	}{
		{"landscape", 65, 30, false, 64, 30},
		{"wide", 200, 100, false, 64, 32},
		{"square", 100, 100, false, 64, 64},
		{"portrait", 150, 200, false, 48, 64},
		{"portrait rounded down", 130, 300, false, 27, 62},
		{"png", 200, 100, true, 64, 32},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			src := gradientImage(c.srcW, c.srcH)
			var in []byte
			mediaType, format := "image/jpeg", "jpeg"
			if c.isPNG {
				in = masterPNG(t, src)
				mediaType, format = "image/png", "png"
			} else {
				in = jpegWithSegments(t, src)
			}
			m, err := imaging.MakeMaster(in, imaging.MasterPolicy{LongEdge: 64})
			if err != nil {
				t.Fatal(err)
			}
			masterCheck(t, m, true, mediaType, c.w, c.h)
			cfg, name, err := image.DecodeConfig(bytes.NewReader(m.Data))
			if err != nil {
				t.Fatal(err)
			}
			if name != format || cfg.Width != c.w || cfg.Height != c.h {
				t.Errorf("master is %s %dx%d, want %s %dx%d", name, cfg.Width, cfg.Height, format, c.w, c.h)
			}
			again, err := imaging.MakeMaster(in, imaging.MasterPolicy{LongEdge: 64})
			if err != nil {
				t.Fatal(err)
			}
			if !bytes.Equal(m.Data, again.Data) {
				t.Error("the same bytes and policy gave different master bytes")
			}
		})
	}
}

func TestMakeMasterUsesTheDefaultCapWhenThePolicySetsNone(t *testing.T) {
	cases := []struct {
		name       string
		srcW, srcH int
		longEdge   int
		made       bool
		w, h       int
	}{
		{"at the default cap", 1920, 20, 0, false, 1920, 20},
		{"over the default cap", 1921, 20, 0, true, 1920, 20},
		{"negative cap uses the default", 1921, 20, -1, true, 1920, 20},
		{"explicit cap above the edge", 1921, 20, 2000, false, 1921, 20},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			in := jpegWithSegments(t, gradientImage(c.srcW, c.srcH))
			m, err := imaging.MakeMaster(in, imaging.MasterPolicy{LongEdge: c.longEdge})
			if err != nil {
				t.Fatal(err)
			}
			masterCheck(t, m, c.made, "image/jpeg", c.w, c.h)
		})
	}
}

func TestMakeMasterKeepsAPictureAtOrUnderTheCap(t *testing.T) {
	exif := jpegWithSegments(t, gradientImage(60, 30), exifAPP1(binary.LittleEndian, 6))
	cases := []struct {
		name      string
		in        []byte
		mediaType string
		w, h      int
	}{
		{"landscape at the cap", jpegWithSegments(t, gradientImage(64, 30)), "image/jpeg", 64, 30},
		{"portrait at the cap", jpegWithSegments(t, gradientImage(30, 64)), "image/jpeg", 30, 64},
		{"square PNG at the cap", masterPNG(t, gradientImage(64, 64)), "image/png", 64, 64},
		{"turned picture under the cap", exif, "image/jpeg", 60, 30},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m, err := imaging.MakeMaster(c.in, imaging.MasterPolicy{LongEdge: 64})
			if err != nil {
				t.Fatal(err)
			}
			if !bytes.Equal(m.Data, c.in) {
				t.Error("the picture at or under the cap was changed")
			}
			masterCheck(t, m, false, c.mediaType, c.w, c.h)
		})
	}
	m, err := imaging.MakeMaster(exif, imaging.MasterPolicy{LongEdge: 64})
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(m.Data, []byte("Exif\x00\x00")) {
		t.Error("the kept picture lost its EXIF segment")
	}
}

func TestMakeMasterKeepsAGIFAndAnOriginalTheCallerKeeps(t *testing.T) {
	gifIn := masterGIF(t, 200, 100)
	jpegIn := jpegWithSegments(t, gradientImage(200, 100))
	pngIn := masterPNG(t, gradientImage(200, 100))
	cases := []struct {
		name      string
		in        []byte
		policy    imaging.MasterPolicy
		mediaType string
		w, h      int
	}{
		{"GIF", gifIn, imaging.MasterPolicy{LongEdge: 64}, "image/gif", 200, 100},
		{"JPEG kept by the caller", jpegIn, imaging.MasterPolicy{LongEdge: 64, KeepOriginal: true}, "image/jpeg", 200, 100},
		{"PNG kept by the caller", pngIn, imaging.MasterPolicy{LongEdge: 64, KeepOriginal: true}, "image/png", 200, 100},
		{"GIF over MaxPixels", masterWithSides(t, masterGIF(t, 8, 8), 10001, 5000), imaging.MasterPolicy{LongEdge: 64}, "image/gif", 10001, 5000},
		{"JPEG over MaxPixels kept by the caller", masterWithSides(t, jpegWithSegments(t, gradientImage(8, 8)), 10001, 5000), imaging.MasterPolicy{LongEdge: 64, KeepOriginal: true}, "image/jpeg", 10001, 5000},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m, err := imaging.MakeMaster(c.in, c.policy)
			if err != nil {
				t.Fatal(err)
			}
			masterCheck(t, m, false, c.mediaType, c.w, c.h)
			if !bytes.Equal(m.Data, c.in) {
				t.Error("the kept picture was changed")
			}
		})
	}
}

func TestMakeMasterKeepsAPictureWhoseShortSideWouldFallUnder16(t *testing.T) {
	cases := []struct {
		name       string
		srcW, srcH int
		made       bool
		w, h       int
	}{
		{"200x48 kept", 200, 48, false, 200, 48},
		{"200x49 made", 200, 49, true, 64, 16},
		{"48x200 kept", 48, 200, false, 48, 200},
		{"50x200 made", 50, 200, true, 16, 64},
		{"300x1 kept", 300, 1, false, 300, 1},
		{"1x300 kept", 1, 300, false, 1, 300},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			in := jpegWithSegments(t, gradientImage(c.srcW, c.srcH))
			m, err := imaging.MakeMaster(in, imaging.MasterPolicy{LongEdge: 64})
			if err != nil {
				t.Fatal(err)
			}
			masterCheck(t, m, c.made, "image/jpeg", c.w, c.h)
			if !c.made && !bytes.Equal(m.Data, in) {
				t.Error("the kept picture was changed")
			}
		})
	}
}

func TestMakeMasterTurnsAJPEGUprightByItsOrientation(t *testing.T) {
	red := color.NRGBA{255, 0, 0, 255}
	blue := color.NRGBA{0, 0, 255, 255}
	src := masterHalves(200, 100, red, blue)
	cases := []struct {
		name        string
		orientation uint16
		w, h        int
		p1, p2      image.Point
		c1, c2      color.NRGBA
	}{
		{"orientation 1", 1, 64, 32, image.Pt(16, 16), image.Pt(48, 16), red, blue},
		{"orientation 5", 5, 32, 64, image.Pt(16, 12), image.Pt(16, 52), red, blue},
		{"orientation 6", 6, 32, 64, image.Pt(16, 12), image.Pt(16, 52), red, blue},
		{"orientation 7", 7, 32, 64, image.Pt(16, 12), image.Pt(16, 52), blue, red},
		{"orientation 8", 8, 32, 64, image.Pt(16, 12), image.Pt(16, 52), blue, red},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			in := jpegWithSegments(t, src, exifAPP1(binary.LittleEndian, c.orientation))
			m, err := imaging.MakeMaster(in, imaging.MasterPolicy{LongEdge: 64})
			if err != nil {
				t.Fatal(err)
			}
			masterCheck(t, m, true, "image/jpeg", c.w, c.h)
			img, _, err := image.Decode(bytes.NewReader(m.Data))
			if err != nil {
				t.Fatal(err)
			}
			near(t, "first point", nrgbaAt(img, c.p1.X, c.p1.Y), c.c1, 48)
			near(t, "second point", nrgbaAt(img, c.p2.X, c.p2.Y), c.c2, 48)
			markers, _ := jpegQuantFirst(t, m.Data)
			for _, mk := range markers {
				if mk >= 0xE0 && mk <= 0xEF {
					t.Errorf("the master has an APP%d segment", mk-0xE0)
				}
			}
		})
	}
}

func TestMakeMasterWritesAJPEGAtQuality90(t *testing.T) {
	in := jpegWithSegments(t, gradientImage(200, 100), exifAPP1(binary.BigEndian, 1))
	m, err := imaging.MakeMaster(in, imaging.MasterPolicy{LongEdge: 64})
	if err != nil {
		t.Fatal(err)
	}
	masterCheck(t, m, true, "image/jpeg", 64, 32)
	_, first := jpegQuantFirst(t, m.Data)
	if first[0] != 3 || first[1] != 3 {
		t.Errorf("first quantizers = %d and %d, want 3 and 3 at quality %d", first[0], first[1], imaging.MasterJPEGQuality)
	}
}

func TestMakeMasterWritesAPNGThatKeepsItsAlpha(t *testing.T) {
	src := masterHalves(200, 100, color.NRGBA{200, 30, 30, 255}, color.NRGBA{0, 0, 255, 0})
	m, err := imaging.MakeMaster(masterPNG(t, src), imaging.MasterPolicy{LongEdge: 64})
	if err != nil {
		t.Fatal(err)
	}
	masterCheck(t, m, true, "image/png", 64, 32)
	if !bytes.HasPrefix(m.Data, []byte("\x89PNG\r\n\x1a\n")) {
		t.Error("the master does not start with the PNG signature")
	}
	img, err := png.Decode(bytes.NewReader(m.Data))
	if err != nil {
		t.Fatal(err)
	}
	near(t, "left half", nrgbaAt(img, 8, 16), color.NRGBA{200, 30, 30, 255}, 4)
	if a := nrgbaAt(img, 56, 16).A; a != 0 {
		t.Errorf("alpha at (56, 16) = %d, want 0", a)
	}
	if !bytes.Equal(m.Data, masterPNG(t, imaging.Resize(src, 64))) {
		t.Error("the master is not the PNG of the picture scaled to 64 wide")
	}
}

func TestMakeMasterRefusesBytesItCannotRead(t *testing.T) {
	var webpBuf bytes.Buffer
	if err := imaging.EncodeWebP(&webpBuf, gradientImage(200, 100)); err != nil {
		t.Fatal(err)
	}
	webpIn := webpBuf.Bytes()
	full := jpegWithSegments(t, gradientImage(200, 100))
	const formatText = "picturekit: master: not a jpeg, png or gif"
	cases := []struct {
		name   string
		in     []byte
		policy imaging.MasterPolicy
		want   error
		text   string
	}{
		{"nil", nil, imaging.MasterPolicy{LongEdge: 64}, imaging.ErrMasterFormat, formatText},
		{"text", []byte("not a picture"), imaging.MasterPolicy{LongEdge: 64}, imaging.ErrMasterFormat, formatText},
		{"WebP", webpIn, imaging.MasterPolicy{LongEdge: 64}, imaging.ErrMasterFormat, formatText},
		{"WebP kept by the caller", webpIn, imaging.MasterPolicy{LongEdge: 64, KeepOriginal: true}, imaging.ErrMasterFormat, formatText},
		{"GIF with zero width", masterWithSides(t, masterGIF(t, 8, 8), 0, 8), imaging.MasterPolicy{LongEdge: 64}, imaging.ErrMasterFormat, formatText},
		{"GIF with zero height", masterWithSides(t, masterGIF(t, 8, 8), 8, 0), imaging.MasterPolicy{LongEdge: 64}, imaging.ErrMasterFormat, formatText},
		{"over MaxPixels", masterWithSides(t, jpegWithSegments(t, gradientImage(8, 8)), 10001, 5000), imaging.MasterPolicy{LongEdge: 64}, imaging.ErrMasterTooLarge, "picturekit: master: more pixels than MaxPixels"},
		{"JPEG over MaxPixels in 32 bits", masterWithSides(t, jpegWithSegments(t, gradientImage(8, 8)), 46341, 46341), imaging.MasterPolicy{LongEdge: 64}, imaging.ErrMasterTooLarge, "picturekit: master: more pixels than MaxPixels"},
		{"PNG over MaxPixels in 32 bits", masterWithSides(t, masterPNG(t, gradientImage(8, 8)), 46341, 46341), imaging.MasterPolicy{LongEdge: 64}, imaging.ErrMasterTooLarge, "picturekit: master: more pixels than MaxPixels"},
		{"truncated", full[:len(full)/2], imaging.MasterPolicy{LongEdge: 64}, nil, "picturekit: master: decode: "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m, err := imaging.MakeMaster(c.in, c.policy)
			if !reflect.DeepEqual(m, imaging.Master{}) {
				t.Errorf("master = %+v, want the zero Master", m)
			}
			if err == nil {
				t.Fatal("no error")
			}
			if c.want == nil {
				if !strings.HasPrefix(err.Error(), c.text) {
					t.Errorf("error %q, want the prefix %q", err, c.text)
				}
				if errors.Is(err, imaging.ErrMasterFormat) || errors.Is(err, imaging.ErrMasterTooLarge) {
					t.Errorf("error %q wraps a refusal", err)
				}
				return
			}
			if err != c.want || err.Error() != c.text {
				t.Errorf("error %q, want %q", err, c.text)
			}
		})
	}
}

func TestMakeMasterDecodesAPictureOfExactlyMaxPixels(t *testing.T) {
	in := masterWithSides(t, jpegWithSegments(t, gradientImage(8, 8)), 10000, 5000)
	_, err := imaging.MakeMaster(in, imaging.MasterPolicy{LongEdge: 64})
	if err == nil {
		t.Fatal("no error for a JPEG whose data is cut short")
	}
	if errors.Is(err, imaging.ErrMasterTooLarge) {
		t.Fatalf("error %q: a picture of exactly MaxPixels is refused", err)
	}
	if !strings.HasPrefix(err.Error(), "picturekit: master: decode: ") {
		t.Errorf("error %q, want the decode sentence", err)
	}
}
