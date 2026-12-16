package picturekit_test

import (
	"context"
	"image"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

func benchRenditionsYCbCr(w, h int) *image.YCbCr {
	img := image.NewYCbCr(image.Rect(0, 0, w, h), image.YCbCrSubsampleRatio420)
	for y := 0; y < h; y++ {
		row := img.Y[y*img.YStride : y*img.YStride+w]
		for x := range row {
			row[x] = uint8(x*255/w) ^ uint8((x^y)&31)
		}
	}
	cw := (w + 1) / 2
	for y := 0; y < (h+1)/2; y++ {
		for x := 0; x < cw; x++ {
			i := y*img.CStride + x
			img.Cb[i] = uint8(64 + y*128/h)
			img.Cr[i] = uint8(96 + x*128/w)
		}
	}
	return img
}

func benchRenditionsRGBA(w, h int) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		row := img.Pix[y*img.Stride : y*img.Stride+4*w]
		for x := 0; x < w; x++ {
			n := uint8((x ^ y) & 31)
			row[4*x+0] = uint8(x*255/w) + n
			row[4*x+1] = uint8(y*255/h) + n
			row[4*x+2] = uint8(96+(x+y)%128) + n
			row[4*x+3] = 255
		}
	}
	return img
}

func benchMakeRenditions(b *testing.B, src image.Image) {
	b.ReportAllocs()
	b.ResetTimer()
	for range b.N {
		if _, err := imaging.MakeRenditions(context.Background(), src, imaging.RenditionOptions{}, renditionsGoldenDiscard{}); err != nil {
			b.Fatal(err)
		}
	}
}

func BenchmarkMakeRenditionsYCbCr4000x3000(b *testing.B) {
	benchMakeRenditions(b, benchRenditionsYCbCr(4000, 3000))
}

func BenchmarkMakeRenditionsRGBA4000x3000(b *testing.B) {
	benchMakeRenditions(b, benchRenditionsRGBA(4000, 3000))
}
