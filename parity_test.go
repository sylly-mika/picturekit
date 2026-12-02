package picturekit_test

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"image"
	"image/color"
	"maps"
	"os"
	"reflect"
	"slices"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

var parityUpdate = flag.Bool("update", false, "rewrite testdata/parity-v1.json from the Go pipeline")

const parityPath = "testdata/parity-v1.json"

const parityW, parityH = 64, 48

type parityRaster struct {
	Width  int    `json:"width"`
	Height int    `json:"height"`
	RGBA   []byte `json:"rgba"`
}

type parityCrop struct {
	Left   int `json:"left"`
	Top    int `json:"top"`
	Width  int `json:"width"`
	Height int `json:"height"`
}

type parityEdit struct {
	Rotation         int         `json:"rotation"`
	Flip             bool        `json:"flip"`
	Straighten       float64     `json:"straighten"`
	Crop             *parityCrop `json:"crop"`
	Brightness       int         `json:"brightness"`
	Contrast         int         `json:"contrast"`
	WhitenBackground bool        `json:"whiten_background"`
	WhitenTolerance  int         `json:"whiten_tolerance"`
}

func (e parityEdit) String() string {
	crop := "null"
	if e.Crop != nil {
		crop = fmt.Sprintf("%+v", *e.Crop)
	}
	return fmt.Sprintf("{Rotation:%d Flip:%t Straighten:%g Crop:%s Brightness:%d Contrast:%d WhitenBackground:%t WhitenTolerance:%d}",
		e.Rotation, e.Flip, e.Straighten, crop, e.Brightness, e.Contrast, e.WhitenBackground, e.WhitenTolerance)
}

type parityCase struct {
	Name    string     `json:"name"`
	Fixture string     `json:"fixture"`
	Edit    parityEdit `json:"edit"`
	Width   int        `json:"width"`
	Height  int        `json:"height"`
	RGBA    []byte     `json:"rgba"`
}

type parityFile struct {
	Version  int                     `json:"version"`
	Fixtures map[string]parityRaster `json:"fixtures"`
	Cases    []parityCase            `json:"cases"`
	Exact    []string                `json:"exact"`
}

// parityFixture returns a new 64 × 48 fixture: "gradient", "plain" or "plain-alpha".
func parityFixture(name string) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, parityW, parityH))
	for y := 0; y < parityH; y++ {
		for x := 0; x < parityW; x++ {
			var c color.NRGBA
			switch name {
			case "gradient":
				c = color.NRGBA{uint8((4 * x) % 256), uint8((5 * y) % 256), uint8((3 * (x + y)) % 256), 255}
			case "plain", "plain-alpha":
				c = color.NRGBA{240, 240, 240, 255}
				if name == "plain-alpha" {
					c.A = 128
				}
				if parityInRect(x, y) {
					c = color.NRGBA{40, 60, 120, 255}
				}
			default:
				panic("parityFixture: unknown fixture " + name)
			}
			img.SetNRGBA(x, y, c)
		}
	}
	return img
}

// parityInRect reports whether (x, y) lies in the rectangle of the plain fixtures, x 20..43 and y 12..35.
func parityInRect(x, y int) bool {
	return x >= 20 && x <= 43 && y >= 12 && y <= 35
}

func parityCases() []parityCase {
	return []parityCase{
		{Name: "identity", Fixture: "gradient", Edit: parityEdit{WhitenTolerance: 24}},
		{Name: "flip", Fixture: "gradient", Edit: parityEdit{Flip: true, WhitenTolerance: 24}},
		{Name: "rot90", Fixture: "gradient", Edit: parityEdit{Rotation: 90, WhitenTolerance: 24}},
		{Name: "rot270-flip", Fixture: "gradient", Edit: parityEdit{Rotation: 270, Flip: true, WhitenTolerance: 24}},
		{Name: "straighten-7.5", Fixture: "gradient", Edit: parityEdit{Straighten: 7.5, WhitenTolerance: 24}},
		{Name: "straighten-neg30-crop", Fixture: "gradient", Edit: parityEdit{Straighten: -30, Crop: &parityCrop{5, 4, 30, 20}, WhitenTolerance: 24}},
		{Name: "flip-rot90-straighten-3", Fixture: "gradient", Edit: parityEdit{Flip: true, Rotation: 90, Straighten: 3, WhitenTolerance: 24}},
		{Name: "tone-40-25", Fixture: "gradient", Edit: parityEdit{Brightness: 40, Contrast: 25, WhitenTolerance: 24}},
		{Name: "tone-neg60-neg40", Fixture: "gradient", Edit: parityEdit{Brightness: -60, Contrast: -40, WhitenTolerance: 24}},
		{Name: "whiten-plain-24", Fixture: "plain", Edit: parityEdit{WhitenBackground: true, WhitenTolerance: 24}},
		{Name: "whiten-gradient", Fixture: "gradient", Edit: parityEdit{WhitenBackground: true, WhitenTolerance: 24}},
		{Name: "all-steps-plain", Fixture: "plain", Edit: parityEdit{Rotation: 90, Flip: true, Straighten: 2.5, Crop: &parityCrop{2, 3, 40, 54}, Brightness: -10, Contrast: 10, WhitenBackground: true, WhitenTolerance: 24}},
		{Name: "whiten-plain-alpha-24", Fixture: "plain-alpha", Edit: parityEdit{WhitenBackground: true, WhitenTolerance: 24}},
		{Name: "crop-alone", Fixture: "gradient", Edit: parityEdit{Crop: &parityCrop{5, 4, 30, 20}, WhitenTolerance: 24}},
		{Name: "brightness-alone", Fixture: "gradient", Edit: parityEdit{Brightness: 40, WhitenTolerance: 24}},
		{Name: "contrast-alone", Fixture: "gradient", Edit: parityEdit{Contrast: 25, WhitenTolerance: 24}},
	}
}

func parityBuild(t *testing.T) parityFile {
	t.Helper()
	f := parityFile{Version: 1, Fixtures: map[string]parityRaster{}}
	for _, name := range []string{"gradient", "plain", "plain-alpha"} {
		f.Fixtures[name] = parityRaster{Width: parityW, Height: parityH, RGBA: parityFixture(name).Pix}
	}
	for _, c := range parityCases() {
		out := parityRender(parityFixture(c.Fixture), c.Edit)
		c.Width, c.Height, c.RGBA = out.Bounds().Dx(), out.Bounds().Dy(), out.Pix
		f.Cases = append(f.Cases, c)
		if c.Edit.Straighten == 0 {
			f.Exact = append(f.Exact, c.Name)
		}
	}
	return f
}

func parityRender(src *image.NRGBA, e parityEdit) *image.NRGBA {
	var crop *image.Rectangle
	if e.Crop != nil {
		r := image.Rect(e.Crop.Left, e.Crop.Top, e.Crop.Left+e.Crop.Width, e.Crop.Top+e.Crop.Height)
		crop = &r
	}
	return parityTight(imaging.Render(src, imaging.Edit{
		Orientation:     1,
		Rotation:        e.Rotation,
		Flip:            e.Flip,
		Straighten:      e.Straighten,
		Crop:            crop,
		Brightness:      e.Brightness,
		Contrast:        e.Contrast,
		Whiten:          e.WhitenBackground,
		WhitenTolerance: e.WhitenTolerance,
	}))
}

// parityTight copies img to a fresh non-premultiplied NRGBA with its origin at (0, 0) and no stride padding.
func parityTight(img image.Image) *image.NRGBA {
	b := img.Bounds()
	out := image.NewNRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	for y := 0; y < b.Dy(); y++ {
		for x := 0; x < b.Dx(); x++ {
			out.SetNRGBA(x, y, color.NRGBAModel.Convert(img.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA))
		}
	}
	return out
}

func parityRead(t *testing.T) (parityFile, []byte) {
	t.Helper()
	raw, err := os.ReadFile(parityPath)
	if err != nil {
		t.Fatalf("read %s: %v; run go test ./internal/imaging -run Parity -update", parityPath, err)
	}
	var f parityFile
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatalf("decode %s: %v", parityPath, err)
	}
	return f, raw
}

// pixelAt returns the 4 bytes of pixel (x, y) in a tight RGBA buffer rgba that is w pixels wide.
func pixelAt(rgba []byte, w, x, y int) [4]byte {
	o := (y*w + x) * 4
	return [4]byte{rgba[o], rgba[o+1], rgba[o+2], rgba[o+3]}
}

// parityFirstDiff returns the first pixel where the w × h buffers a and b differ.
func parityFirstDiff(a, b []byte, w, h int) (int, int, bool) {
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			if pixelAt(a, w, x, y) != pixelAt(b, w, x, y) {
				return x, y, true
			}
		}
	}
	return 0, 0, false
}

func TestParityFileMatchesTheGoPipeline(t *testing.T) {
	want := parityBuild(t)
	raw, err := json.MarshalIndent(want, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	raw = append(raw, '\n')
	if *parityUpdate {
		if err := os.MkdirAll("testdata", 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(parityPath, raw, 0o644); err != nil {
			t.Fatal(err)
		}
		t.Logf("wrote %s", parityPath)
		return
	}

	got, fileRaw := parityRead(t)
	if got.Version != 1 {
		t.Errorf("version = %d, want 1", got.Version)
	}
	gotNames, wantNames := parityNamesOf(got.Cases), parityNamesOf(want.Cases)
	if !slices.Equal(gotNames, wantNames) {
		t.Fatalf("cases = %v, want %v", gotNames, wantNames)
	}
	for i, wc := range want.Cases {
		fc := got.Cases[i]
		if fc.Fixture != wc.Fixture {
			t.Errorf("case %q: edit in the file is %+v, Go has %+v", wc.Name, fc.Fixture, wc.Fixture)
		}
		if !reflect.DeepEqual(fc.Edit, wc.Edit) {
			t.Errorf("case %q: edit in the file is %+v, Go has %+v", wc.Name, fc.Edit, wc.Edit)
		}
		if fc.Width != wc.Width || fc.Height != wc.Height {
			t.Errorf("case %q: size %dx%d in the file, Go renders %dx%d", wc.Name, fc.Width, fc.Height, wc.Width, wc.Height)
			continue
		}
		if len(fc.RGBA) != len(wc.RGBA) {
			t.Errorf("case %q: %d bytes in the file, Go has %d", wc.Name, len(fc.RGBA), len(wc.RGBA))
			continue
		}
		if x, y, bad := parityFirstDiff(wc.RGBA, fc.RGBA, wc.Width, wc.Height); bad {
			t.Errorf("case %q: pixel (%d, %d) = %v from Go, %v in the file", wc.Name, x, y, pixelAt(wc.RGBA, wc.Width, x, y), pixelAt(fc.RGBA, wc.Width, x, y))
		}
	}
	for _, name := range slices.Sorted(maps.Keys(want.Fixtures)) {
		wf, ff := want.Fixtures[name], got.Fixtures[name]
		if ff.Width != wf.Width || ff.Height != wf.Height || !bytes.Equal(ff.RGBA, wf.RGBA) {
			t.Errorf("fixture %q differs from the file", name)
		}
	}
	if !slices.Equal(got.Exact, want.Exact) {
		t.Errorf("exact = %v, want %v", got.Exact, want.Exact)
	}
	if !bytes.Equal(fileRaw, raw) {
		t.Errorf("%s is not in the form -update writes; run go test ./internal/imaging -run Parity -update", parityPath)
	}
}

func parityNamesOf(cs []parityCase) []string {
	names := make([]string, len(cs))
	for i, c := range cs {
		names[i] = c.Name
	}
	return names
}

// wantSize reports whether c is w × h, and reports it when it is not.
func wantSize(t *testing.T, c parityCase, w, h int) bool {
	t.Helper()
	if c.Width != w || c.Height != h {
		t.Errorf("case %q: size = %dx%d, want %dx%d", c.Name, c.Width, c.Height, w, h)
		return false
	}
	return true
}

// wantPixels checks that c is w × h and that its first pixel differing from want(x, y), if any, is reported.
func wantPixels(t *testing.T, c parityCase, w, h int, want func(x, y int) [4]byte) {
	t.Helper()
	if !wantSize(t, c, w, h) {
		return
	}
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			if got, exp := pixelAt(c.RGBA, w, x, y), want(x, y); got != exp {
				t.Errorf("case %q: pixel (%d, %d) = %v, want %v", c.Name, x, y, got, exp)
				return
			}
		}
	}
}

func TestParityCasesShowTheirEdit(t *testing.T) {
	f, _ := parityRead(t)
	byName := map[string]parityCase{}
	for _, c := range f.Cases {
		byName[c.Name] = c
	}
	g := f.Fixtures["gradient"]
	if g.Width != parityW || g.Height != parityH {
		t.Fatalf("fixture gradient is %dx%d in the file, want 64x48", g.Width, g.Height)
	}
	gat := func(x, y int) [4]byte { return pixelAt(g.RGBA, g.Width, x, y) }
	toned := func(lut [256]uint8) func(x, y int) [4]byte {
		return func(x, y int) [4]byte {
			p := gat(x, y)
			return [4]byte{lut[p[0]], lut[p[1]], lut[p[2]], 255}
		}
	}
	white := [4]byte{255, 255, 255, 255}
	plain := func(x, y int) [4]byte {
		if parityInRect(x, y) {
			return [4]byte{40, 60, 120, 255}
		}
		return white
	}

	rows := []struct {
		name  string
		check func(t *testing.T, c parityCase)
	}{
		{"identity", func(t *testing.T, c parityCase) {
			wantPixels(t, c, 64, 48, gat)
		}},
		{"flip", func(t *testing.T, c parityCase) {
			wantPixels(t, c, 64, 48, func(x, y int) [4]byte { return gat(63-x, y) })
		}},
		{"rot90", func(t *testing.T, c parityCase) {
			wantPixels(t, c, 48, 64, func(x, y int) [4]byte { return gat(y, 47-x) })
		}},
		{"rot270-flip", func(t *testing.T, c parityCase) {
			wantPixels(t, c, 48, 64, func(x, y int) [4]byte { return gat(y, x) })
		}},
		{"straighten-7.5", func(t *testing.T, c parityCase) {
			w, h := imaging.StraightenFrame(64, 48, 7.5)
			if !wantSize(t, c, w, h) {
				return
			}
			left, top := (64-w)/2, (48-h)/2
			differs := false
			for y := 0; y < h && !differs; y++ {
				for x := 0; x < w && !differs; x++ {
					differs = pixelAt(c.RGBA, w, x, y) != gat(left+x, top+y)
				}
			}
			if !differs {
				t.Errorf("case %q: bytes = the centred cut of gradient, want them turned", c.Name)
			}
		}},
		{"straighten-neg30-crop", func(t *testing.T, c parityCase) {
			wantSize(t, c, 30, 20)
		}},
		{"flip-rot90-straighten-3", func(t *testing.T, c parityCase) {
			w, h := imaging.StraightenFrame(48, 64, 3)
			wantSize(t, c, w, h)
		}},
		{"tone-40-25", func(t *testing.T, c parityCase) {
			wantPixels(t, c, 64, 48, toned(imaging.ToneLUT(40, 25)))
		}},
		{"tone-neg60-neg40", func(t *testing.T, c parityCase) {
			wantPixels(t, c, 64, 48, toned(imaging.ToneLUT(-60, -40)))
		}},
		{"whiten-plain-24", func(t *testing.T, c parityCase) {
			wantPixels(t, c, 64, 48, plain)
		}},
		{"whiten-gradient", func(t *testing.T, c parityCase) {
			wantPixels(t, c, 64, 48, gat)
		}},
		{"all-steps-plain", func(t *testing.T, c parityCase) {
			if !wantSize(t, c, 40, 54) {
				return
			}
			if p := pixelAt(c.RGBA, 40, 0, 0); p != white {
				t.Errorf("case %q: pixel (0, 0) = %v, want %v", c.Name, p, white)
			}
			if p := pixelAt(c.RGBA, 40, 39, 53); p != white {
				t.Errorf("case %q: pixel (39, 53) = %v, want %v", c.Name, p, white)
			}
			darkest := 255
			for i := 0; i < len(c.RGBA); i += 4 {
				darkest = min(darkest, int(c.RGBA[i]))
			}
			if darkest >= 100 {
				t.Errorf("case %q: darkest R = %d, want below 100", c.Name, darkest)
			}
		}},
		{"whiten-plain-alpha-24", func(t *testing.T, c parityCase) {
			wantPixels(t, c, 64, 48, plain)
		}},
	}
	for _, row := range rows {
		t.Run(row.name, func(t *testing.T) {
			c, ok := byName[row.name]
			if !ok {
				t.Fatalf("case %q is not in the file", row.name)
			}
			row.check(t, c)
		})
	}
}
