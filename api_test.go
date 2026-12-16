package picturekit

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"os/exec"
	"slices"
	"strings"
	"testing"
)

func exportedNames(t *testing.T) []string {
	t.Helper()
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatal(err)
	}
	fset := token.NewFileSet()
	var names []string
	for _, e := range entries {
		name := e.Name()
		if !e.Type().IsRegular() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(fset, name, nil, parser.SkipObjectResolution)
		if err != nil {
			t.Fatalf("parse %s: %v", name, err)
		}
		for _, decl := range file.Decls {
			switch d := decl.(type) {
			case *ast.FuncDecl:
				if !d.Name.IsExported() {
					continue
				}
				if d.Recv == nil {
					names = append(names, d.Name.Name)
					continue
				}
				recv := d.Recv.List[0].Type
				if star, ok := recv.(*ast.StarExpr); ok {
					recv = star.X
				}
				if ident, ok := recv.(*ast.Ident); ok {
					names = append(names, ident.Name+"."+d.Name.Name)
				}
			case *ast.GenDecl:
				for _, spec := range d.Specs {
					switch s := spec.(type) {
					case *ast.TypeSpec:
						if ast.IsExported(s.Name.Name) {
							names = append(names, s.Name.Name)
						}
					case *ast.ValueSpec:
						for _, n := range s.Names {
							if ast.IsExported(n.Name) {
								names = append(names, n.Name)
							}
						}
					}
				}
			}
		}
	}
	slices.Sort(names)
	return names
}

func TestTheExportedNamesAreExactlyThePublicAPI(t *testing.T) {
	want := []string{
		"Crop", "CropBox", "CropFits", "DecodeWebP", "DefaultMasterLongEdge", "Edit", "EncodeJPEG",
		"EncodeWebP", "EncodeWebPAt", "ErrMasterFormat", "ErrMasterTooLarge", "ErrNoEncoder", "Flip",
		"FormatAVIF", "FormatJPEG", "FormatWebP", "FrameOf", "HasAlpha", "IsPlainBackground",
		"JPEGQuality", "MakeMaster", "MakeRenditions", "Master", "MasterJPEGQuality", "MasterPolicy",
		"MaxPixels", "MaxRenditionWidth", "MinCropSide", "MinMasterSide", "PickRendition",
		"ReadJPEGOrientation", "Render", "Rendition", "RenditionFormat", "RenditionOptions",
		"RenditionSteps", "RenditionStore", "RenditionWidths", "Resize", "Rotate", "Straighten",
		"Settings", "Settings.Check", "Settings.Edit", "SettingsCrop",
		"StraightenFrame", "Tone", "ToneLUT", "Upright",
		"ValidBrightness", "ValidContrast", "ValidCropSize", "ValidFocal", "ValidRotation",
		"ValidStraighten", "ValidWhitenTolerance", "WebPQuality", "Whiten",
	}
	have := exportedNames(t)
	var missing, extra []string
	for _, n := range want {
		if !slices.Contains(have, n) {
			missing = append(missing, n)
		}
	}
	for _, n := range have {
		if !slices.Contains(want, n) {
			extra = append(extra, n)
		}
	}
	if len(missing) > 0 || len(extra) > 0 {
		t.Errorf("exported names differ from the public API\nmissing: %s\nextra: %s", strings.Join(missing, ", "), strings.Join(extra, ", "))
	}
}

func TestMaxPixelsDocSaysWhatItCovers(t *testing.T) {
	out, err := exec.Command("go", "doc", ".", "MaxPixels").CombinedOutput()
	if err != nil {
		t.Fatalf("go doc . MaxPixels: %v\n%s", err, out)
	}
	text := strings.Join(strings.Fields(string(out)), " ")
	for _, want := range []string{
		"MaxPixels is the most pixels a crop that reaches past its frame may hold.",
		"a caller checks a source with image.DecodeConfig before decoding it.",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("go doc . MaxPixels does not contain %q:\n%s", want, out)
		}
	}
	if strings.Contains(text, "a picture, or a crop") {
		t.Errorf("go doc . MaxPixels still says a picture may hold pixels up to the limit:\n%s", out)
	}
}

func TestGoDocPrintsThePackageDocFromPicturekit(t *testing.T) {
	out, err := exec.Command("go", "doc", ".").CombinedOutput()
	if err != nil {
		t.Fatalf("go doc .: %v\n%s", err, out)
	}
	if !strings.Contains(string(out), "Package picturekit is the server side") {
		t.Errorf("go doc . does not print the package doc from picturekit.go:\n%s", out)
	}
	for _, line := range strings.Split(string(out), "\n") {
		if strings.HasPrefix(line, "Package imaging") {
			t.Errorf("go doc . prints the moved doc line %q", line)
		}
	}
}
