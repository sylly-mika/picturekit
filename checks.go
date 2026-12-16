package picturekit

import "math"

// MaxPixels is the most pixels a crop that reaches past its frame may hold.
// Apart from MakeMaster, which refuses to scale a picture over it, the kit sets no limit on the pixels of a picture's own size, but EncodeJPEG refuses a side of 65,536 pixels or more: a caller checks a source with image.DecodeConfig before decoding it.
const MaxPixels = 50_000_000

// MinCropSide is the shortest side, in pixels, a crop may have.
const MinCropSide = 16

// CropBox is a crop in the frame it is drawn in: its top-left corner and its size in pixels.
// Left and Top are negative when the crop reaches past the frame to hold a whole side.
type CropBox struct{ Left, Top, Width, Height int }

// ValidRotation reports whether a rotation is a quarter turn: 0, 90, 180 or 270 degrees.
func ValidRotation(degrees int) bool {
	switch degrees {
	case 0, 90, 180, 270:
		return true
	}
	return false
}

// ValidStraighten reports whether a straighten is within 45 degrees either way and a whole tenth of a degree.
func ValidStraighten(degrees float64) bool {
	tenths := degrees * 10
	return degrees >= -45 && degrees <= 45 && math.Abs(tenths-math.Round(tenths)) <= 1e-6
}

// ValidFocal reports whether a focus point is cleared on both axes or within 0 to 100 percent on both.
func ValidFocal(x, y *int) bool {
	if x == nil || y == nil {
		return x == nil && y == nil
	}
	return *x >= 0 && *x <= 100 && *y >= 0 && *y <= 100
}

// ValidBrightness reports whether a brightness is within -100 to 100.
func ValidBrightness(v int) bool {
	return v >= -100 && v <= 100
}

// ValidContrast reports whether a contrast is within -100 to 100.
func ValidContrast(v int) bool {
	return v >= -100 && v <= 100
}

// ValidWhitenTolerance reports whether a background whitening tolerance is within 4 to 64.
func ValidWhitenTolerance(v int) bool {
	return v >= 4 && v <= 64
}

// ValidCropSize reports whether both sides of a crop are at least MinCropSide pixels.
func ValidCropSize(c CropBox) bool {
	return c.Width >= MinCropSide && c.Height >= MinCropSide
}

// CropFits reports whether a crop has a positive size and lies inside a width × height frame, or reaches past it on one axis only,
// where it holds that whole side, is at most twice the frame's other side long and covers at most MaxPixels pixels.
func CropFits(c CropBox, width, height int) bool {
	if c.Width < 1 || c.Height < 1 {
		return false
	}
	insideX := c.Width <= width && c.Left >= 0 && c.Left <= width-c.Width
	insideY := c.Height <= height && c.Top >= 0 && c.Top <= height-c.Height
	switch {
	case insideX && insideY:
		return true
	case insideY:
		return c.Width <= 2*height && c.Left <= 0 && c.Left >= width-c.Width &&
			int64(c.Width)*int64(c.Height) <= MaxPixels
	case insideX:
		return c.Height <= 2*width && c.Top <= 0 && c.Top >= height-c.Height &&
			int64(c.Width)*int64(c.Height) <= MaxPixels
	}
	return false
}

// FrameOf is the frame a crop is drawn in: a width × height picture turned by its EXIF orientation,
// where 5 to 8 swap the sides, and then by the rotation.
func FrameOf(width, height, orientation, rotation int) (int, int) {
	if (orientation >= 5) != (rotation == 90 || rotation == 270) {
		return height, width
	}
	return width, height
}
