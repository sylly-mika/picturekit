package picturekit

import (
	"image"
	"math"
)

// ToneLUT returns the brightness and contrast curve as a table from each 8-bit value to its toned value.
func ToneLUT(brightness, contrast int) [256]uint8 {
	var lut [256]uint8
	for v := range lut {
		v1 := float64(v) * (1 + float64(brightness)/200)
		v2 := (v1-127.5)*(1+float64(contrast)/200) + 127.5
		lut[v] = uint8(math.Max(0, math.Min(255, math.Floor(v2+0.5))))
	}
	return lut
}

// Tone applies the brightness and contrast curve to the colour of img in place; alpha is kept.
func Tone(img *image.NRGBA, brightness, contrast int) {
	if brightness == 0 && contrast == 0 {
		return
	}
	lut := ToneLUT(brightness, contrast)
	b := img.Bounds()
	for y := b.Min.Y; y < b.Max.Y; y++ {
		row := img.Pix[img.PixOffset(b.Min.X, y):]
		for i := 0; i < 4*b.Dx(); i += 4 {
			row[i] = lut[row[i]]
			row[i+1] = lut[row[i+1]]
			row[i+2] = lut[row[i+2]]
		}
	}
}
