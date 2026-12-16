package picturekit_test

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/color"
	"io"
	"slices"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

type renditionsOpaque struct{ image.Image }

func renditionsCapture(t *testing.T, src image.Image) ([]imaging.Rendition, []*image.NRGBA) {
	t.Helper()
	var pics []*image.NRGBA
	encode := func(text string) func(io.Writer, image.Image) error {
		return func(w io.Writer, img image.Image) error {
			p, ok := img.(*image.NRGBA)
			if !ok {
				return fmt.Errorf("the encoder got %T, want *image.NRGBA", img)
			}
			if len(pics) == 0 || pics[len(pics)-1] != p {
				pics = append(pics, p)
			}
			_, err := io.WriteString(w, text)
			return err
		}
	}
	opts := imaging.RenditionOptions{Encode: map[imaging.RenditionFormat]func(io.Writer, image.Image) error{
		imaging.FormatWebP: encode("webp"),
		imaging.FormatJPEG: encode("jpg"),
	}}
	got, err := imaging.MakeRenditions(context.Background(), src, opts, &renditionsStore{})
	if err != nil {
		t.Fatalf("MakeRenditions: %v", err)
	}
	return got, pics
}

func renditionsSamePixels(t *testing.T, what string, got, want *image.NRGBA) {
	t.Helper()
	if got.Bounds() != want.Bounds() {
		t.Fatalf("%s is %v, want %v", what, got.Bounds(), want.Bounds())
	}
	if !bytes.Equal(got.Pix, want.Pix) {
		t.Errorf("%s differs from the expected pixels", what)
	}
}

func TestMakeRenditionsKeepsTheWidthsFormatsAndOrder(t *testing.T) {
	got, pics := renditionsCapture(t, renditionsSource(2400, 1600))
	want := []string{
		"160x107 webp", "160x107 jpg", "480x320 webp", "480x320 jpg",
		"960x640 webp", "960x640 jpg", "1920x1280 webp", "1920x1280 jpg",
	}
	if tuples := renditionsTuples(got); !slices.Equal(tuples, want) {
		t.Errorf("renditions = %v, want %v", tuples, want)
	}
	if len(pics) != 4 {
		t.Fatalf("the encoders got %d pictures, want 4", len(pics))
	}
}

func TestMakeRenditionsScalesEachWidthFromTheNextLargerOne(t *testing.T) {
	src := renditionsSource(2400, 1600)
	_, pics := renditionsCapture(t, src)
	if len(pics) != 4 {
		t.Fatalf("the encoders got %d pictures, want 4", len(pics))
	}
	sw, sh := src.Bounds().Dx(), src.Bounds().Dy()
	for _, p := range pics {
		w := p.Bounds().Dx()
		wantH := (2*w*sh + sw) / (2 * sw)
		if p.Bounds().Dy() != wantH {
			t.Errorf("the %d picture is %d high, want %d", w, p.Bounds().Dy(), wantH)
		}
	}
	renditionsSamePixels(t, "the 1920 picture", pics[3], imaging.Resize(src, 1920))
	for i := len(pics) - 2; i >= 0; i-- {
		w := pics[i].Bounds().Dx()
		renditionsSamePixels(t, fmt.Sprintf("the %d picture", w), pics[i], imaging.Resize(pics[i+1], w))
	}
}

func TestMakeRenditionsNeverUpscalesOrRepeatsAWidth(t *testing.T) {
	cases := []struct {
		name   string
		w, h   int
		tuples []string
	}{
		{"narrower than the smallest width", 100, 80, []string{"100x80 webp", "100x80 jpg"}},
		{"as wide as a target width", 480, 320, []string{"160x107 webp", "160x107 jpg", "480x320 webp", "480x320 jpg"}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			src := renditionsSource(c.w, c.h)
			got, pics := renditionsCapture(t, src)
			if tuples := renditionsTuples(got); !slices.Equal(tuples, c.tuples) {
				t.Fatalf("renditions = %v, want %v", tuples, c.tuples)
			}
			largest := pics[len(pics)-1]
			renditionsSamePixels(t, "the largest picture", largest, imaging.Resize(src, c.w))
		})
	}
}

func TestResizeReadsDecodedPicturesLikeAnyOtherImage(t *testing.T) {
	const w, h = 37, 23
	ycc := image.NewYCbCr(image.Rect(3, 5, 3+w, 5+h), image.YCbCrSubsampleRatio420)
	rgba := image.NewRGBA(image.Rect(0, 0, w, h))
	translucent := image.NewRGBA(image.Rect(0, 0, w, h))
	nrgba := image.NewNRGBA(image.Rect(-2, 1, w-2, h+1))
	gray := image.NewGray(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			v := uint8(x*7 + y*11)
			ycc.Y[ycc.YOffset(3+x, 5+y)] = v
			ci := ycc.COffset(3+x, 5+y)
			ycc.Cb[ci], ycc.Cr[ci] = uint8(40+x*5), uint8(200-y*6)
			rgba.SetRGBA(x, y, color.RGBA{v, uint8(y * 9), uint8(x * 6), 255})
			a := uint8((x + y) * 255 / (w + h - 2))
			translucent.SetRGBA(x, y, color.RGBA{uint8(int(a) * x / (w - 1)), uint8(int(a) * y / (h - 1)), uint8(int(a) / 2), a})
			nrgba.SetNRGBA(x-2, y+1, color.NRGBA{uint8(y * 9), v, uint8(x * 6), 255})
			gray.SetGray(x, y, color.Gray{v})
		}
	}
	for _, c := range []struct {
		name string
		src  image.Image
	}{{"ycbcr", ycc}, {"rgba", rgba}, {"translucent rgba", translucent}, {"nrgba", nrgba}, {"gray", gray}} {
		t.Run(c.name, func(t *testing.T) {
			renditionsSamePixels(t, "the fast-path picture", imaging.Resize(c.src, 9), imaging.Resize(renditionsOpaque{c.src}, 9))
		})
	}
}

func renditionsCopyAtOrigin(src image.Image) image.Image {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	switch s := src.(type) {
	case *image.YCbCr:
		d := image.NewYCbCr(image.Rect(0, 0, w, h), s.SubsampleRatio)
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				sx, sy := b.Min.X+x, b.Min.Y+y
				d.Y[d.YOffset(x, y)] = s.Y[s.YOffset(sx, sy)]
				d.Cb[d.COffset(x, y)] = s.Cb[s.COffset(sx, sy)]
				d.Cr[d.COffset(x, y)] = s.Cr[s.COffset(sx, sy)]
			}
		}
		return d
	case *image.RGBA:
		d := image.NewRGBA(image.Rect(0, 0, w, h))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				d.SetRGBA(x, y, s.RGBAAt(b.Min.X+x, b.Min.Y+y))
			}
		}
		return d
	case *image.NRGBA:
		d := image.NewNRGBA(image.Rect(0, 0, w, h))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				d.SetNRGBA(x, y, s.NRGBAAt(b.Min.X+x, b.Min.Y+y))
			}
		}
		return d
	case *image.Gray:
		d := image.NewGray(image.Rect(0, 0, w, h))
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				d.SetGray(x, y, s.GrayAt(b.Min.X+x, b.Min.Y+y))
			}
		}
		return d
	}
	panic(fmt.Sprintf("renditionsCopyAtOrigin: no copy for %T", src))
}

func TestResizeReadsASubImageLikeACopyAtTheOrigin(t *testing.T) {
	const w, h = 37, 23
	// WHY: the box starts at an even pixel, so its chroma samples line up with the copy's at the origin.
	box := image.Rect(4, 6, 4+w, 6+h)
	pw, ph := w+12, h+12
	ycc := image.NewYCbCr(image.Rect(0, 0, pw, ph), image.YCbCrSubsampleRatio420)
	rgba := image.NewRGBA(image.Rect(0, 0, pw, ph))
	nrgba := image.NewNRGBA(image.Rect(0, 0, pw, ph))
	gray := image.NewGray(image.Rect(0, 0, pw, ph))
	for y := 0; y < ph; y++ {
		for x := 0; x < pw; x++ {
			v := uint8(x*7 + y*11)
			ycc.Y[ycc.YOffset(x, y)] = v
			ci := ycc.COffset(x, y)
			ycc.Cb[ci], ycc.Cr[ci] = uint8(40+x*5), uint8(200-y*6)
			rgba.SetRGBA(x, y, color.RGBA{v, uint8(y * 9), uint8(x * 6), 255})
			nrgba.SetNRGBA(x, y, color.NRGBA{uint8(y * 9), v, uint8(x * 6), 255})
			gray.SetGray(x, y, color.Gray{v})
		}
	}
	for _, c := range []struct {
		name string
		src  image.Image
	}{{"ycbcr", ycc.SubImage(box)}, {"rgba", rgba.SubImage(box)}, {"nrgba", nrgba.SubImage(box)}, {"gray", gray.SubImage(box)}} {
		t.Run(c.name, func(t *testing.T) {
			renditionsSamePixels(t, "the sub-image picture", imaging.Resize(c.src, 9), imaging.Resize(renditionsCopyAtOrigin(c.src), 9))
		})
	}
}
