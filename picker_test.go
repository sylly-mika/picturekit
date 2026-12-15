package picturekit_test

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/color"
	"image/draw"
	"os"
	"slices"
	"testing"

	imaging "github.com/sylly-mika/picturekit"
)

const pickerPath = "testdata/picker-v1.json"

type pickerCase struct {
	Name   string `json:"name"`
	Widths []int  `json:"widths"`
	Want   int    `json:"want"`
	Expect int    `json:"expect"`
}

type pickerFile struct {
	Version int          `json:"version"`
	Cases   []pickerCase `json:"cases"`
}

func pickerRead(t *testing.T) pickerFile {
	t.Helper()
	data, err := os.ReadFile(pickerPath)
	if err != nil {
		t.Fatal(err)
	}
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	var f pickerFile
	if err := dec.Decode(&f); err != nil {
		t.Fatalf("decode %s: %v", pickerPath, err)
	}
	return f
}

type pickerCollector struct{ got []imaging.Rendition }

func (c *pickerCollector) PutRendition(ctx context.Context, r imaging.Rendition, data []byte) error {
	c.got = append(c.got, r)
	return nil
}

func TestPickRendition(t *testing.T) {
	for _, c := range pickerRead(t).Cases {
		t.Run(c.Name, func(t *testing.T) {
			if got := imaging.PickRendition(c.Widths, c.Want); got != c.Expect {
				t.Errorf("PickRendition(%v, %d) = %d, want %d", c.Widths, c.Want, got, c.Expect)
			}
		})
	}
	if got := imaging.PickRendition(nil, 480); got != 0 {
		t.Errorf("PickRendition(nil, 480) = %d, want 0", got)
	}
}

func TestPickerFileHoldsTheNamedCases(t *testing.T) {
	f := pickerRead(t)
	if f.Version != 1 {
		t.Fatalf("version = %d, want 1", f.Version)
	}
	var names []string
	for _, c := range f.Cases {
		names = append(names, c.Name)
		if c.Widths == nil {
			t.Errorf("case %q has null widths, want an array", c.Name)
		}
	}
	want := []string{
		"empty", "single-below-want", "single-equal-want", "single-above-want",
		"exact-step", "between-steps", "below-smallest", "above-largest",
		"want-zero", "want-negative", "source-width-between", "source-width-above-largest",
		"unsorted", "unsorted-above-largest", "duplicates-from-two-formats", "one-pixel-source",
		"negative-width-ignored", "zero-width-ignored", "only-non-positive-widths",
		"negative-want-and-non-positive-width", "width-above-65536-is-kept",
	}
	if !slices.Equal(names, want) {
		t.Errorf("case names = %v, want %v", names, want)
	}
}

func TestPickRenditionLeavesWidthsAlone(t *testing.T) {
	widths := []int{960, 160, 1920, 480}
	before := slices.Clone(widths)
	for _, c := range []struct{ want, expect int }{{500, 960}, {5000, 1920}, {100, 160}} {
		if got := imaging.PickRendition(widths, c.want); got != c.expect {
			t.Errorf("PickRendition(%v, %d) = %d, want %d", widths, c.want, got, c.expect)
		}
	}
	if !slices.Equal(widths, before) {
		t.Errorf("PickRendition changed widths to %v, want %v", widths, before)
	}
}

func TestPickRenditionOverStoredRenditions(t *testing.T) {
	src := image.NewNRGBA(image.Rect(0, 0, 700, 300))
	draw.Draw(src, src.Bounds(), &image.Uniform{C: color.NRGBA{R: 200, G: 80, B: 40, A: 255}}, image.Point{}, draw.Src)
	store := &pickerCollector{}
	if _, err := imaging.MakeRenditions(context.Background(), src, imaging.RenditionOptions{}, store); err != nil {
		t.Fatal(err)
	}
	if len(store.got) != 6 {
		t.Fatalf("stored %d renditions, want 6", len(store.got))
	}
	var widths []int
	for _, r := range store.got {
		widths = append(widths, r.Width)
	}
	for _, c := range []struct{ want, expect int }{
		{100, 160}, {160, 160}, {161, 480}, {480, 480},
		{481, 700}, {700, 700}, {701, 700}, {5000, 700},
	} {
		if got := imaging.PickRendition(widths, c.want); got != c.expect {
			t.Errorf("PickRendition(%v, %d) = %d, want %d", widths, c.want, got, c.expect)
		}
	}
}
