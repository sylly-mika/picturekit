package picturekit_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

const renditionsGoldenPath = "testdata/golden-renditions-v1.json"

var renditionsGoldenNames = []string{"landscape", "banner", "thumb", "cutout"}

type renditionsGoldenRendition struct {
	Width  int    `json:"width"`
	Height int    `json:"height"`
	Format string `json:"format"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

type renditionsGoldenCase struct {
	Name       string                      `json:"name"`
	Width      int                         `json:"width"`
	Height     int                         `json:"height"`
	Renditions []renditionsGoldenRendition `json:"renditions"`
}

type renditionsGoldenFile struct {
	Version int                    `json:"version"`
	Cases   []renditionsGoldenCase `json:"cases"`
}

func renditionsGoldenFixture(name string) *image.NRGBA {
	switch name {
	case "landscape":
		return renditionsSource(2400, 1600)
	case "banner":
		return renditionsSource(700, 300)
	case "thumb":
		return renditionsSource(100, 80)
	case "cutout":
		img := image.NewNRGBA(image.Rect(0, 0, 320, 240))
		for y := 0; y < 240; y++ {
			for x := 0; x < 320; x++ {
				c := color.NRGBA{230, 200, 60, 255}
				switch {
				case x < 160:
					c = color.NRGBA{}
				case 200 <= x && x <= 279 && 60 <= y && y <= 179:
					c = color.NRGBA{40, 60, 120, 255}
				}
				img.SetNRGBA(x, y, c)
			}
		}
		return img
	}
	panic("renditions golden: unknown fixture " + name)
}

type renditionsGoldenDiscard struct{}

func (renditionsGoldenDiscard) PutRendition(_ context.Context, _ imaging.Rendition, _ []byte) error {
	return nil
}

func renditionsGoldenStubWebP(w io.Writer, _ image.Image) error {
	_, err := w.Write([]byte{0})
	return err
}

func renditionsGoldenBuild(withWebP bool) (renditionsGoldenFile, error) {
	f := renditionsGoldenFile{Version: 1}
	for _, name := range renditionsGoldenNames {
		fixture := renditionsGoldenFixture(name)
		opts := imaging.RenditionOptions{}
		if !withWebP {
			opts.Encode = map[imaging.RenditionFormat]func(io.Writer, image.Image) error{
				imaging.FormatWebP: renditionsGoldenStubWebP,
			}
		}
		recs, err := imaging.MakeRenditions(context.Background(), fixture, opts, renditionsGoldenDiscard{})
		if err != nil {
			return renditionsGoldenFile{}, fmt.Errorf("renditions golden: case %q: %w", name, err)
		}
		c := renditionsGoldenCase{Name: name, Width: fixture.Bounds().Dx(), Height: fixture.Bounds().Dy()}
		for _, r := range recs {
			g := renditionsGoldenRendition{Width: r.Width, Height: r.Height, Format: string(r.Format)}
			if withWebP || r.Format == imaging.FormatJPEG {
				g.Size = r.Size
				g.SHA256 = r.SHA256
			}
			c.Renditions = append(c.Renditions, g)
		}
		f.Cases = append(f.Cases, c)
	}
	return f, nil
}

func renditionsGoldenEncode(f renditionsGoldenFile) ([]byte, error) {
	raw, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return nil, err
	}
	return append(raw, '\n'), nil
}

func renditionsGoldenWrite(path string) error {
	if !goldenWebPBuild {
		return errors.New("renditions golden: write the file with -tags nodynamic so each rendition's WebP hash is recorded")
	}
	if runtime.GOARCH != "amd64" {
		return fmt.Errorf("renditions golden: exact goldens are recorded on amd64, not %s", runtime.GOARCH)
	}
	f, err := renditionsGoldenBuild(true)
	if err != nil {
		return err
	}
	raw, err := renditionsGoldenEncode(f)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, raw, 0o644)
}

func renditionsGoldenRead(t *testing.T) (renditionsGoldenFile, []byte) {
	t.Helper()
	raw, err := os.ReadFile(renditionsGoldenPath)
	if err != nil {
		t.Fatalf("read testdata/golden-renditions-v1.json: %v; run go test -tags nodynamic -count=1 -run '^TestRenditionsGoldenFileMatchesTodaysPipeline$' -update .", err)
	}
	var f renditionsGoldenFile
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&f); err != nil {
		t.Fatalf("decode %s: %v", renditionsGoldenPath, err)
	}
	return f, raw
}

func TestMakeRenditionsKeepsAlphaInWebPAndFlattensItInJPEG(t *testing.T) {
	store := &renditionsStore{}
	if _, err := imaging.MakeRenditions(context.Background(), renditionsGoldenFixture("cutout"), imaging.RenditionOptions{}, store); err != nil {
		t.Fatal(err)
	}
	if len(store.puts) < 2 {
		t.Fatalf("MakeRenditions stored %d renditions, want at least 2", len(store.puts))
	}
	webpPut, jpgPut := store.puts[0], store.puts[1]
	if webpPut.r.Format != imaging.FormatWebP || jpgPut.r.Format != imaging.FormatJPEG {
		t.Fatalf("the first two renditions are %q and %q, want webp then jpg", webpPut.r.Format, jpgPut.r.Format)
	}

	img, err := imaging.DecodeWebP(bytes.NewReader(webpPut.data))
	if err != nil {
		t.Fatal(err)
	}
	if b := img.Bounds(); b.Dx() != 160 || b.Dy() != 120 {
		t.Fatalf("the webp rendition is %v, want 160x120", b)
	}
	if a := nrgbaAt(img, 20, 60).A; a != 0 {
		t.Errorf("the webp alpha at (20, 60) is %d, want 0", a)
	}
	near(t, "webp pixel (120, 60)", nrgbaAt(img, 120, 60), color.NRGBA{40, 60, 120, 255}, 24)

	jpg, err := jpeg.Decode(bytes.NewReader(jpgPut.data))
	if err != nil {
		t.Fatal(err)
	}
	if b := jpg.Bounds(); b.Dx() != 160 || b.Dy() != 120 {
		t.Fatalf("the jpg rendition is %v, want 160x120", b)
	}
	near(t, "jpg pixel (20, 60)", nrgbaAt(jpg, 20, 60), color.NRGBA{255, 255, 255, 255}, 8)
	near(t, "jpg pixel (120, 60)", nrgbaAt(jpg, 120, 60), color.NRGBA{40, 60, 120, 255}, 24)
}

func TestRenditionsGoldenFileHoldsEveryNamedCase(t *testing.T) {
	f, _ := renditionsGoldenRead(t)
	if f.Version != 1 {
		t.Fatalf("the file's version is %d, want 1", f.Version)
	}
	var names []string
	for _, c := range f.Cases {
		names = append(names, c.Name)
	}
	if !slices.Equal(names, renditionsGoldenNames) {
		t.Fatalf("the file's cases are %v, want %v", names, renditionsGoldenNames)
	}
	for _, c := range f.Cases {
		b := renditionsGoldenFixture(c.Name).Bounds()
		if c.Width != b.Dx() || c.Height != b.Dy() {
			t.Errorf("case %q is %dx%d in the file, its fixture is %dx%d", c.Name, c.Width, c.Height, b.Dx(), b.Dy())
		}
		widths := imaging.RenditionWidths(c.Width)
		if len(c.Renditions) != 2*len(widths) {
			t.Fatalf("case %q holds %d renditions, want %d", c.Name, len(c.Renditions), 2*len(widths))
		}
		for i, w := range widths {
			wantH := (b.Dy()*w + b.Dx()/2) / b.Dx()
			if wantH < 1 {
				wantH = 1
			}
			for j, format := range []string{"webp", "jpg"} {
				k := 2*i + j
				r := c.Renditions[k]
				if r.Width != w || r.Height != wantH || r.Format != format {
					t.Errorf("case %q rendition %d is %dx%d %s, want %dx%d %s", c.Name, k, r.Width, r.Height, r.Format, w, wantH, format)
				}
				if r.Size <= 0 {
					t.Errorf("case %q rendition %d has size %d, want above 0", c.Name, k, r.Size)
				}
				goldenCheckHex(t, c.Name, fmt.Sprintf("rendition %d sha256", k), r.SHA256)
			}
		}
	}
}

func TestRenditionsGoldenFileMatchesTodaysPipeline(t *testing.T) {
	if runtime.GOARCH != "amd64" {
		t.Skip("exact goldens are recorded on amd64; the parity test bounds other architectures")
	}
	if *parityUpdate {
		if err := renditionsGoldenWrite(renditionsGoldenPath); err != nil {
			t.Fatal(err)
		}
		t.Logf("wrote %s", renditionsGoldenPath)
		return
	}
	f, _ := renditionsGoldenRead(t)
	today, err := renditionsGoldenBuild(false)
	if err != nil {
		t.Fatal(err)
	}
	if len(f.Cases) != len(today.Cases) {
		t.Fatalf("the file holds %d cases, today's code gives %d", len(f.Cases), len(today.Cases))
	}
	for i, c := range today.Cases {
		want := f.Cases[i]
		t.Run(c.Name, func(t *testing.T) {
			goldenDiff(t, c.Name, "size", [2]int{want.Width, want.Height}, [2]int{c.Width, c.Height})
			goldenDiff(t, c.Name, "renditions", len(want.Renditions), len(c.Renditions))
			for j := range min(len(want.Renditions), len(c.Renditions)) {
				w, g := want.Renditions[j], c.Renditions[j]
				goldenDiff(t, c.Name, fmt.Sprintf("rendition %d size", j), [2]int{w.Width, w.Height}, [2]int{g.Width, g.Height})
				goldenDiff(t, c.Name, fmt.Sprintf("rendition %d format", j), w.Format, g.Format)
				if w.Format == string(imaging.FormatJPEG) {
					goldenDiff(t, c.Name, fmt.Sprintf("rendition %d jpg size", j), w.Size, g.Size)
					goldenDiff(t, c.Name, fmt.Sprintf("rendition %d jpg sha256", j), w.SHA256, g.SHA256)
				}
			}
		})
	}
}

func TestRenditionsGoldenGeneratorWritesOnlyInTheWasmBuild(t *testing.T) {
	if goldenWebPBuild {
		t.Skip("the nodynamic build writes the file")
	}
	path := filepath.Join(t.TempDir(), "testdata", "golden-renditions-v1.json")
	const want = "renditions golden: write the file with -tags nodynamic so each rendition's WebP hash is recorded"
	if err := renditionsGoldenWrite(path); err == nil || err.Error() != want {
		t.Fatalf("renditionsGoldenWrite returned %v, want %s", err, want)
	}
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("renditionsGoldenWrite left %s behind: stat returned %v", path, err)
	}
}
