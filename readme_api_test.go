package picturekit

import (
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"
)

var goAPIName = regexp.MustCompile("`([A-Z][A-Za-z0-9]*(?:\\.[A-Z][A-Za-z0-9]*)?)`")

func TestTheReadmeNamesTheExportedAPI(t *testing.T) {
	readme, err := os.ReadFile("README.md")
	if err != nil {
		t.Fatal(err)
	}
	text := string(readme)
	start := strings.Index(text, "Go, `github.com/sylly-mika/picturekit`, package `picturekit`:")
	if start < 0 {
		t.Fatal("README.md has no Go API list")
	}
	section := text[start:]
	if end := strings.Index(section, "\n## "); end >= 0 {
		section = section[:end]
	}
	var listed []string
	for _, m := range goAPIName.FindAllStringSubmatch(section, -1) {
		listed = append(listed, m[1])
	}
	slices.Sort(listed)
	// WHY: the Renditions prose names EncodeWebP again, so each name counts once.
	listed = slices.Compact(listed)
	have := exportedNames(t)
	if !slices.Equal(listed, have) {
		t.Errorf("README.md's Go API list names %v, want exactly the exported names %v", listed, have)
	}
}
