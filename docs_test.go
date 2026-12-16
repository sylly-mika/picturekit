package picturekit_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
)

var versionHeading = regexp.MustCompile(`(?m)^## (v\S+)[ \t]*$`)

var nextHeading = regexp.MustCompile(`(?m)^## `)

func releaseNotesProblems(readme, changelog, packageJSON []byte) []string {
	var pkg struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(packageJSON, &pkg); err != nil {
		return []string{"js/package.json: " + err.Error()}
	}
	v := pkg.Version
	have := map[string]bool{}
	for _, l := range strings.Split(string(readme), "\n") {
		have[strings.TrimSpace(l)] = true
	}
	var want []string
	if strings.HasPrefix(v, "0.") {
		want = append(want, "Status: pre-1.0. The API may change between minor versions.")
	}
	want = append(want,
		"go get github.com/sylly-mika/picturekit@v"+v,
		"require github.com/sylly-mika/picturekit v"+v,
		"npm install --save-exact https://github.com/sylly-mika/picturekit/releases/download/v"+v+"/sylly-mika-picturekit-"+v+".tgz",
	)
	var problems []string
	for _, line := range want {
		if !have[line] {
			problems = append(problems, fmt.Sprintf("README.md has no line %q", line))
		}
	}
	loc := versionHeading.FindSubmatchIndex(changelog)
	if loc == nil {
		return append(problems, `CHANGELOG.md has no "## v" heading`)
	}
	heading := string(changelog[loc[2]:loc[3]])
	section := changelog[loc[1]:]
	if next := nextHeading.FindIndex(section); next != nil {
		section = section[:next[0]]
	}
	for _, prefix := range []string{"- npm:", "- go:"} {
		found := false
		for _, l := range strings.Split(string(section), "\n") {
			if strings.HasPrefix(strings.TrimSpace(l), prefix+" ") {
				found = true
				break
			}
		}
		if !found {
			problems = append(problems, fmt.Sprintf("CHANGELOG.md's ## %s has no %q line", heading, prefix))
		}
	}
	return problems
}

const releaseReadme = "# picturekit\n\nStatus: pre-1.0. The API may change between minor versions.\n\n```sh\ngo get github.com/sylly-mika/picturekit@v0.1.0\n```\n\n```\nrequire github.com/sylly-mika/picturekit v0.1.0\n```\n\n```sh\nnpm install --save-exact https://github.com/sylly-mika/picturekit/releases/download/v0.1.0/sylly-mika-picturekit-0.1.0.tgz\n```\n"

const releaseChangelog = "# Changelog\n\n## v0.1.0\n\n- npm: the editor.\n- go: the module.\n"

func changelogMismatch(changelog, packageJSON []byte) string {
	var pkg struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(packageJSON, &pkg); err != nil {
		return "js/package.json: " + err.Error()
	}
	m := versionHeading.FindSubmatch(changelog)
	if m == nil {
		return `CHANGELOG.md has no "## v" heading`
	}
	if string(m[1]) != "v"+pkg.Version {
		return fmt.Sprintf("CHANGELOG.md's newest heading is ## %s, but js/package.json has version %q", m[1], pkg.Version)
	}
	return ""
}

func TestChangelogMismatch(t *testing.T) {
	for _, c := range []struct {
		name, changelog, pkg, want string
	}{
		{"same version", "# Changelog\n\n## v0.1.0\n\n- go: x\n", `{"version":"0.1.0"}`, ""},
		{"other version", "# Changelog\n\n## v0.1.0\n", `{"version":"0.2.0"}`, `CHANGELOG.md's newest heading is ## v0.1.0, but js/package.json has version "0.2.0"`},
		{"newest first", "# Changelog\n\n## v0.2.0\n\n## v0.1.0\n", `{"version":"0.1.0"}`, `CHANGELOG.md's newest heading is ## v0.2.0, but js/package.json has version "0.1.0"`},
		{"skips other headings", "# Changelog\n\n## Unreleased\n\n## v0.1.0\n", `{"version":"0.1.0"}`, ""},
		{"no heading", "# Changelog\n\nSee ## v0.1.0 below.\n", `{"version":"0.1.0"}`, `CHANGELOG.md has no "## v" heading`},
		{"bad json", "## v0.1.0\n", `{`, "js/package.json: unexpected end of JSON input"},
	} {
		t.Run(c.name, func(t *testing.T) {
			if got := changelogMismatch([]byte(c.changelog), []byte(c.pkg)); got != c.want {
				t.Errorf("got %q, want %q", got, c.want)
			}
		})
	}
}

func TestChangelogMatchesTheJsVersion(t *testing.T) {
	pkg, err := os.ReadFile("js/package.json")
	if errors.Is(err, fs.ErrNotExist) {
		t.Skip("js/package.json is not there yet")
	}
	if err != nil {
		t.Fatal(err)
	}
	changelog, err := os.ReadFile("CHANGELOG.md")
	if err != nil {
		t.Fatal(err)
	}
	if msg := changelogMismatch(changelog, pkg); msg != "" {
		t.Error(msg)
	}
}

func TestReleaseNotesProblems(t *testing.T) {
	readme := releaseReadme
	changelog := releaseChangelog
	pkg := `{"version":"0.1.0"}`
	for _, c := range []struct {
		name      string
		readme    string
		changelog string
		pkg       string
		want      []string
	}{
		{"all named", readme, changelog, pkg, nil},
		{"older go get pin", strings.ReplaceAll(readme, "picturekit@v0.1.0", "picturekit@v0.0.9"), changelog, pkg, []string{
			`README.md has no line "go get github.com/sylly-mika/picturekit@v0.1.0"`,
		}},
		{"older require line", strings.ReplaceAll(readme, "picturekit v0.1.0", "picturekit v0.0.9"), changelog, pkg, []string{
			`README.md has no line "require github.com/sylly-mika/picturekit v0.1.0"`,
		}},
		{"tarball of another version", strings.ReplaceAll(readme, "-0.1.0.tgz", "-0.0.9.tgz"), changelog, pkg, []string{
			`README.md has no line "npm install --save-exact https://github.com/sylly-mika/picturekit/releases/download/v0.1.0/sylly-mika-picturekit-0.1.0.tgz"`,
		}},
		{"no status line", strings.ReplaceAll(readme, "Status: pre-1.0.", "Status: beta."), changelog, pkg, []string{
			`README.md has no line "Status: pre-1.0. The API may change between minor versions."`,
		}},
		{"no status line from 1.0", strings.ReplaceAll(strings.ReplaceAll(readme, "Status: pre-1.0.", "Status: stable."), "0.1.0", "1.0.0"), strings.ReplaceAll(changelog, "v0.1.0", "v1.0.0"), `{"version":"1.0.0"}`, nil},
		{"npm line only under an older heading", strings.ReplaceAll(readme, "0.1.0", "0.2.0"), "# Changelog\n\n## v0.2.0\n\n- go: the fix.\n\n## v0.1.0\n\n- npm: the editor.\n", `{"version":"0.2.0"}`, []string{
			`CHANGELOG.md's ## v0.2.0 has no "- npm:" line`,
		}},
		{"capital Go line", readme, "# Changelog\n\n## v0.1.0\n\n- npm: the editor.\n- Go: the module.\n", pkg, []string{
			`CHANGELOG.md's ## v0.1.0 has no "- go:" line`,
		}},
		{"no version heading", readme, "# Changelog\n", pkg, []string{
			`CHANGELOG.md has no "## v" heading`,
		}},
		{"bad json", readme, changelog, "{", []string{
			"js/package.json: unexpected end of JSON input",
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			got := releaseNotesProblems([]byte(c.readme), []byte(c.changelog), []byte(c.pkg))
			if !slices.Equal(got, c.want) {
				t.Errorf("got %q, want %q", got, c.want)
			}
		})
	}
}

func TestReleaseNotesNameTheJsVersion(t *testing.T) {
	readme, err := os.ReadFile("README.md")
	if err != nil {
		t.Fatal(err)
	}
	changelog, err := os.ReadFile("CHANGELOG.md")
	if err != nil {
		t.Fatal(err)
	}
	pkg, err := os.ReadFile("js/package.json")
	if err != nil {
		t.Fatal(err)
	}
	for _, problem := range releaseNotesProblems(readme, changelog, pkg) {
		t.Error(problem)
	}
}

func TestPackageLockNamesTheJsVersion(t *testing.T) {
	pkgJSON, err := os.ReadFile("js/package.json")
	if err != nil {
		t.Fatal(err)
	}
	lockJSON, err := os.ReadFile("js/package-lock.json")
	if err != nil {
		t.Fatal(err)
	}
	var pkg struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(pkgJSON, &pkg); err != nil {
		t.Fatal(err)
	}
	var lock struct {
		Version  string `json:"version"`
		Packages map[string]struct {
			Version string `json:"version"`
		} `json:"packages"`
	}
	if err := json.Unmarshal(lockJSON, &lock); err != nil {
		t.Fatal(err)
	}
	if lock.Version != pkg.Version {
		t.Errorf("js/package-lock.json has version %q, but js/package.json has version %q", lock.Version, pkg.Version)
	}
	if root := lock.Packages[""].Version; root != pkg.Version {
		t.Errorf(`js/package-lock.json's packages[""] has version %q, but js/package.json has version %q`, root, pkg.Version)
	}
	if pkg.Version != "0.3.0" {
		t.Errorf(`js/package.json has version %q, want "0.3.0"`, pkg.Version)
	}
}

func changelogSection(changelog []byte, heading string) []string {
	var lines []string
	in := false
	for _, line := range strings.Split(string(changelog), "\n") {
		if line == "## "+heading {
			in = true
			continue
		}
		if !in {
			continue
		}
		if strings.HasPrefix(line, "## ") {
			break
		}
		if t := strings.TrimSpace(line); t != "" {
			lines = append(lines, t)
		}
	}
	if !in {
		return nil
	}
	return lines
}

func collapseSpace(s string) string {
	return strings.Join(strings.Fields(s), " ")
}

func TestChangelogV030HoldsTheReleaseText(t *testing.T) {
	changelog, err := os.ReadFile("CHANGELOG.md")
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		"Gallery and master policy: a picture manager for a React app with a Go backend, and a default that stores a lightweight master. A saved setting renders the same picture as in v0.2.0: `testdata/golden-v1.json` and `testdata/parity-v1.json` are unchanged.",
		"- npm: `PictureGallery` and its headless core, with `defaultGalleryMessages`, from the root entry. The subpaths are unchanged.",
		"- go: `MasterPolicy` with `LongEdge` (1920 by default) and `KeepOriginal` (false by default). An upload is stored as its master unless `KeepOriginal` is set; a picture stored before this release is unchanged.",
		"- go: MakeMaster stores a JPEG master at quality 90 and a PNG master lossless; a GIF, and a picture at or under the cap, are kept as received.",
		"- go: Settings, with Edit and Check, the saved settings of the editor for a Go backend.",
	}
	got := changelogSection(changelog, "v0.3.0")
	if !slices.Equal(got, want) {
		t.Errorf("CHANGELOG.md's ## v0.3.0 has lines %q, want %q", got, want)
	}
}

func TestReadmeDescribesTheV030Additions(t *testing.T) {
	raw, err := os.ReadFile("README.md")
	if err != nil {
		t.Fatal(err)
	}
	readme := string(raw)
	flat := collapseSpace(readme)
	for _, c := range []struct{ name, text string }{
		{"a", "is an optional peer, needed only for the editor and gallery exports; the package installs nothing else."},
		{"b", "The gallery's English text is `defaultGalleryMessages`, a flat object of keys. Pass `messages`, a `Partial<GalleryMessages>`, to replace any key; keys you leave out keep the English. Keep a key's `{name}` placeholders in your text: the gallery fills them in."},
		{"c", "## Using the gallery"},
		{"d", "## Masters"},
		{"e", "`usePendingRefresh(items, refresh, onItem)` calls `refresh(id)` for each `pending` item `GALLERY_POLL_INTERVAL_MS` (3000 ms) after it starts and again 3000 ms after each answer, at most `GALLERY_POLL_LIMIT` (40) times"},
		{"f", "caps a JPEG or PNG at 1920 px on its long edge (`DefaultMasterLongEdge`)"},
	} {
		t.Run(c.name, func(t *testing.T) {
			if !strings.Contains(flat, c.text) {
				t.Errorf("README.md has no text %q", c.text)
			}
		})
	}
	t.Run("g", func(t *testing.T) {
		if strings.Contains(flat, "needed only for the editor export;") {
			t.Errorf("README.md still has %q", "needed only for the editor export;")
		}
	})
	if g, tx := strings.Index(readme, "## Using the gallery"), strings.Index(readme, "\n## Text\n"); g < 0 || tx < 0 || g > tx {
		t.Errorf("README.md has %q after %q", "## Using the gallery", "## Text")
	}
	if m, api := strings.Index(readme, "## Masters"), strings.Index(readme, "## API"); m < 0 || api < 0 || m > api {
		t.Errorf("README.md has %q after %q", "## Masters", "## API")
	}
}

func TestTestHintsNameTheRootPackage(t *testing.T) {
	files, err := filepath.Glob("*_test.go")
	if err != nil {
		t.Fatal(err)
	}
	const internalImaging = "internal" + "/imaging"
	for _, file := range files {
		raw, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		for i, line := range strings.Split(string(raw), "\n") {
			if strings.Contains(line, internalImaging) {
				t.Errorf("%s:%d still names the internal folder in a hint", file, i+1)
			}
		}
	}
}

func TestRepoFilesKeepTheirLines(t *testing.T) {
	for _, c := range []struct {
		file  string
		lines []string
	}{
		{"LICENSE", []string{"MIT License", "Copyright (c) 2026 sylly-mika"}},
		{"go.mod", []string{"module github.com/sylly-mika/picturekit", "go 1.26.0"}},
		{".github/workflows/ci.yml", []string{
			`- run: test -z "$(gofmt -l .)"`,
			"- run: go vet ./...",
			"- run: go test -race -count=1 ./...",
			"- run: go test -tags nodynamic -count=1 -run Golden .",
			"- run: npm run lint",
			"- run: npm run typecheck",
			"- run: npm run test",
			"- run: npm run build",
			"- run: npm run check:pack",
		}},
		{".github/workflows/release.yml", []string{
			"tags: ['v*']",
			`run: test "v$(node -p 'require("./package.json").version')" = "$GITHUB_REF_NAME"`,
			`TGZ="js/sylly-mika-picturekit-${GITHUB_REF_NAME#v}.tgz"`,
			`gh release create "$GITHUB_REF_NAME" "$TGZ" --verify-tag --title "$GITHUB_REF_NAME" --notes "See CHANGELOG.md."`,
		}},
	} {
		t.Run(c.file, func(t *testing.T) {
			b, err := os.ReadFile(c.file)
			if err != nil {
				t.Fatal(err)
			}
			have := map[string]bool{}
			for _, l := range strings.Split(string(b), "\n") {
				have[strings.TrimSpace(l)] = true
			}
			for _, want := range c.lines {
				if !have[want] {
					t.Errorf("%s has no line %q", c.file, want)
				}
			}
		})
	}
}
