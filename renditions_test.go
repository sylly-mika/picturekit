package picturekit_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"slices"
	"testing"
	"time"

	imaging "github.com/sylly-mika/picturekit"
)

type renditionsCtxKey struct{}

type renditionsPut struct {
	r        imaging.Rendition
	data     []byte
	ctxValue any
}

type renditionsStore struct {
	puts   []renditionsPut
	calls  int
	failAt int
	err    error
	onPut  func(n int)
}

func (s *renditionsStore) PutRendition(ctx context.Context, r imaging.Rendition, data []byte) error {
	s.calls++
	if s.failAt == s.calls {
		return s.err
	}
	s.puts = append(s.puts, renditionsPut{r, data, ctx.Value(renditionsCtxKey{})})
	if s.onPut != nil {
		s.onPut(len(s.puts))
	}
	return nil
}

func renditionsSource(w, h int) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetNRGBA(x, y, color.NRGBA{uint8(4 * x), uint8(5 * y), uint8(3 * (x + y)), 255})
		}
	}
	return img
}

func renditionsTuples(rs []imaging.Rendition) []string {
	out := make([]string, 0, len(rs))
	for _, r := range rs {
		out = append(out, fmt.Sprintf("%dx%d %s", r.Width, r.Height, r.Format))
	}
	return out
}

func renditionsHex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func renditionsStubWith(text string) func(io.Writer, image.Image) error {
	return func(w io.Writer, _ image.Image) error {
		_, err := io.WriteString(w, text)
		return err
	}
}

func renditionsStubEncoders() map[imaging.RenditionFormat]func(io.Writer, image.Image) error {
	return map[imaging.RenditionFormat]func(io.Writer, image.Image) error{
		imaging.FormatWebP: renditionsStubWith("stub-webp"),
		imaging.FormatJPEG: renditionsStubWith("stub-jpg"),
	}
}

func renditionsCountCalls(calls *int, encode func(io.Writer, image.Image) error) func(io.Writer, image.Image) error {
	return func(w io.Writer, src image.Image) error {
		*calls++
		return encode(w, src)
	}
}

func TestMakeRenditionsStoresTheDefaultSetInOrder(t *testing.T) {
	store := &renditionsStore{}
	got, err := imaging.MakeRenditions(context.Background(), renditionsSource(700, 300), imaging.RenditionOptions{}, store)
	if err != nil {
		t.Fatalf("MakeRenditions: %v", err)
	}
	want := []string{"160x69 webp", "160x69 jpg", "480x206 webp", "480x206 jpg", "700x300 webp", "700x300 jpg"}
	if tuples := renditionsTuples(got); !slices.Equal(tuples, want) {
		t.Fatalf("renditions = %v, want %v", tuples, want)
	}
	if len(store.puts) != len(got) {
		t.Fatalf("store got %d puts, want %d", len(store.puts), len(got))
	}
	for i, p := range store.puts {
		if p.r != got[i] {
			t.Errorf("put %d record = %+v, want %+v", i, p.r, got[i])
		}
		if p.r.Size != int64(len(p.data)) || p.r.Size <= 0 {
			t.Errorf("put %d Size = %d, data has %d bytes", i, p.r.Size, len(p.data))
		}
		if p.r.SHA256 != renditionsHex(p.data) {
			t.Errorf("put %d SHA256 = %s, want the hash of its data", i, p.r.SHA256)
		}
		switch p.r.Format {
		case imaging.FormatWebP:
			img, err := imaging.DecodeWebP(bytes.NewReader(p.data))
			if err != nil {
				t.Fatalf("put %d: DecodeWebP: %v", i, err)
			}
			if img.Bounds().Dx() != p.r.Width || img.Bounds().Dy() != p.r.Height {
				t.Errorf("put %d webp decodes to %v, want %dx%d", i, img.Bounds(), p.r.Width, p.r.Height)
			}
		case imaging.FormatJPEG:
			cfg, err := jpeg.DecodeConfig(bytes.NewReader(p.data))
			if err != nil {
				t.Fatalf("put %d: jpeg.DecodeConfig: %v", i, err)
			}
			if cfg.Width != p.r.Width || cfg.Height != p.r.Height {
				t.Errorf("put %d jpg decodes to %dx%d, want %dx%d", i, cfg.Width, cfg.Height, p.r.Width, p.r.Height)
			}
		default:
			t.Errorf("put %d has format %q", i, p.r.Format)
		}
	}
}

func TestMakeRenditionsMakesTheWidthsOfTheSource(t *testing.T) {
	cases := []struct {
		width int
		want  []int
	}{
		{100, []int{100}},
		{160, []int{160}},
		{161, []int{160, 161}},
		{480, []int{160, 480}},
		{481, []int{160, 480, 481}},
		{1919, []int{160, 480, 960, 1919}},
		{1920, []int{160, 480, 960, 1920}},
		{2400, []int{160, 480, 960, 1920}},
	}
	for _, c := range cases {
		store := &renditionsStore{}
		opts := imaging.RenditionOptions{Formats: []imaging.RenditionFormat{imaging.FormatJPEG}}
		got, err := imaging.MakeRenditions(context.Background(), renditionsSource(c.width, 2), opts, store)
		if err != nil {
			t.Fatalf("source %d wide: MakeRenditions: %v", c.width, err)
		}
		var widths []int
		for _, r := range got {
			widths = append(widths, r.Width)
			if r.Format != imaging.FormatJPEG {
				t.Errorf("source %d wide: format %q, want jpg", c.width, r.Format)
			}
		}
		if !slices.Equal(widths, c.want) {
			t.Errorf("source %d wide: widths = %v, want %v", c.width, widths, c.want)
		}
	}
}

func TestMakeRenditionsReadsTheSourceFromItsBounds(t *testing.T) {
	src := renditionsSource(800, 400).SubImage(image.Rect(50, 40, 750, 340))
	opts := imaging.RenditionOptions{Formats: []imaging.RenditionFormat{imaging.FormatJPEG}}
	got, err := imaging.MakeRenditions(context.Background(), src, opts, &renditionsStore{})
	if err != nil {
		t.Fatalf("MakeRenditions: %v", err)
	}
	want := []string{"160x69 jpg", "480x206 jpg", "700x300 jpg"}
	if tuples := renditionsTuples(got); !slices.Equal(tuples, want) {
		t.Fatalf("renditions = %v, want %v", tuples, want)
	}
}

func TestMakeRenditionsResizesOncePerWidthAndSharesItAcrossFormats(t *testing.T) {
	var calls []string
	var pics []*image.NRGBA
	record := func(name, text string) func(io.Writer, image.Image) error {
		return func(w io.Writer, img image.Image) error {
			p, ok := img.(*image.NRGBA)
			if !ok {
				return fmt.Errorf("%s got %T, want *image.NRGBA", name, img)
			}
			calls = append(calls, name)
			pics = append(pics, p)
			_, err := io.WriteString(w, text)
			return err
		}
	}
	opts := imaging.RenditionOptions{
		Formats: []imaging.RenditionFormat{imaging.FormatJPEG, imaging.FormatWebP},
		Encode: map[imaging.RenditionFormat]func(io.Writer, image.Image) error{
			imaging.FormatJPEG: record("jpg", "bytes-jpg"),
			imaging.FormatWebP: record("webp", "bytes-webp"),
		},
	}
	store := &renditionsStore{}
	got, err := imaging.MakeRenditions(context.Background(), renditionsSource(700, 300), opts, store)
	if err != nil {
		t.Fatalf("MakeRenditions: %v", err)
	}
	wantCalls := []string{"jpg", "webp", "jpg", "webp", "jpg", "webp"}
	if !slices.Equal(calls, wantCalls) {
		t.Fatalf("encoder calls = %v, want %v", calls, wantCalls)
	}
	if len(pics) != 6 {
		t.Fatalf("encoders got %d pictures, want 6", len(pics))
	}
	for i := 0; i < 6; i += 2 {
		if pics[i] != pics[i+1] {
			t.Errorf("width %d: the two formats got different pictures", i/2)
		}
	}
	if pics[0] == pics[2] || pics[2] == pics[4] || pics[0] == pics[4] {
		t.Errorf("the three widths share a picture")
	}
	wantSizes := []image.Point{{160, 69}, {480, 206}, {700, 300}}
	for i, size := range wantSizes {
		if b := pics[2*i].Bounds(); b.Dx() != size.X || b.Dy() != size.Y {
			t.Errorf("width %d picture is %v, want %v", i, b, size)
		}
	}
	wantTuples := []string{"160x69 jpg", "160x69 webp", "480x206 jpg", "480x206 webp", "700x300 jpg", "700x300 webp"}
	if tuples := renditionsTuples(got); !slices.Equal(tuples, wantTuples) {
		t.Errorf("renditions = %v, want %v", tuples, wantTuples)
	}
	for i, p := range store.puts {
		want := "bytes-jpg"
		if i%2 == 1 {
			want = "bytes-webp"
		}
		if string(p.data) != want {
			t.Errorf("put %d data = %q, want %q", i, p.data, want)
		}
	}
}

func TestMakeRenditionsUsesTheEncodersOfTheEncodeMap(t *testing.T) {
	t.Run("a custom JPEG encoder beside the built-in WebP", func(t *testing.T) {
		opts := imaging.RenditionOptions{
			Formats: []imaging.RenditionFormat{imaging.FormatJPEG, imaging.FormatWebP},
			Encode:  map[imaging.RenditionFormat]func(io.Writer, image.Image) error{imaging.FormatJPEG: renditionsStubWith("custom-jpg")},
		}
		store := &renditionsStore{}
		got, err := imaging.MakeRenditions(context.Background(), renditionsSource(100, 50), opts, store)
		if err != nil {
			t.Fatalf("MakeRenditions: %v", err)
		}
		if tuples := renditionsTuples(got); !slices.Equal(tuples, []string{"100x50 jpg", "100x50 webp"}) {
			t.Fatalf("renditions = %v", tuples)
		}
		if len(store.puts) != 2 {
			t.Fatalf("store got %d puts, want 2", len(store.puts))
		}
		jpg := store.puts[0]
		if string(jpg.data) != "custom-jpg" || jpg.r.Size != 10 || jpg.r.SHA256 != renditionsHex([]byte("custom-jpg")) {
			t.Errorf("custom put = %q size %d sha %s", jpg.data, jpg.r.Size, jpg.r.SHA256)
		}
		webp := store.puts[1].data
		if len(webp) < 12 || !bytes.Equal(webp[0:4], []byte("RIFF")) || !bytes.Equal(webp[8:12], []byte("WEBP")) {
			t.Errorf("built-in webp put is not a WebP: %q", webp)
		}
	})
	t.Run("a custom AVIF encoder", func(t *testing.T) {
		opts := imaging.RenditionOptions{
			Formats: []imaging.RenditionFormat{imaging.FormatAVIF},
			Encode:  map[imaging.RenditionFormat]func(io.Writer, image.Image) error{imaging.FormatAVIF: renditionsStubWith("avif-bytes")},
		}
		store := &renditionsStore{}
		got, err := imaging.MakeRenditions(context.Background(), renditionsSource(100, 50), opts, store)
		if err != nil {
			t.Fatalf("MakeRenditions: %v", err)
		}
		if tuples := renditionsTuples(got); !slices.Equal(tuples, []string{"100x50 avif"}) {
			t.Fatalf("renditions = %v", tuples)
		}
		if len(store.puts) != 1 || string(store.puts[0].data) != "avif-bytes" {
			t.Errorf("store puts = %+v, want one avif-bytes", store.puts)
		}
	})
}

func TestMakeRenditionsLeavesTheCallersOptionsAlone(t *testing.T) {
	t.Run("nil map and nil formats", func(t *testing.T) {
		store := &renditionsStore{}
		got, err := imaging.MakeRenditions(context.Background(), renditionsSource(100, 50), imaging.RenditionOptions{}, store)
		if err != nil {
			t.Fatalf("MakeRenditions: %v", err)
		}
		if tuples := renditionsTuples(got); !slices.Equal(tuples, []string{"100x50 webp", "100x50 jpg"}) {
			t.Fatalf("renditions = %v", tuples)
		}
		if !bytes.HasPrefix(store.puts[0].data, []byte("RIFF")) {
			t.Errorf("webp data does not start RIFF")
		}
		if !bytes.HasPrefix(store.puts[1].data, []byte{0xff, 0xd8}) {
			t.Errorf("jpg data does not start ff d8")
		}
	})
	t.Run("nil entries in a given map", func(t *testing.T) {
		enc := map[imaging.RenditionFormat]func(io.Writer, image.Image) error{
			imaging.FormatWebP: nil,
			imaging.FormatJPEG: nil,
		}
		opts := imaging.RenditionOptions{Encode: enc}
		store := &renditionsStore{}
		got, err := imaging.MakeRenditions(context.Background(), renditionsSource(100, 50), opts, store)
		if err != nil {
			t.Fatalf("MakeRenditions: %v", err)
		}
		if tuples := renditionsTuples(got); !slices.Equal(tuples, []string{"100x50 webp", "100x50 jpg"}) {
			t.Fatalf("renditions = %v", tuples)
		}
		if !bytes.HasPrefix(store.puts[0].data, []byte("RIFF")) {
			t.Errorf("webp data does not start RIFF")
		}
		if !bytes.HasPrefix(store.puts[1].data, []byte{0xff, 0xd8}) {
			t.Errorf("jpg data does not start ff d8")
		}
		if len(enc) != 2 || enc[imaging.FormatWebP] != nil || enc[imaging.FormatJPEG] != nil {
			t.Errorf("the caller's map changed: %d entries", len(enc))
		}
	})
}

func TestMakeRenditionsRefusesBeforeStoringAnything(t *testing.T) {
	empty := "picturekit: make renditions: the source picture is empty"
	cases := []struct {
		name  string
		src   image.Image
		store bool
		opts  imaging.RenditionOptions
		text  string
		noEnc bool
	}{
		{name: "nil source", store: true, text: empty},
		{name: "zero height", src: image.NewNRGBA(image.Rect(0, 0, 0, 7)), store: true, text: empty},
		{name: "zero width", src: image.NewNRGBA(image.Rect(0, 0, 7, 0)), store: true, text: empty},
		{name: "nil source and nil store", text: empty},
		{name: "nil store", src: renditionsSource(100, 50), text: "picturekit: make renditions: no store"},
		{name: "nil store and empty formats", src: renditionsSource(100, 50), opts: imaging.RenditionOptions{Formats: []imaging.RenditionFormat{}}, text: "picturekit: make renditions: no store"},
		{name: "empty formats", src: renditionsSource(100, 50), store: true, opts: imaging.RenditionOptions{Formats: []imaging.RenditionFormat{}}, text: "picturekit: make renditions: no formats"},
		{name: "webp listed twice", src: renditionsSource(100, 50), store: true, opts: imaging.RenditionOptions{Formats: []imaging.RenditionFormat{imaging.FormatWebP, imaging.FormatJPEG, imaging.FormatWebP}}, text: `picturekit: make renditions: format "webp" listed twice`},
		{name: "avif listed twice", src: renditionsSource(100, 50), store: true, opts: imaging.RenditionOptions{Formats: []imaging.RenditionFormat{imaging.FormatAVIF, imaging.FormatAVIF}}, text: `picturekit: make renditions: format "avif" listed twice`},
		{name: "avif without an encoder", src: renditionsSource(100, 50), store: true, opts: imaging.RenditionOptions{Formats: []imaging.RenditionFormat{imaging.FormatAVIF}}, text: `picturekit: no encoder for this rendition format: "avif"`, noEnc: true},
		{name: "avif with a nil encoder", src: renditionsSource(100, 50), store: true, opts: imaging.RenditionOptions{Formats: []imaging.RenditionFormat{imaging.FormatAVIF}, Encode: map[imaging.RenditionFormat]func(io.Writer, image.Image) error{imaging.FormatAVIF: nil}}, text: `picturekit: no encoder for this rendition format: "avif"`, noEnc: true},
		{name: "png after webp", src: renditionsSource(100, 50), store: true, opts: imaging.RenditionOptions{Formats: []imaging.RenditionFormat{imaging.FormatWebP, "png"}}, text: `picturekit: no encoder for this rendition format: "png"`, noEnc: true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			store := &renditionsStore{}
			var st imaging.RenditionStore
			if c.store {
				st = store
			}
			got, err := imaging.MakeRenditions(context.Background(), c.src, c.opts, st)
			if err == nil {
				t.Fatalf("MakeRenditions returned no error, want %q", c.text)
			}
			if got != nil {
				t.Errorf("renditions = %v, want nil", renditionsTuples(got))
			}
			if err.Error() != c.text {
				t.Errorf("error = %q, want %q", err.Error(), c.text)
			}
			if store.calls != 0 {
				t.Errorf("store was called %d times, want 0", store.calls)
			}
			if errors.Is(err, imaging.ErrNoEncoder) != c.noEnc {
				t.Errorf("errors.Is(err, ErrNoEncoder) = %t, want %t", !c.noEnc, c.noEnc)
			}
		})
	}
}

func TestMakeRenditionsStopsAtTheFirstStoreError(t *testing.T) {
	diskFull := errors.New("disk full")
	cases := []struct {
		failAt int
		tuples []string
		text   string
		calls  int
	}{
		{1, nil, "picturekit: store the webp rendition at width 160: disk full", 1},
		{3, []string{"160x69 webp", "160x69 jpg"}, "picturekit: store the webp rendition at width 480: disk full", 3},
	}
	for _, c := range cases {
		store := &renditionsStore{failAt: c.failAt, err: diskFull}
		opts := imaging.RenditionOptions{Encode: renditionsStubEncoders()}
		got, err := imaging.MakeRenditions(context.Background(), renditionsSource(700, 300), opts, store)
		if err == nil {
			t.Fatalf("failAt %d: MakeRenditions returned no error", c.failAt)
		}
		if err.Error() != c.text {
			t.Errorf("failAt %d: error = %q, want %q", c.failAt, err.Error(), c.text)
		}
		if !errors.Is(err, diskFull) {
			t.Errorf("failAt %d: errors.Is(err, disk full) is false", c.failAt)
		}
		if tuples := renditionsTuples(got); !slices.Equal(tuples, c.tuples) {
			t.Errorf("failAt %d: renditions = %v, want %v", c.failAt, tuples, c.tuples)
		}
		if len(store.puts) != len(got) {
			t.Fatalf("failAt %d: store holds %d puts, returned %d renditions", c.failAt, len(store.puts), len(got))
		}
		for i, p := range store.puts {
			if p.r != got[i] {
				t.Errorf("failAt %d: put %d record = %+v, want %+v", c.failAt, i, p.r, got[i])
			}
		}
		if store.calls != c.calls {
			t.Errorf("failAt %d: store calls = %d, want %d", c.failAt, store.calls, c.calls)
		}
	}
}

func TestMakeRenditionsStoresNothingOfAFailedEncode(t *testing.T) {
	boom := errors.New("boom")
	t.Run("the first encode fails", func(t *testing.T) {
		opts := imaging.RenditionOptions{Encode: map[imaging.RenditionFormat]func(io.Writer, image.Image) error{
			imaging.FormatWebP: func(w io.Writer, _ image.Image) error {
				if _, err := io.WriteString(w, "par"); err != nil {
					return err
				}
				return boom
			},
			imaging.FormatJPEG: renditionsStubWith("stub-jpg"),
		}}
		store := &renditionsStore{}
		got, err := imaging.MakeRenditions(context.Background(), renditionsSource(700, 300), opts, store)
		if len(got) != 0 {
			t.Errorf("renditions = %v, want none", renditionsTuples(got))
		}
		if store.calls != 0 {
			t.Errorf("store calls = %d, want 0", store.calls)
		}
		if err == nil || err.Error() != "picturekit: encode the webp rendition at width 160: boom" {
			t.Errorf("error = %v", err)
		}
		if !errors.Is(err, boom) {
			t.Errorf("errors.Is(err, boom) is false")
		}
	})
	t.Run("a later encode fails", func(t *testing.T) {
		opts := imaging.RenditionOptions{Encode: map[imaging.RenditionFormat]func(io.Writer, image.Image) error{
			imaging.FormatWebP: renditionsStubWith("stub-webp"),
			imaging.FormatJPEG: func(w io.Writer, img image.Image) error {
				if img.Bounds().Dx() == 480 {
					if _, err := io.WriteString(w, "par"); err != nil {
						return err
					}
					return boom
				}
				_, err := io.WriteString(w, "stub-jpg")
				return err
			},
		}}
		store := &renditionsStore{}
		got, err := imaging.MakeRenditions(context.Background(), renditionsSource(700, 300), opts, store)
		want := []string{"160x69 webp", "160x69 jpg", "480x206 webp"}
		if tuples := renditionsTuples(got); !slices.Equal(tuples, want) {
			t.Errorf("renditions = %v, want %v", tuples, want)
		}
		if store.calls != 3 {
			t.Errorf("store calls = %d, want 3", store.calls)
		}
		if len(store.puts) != 3 {
			t.Fatalf("store holds %d puts, want 3", len(store.puts))
		}
		for i, text := range []string{"stub-webp", "stub-jpg", "stub-webp"} {
			if string(store.puts[i].data) != text {
				t.Errorf("put %d data = %q, want %q", i, store.puts[i].data, text)
			}
		}
		if err == nil || err.Error() != "picturekit: encode the jpg rendition at width 480: boom" {
			t.Errorf("error = %v", err)
		}
		if !errors.Is(err, boom) {
			t.Errorf("errors.Is(err, boom) is false")
		}
	})
}

func TestMakeRenditionsRefusesAnEncoderThatWritesNothing(t *testing.T) {
	empty := func(io.Writer, image.Image) error { return nil }
	t.Run("webp writes nothing", func(t *testing.T) {
		opts := imaging.RenditionOptions{Encode: map[imaging.RenditionFormat]func(io.Writer, image.Image) error{
			imaging.FormatWebP: empty,
			imaging.FormatJPEG: renditionsStubWith("stub-jpg"),
		}}
		store := &renditionsStore{}
		got, err := imaging.MakeRenditions(context.Background(), renditionsSource(700, 300), opts, store)
		if len(got) != 0 {
			t.Errorf("renditions = %v, want none", renditionsTuples(got))
		}
		if store.calls != 0 {
			t.Errorf("store calls = %d, want 0", store.calls)
		}
		if err == nil || err.Error() != "picturekit: encode the webp rendition at width 160: the encoder wrote no bytes" {
			t.Errorf("error = %v", err)
		}
	})
	t.Run("jpg writes nothing", func(t *testing.T) {
		opts := imaging.RenditionOptions{Encode: map[imaging.RenditionFormat]func(io.Writer, image.Image) error{
			imaging.FormatWebP: renditionsStubWith("stub-webp"),
			imaging.FormatJPEG: empty,
		}}
		store := &renditionsStore{}
		got, err := imaging.MakeRenditions(context.Background(), renditionsSource(700, 300), opts, store)
		if tuples := renditionsTuples(got); !slices.Equal(tuples, []string{"160x69 webp"}) {
			t.Errorf("renditions = %v, want [160x69 webp]", tuples)
		}
		if store.calls != 1 {
			t.Errorf("store calls = %d, want 1", store.calls)
		}
		if err == nil || err.Error() != "picturekit: encode the jpg rendition at width 160: the encoder wrote no bytes" {
			t.Errorf("error = %v", err)
		}
	})
}

func TestMakeRenditionsStopsBeforeTheFirstWidthOnAnEndedContext(t *testing.T) {
	cancelled, cancel := context.WithCancel(context.Background())
	cancel()
	deadline, cancelDeadline := context.WithDeadline(context.Background(), time.Now().Add(-time.Minute))
	defer cancelDeadline()
	cases := []struct {
		name string
		ctx  context.Context
		text string
		want error
	}{
		{"cancelled", cancelled, "picturekit: make renditions: context canceled", context.Canceled},
		{"deadline passed", deadline, "picturekit: make renditions: context deadline exceeded", context.DeadlineExceeded},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			store := &renditionsStore{}
			encodes := 0
			encoders := renditionsStubEncoders()
			for format, encode := range encoders {
				encoders[format] = renditionsCountCalls(&encodes, encode)
			}
			opts := imaging.RenditionOptions{Encode: encoders}
			got, err := imaging.MakeRenditions(c.ctx, renditionsSource(700, 300), opts, store)
			if got == nil {
				t.Errorf("renditions = nil, want an empty slice")
			}
			if len(got) != 0 {
				t.Errorf("renditions = %v, want none", renditionsTuples(got))
			}
			if encodes != 0 {
				t.Errorf("encoder calls = %d, want 0", encodes)
			}
			if store.calls != 0 {
				t.Errorf("store calls = %d, want 0", store.calls)
			}
			if err == nil || err.Error() != c.text {
				t.Errorf("error = %v, want %q", err, c.text)
			}
			if !errors.Is(err, c.want) {
				t.Errorf("errors.Is(err, %v) is false", c.want)
			}
		})
	}
}

func TestMakeRenditionsFinishesTheFormatsOfAWidthBeforeItStops(t *testing.T) {
	cases := []struct {
		stopAt int
		tuples []string
		calls  int
	}{
		{1, []string{"160x69 webp", "160x69 jpg"}, 2},
		{3, []string{"160x69 webp", "160x69 jpg", "480x206 webp", "480x206 jpg"}, 4},
	}
	for _, c := range cases {
		t.Run(fmt.Sprintf("cancel after put %d", c.stopAt), func(t *testing.T) {
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			store := &renditionsStore{onPut: func(n int) {
				if n == c.stopAt {
					cancel()
				}
			}}
			opts := imaging.RenditionOptions{Encode: renditionsStubEncoders()}
			got, err := imaging.MakeRenditions(ctx, renditionsSource(700, 300), opts, store)
			if tuples := renditionsTuples(got); !slices.Equal(tuples, c.tuples) {
				t.Errorf("renditions = %v, want %v", tuples, c.tuples)
			}
			if store.calls != c.calls {
				t.Errorf("store calls = %d, want %d", store.calls, c.calls)
			}
			if err == nil || err.Error() != "picturekit: make renditions: context canceled" {
				t.Errorf("error = %v", err)
			}
			if !errors.Is(err, context.Canceled) {
				t.Errorf("errors.Is(err, context.Canceled) is false")
			}
		})
	}
}

func TestMakeRenditionsGivesTheStoreBytesItCanKeep(t *testing.T) {
	store := &renditionsStore{}
	got, err := imaging.MakeRenditions(context.Background(), renditionsSource(480, 200), imaging.RenditionOptions{}, store)
	if err != nil {
		t.Fatalf("MakeRenditions: %v", err)
	}
	if len(got) != 4 || len(store.puts) != 4 {
		t.Fatalf("renditions = %d, puts = %d, want 4 and 4", len(got), len(store.puts))
	}
	for i, p := range store.puts {
		if int64(len(p.data)) != p.r.Size {
			t.Errorf("put %d kept %d bytes, record says %d", i, len(p.data), p.r.Size)
		}
		if renditionsHex(p.data) != p.r.SHA256 {
			t.Errorf("put %d kept bytes do not hash to the record's SHA256", i)
		}
	}
}

func TestMakeRenditionsCallsTheStoreWithTheCallersContext(t *testing.T) {
	ctx := context.WithValue(context.Background(), renditionsCtxKey{}, "caller-value")
	store := &renditionsStore{}
	opts := imaging.RenditionOptions{Encode: renditionsStubEncoders()}
	if _, err := imaging.MakeRenditions(ctx, renditionsSource(300, 100), opts, store); err != nil {
		t.Fatalf("MakeRenditions: %v", err)
	}
	if len(store.puts) != 4 {
		t.Fatalf("store got %d puts, want 4", len(store.puts))
	}
	for i, p := range store.puts {
		if s, _ := p.ctxValue.(string); s != "caller-value" {
			t.Errorf("put %d context value = %v, want caller-value", i, p.ctxValue)
		}
	}
}
