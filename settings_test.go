package picturekit

import (
	"encoding/json"
	"image"
	"math"
	"reflect"
	"testing"
)

func settingsValid() Settings {
	return Settings{WhitenTolerance: 24}
}

func settingsWith(f func(*Settings)) Settings {
	s := settingsValid()
	f(&s)
	return s
}

func TestSettingsCheckTakesEachValueWithinItsBounds(t *testing.T) {
	for _, tc := range []struct {
		name        string
		s           Settings
		field, code string
	}{
		{"unchanged", settingsValid(), "", ""},
		{"rotation 270", settingsWith(func(s *Settings) { s.Rotation = 270 }), "", ""},
		{"straighten -45", settingsWith(func(s *Settings) { s.Straighten = -45 }), "", ""},
		{"straighten 45", settingsWith(func(s *Settings) { s.Straighten = 45 }), "", ""},
		{"straighten 0.30000000000000004", settingsWith(func(s *Settings) { s.Straighten = 0.30000000000000004 }), "", ""},
		{"crop of the whole frame", settingsWith(func(s *Settings) { s.Crop = &SettingsCrop{0, 0, 100, 80} }), "", ""},
		{"crop of 16 by 16", settingsWith(func(s *Settings) { s.Crop = &SettingsCrop{20, 10, 16, 16} }), "", ""},
		{"crop past the frame on x", settingsWith(func(s *Settings) { s.Crop = &SettingsCrop{-10, 0, 120, 80} }), "", ""},
		{"focus 0 and 0", settingsWith(func(s *Settings) { s.FocalX, s.FocalY = intPointer(0), intPointer(0) }), "", ""},
		{"focus 100 and 100", settingsWith(func(s *Settings) { s.FocalX, s.FocalY = intPointer(100), intPointer(100) }), "", ""},
		{"brightness -100", settingsWith(func(s *Settings) { s.Brightness = -100 }), "", ""},
		{"brightness 100", settingsWith(func(s *Settings) { s.Brightness = 100 }), "", ""},
		{"contrast -100", settingsWith(func(s *Settings) { s.Contrast = -100 }), "", ""},
		{"contrast 100", settingsWith(func(s *Settings) { s.Contrast = 100 }), "", ""},
		{"whiten tolerance 4", settingsWith(func(s *Settings) { s.WhitenTolerance = 4 }), "", ""},
		{"whiten tolerance 64", settingsWith(func(s *Settings) { s.WhitenTolerance = 64 }), "", ""},
		{"whiten tolerance 4 with whitening on", settingsWith(func(s *Settings) { s.WhitenBackground, s.WhitenTolerance = true, 4 }), "", ""},
		{"rotation 45", settingsWith(func(s *Settings) { s.Rotation = 45 }), "rotation", "invalid_format"},
		{"rotation -90", settingsWith(func(s *Settings) { s.Rotation = -90 }), "rotation", "invalid_format"},
		{"straighten 45.1", settingsWith(func(s *Settings) { s.Straighten = 45.1 }), "straighten", "invalid_format"},
		{"straighten 7.25", settingsWith(func(s *Settings) { s.Straighten = 7.25 }), "straighten", "invalid_format"},
		{"straighten NaN", settingsWith(func(s *Settings) { s.Straighten = math.NaN() }), "straighten", "invalid_format"},
		{"crop 15 wide", settingsWith(func(s *Settings) { s.Crop = &SettingsCrop{0, 0, 15, 80} }), "crop", "too_short"},
		{"crop 15 high", settingsWith(func(s *Settings) { s.Crop = &SettingsCrop{0, 0, 100, 15} }), "crop", "too_short"},
		{"crop one pixel past the right edge", settingsWith(func(s *Settings) { s.Crop = &SettingsCrop{1, 0, 100, 80} }), "crop", "invalid_format"},
		{"crop past both edges", settingsWith(func(s *Settings) { s.Crop = &SettingsCrop{-10, -10, 120, 100} }), "crop", "invalid_format"},
		{"focus x only", settingsWith(func(s *Settings) { s.FocalX = intPointer(50) }), "focal_x", "invalid_format"},
		{"focus y only", settingsWith(func(s *Settings) { s.FocalY = intPointer(50) }), "focal_x", "invalid_format"},
		{"focus y 101", settingsWith(func(s *Settings) { s.FocalX, s.FocalY = intPointer(50), intPointer(101) }), "focal_x", "invalid_format"},
		{"focus x -1", settingsWith(func(s *Settings) { s.FocalX, s.FocalY = intPointer(-1), intPointer(50) }), "focal_x", "invalid_format"},
		{"brightness 101", settingsWith(func(s *Settings) { s.Brightness = 101 }), "brightness", "invalid_format"},
		{"contrast -101", settingsWith(func(s *Settings) { s.Contrast = -101 }), "contrast", "invalid_format"},
		{"brightness -101", settingsWith(func(s *Settings) { s.Brightness = -101 }), "brightness", "invalid_format"},
		{"contrast 101", settingsWith(func(s *Settings) { s.Contrast = 101 }), "contrast", "invalid_format"},
		{"straighten -45.1", settingsWith(func(s *Settings) { s.Straighten = -45.1 }), "straighten", "invalid_format"},
		{"focus x 101", settingsWith(func(s *Settings) { s.FocalX, s.FocalY = intPointer(101), intPointer(50) }), "focal_x", "invalid_format"},
		{"focus y -1", settingsWith(func(s *Settings) { s.FocalX, s.FocalY = intPointer(50), intPointer(-1) }), "focal_x", "invalid_format"},
		{"whiten tolerance 3", settingsWith(func(s *Settings) { s.WhitenTolerance = 3 }), "whiten_tolerance", "invalid_format"},
		{"whiten tolerance 65", settingsWith(func(s *Settings) { s.WhitenTolerance = 65 }), "whiten_tolerance", "invalid_format"},
		{"zero Settings", Settings{}, "whiten_tolerance", "invalid_format"},
	} {
		if field, code := tc.s.Check(100, 80, 1); field != tc.field || code != tc.code {
			t.Errorf("%s: Check = (%q, %q), want (%q, %q)", tc.name, field, code, tc.field, tc.code)
		}
	}
}

func TestSettingsCheckAnswersTheFirstFailureInOrder(t *testing.T) {
	for _, tc := range []struct {
		name        string
		s           Settings
		field, code string
	}{
		{"rotation before straighten", settingsWith(func(s *Settings) { s.Rotation, s.Straighten = 45, 50 }), "rotation", "invalid_format"},
		{"rotation before crop", settingsWith(func(s *Settings) { s.Rotation, s.Crop = 45, &SettingsCrop{1, 0, 100, 80} }), "rotation", "invalid_format"},
		{"straighten before crop", settingsWith(func(s *Settings) { s.Straighten, s.Crop = 50, &SettingsCrop{0, 0, 10, 10} }), "straighten", "invalid_format"},
		{"short crop outside the frame", settingsWith(func(s *Settings) { s.Crop = &SettingsCrop{-50, -50, 10, 10} }), "crop", "too_short"},
		{"crop fit before focus", settingsWith(func(s *Settings) { s.Crop, s.FocalX = &SettingsCrop{1, 0, 100, 80}, intPointer(50) }), "crop", "invalid_format"},
		{"focus before brightness", settingsWith(func(s *Settings) { s.FocalX, s.Brightness = intPointer(50), 101 }), "focal_x", "invalid_format"},
		{"brightness before contrast", settingsWith(func(s *Settings) { s.Brightness, s.Contrast = 101, 101 }), "brightness", "invalid_format"},
		{"contrast before whiten tolerance", settingsWith(func(s *Settings) { s.Contrast, s.WhitenTolerance = 101, 0 }), "contrast", "invalid_format"},
	} {
		if field, code := tc.s.Check(100, 80, 1); field != tc.field || code != tc.code {
			t.Errorf("%s: Check = (%q, %q), want (%q, %q)", tc.name, field, code, tc.field, tc.code)
		}
	}
}

func TestSettingsCheckFramesTheCropByOrientationAndRotation(t *testing.T) {
	tall := &SettingsCrop{0, 10, 60, 90}
	wide := &SettingsCrop{40, 0, 60, 60}
	for _, tc := range []struct {
		name                  string
		crop                  *SettingsCrop
		orientation, rotation int
		field, code           string
	}{
		{"tall crop, orientation 1, rotation 0", tall, 1, 0, "crop", "invalid_format"},
		{"tall crop, orientation 6, rotation 0", tall, 6, 0, "", ""},
		{"tall crop, orientation 1, rotation 90", tall, 1, 90, "", ""},
		{"tall crop, orientation 6, rotation 90", tall, 6, 90, "crop", "invalid_format"},
		{"tall crop, orientation 8, rotation 270", tall, 8, 270, "crop", "invalid_format"},
		{"tall crop, orientation 5, rotation 180", tall, 5, 180, "", ""},
		{"tall crop, orientation 3, rotation 0", tall, 3, 0, "crop", "invalid_format"},
		{"wide crop, orientation 1, rotation 0", wide, 1, 0, "", ""},
		{"wide crop, orientation 6, rotation 0", wide, 6, 0, "crop", "invalid_format"},
	} {
		s := settingsWith(func(s *Settings) { s.Crop, s.Rotation = tc.crop, tc.rotation })
		if field, code := s.Check(100, 60, tc.orientation); field != tc.field || code != tc.code {
			t.Errorf("%s: Check = (%q, %q), want (%q, %q)", tc.name, field, code, tc.field, tc.code)
		}
	}
	if field, code := settingsValid().Check(0, 0, 1); field != "" || code != "" {
		t.Errorf("no crop at 0 by 0: Check = (%q, %q), want (\"\", \"\")", field, code)
	}
}

func TestSettingsEditMapsEveryFieldAndTheCrop(t *testing.T) {
	s := Settings{Rotation: 90, Flip: true, Straighten: -2.5, Crop: &SettingsCrop{5, 4, 30, 20}, FocalX: intPointer(10), FocalY: intPointer(90), Brightness: 40, Contrast: -25, WhitenBackground: true, WhitenTolerance: 12}
	r := image.Rect(5, 4, 35, 24)
	want := Edit{Orientation: 6, Rotation: 90, Crop: &r, Flip: true, Straighten: -2.5, Brightness: 40, Contrast: -25, Whiten: true, WhitenTolerance: 12}
	if got := s.Edit(6); !reflect.DeepEqual(got, want) {
		t.Errorf("Edit(6) = %+v, want %+v", got, want)
	}
	if got, want := settingsValid().Edit(1), (Edit{Orientation: 1, WhitenTolerance: 24}); !reflect.DeepEqual(got, want) {
		t.Errorf("Edit of settingsValid() = %+v, want %+v", got, want)
	}
	out := Render(image.NewNRGBA(image.Rect(0, 0, 60, 40)), Settings{Crop: &SettingsCrop{5, 4, 30, 20}, WhitenTolerance: 24}.Edit(1))
	if b := out.Bounds(); b.Dx() != 30 || b.Dy() != 20 {
		t.Errorf("Render with the crop is %dx%d, want 30x20", b.Dx(), b.Dy())
	}
}

func TestSettingsEditGivesEachResultItsOwnCrop(t *testing.T) {
	s := Settings{Crop: &SettingsCrop{5, 4, 30, 20}}
	first := s.Edit(1)
	second := s.Edit(1)
	first.Crop.Min.X = 99
	if second.Crop == nil || second.Crop.Min.X != 5 {
		t.Errorf("the second Edit has crop %v after the first result changed, want Min.X 5", second.Crop)
	}
}

func TestSettingsJSONUsesTheEditorNames(t *testing.T) {
	s := Settings{Rotation: 90, Flip: true, Straighten: -2.5, Crop: &SettingsCrop{5, 4, 30, 20}, FocalX: intPointer(10), FocalY: intPointer(90), Brightness: 40, Contrast: -25, WhitenBackground: true, WhitenTolerance: 12}
	const full = `{"rotation":90,"flip":true,"straighten":-2.5,"crop":{"left":5,"top":4,"width":30,"height":20},"focal_x":10,"focal_y":90,"brightness":40,"contrast":-25,"whiten_background":true,"whiten_tolerance":12}`
	const empty = `{"rotation":0,"flip":false,"straighten":0,"crop":null,"focal_x":null,"focal_y":null,"brightness":0,"contrast":0,"whiten_background":false,"whiten_tolerance":24}`
	got, err := json.Marshal(s)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != full {
		t.Errorf("json.Marshal of the edited Settings = %s, want %s", got, full)
	}
	got, err = json.Marshal(settingsValid())
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != empty {
		t.Errorf("json.Marshal of settingsValid() = %s, want %s", got, empty)
	}
	var back Settings
	if err := json.Unmarshal([]byte(full), &back); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(back, s) {
		t.Errorf("json.Unmarshal of the edited Settings = %+v, want %+v", back, s)
	}
}
