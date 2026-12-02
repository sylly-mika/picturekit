package picturekit_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"runtime"
	"slices"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

const goldenPath = "testdata/golden-v1.json"

// WHY: only the nodynamic build compiles golden_webp_test.go, which sets this; the WebP hashes come from the WASM encoder alone.
var goldenWebPBuild bool

var goldenHexPattern = regexp.MustCompile(`^[0-9a-f]{64}$`)

type goldenEdit struct {
	Orientation     int         `json:"orientation"`
	Rotation        int         `json:"rotation"`
	Crop            *parityCrop `json:"crop"`
	Flip            bool        `json:"flip"`
	Straighten      float64     `json:"straighten"`
	Brightness      int         `json:"brightness"`
	Contrast        int         `json:"contrast"`
	Whiten          bool        `json:"whiten"`
	WhitenTolerance int         `json:"whiten_tolerance"`
}

type goldenRendition struct {
	Width      int    `json:"width"`
	Height     int    `json:"height"`
	RGBASHA256 string `json:"rgba_sha256"`
	WebPSHA256 string `json:"webp_sha256"`
}

type goldenCase struct {
	Name       string            `json:"name"`
	Fixture    string            `json:"fixture"`
	Edit       goldenEdit        `json:"edit"`
	Width      int               `json:"width"`
	Height     int               `json:"height"`
	RGBASHA256 string            `json:"rgba_sha256"`
	Renditions []goldenRendition `json:"renditions"`
}

type goldenFile struct {
	Version int          `json:"version"`
	Cases   []goldenCase `json:"cases"`
}

func goldenFixture(name string) *image.NRGBA {
	switch name {
	case "gradient", "plain", "plain-alpha":
		return parityFixture(name)
	case "wide":
		img := image.NewNRGBA(image.Rect(0, 0, 2400, 1600))
		for y := 0; y < 1600; y++ {
			for x := 0; x < 2400; x++ {
				img.SetNRGBA(x, y, color.NRGBA{uint8((4 * x) % 256), uint8((5 * y) % 256), uint8((3 * (x + y)) % 256), 255})
			}
		}
		return img
	}
	panic("goldenFixture: unknown fixture " + name)
}

func goldenCases() []goldenCase {
	var cs []goldenCase
	for _, p := range parityCases() {
		cs = append(cs, goldenCase{
			Name:    p.Name,
			Fixture: p.Fixture,
			Edit: goldenEdit{
				Orientation:     1,
				Rotation:        p.Edit.Rotation,
				Crop:            p.Edit.Crop,
				Flip:            p.Edit.Flip,
				Straighten:      p.Edit.Straighten,
				Brightness:      p.Edit.Brightness,
				Contrast:        p.Edit.Contrast,
				Whiten:          p.Edit.WhitenBackground,
				WhitenTolerance: p.Edit.WhitenTolerance,
			},
		})
	}
	cs = append(cs,
		goldenCase{Name: "orientation-2", Fixture: "gradient", Edit: goldenEdit{Orientation: 2, WhitenTolerance: 24}},
		goldenCase{Name: "orientation-3", Fixture: "gradient", Edit: goldenEdit{Orientation: 3, WhitenTolerance: 24}},
		goldenCase{Name: "orientation-4", Fixture: "gradient", Edit: goldenEdit{Orientation: 4, WhitenTolerance: 24}},
		goldenCase{Name: "orientation-5", Fixture: "gradient", Edit: goldenEdit{Orientation: 5, WhitenTolerance: 24}},
		goldenCase{Name: "orientation-6", Fixture: "gradient", Edit: goldenEdit{Orientation: 6, WhitenTolerance: 24}},
		goldenCase{Name: "orientation-7", Fixture: "gradient", Edit: goldenEdit{Orientation: 7, WhitenTolerance: 24}},
		goldenCase{Name: "orientation-8", Fixture: "gradient", Edit: goldenEdit{Orientation: 8, WhitenTolerance: 24}},
		goldenCase{Name: "brightness-neg100", Fixture: "gradient", Edit: goldenEdit{Orientation: 1, Brightness: -100, WhitenTolerance: 24}},
		goldenCase{Name: "brightness-100", Fixture: "gradient", Edit: goldenEdit{Orientation: 1, Brightness: 100, WhitenTolerance: 24}},
		goldenCase{Name: "contrast-neg100", Fixture: "gradient", Edit: goldenEdit{Orientation: 1, Contrast: -100, WhitenTolerance: 24}},
		goldenCase{Name: "contrast-100", Fixture: "gradient", Edit: goldenEdit{Orientation: 1, Contrast: 100, WhitenTolerance: 24}},
		goldenCase{Name: "whiten-plain-4", Fixture: "plain", Edit: goldenEdit{Orientation: 1, Whiten: true, WhitenTolerance: 4}},
		goldenCase{Name: "whiten-plain-64", Fixture: "plain", Edit: goldenEdit{Orientation: 1, Whiten: true, WhitenTolerance: 64}},
		goldenCase{Name: "straighten-neg45", Fixture: "gradient", Edit: goldenEdit{Orientation: 1, Straighten: -45, WhitenTolerance: 24}},
		goldenCase{Name: "straighten-45", Fixture: "gradient", Edit: goldenEdit{Orientation: 1, Straighten: 45, WhitenTolerance: 24}},
		goldenCase{Name: "fit-gradient", Fixture: "gradient", Edit: goldenEdit{Orientation: 1, Crop: &parityCrop{Left: 0, Top: -8, Width: 64, Height: 64}, WhitenTolerance: 24}},
		goldenCase{Name: "fit-plain-alpha", Fixture: "plain-alpha", Edit: goldenEdit{Orientation: 1, Crop: &parityCrop{Left: -16, Top: 0, Width: 96, Height: 48}, WhitenTolerance: 24}},
		goldenCase{Name: "wide", Fixture: "wide", Edit: goldenEdit{Orientation: 1, WhitenTolerance: 24}},
		goldenCase{Name: "wide-crop-straighten-tone", Fixture: "wide", Edit: goldenEdit{Orientation: 1, Crop: &parityCrop{Left: 100, Top: 80, Width: 2000, Height: 1200}, Straighten: 3, Brightness: 20, Contrast: -15, WhitenTolerance: 24}},
	)
	return cs
}

func goldenHash(img image.Image) string {
	var pix []byte
	if n, ok := img.(*image.NRGBA); ok && n.Bounds().Min == (image.Point{}) && n.Stride == 4*n.Bounds().Dx() {
		pix = n.Pix[:4*n.Bounds().Dx()*n.Bounds().Dy()]
	} else {
		pix = parityTight(img).Pix
	}
	sum := sha256.Sum256(pix)
	return hex.EncodeToString(sum[:])
}

func goldenWebPHash(name string, w int, img image.Image) (string, error) {
	var first, second bytes.Buffer
	if err := imaging.EncodeWebP(&first, img); err != nil {
		return "", fmt.Errorf("golden: case %q width %d: %w", name, w, err)
	}
	if err := imaging.EncodeWebP(&second, img); err != nil {
		return "", fmt.Errorf("golden: case %q width %d: %w", name, w, err)
	}
	if !bytes.Equal(first.Bytes(), second.Bytes()) {
		return "", fmt.Errorf("golden: case %q width %d: two WebP encodes differ", name, w)
	}
	sum := sha256.Sum256(first.Bytes())
	return hex.EncodeToString(sum[:]), nil
}

func goldenBuild(withWebP bool) (goldenFile, error) {
	f := goldenFile{Version: 1}
	for _, c := range goldenCases() {
		e := c.Edit
		edit := imaging.Edit{
			Orientation:     e.Orientation,
			Rotation:        e.Rotation,
			Flip:            e.Flip,
			Straighten:      e.Straighten,
			Brightness:      e.Brightness,
			Contrast:        e.Contrast,
			Whiten:          e.Whiten,
			WhitenTolerance: e.WhitenTolerance,
		}
		if e.Crop != nil {
			r := image.Rect(e.Crop.Left, e.Crop.Top, e.Crop.Left+e.Crop.Width, e.Crop.Top+e.Crop.Height)
			edit.Crop = &r
		}
		out := imaging.Render(goldenFixture(c.Fixture), edit)
		b := out.Bounds()
		c.Width, c.Height = b.Dx(), b.Dy()
		c.RGBASHA256 = goldenHash(out)
		for _, w := range imaging.RenditionWidths(c.Width) {
			r := imaging.Resize(out, w)
			rb := r.Bounds()
			rend := goldenRendition{Width: rb.Dx(), Height: rb.Dy(), RGBASHA256: goldenHash(r)}
			if withWebP {
				h, err := goldenWebPHash(c.Name, w, r)
				if err != nil {
					return goldenFile{}, err
				}
				rend.WebPSHA256 = h
			}
			c.Renditions = append(c.Renditions, rend)
		}
		f.Cases = append(f.Cases, c)
	}
	return f, nil
}

func goldenEncode(f goldenFile) ([]byte, error) {
	raw, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return nil, err
	}
	return append(raw, '\n'), nil
}

func goldenWrite(path string) error {
	if !goldenWebPBuild {
		return errors.New("golden: write the file with -tags nodynamic so each rendition's WebP hash is recorded")
	}
	if runtime.GOARCH != "amd64" {
		return fmt.Errorf("golden: exact goldens are recorded on amd64, not %s", runtime.GOARCH)
	}
	f, err := goldenBuild(true)
	if err != nil {
		return err
	}
	raw, err := goldenEncode(f)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, raw, 0o644)
}

func goldenRead(t *testing.T) (goldenFile, []byte) {
	t.Helper()
	raw, err := os.ReadFile(goldenPath)
	if err != nil {
		t.Fatalf("read %s: %v; run go test -tags nodynamic -count=1 -run '^TestGoldenFileMatchesTodaysPipeline$' -update ./internal/imaging/", goldenPath, err)
	}
	var f goldenFile
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&f); err != nil {
		t.Fatalf("decode %s: %v", goldenPath, err)
	}
	return f, raw
}

func goldenEditText(e goldenEdit) string {
	crop := "none"
	if e.Crop != nil {
		crop = fmt.Sprintf("%+v", *e.Crop)
	}
	e.Crop = nil
	return fmt.Sprintf("%+v crop %s", e, crop)
}

func goldenDiff(t *testing.T, name, field string, got, want any) {
	t.Helper()
	if !reflect.DeepEqual(got, want) {
		t.Errorf("case %q: %s in the file is %v, today's code gives %v", name, field, got, want)
	}
}

func goldenCheckHex(t *testing.T, name, field, got string) {
	t.Helper()
	if !goldenHexPattern.MatchString(got) {
		t.Errorf("case %q: %s in the file is %q, want 64 lowercase hex digits", name, field, got)
	}
}

func goldenCheckNames(t *testing.T, f goldenFile) {
	t.Helper()
	var got, want []string
	for _, c := range f.Cases {
		got = append(got, c.Name)
	}
	for _, c := range goldenCases() {
		want = append(want, c.Name)
	}
	if !slices.Equal(got, want) {
		t.Fatalf("cases in the file are %v, today's list is %v", got, want)
	}
}

func goldenWidths(rs []goldenRendition) []int {
	var out []int
	for _, r := range rs {
		out = append(out, r.Width)
	}
	return out
}

func TestGoldenFileHoldsEveryNamedCase(t *testing.T) {
	if *parityUpdate {
		t.Skip("the generator is writing " + goldenPath)
	}
	f, _ := goldenRead(t)
	if f.Version != 1 {
		t.Fatalf("version in the file is %d, today's version is 1", f.Version)
	}
	goldenCheckNames(t, f)
	today := goldenCases()
	sizes := map[string][2]int{
		"fit-gradient":              {64, 64},
		"fit-plain-alpha":           {96, 48},
		"orientation-5":             {48, 64},
		"orientation-6":             {48, 64},
		"orientation-7":             {48, 64},
		"orientation-8":             {48, 64},
		"wide":                      {2400, 1600},
		"wide-crop-straighten-tone": {2000, 1200},
	}
	for i, c := range f.Cases {
		t.Run(c.Name, func(t *testing.T) {
			goldenDiff(t, c.Name, "fixture", c.Fixture, today[i].Fixture)
			goldenDiff(t, c.Name, "edit", goldenEditText(c.Edit), goldenEditText(today[i].Edit))
			if want, ok := sizes[c.Name]; ok {
				goldenDiff(t, c.Name, "size", [2]int{c.Width, c.Height}, want)
			}
			goldenCheckHex(t, c.Name, "rgba_sha256", c.RGBASHA256)
			widths := imaging.RenditionWidths(c.Width)
			if c.Name == "wide" || c.Name == "wide-crop-straighten-tone" {
				goldenDiff(t, c.Name, "rendition widths", goldenWidths(c.Renditions), []int{160, 480, 960, 1920})
			}
			goldenDiff(t, c.Name, "renditions", len(c.Renditions), len(widths))
			for j := range min(len(c.Renditions), len(widths)) {
				r := c.Renditions[j]
				goldenDiff(t, c.Name, fmt.Sprintf("rendition %d width", j), r.Width, widths[j])
				goldenCheckHex(t, c.Name, fmt.Sprintf("rendition %d rgba_sha256", j), r.RGBASHA256)
				goldenCheckHex(t, c.Name, fmt.Sprintf("rendition %d webp_sha256", j), r.WebPSHA256)
			}
		})
	}
}

func TestGoldenFileMatchesTodaysPipeline(t *testing.T) {
	if runtime.GOARCH != "amd64" {
		t.Skip("exact goldens are recorded on amd64; the parity test bounds other architectures")
	}
	if *parityUpdate {
		if err := goldenWrite(goldenPath); err != nil {
			t.Fatal(err)
		}
		t.Logf("wrote %s", goldenPath)
		return
	}
	f, _ := goldenRead(t)
	goldenCheckNames(t, f)
	today, err := goldenBuild(false)
	if err != nil {
		t.Fatal(err)
	}
	for i, c := range today.Cases {
		want := f.Cases[i]
		t.Run(c.Name, func(t *testing.T) {
			goldenDiff(t, c.Name, "fixture", want.Fixture, c.Fixture)
			goldenDiff(t, c.Name, "edit", goldenEditText(want.Edit), goldenEditText(c.Edit))
			goldenDiff(t, c.Name, "size", [2]int{want.Width, want.Height}, [2]int{c.Width, c.Height})
			goldenDiff(t, c.Name, "rgba_sha256", want.RGBASHA256, c.RGBASHA256)
			goldenDiff(t, c.Name, "renditions", len(want.Renditions), len(c.Renditions))
			for j := range min(len(want.Renditions), len(c.Renditions)) {
				goldenDiff(t, c.Name, fmt.Sprintf("rendition %d size", j),
					[2]int{want.Renditions[j].Width, want.Renditions[j].Height},
					[2]int{c.Renditions[j].Width, c.Renditions[j].Height})
				goldenDiff(t, c.Name, fmt.Sprintf("rendition %d rgba_sha256", j),
					want.Renditions[j].RGBASHA256, c.Renditions[j].RGBASHA256)
			}
		})
	}
}

func TestGoldenGeneratorWritesOnlyInTheWasmBuild(t *testing.T) {
	if goldenWebPBuild {
		t.Skip("the nodynamic build writes the file")
	}
	path := filepath.Join(t.TempDir(), "testdata", "golden-v1.json")
	const want = "golden: write the file with -tags nodynamic so each rendition's WebP hash is recorded"
	if err := goldenWrite(path); err == nil || err.Error() != want {
		t.Fatalf("goldenWrite returned %v, want %s", err, want)
	}
	if _, err := os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("goldenWrite left %s behind: stat returned %v", path, err)
	}
}
