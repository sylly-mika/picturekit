package picturekit

import (
	"math"
	"strconv"
	"testing"
)

func intPointer(v int) *int { return &v }

func TestValidStraightenTakesWholeTenthsWithin45Degrees(t *testing.T) {
	for _, tc := range []struct {
		name    string
		degrees float64
		want    bool
	}{
		{"-45", -45, true},
		{"45", 45, true},
		{"0", 0, true},
		{"0.1", 0.1, true},
		{"-7.5", -7.5, true},
		{"0.1+0.2 within the rounding slack", 0.30000000000000004, true},
		{"45.1", 45.1, false},
		{"-45.1", -45.1, false},
		{"7.25", 7.25, false},
		{"50", 50, false},
		{"0.05", 0.05, false},
		{"NaN", math.NaN(), false},
		{"+Inf", math.Inf(1), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := ValidStraighten(tc.degrees); got != tc.want {
				t.Errorf("ValidStraighten(%v) = %v, want %v", tc.degrees, got, tc.want)
			}
		})
	}
}

func TestTheValueRangesTakeTheirEndsAndNothingBeyond(t *testing.T) {
	for _, tc := range []struct {
		name  string
		check func(int) bool
		value int
		want  bool
	}{
		{"rotation 0", ValidRotation, 0, true},
		{"rotation 90", ValidRotation, 90, true},
		{"rotation 180", ValidRotation, 180, true},
		{"rotation 270", ValidRotation, 270, true},
		{"rotation 45", ValidRotation, 45, false},
		{"rotation -90", ValidRotation, -90, false},
		{"rotation 360", ValidRotation, 360, false},
		{"brightness -100", ValidBrightness, -100, true},
		{"brightness 100", ValidBrightness, 100, true},
		{"brightness -101", ValidBrightness, -101, false},
		{"brightness 101", ValidBrightness, 101, false},
		{"contrast -100", ValidContrast, -100, true},
		{"contrast 100", ValidContrast, 100, true},
		{"contrast -101", ValidContrast, -101, false},
		{"contrast 101", ValidContrast, 101, false},
		{"tolerance 4", ValidWhitenTolerance, 4, true},
		{"tolerance 64", ValidWhitenTolerance, 64, true},
		{"tolerance 3", ValidWhitenTolerance, 3, false},
		{"tolerance 65", ValidWhitenTolerance, 65, false},
		{"tolerance 0", ValidWhitenTolerance, 0, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.check(tc.value); got != tc.want {
				t.Errorf("%s = %v, want %v", tc.name, got, tc.want)
			}
		})
	}
}

func TestValidFocalTakesAClearedPairOrTwoPercentages(t *testing.T) {
	for _, tc := range []struct {
		name string
		x, y *int
		want bool
	}{
		{"both cleared", nil, nil, true},
		{"0 and 100", intPointer(0), intPointer(100), true},
		{"100 and 0", intPointer(100), intPointer(0), true},
		{"x 50, y cleared", intPointer(50), nil, false},
		{"x cleared, y 50", nil, intPointer(50), false},
		{"x 101", intPointer(101), intPointer(50), false},
		{"x -1", intPointer(-1), intPointer(50), false},
		{"y 101", intPointer(50), intPointer(101), false},
		{"y -1", intPointer(50), intPointer(-1), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := ValidFocal(tc.x, tc.y); got != tc.want {
				t.Errorf("ValidFocal(%s) = %v, want %v", tc.name, got, tc.want)
			}
		})
	}
}

func TestValidCropSizeNeedsBothSidesAtLeast16(t *testing.T) {
	for _, tc := range []struct {
		name string
		crop CropBox
		want bool
	}{
		{"16 by 16", CropBox{0, 0, 16, 16}, true},
		{"past the left and top edges", CropBox{-123, -5, 640, 640}, true},
		{"16 by 15", CropBox{0, 0, 16, 15}, false},
		{"15 by 16", CropBox{0, 0, 15, 16}, false},
		{"empty", CropBox{0, 0, 0, 0}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := ValidCropSize(tc.crop); got != tc.want {
				t.Errorf("ValidCropSize(%+v) = %v, want %v", tc.crop, got, tc.want)
			}
		})
	}
}

func TestCropFitsInsideTheFrameForAnyValues(t *testing.T) {
	for _, tc := range []struct {
		name string
		crop CropBox
		want bool
	}{
		{"the whole frame", CropBox{0, 0, 640, 480}, true},
		{"the far corner", CropBox{640 - 10, 480 - 10, 10, 10}, true},
		{"left past the edge", CropBox{641, 0, 1, 1}, false},
		{"width past the edge", CropBox{1, 0, 640, 1}, false},
		{"left and width wrap", CropBox{math.MaxInt64 - 1, 0, math.MaxInt64 - 1, 1}, false},
		{"top and height wrap", CropBox{0, math.MaxInt64 - 1, 1, math.MaxInt64 - 1}, false},
		{"left alone huge", CropBox{math.MaxInt64, 0, 1, 1}, false},
		{"height past the edge", CropBox{0, 1, 1, 480}, false},
		{"negative width", CropBox{0, 0, -5, 1}, false},
		{"smallest int width", CropBox{0, 0, math.MinInt, 1}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := CropFits(tc.crop, 640, 480); got != tc.want {
				t.Errorf("CropFits(%+v, %d, %d) = %v, want %v", tc.crop, 640, 480, got, tc.want)
			}
		})
	}
}

func TestCropFitsPastTheFrameWhenItHoldsAWholeSide(t *testing.T) {
	for _, tc := range []struct {
		name          string
		crop          CropBox
		width, height int
		want          bool
	}{
		{"fit 1:1", CropBox{-123, 0, 640, 640}, 395, 640, true},
		{"moved to the right edge", CropBox{-245, 0, 640, 640}, 395, 640, true},
		{"moved to the left edge", CropBox{0, 0, 640, 640}, 395, 640, true},
		{"a smaller area", CropBox{-50, 10, 500, 500}, 395, 640, true},
		{"fit 16:9", CropBox{-372, 0, 1138, 640}, 395, 640, true},
		{"twice the height", CropBox{-500, 0, 1280, 640}, 395, 640, true},
		{"past the right edge", CropBox{-246, 0, 640, 640}, 395, 640, false},
		{"past both axes", CropBox{-123, -1, 640, 641}, 395, 640, false},
		{"past and off the other axis", CropBox{-123, 1, 640, 640}, 395, 640, false},
		{"more than twice the height", CropBox{-500, 0, 1281, 640}, 395, 640, false},
		{"left far below", CropBox{math.MinInt64, 0, 640, 640}, 395, 640, false},
		{"past the top, fit 1:1", CropBox{0, -123, 640, 640}, 640, 395, true},
		{"twice the width", CropBox{0, -500, 640, 1280}, 640, 395, true},
		{"past the bottom edge", CropBox{0, -246, 640, 640}, 640, 395, false},
		{"more than twice the width", CropBox{0, -500, 640, 1281}, 640, 395, false},
		{"top far below", CropBox{0, math.MinInt64, 640, 640}, 640, 395, false},
		{"at the pixel cap", CropBox{-2500, 0, 10000, 5000}, 5000, 5000, true},
		{"over the pixel cap", CropBox{-2500, 0, 10000, 10000}, 5000, 10000, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := CropFits(tc.crop, tc.width, tc.height); got != tc.want {
				t.Errorf("CropFits(%+v, %d, %d) = %v, want %v", tc.crop, tc.width, tc.height, got, tc.want)
			}
		})
	}
}

func TestFrameOfSwapsForExifTurnsAndQuarterRotations(t *testing.T) {
	for _, tc := range []struct {
		orientation, rotation int
		wantW, wantH          int
	}{
		{1, 0, 400, 300},
		{1, 90, 300, 400},
		{1, 180, 400, 300},
		{1, 270, 300, 400},
		{4, 0, 400, 300},
		{5, 0, 300, 400},
		{6, 0, 300, 400},
		{8, 0, 300, 400},
		{6, 90, 400, 300},
		{5, 270, 400, 300},
		{2, 90, 300, 400},
	} {
		t.Run("orientation "+strconv.Itoa(tc.orientation)+" rotation "+strconv.Itoa(tc.rotation), func(t *testing.T) {
			w, h := FrameOf(400, 300, tc.orientation, tc.rotation)
			if w != tc.wantW || h != tc.wantH {
				t.Errorf("FrameOf(400, 300, %d, %d) = %d × %d, want %d × %d", tc.orientation, tc.rotation, w, h, tc.wantW, tc.wantH)
			}
		})
	}
}
