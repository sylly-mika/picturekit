//go:build nodynamic

package picturekit_test

import (
	"bytes"
	"fmt"
	"runtime"
	"testing"

	"github.com/gen2brain/webp"
)

func TestRenditionsGoldenWebPMatchesTheFile(t *testing.T) {
	if runtime.GOARCH != "amd64" {
		t.Skip("exact goldens are recorded on amd64; the parity test bounds other architectures")
	}
	if *parityUpdate {
		t.Skip("the generator is writing " + renditionsGoldenPath)
	}
	if webp.Dynamic() == nil {
		t.Fatal("the shared libwebp is in use; the WebP goldens need the WASM encoder of -tags nodynamic")
	}
	f, raw := renditionsGoldenRead(t)
	today, err := renditionsGoldenBuild(true)
	if err != nil {
		t.Fatal(err)
	}
	if len(f.Cases) != len(today.Cases) {
		t.Fatalf("the file holds %d cases, today's code gives %d", len(f.Cases), len(today.Cases))
	}
	for i, c := range today.Cases {
		want := f.Cases[i]
		t.Run(c.Name, func(t *testing.T) {
			goldenDiff(t, c.Name, "renditions", len(want.Renditions), len(c.Renditions))
			for j := range min(len(want.Renditions), len(c.Renditions)) {
				goldenDiff(t, c.Name, fmt.Sprintf("rendition %d size", j), want.Renditions[j].Size, c.Renditions[j].Size)
				goldenDiff(t, c.Name, fmt.Sprintf("rendition %d sha256", j), want.Renditions[j].SHA256, c.Renditions[j].SHA256)
			}
		})
	}
	out, err := renditionsGoldenEncode(today)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(out, raw) {
		at := 0
		for at < len(out) && at < len(raw) && out[at] == raw[at] {
			at++
		}
		t.Fatalf("testdata/golden-renditions-v1.json is not what the generator writes; first difference at byte %d", at)
	}
}
