package picturekit_test

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"strings"
	"testing"
	"testing/iotest"

	imaging "github.com/sylly-mika/picturekit"
)

func markedImage(w, h int) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetNRGBA(x, y, color.NRGBA{R: uint8(x), G: uint8(y), B: 0x80, A: 0xff})
		}
	}
	return img
}

func sourceGrid(img image.Image) string {
	b := img.Bounds()
	rows := make([]string, 0, b.Dy())
	for y := b.Min.Y; y < b.Max.Y; y++ {
		px := make([]string, 0, b.Dx())
		for x := b.Min.X; x < b.Max.X; x++ {
			c := color.NRGBAModel.Convert(img.At(x, y)).(color.NRGBA)
			px = append(px, fmt.Sprintf("%d%d", c.R, c.G))
		}
		rows = append(rows, strings.Join(px, " "))
	}
	return strings.Join(rows, "/")
}

func exifAPP1(order binary.ByteOrder, orientation uint16) []byte {
	b := make([]byte, 48)
	copy(b, []byte{0xFF, 0xE1, 0x00, 0x2E})
	copy(b[4:], "Exif\x00\x00")
	if order == binary.LittleEndian {
		copy(b[10:], "II")
	} else {
		copy(b[10:], "MM")
	}
	order.PutUint16(b[12:], 42)
	order.PutUint32(b[14:], 8)
	order.PutUint16(b[18:], 2)
	order.PutUint16(b[20:], 0x010F)
	order.PutUint16(b[22:], 2)
	order.PutUint32(b[24:], 4)
	copy(b[28:], "Tes\x00")
	order.PutUint16(b[32:], 0x0112)
	order.PutUint16(b[34:], 3)
	order.PutUint32(b[36:], 1)
	order.PutUint16(b[40:], orientation)
	return b
}

func jpegWithSegments(t *testing.T, img image.Image, segments ...[]byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatal(err)
	}
	enc := buf.Bytes()
	out := []byte{0xFF, 0xD8}
	for _, s := range segments {
		out = append(out, s...)
	}
	return append(out, enc[2:]...)
}

type countingReader struct {
	r io.Reader
	n int
}

func (c *countingReader) Read(p []byte) (int, error) {
	n, err := c.r.Read(p)
	c.n += n
	return n, err
}

func patched(b []byte, off int, v ...byte) []byte {
	c := append([]byte(nil), b...)
	copy(c[off:], v)
	return c
}

func TestReadJPEGOrientationReadsTheExifTag(t *testing.T) {
	img := markedImage(8, 4)
	xmpPayload := []byte("http://ns.adobe.com/xap/1.0/\x00<x/>")
	xmp := append([]byte{0xFF, 0xE1, byte((2 + len(xmpPayload)) >> 8), byte(2 + len(xmpPayload))}, xmpPayload...)

	type row struct {
		name string
		b    []byte
		want int
	}
	var rows []row
	for o := 1; o <= 8; o++ {
		rows = append(rows, row{fmt.Sprintf("little endian %d", o), jpegWithSegments(t, img, exifAPP1(binary.LittleEndian, uint16(o))), o})
	}
	rows = append(rows,
		row{"big endian 3", jpegWithSegments(t, img, exifAPP1(binary.BigEndian, 3)), 3},
		row{"after an XMP segment", jpegWithSegments(t, img, xmp, exifAPP1(binary.BigEndian, 6)), 6},
	)
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			if got := imaging.ReadJPEGOrientation(bytes.NewReader(r.b)); got != r.want {
				t.Errorf("got %d, want %d", got, r.want)
			}
		})
	}
}

func TestReadJPEGOrientationFallsBackToOne(t *testing.T) {
	img := markedImage(8, 4)
	exif6 := exifAPP1(binary.LittleEndian, 6)
	xmpPayload := []byte("http://ns.adobe.com/xap/1.0/\x00<x/>")
	xmp := append([]byte{0xFF, 0xE1, byte((2 + len(xmpPayload)) >> 8), byte(2 + len(xmpPayload))}, xmpPayload...)

	cutEntry := []byte("II\x2a\x00\x08\x00\x00\x00\x01\x00\x12\x01\x03\x00\x01\x00\x00\x00\x06\x00\x00\x00\x00\x00\x00\x00")
	cutSegment := append([]byte("\xff\xd8\xff\xe1\x00\x1cExif\x00\x00"), cutEntry...)

	var pngBuf bytes.Buffer
	if err := png.Encode(&pngBuf, img); err != nil {
		t.Fatal(err)
	}

	rows := []struct {
		name string
		b    []byte
	}{
		{"no APP1", jpegWithSegments(t, img)},
		{"orientation 0", exifAPP1(binary.LittleEndian, 0)},
		{"orientation 9", exifAPP1(binary.LittleEndian, 9)},
		{"orientation 9 in a JPEG", jpegWithSegments(t, img, exifAPP1(binary.LittleEndian, 9))},
		{"LONG type", patched(jpegWithSegments(t, img, exif6), 2+34, 4, 0)},
		{"IFD offset past the data", patched(jpegWithSegments(t, img, exif6), 2+14, 0xFF, 0xFF, 0, 0)},
		{"IFD offset just past the TIFF data", patched(jpegWithSegments(t, img, exif6), 2+14, 38, 0, 0, 0)},
		{"entry cut at the segment end", cutSegment},
		{"cut inside IFD0", jpegWithSegments(t, img, exif6)[:32]},
		{"APP1 length below 2", []byte{0xFF, 0xD8, 0xFF, 0xE1, 0x00, 0x01}},
		{"SOS before the Exif APP1", append([]byte{0xFF, 0xD8, 0xFF, 0xDA, 0x00, 0x02}, exif6...)},
		{"PNG input", pngBuf.Bytes()},
		{"empty input", nil},
		{"read error", nil},
		{"XMP APP1 only", jpegWithSegments(t, img, xmp)},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			var src io.Reader = bytes.NewReader(r.b)
			if r.name == "read error" {
				src = iotest.ErrReader(errors.New("read failed"))
			}
			if got := imaging.ReadJPEGOrientation(src); got != 1 {
				t.Errorf("got %d, want 1", got)
			}
		})
	}
}

func TestReadJPEGOrientationReadsAtMost64KiB(t *testing.T) {
	exif6 := exifAPP1(binary.LittleEndian, 6)
	big := append([]byte{0xFF, 0xE2, 0xFF, 0xFF}, make([]byte, 65533)...)
	medium := append([]byte{0xFF, 0xE2, 0xF0, 0x00}, make([]byte, 61438)...)

	rows := []struct {
		name string
		b    []byte
		want int
	}{
		{"Exif past 64 KiB", jpegWithSegments(t, markedImage(8, 4), big, exif6), 1},
		{"Exif inside 64 KiB", jpegWithSegments(t, markedImage(8, 4), medium, exif6), 6},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			cr := &countingReader{r: bytes.NewReader(r.b)}
			if got := imaging.ReadJPEGOrientation(cr); got != r.want {
				t.Errorf("got %d, want %d", got, r.want)
			}
			if cr.n > 65536 {
				t.Errorf("read %d bytes, want at most 65536", cr.n)
			}
		})
	}
}
