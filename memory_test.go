package picturekit_test

import (
	"bufio"
	"bytes"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gen2brain/webp"
	imaging "github.com/sylly-mika/picturekit"
	xwebp "golang.org/x/image/webp"
)

func writeFixturePNG(t *testing.T, path string) {
	t.Helper()
	const side = 7071
	img := image.NewNRGBA(image.Rect(0, 0, side, side))
	for y := 0; y < side; y++ {
		for x := 0; x < side; x++ {
			a := uint8(255)
			if x < side/4 {
				a = 0
			}
			i := img.PixOffset(x, y)
			img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = uint8(x), uint8(y), uint8(x+y), a
		}
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	bw := bufio.NewWriter(f)
	if err := (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(bw, img); err != nil {
		t.Fatal(err)
	}
	if err := bw.Flush(); err != nil {
		t.Fatal(err)
	}
}

func TestEncodeWebPStaysUnderTheMemoryCeilingAt50MP(t *testing.T) {
	if os.Getenv("IMAGING_MEMORY_TEST") != "1" {
		t.Skip("set IMAGING_MEMORY_TEST=1 to run the 50 MP memory test")
	}
	if webp.Dynamic() == nil {
		t.Fatal("the shared libwebp is in use, not the WASM encoder; run with CGO_ENABLED=0")
	}

	path := filepath.Join(t.TempDir(), "50mp.png")
	writeFixturePNG(t, path)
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

	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	src, err := png.Decode(bufio.NewReader(f))
	f.Close()
	if err != nil {
		t.Fatal(err)
	}
	if b := src.Bounds(); b.Dx() != 7071 || b.Dy() != 7071 {
		t.Fatalf("decoded bounds %v, want 7071x7071", b)
	}
	widths := imaging.RenditionWidths(7071)
	if want := []int{160, 480, 960, 1920}; !slices.Equal(widths, want) {
		t.Fatalf("RenditionWidths(7071) = %v, want %v", widths, want)
	}

	for _, w := range widths {
		start := time.Now()
		var buf bytes.Buffer
		if err := imaging.EncodeWebP(&buf, imaging.Resize(src, w)); err != nil {
			t.Fatal(err)
		}
		cfg, err := xwebp.DecodeConfig(bytes.NewReader(buf.Bytes()))
		if err != nil {
			t.Fatal(err)
		}
		if cfg.Width != w || cfg.Height != w {
			t.Fatalf("width %d: decoded %dx%d, want %dx%d", w, cfg.Width, cfg.Height, w, w)
		}
		t.Logf("width %d: %d bytes in %s", w, buf.Len(), time.Since(start).Round(time.Millisecond))
	}
	runtime.KeepAlive(src)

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
	t.Logf("peak RSS %d MiB (ceiling 1536 MiB)", kb/1024)
	if kb > 1572864 {
		t.Fatalf("peak RSS %d MiB is over the 1536 MiB ceiling", kb/1024)
	}
}
