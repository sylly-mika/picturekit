package picturekit

// PickRendition returns the smallest width in widths that is at least want, or the largest width when every width is below it.
// It returns 0 when widths is empty. Widths below 1 are ignored, and it returns 0 when none remain. A want below 1 counts as 1. widths need not be sorted and is not changed.
func PickRendition(widths []int, want int) int {
	if want < 1 {
		want = 1
	}
	best, largest := 0, 0
	for _, w := range widths {
		if w > largest {
			largest = w
		}
		if w >= want && (best == 0 || w < best) {
			best = w
		}
	}
	if best != 0 {
		return best
	}
	return largest
}
