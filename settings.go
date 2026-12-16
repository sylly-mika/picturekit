package picturekit

import "image"

// SettingsCrop is a saved crop: its top-left corner and its size in pixels, in the frame FrameOf gives for the picture's EXIF orientation and the rotation.
type SettingsCrop struct {
	Left   int `json:"left"`
	Top    int `json:"top"`
	Width  int `json:"width"`
	Height int `json:"height"`
}

// Settings is the saved settings of the picture editor, in the JSON names the editor sends: a quarter-turn rotation, a left-right flip, a straighten in degrees, an optional crop, an optional focus point in percent, a brightness, a contrast, and whitening of a plain background with its tolerance.
// A zero value is not a valid edit; the app merges over its stored defaults.
type Settings struct {
	Rotation         int           `json:"rotation"`
	Flip             bool          `json:"flip"`
	Straighten       float64       `json:"straighten"`
	Crop             *SettingsCrop `json:"crop"`
	FocalX           *int          `json:"focal_x"`
	FocalY           *int          `json:"focal_y"`
	Brightness       int           `json:"brightness"`
	Contrast         int           `json:"contrast"`
	WhitenBackground bool          `json:"whiten_background"`
	WhitenTolerance  int           `json:"whiten_tolerance"`
}

// Edit returns the Edit that renders s on a picture with the given EXIF orientation. The focus point is not part of an Edit.
func (s Settings) Edit(orientation int) Edit {
	e := Edit{
		Orientation:     orientation,
		Rotation:        s.Rotation,
		Flip:            s.Flip,
		Straighten:      s.Straighten,
		Brightness:      s.Brightness,
		Contrast:        s.Contrast,
		Whiten:          s.WhitenBackground,
		WhitenTolerance: s.WhitenTolerance,
	}
	if s.Crop != nil {
		r := image.Rect(s.Crop.Left, s.Crop.Top, s.Crop.Left+s.Crop.Width, s.Crop.Top+s.Crop.Height)
		e.Crop = &r
	}
	return e
}

// Check returns the field and the code of the first value of s that fails, in the order rotation, straighten, crop, focal_x, brightness, contrast, whiten_tolerance, or two empty strings when every value passes.
// A crop with a side under MinCropSide gives "too_short"; every other failure gives "invalid_format".
// The crop is checked in FrameOf(width, height, orientation, s.Rotation); a focus point set on one axis only, or outside 0 to 100, gives focal_x.
// The field focal_x names the focal pair, whichever of its two values fails.
// The tolerance is checked even when whitening is off, so a zero Settings fails on whiten_tolerance.
func (s Settings) Check(width, height, orientation int) (field, code string) {
	if !ValidRotation(s.Rotation) {
		return "rotation", "invalid_format"
	}
	if !ValidStraighten(s.Straighten) {
		return "straighten", "invalid_format"
	}
	if s.Crop != nil {
		c := CropBox{Left: s.Crop.Left, Top: s.Crop.Top, Width: s.Crop.Width, Height: s.Crop.Height}
		if !ValidCropSize(c) {
			return "crop", "too_short"
		}
		fw, fh := FrameOf(width, height, orientation, s.Rotation)
		if !CropFits(c, fw, fh) {
			return "crop", "invalid_format"
		}
	}
	if !ValidFocal(s.FocalX, s.FocalY) {
		return "focal_x", "invalid_format"
	}
	if !ValidBrightness(s.Brightness) {
		return "brightness", "invalid_format"
	}
	if !ValidContrast(s.Contrast) {
		return "contrast", "invalid_format"
	}
	if !ValidWhitenTolerance(s.WhitenTolerance) {
		return "whiten_tolerance", "invalid_format"
	}
	return "", ""
}
