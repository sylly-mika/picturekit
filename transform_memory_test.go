package picturekit_test

import (
	"bufio"
	"bytes"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/gen2brain/webp"
	imaging "github.com/sylly-mika/picturekit"
	xwebp "golang.org/x/image/webp"
)

func TestMemoryRenderAndRenditions(t *testing.T) {
	if os.Getenv("IMAGING_MEMORY_TEST") != "1" {
		t.Skip("set IMAGING_MEMORY_TEST=1 to run the memory test")
	}
	const side = 7071
	var enc bytes.Buffer
	func() {
		img := image.NewNRGBA(image.Rect(0, 0, side, side))
		for y := 0; y < side; y++ {
			for x := 0; x < side; x++ {
				img.SetNRGBA(x, y, color.NRGBA{uint8(x), uint8(y), 0x80, 0xff})
			}
		}
		if err := png.Encode(&enc, img); err != nil {
			t.Fatal(err)
		}
	}()
	src, err := png.Decode(&enc)
	if err != nil {
		t.Fatal(err)
	}
	defer runtime.KeepAlive(src)

	c := image.Rect(1000, 1000, 6071, 6071)
	got := imaging.Render(src, imaging.Edit{Orientation: 6, Rotation: 90, Crop: &c})
	if got.Bounds() != image.Rect(0, 0, 5071, 5071) {
		t.Fatalf("Bounds() = %v, want (0, 0)-(5071, 5071)", got.Bounds())
	}

	want := []int{160, 480, 960, 1920}
	if widths := imaging.RenditionWidths(5071); !slices.Equal(widths, want) {
		t.Fatalf("RenditionWidths(5071) = %v, want %v", widths, want)
	}
	for _, w := range want {
		r := imaging.Resize(got, w)
		var buf bytes.Buffer
		if err := imaging.EncodeWebP(&buf, r); err != nil {
			t.Fatalf("width %d: EncodeWebP: %v", w, err)
		}
		cfg, err := xwebp.DecodeConfig(bytes.NewReader(buf.Bytes()))
		if err != nil {
			t.Fatalf("width %d: DecodeConfig: %v", w, err)
		}
		if cfg.Width != w || cfg.Height != w {
			t.Errorf("width %d: decoded %dx%d, want %dx%d", w, cfg.Width, cfg.Height, w, w)
		}
		t.Logf("width %d: %d bytes", w, buf.Len())
	}
}

func TestMemoryStraightenAndToneAt50MP(t *testing.T) {
	if os.Getenv("IMAGING_MEMORY_TEST") != "1" {
		t.Skip("set IMAGING_MEMORY_TEST=1 to run the 50 MP edit memory test")
	}
	if webp.Dynamic() == nil {
		t.Fatal("the shared libwebp is in use, not the WASM encoder; run with CGO_ENABLED=0")
	}

	path := filepath.Join(t.TempDir(), "50mp.png")
	writeFixturePNG(t, path)
	resetPeakRSS(t)

	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	src, err := png.Decode(bufio.NewReader(f))
	f.Close()
	if err != nil {
		t.Fatal(err)
	}

	got := imaging.Render(src, imaging.Edit{Orientation: 1, Straighten: 4, Brightness: 20, Contrast: 15})
	w, h := imaging.StraightenFrame(7071, 7071, 4)
	if got.Bounds() != image.Rect(0, 0, w, h) {
		t.Fatalf("Bounds() = %v, want (0, 0)-(%d, %d)", got.Bounds(), w, h)
	}
	for _, rw := range imaging.RenditionWidths(w) {
		var buf bytes.Buffer
		if err := imaging.EncodeWebP(&buf, imaging.Resize(got, rw)); err != nil {
			t.Fatalf("width %d: EncodeWebP: %v", rw, err)
		}
		cfg, err := xwebp.DecodeConfig(bytes.NewReader(buf.Bytes()))
		if err != nil {
			t.Fatalf("width %d: DecodeConfig: %v", rw, err)
		}
		if cfg.Width != rw {
			t.Fatalf("width %d: decoded %d wide", rw, cfg.Width)
		}
	}
	runtime.KeepAlive(src)

	kb := peakRSSKiB(t)
	if kb > 1572864 {
		t.Fatalf("peak RSS %d MiB is over the 1536 MiB ceiling", kb/1024)
	}
	t.Logf("peak RSS %d MiB (ceiling 1536 MiB)", kb/1024)
}

func resetPeakRSS(t *testing.T) {
	runtime.GC()
	debug.FreeOSMemory()
	refs, err := os.OpenFile("/proc/self/clear_refs", os.O_WRONLY, 0)
	if err == nil {
		_, err = refs.Write([]byte("5"))
		refs.Close()
	}
	if err != nil {
		t.Logf("the peak was not reset: %v", err)
	}
}

func peakRSSKiB(t *testing.T) int {
	status, err := os.ReadFile("/proc/self/status")
	if err != nil {
		t.Skip("no /proc/self/status")
	}
	kb := -1
	for _, line := range strings.Split(string(status), "\n") {
		if rest, ok := strings.CutPrefix(line, "VmHWM:"); ok {
			if kb, err = strconv.Atoi(strings.Fields(rest)[0]); err != nil {
				t.Fatal(err)
			}
		}
	}
	if kb < 0 {
		t.Fatal("no VmHWM line in /proc/self/status")
	}
	return kb
}
