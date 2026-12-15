package picturekit_test

import (
	"bytes"
	"context"
	"encoding/binary"
	"fmt"
	"image"
	"image/jpeg"
	"os"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/gen2brain/webp"
	imaging "github.com/sylly-mika/picturekit"
	xwebp "golang.org/x/image/webp"
)

const (
	memoryRenditionsCeilingKiB = 512 * 1024
	memoryRenditionsTimeLimit  = 4 * time.Minute
	memoryRenditionsLease      = time.Minute
	memoryRenditionsSoftLimit  = 350 << 20
)

func memoryRenditionsClamp(v int) uint8 {
	return uint8(min(max(v, 0), 255))
}

func memoryRenditionsPhoto(w, h int) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			// WHY: the gradients, tiles and noise make the resize and both encoders work on every block; a flat picture would under-measure them.
			n := uint32(x)*2654435761 ^ uint32(y)*40503
			n ^= n >> 15
			n *= 2246822519
			n ^= n >> 13
			noise := int(n&31) - 16
			tile := 0
			if (x/40+y/40)%2 == 1 {
				tile = 48
			}
			i := img.PixOffset(x, y)
			img.Pix[i+0] = memoryRenditionsClamp(x*255/w + tile + noise)
			img.Pix[i+1] = memoryRenditionsClamp(y*255/h + tile + noise)
			img.Pix[i+2] = memoryRenditionsClamp(96 + (x+y)%128 + noise)
			img.Pix[i+3] = 255
		}
	}
	return img
}

func memoryRenditionsWritePhotos(t *testing.T, plain, turned string) {
	t.Helper()
	photo := memoryRenditionsPhoto(4000, 3000)
	files := []struct {
		path string
		data []byte
	}{
		{plain, jpegWithSegments(t, photo)},
		{turned, jpegWithSegments(t, photo, exifAPP1(binary.LittleEndian, 6))},
	}
	for _, f := range files {
		if err := os.WriteFile(f.path, f.data, 0o600); err != nil {
			t.Fatal(err)
		}
	}
}

type memoryRenditionsStore struct {
	records []imaging.Rendition
	total   int64
	laps    []string
	last    time.Time
}

func (s *memoryRenditionsStore) PutRendition(ctx context.Context, r imaging.Rendition, data []byte) error {
	now := time.Now()
	s.laps = append(s.laps, fmt.Sprintf("%dx%d %s %s", r.Width, r.Height, r.Format, now.Sub(s.last).Round(time.Millisecond)))
	s.last = now
	if r.Size != int64(len(data)) || r.SHA256 != renditionsHex(data) {
		return fmt.Errorf("%dx%d %s: the record does not match its %d bytes", r.Width, r.Height, r.Format, len(data))
	}
	var cfg image.Config
	var err error
	switch r.Format {
	case imaging.FormatWebP:
		cfg, err = xwebp.DecodeConfig(bytes.NewReader(data))
	case imaging.FormatJPEG:
		cfg, err = jpeg.DecodeConfig(bytes.NewReader(data))
	default:
		return fmt.Errorf("%dx%d %s: no header reader for this format", r.Width, r.Height, r.Format)
	}
	if err != nil {
		return fmt.Errorf("%dx%d %s: %w", r.Width, r.Height, r.Format, err)
	}
	if cfg.Width != r.Width || cfg.Height != r.Height {
		return fmt.Errorf("%dx%d %s: the bytes hold a %dx%d picture", r.Width, r.Height, r.Format, cfg.Width, cfg.Height)
	}
	s.records = append(s.records, r)
	s.total += r.Size
	return nil
}

// WHY: the test mirrors the job's decode, orientation, resize and encode steps under the worker's soft memory limit of 350 MiB, and does not measure the object-store write.
func TestMakeRenditionsMemoryAndTimeAt12MP(t *testing.T) {
	if os.Getenv("IMAGING_MEMORY_TEST") != "1" {
		t.Skip("set IMAGING_MEMORY_TEST=1 and build with -tags nodynamic to run the rendition memory and time test")
	}
	if webp.Dynamic() == nil {
		t.Fatal("the shared libwebp is in use, not the WASM encoder; run with -tags nodynamic")
	}
	old := debug.SetMemoryLimit(memoryRenditionsSoftLimit)
	t.Cleanup(func() { debug.SetMemoryLimit(old) })
	dir := t.TempDir()
	plain := filepath.Join(dir, "4000x3000-orientation-1.jpg")
	turned := filepath.Join(dir, "4000x3000-orientation-6.jpg")
	memoryRenditionsWritePhotos(t, plain, turned)
	cases := []struct {
		name        string
		path        string
		orientation int
		want        []string
	}{
		{"landscape", plain, 1, []string{
			"160x120 webp", "160x120 jpg", "480x360 webp", "480x360 jpg",
			"960x720 webp", "960x720 jpg", "1920x1440 webp", "1920x1440 jpg",
		}},
		{"portrait_orientation_6", turned, 6, []string{
			"160x213 webp", "160x213 jpg", "480x640 webp", "480x640 jpg",
			"960x1280 webp", "960x1280 jpg", "1920x2560 webp", "1920x2560 jpg",
		}},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			resetPeakRSS(t)
			base := peakRSSKiB(t)
			start := time.Now()
			data, err := os.ReadFile(c.path)
			if err != nil {
				t.Fatalf("read %s: %v", c.path, err)
			}
			cfg, err := jpeg.DecodeConfig(bytes.NewReader(data))
			if err != nil {
				t.Fatalf("DecodeConfig: %v", err)
			}
			if cfg.Width != 4000 || cfg.Height != 3000 || int64(cfg.Width)*int64(cfg.Height) > imaging.MaxPixels {
				t.Fatalf("stored %dx%d, want 4000x3000 within MaxPixels", cfg.Width, cfg.Height)
			}
			orientation := imaging.ReadJPEGOrientation(bytes.NewReader(data))
			if orientation != c.orientation {
				t.Fatalf("EXIF orientation = %d, want %d", orientation, c.orientation)
			}
			src, err := jpeg.Decode(bytes.NewReader(data))
			t1 := time.Now()
			if err != nil {
				t.Fatalf("Decode: %v", err)
			}
			up := imaging.Upright(src, orientation)
			t2 := time.Now()
			store := &memoryRenditionsStore{last: time.Now()}
			ctx, cancel := context.WithTimeout(context.Background(), memoryRenditionsTimeLimit)
			got, err := imaging.MakeRenditions(ctx, up, imaging.RenditionOptions{}, store)
			end := time.Now()
			cancel()
			runtime.KeepAlive(data)
			runtime.KeepAlive(src)
			runtime.KeepAlive(up)
			peak := peakRSSKiB(t)
			t.Logf("original %d bytes, EXIF orientation %d, stored %dx%d, upright %dx%d", len(data), orientation, cfg.Width, cfg.Height, up.Bounds().Dx(), up.Bounds().Dy())
			t.Logf("read and decode %s, upright %s, MakeRenditions %s, total %s (limit %s, queue lease %s)",
				t1.Sub(start).Round(time.Millisecond), t2.Sub(t1).Round(time.Millisecond), end.Sub(t2).Round(time.Millisecond), end.Sub(start).Round(time.Millisecond),
				memoryRenditionsTimeLimit.Round(time.Millisecond), memoryRenditionsLease.Round(time.Millisecond))
			t.Logf("%d renditions, %d bytes: %s", len(got), store.total, strings.Join(store.laps, "; "))
			t.Logf("peak RSS %d MiB, %d MiB before the read (ceiling %d MiB, soft limit %d MiB), %d CPUs", peak/1024, base/1024, memoryRenditionsCeilingKiB/1024, memoryRenditionsSoftLimit>>20, runtime.NumCPU())
			if err != nil {
				t.Fatalf("MakeRenditions: %v", err)
			}
			if rs := renditionsTuples(got); !slices.Equal(rs, c.want) {
				t.Fatalf("renditions = %v, want %v", rs, c.want)
			}
			if !slices.Equal(store.records, got) {
				t.Errorf("the store saw %d records, MakeRenditions returned %d", len(store.records), len(got))
			}
			if elapsed := end.Sub(start); elapsed > memoryRenditionsTimeLimit {
				t.Errorf("run took %s, over the %s handler timeout", elapsed, memoryRenditionsTimeLimit)
			}
			if peak > memoryRenditionsCeilingKiB {
				t.Errorf("peak RSS %d MiB is over the %d MiB ceiling", peak/1024, memoryRenditionsCeilingKiB/1024)
			}
		})
	}
}
