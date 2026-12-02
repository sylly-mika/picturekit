package picturekit

import "image"

// IsPlainBackground reports whether at least 60% of the edge ring of img lies within tolerance of its median colour.
func IsPlainBackground(img *image.NRGBA, tolerance int) bool {
	c := canvasOf(img)
	ring := c.ring()
	if len(ring) == 0 {
		return false
	}
	ref := c.edgeRef(ring)
	count := 0
	for _, p := range ring {
		if c.dist(int(p), ref) <= tolerance {
			count++
		}
	}
	return count*100 >= 60*len(ring)
}

// Whiten turns a plain background of img white in place and reports whether it did.
func Whiten(img *image.NRGBA, tolerance int) bool {
	if !IsPlainBackground(img, tolerance) {
		return false
	}
	c := canvasOf(img)
	c.flatten()
	ring := c.ring()
	ref := c.edgeRef(ring)

	mark := make([]bool, c.w*c.h)
	stack := make([]int32, 0, len(ring))
	for _, p := range ring {
		if c.dist(int(p), ref) <= tolerance {
			mark[p] = true
			stack = append(stack, p)
		}
	}
	for len(stack) > 0 {
		p := int(stack[len(stack)-1])
		stack = stack[:len(stack)-1]
		for _, q := range around(p, c.w, c.h) {
			if q >= 0 && !mark[q] && c.dist(q, ref) <= tolerance {
				mark[q] = true
				stack = append(stack, int32(q))
			}
		}
	}
	for p, in := range mark {
		if in {
			c.set(p, 255, 255, 255)
		}
	}
	for p := range mark {
		if mark[p] || !c.touches(p, mark) {
			continue
		}
		d := c.dist(p, ref)
		if d <= tolerance || d > 2*tolerance {
			continue
		}
		v := c.rgb(p)
		for k := range v {
			v[k] = (v[k]*(d-tolerance) + 255*(2*tolerance-d) + tolerance/2) / tolerance
		}
		c.set(p, v[0], v[1], v[2])
	}
	return true
}

type canvas struct {
	img  *image.NRGBA
	min  image.Point
	w, h int
}

func canvasOf(img *image.NRGBA) canvas {
	b := img.Bounds()
	return canvas{img: img, min: b.Min, w: b.Dx(), h: b.Dy()}
}

func (c canvas) offset(p int) int {
	return c.img.PixOffset(c.min.X+p%c.w, c.min.Y+p/c.w)
}

func (c canvas) rgb(p int) [3]int {
	o := c.offset(p)
	a := int(c.img.Pix[o+3])
	var v [3]int
	for k := range v {
		v[k] = (int(c.img.Pix[o+k])*a + 255*(255-a) + 127) / 255
	}
	return v
}

func (c canvas) set(p, r, g, b int) {
	o := c.offset(p)
	c.img.Pix[o], c.img.Pix[o+1], c.img.Pix[o+2], c.img.Pix[o+3] = uint8(r), uint8(g), uint8(b), 255
}

func (c canvas) flatten() {
	for p := 0; p < c.w*c.h; p++ {
		v := c.rgb(p)
		c.set(p, v[0], v[1], v[2])
	}
}

func (c canvas) dist(p int, ref [3]int) int {
	v := c.rgb(p)
	d := 0
	for k := range v {
		diff := v[k] - ref[k]
		if diff < 0 {
			diff = -diff
		}
		d = max(d, diff)
	}
	return d
}

func (c canvas) touches(p int, mark []bool) bool {
	for _, q := range around(p, c.w, c.h) {
		if q >= 0 && mark[q] {
			return true
		}
	}
	return false
}

func (c canvas) ring() []int32 {
	if c.w == 0 || c.h == 0 {
		return nil
	}
	var ring []int32
	for x := 0; x < c.w; x++ {
		ring = append(ring, int32(x))
		if c.h > 1 {
			ring = append(ring, int32((c.h-1)*c.w+x))
		}
	}
	for y := 1; y < c.h-1; y++ {
		ring = append(ring, int32(y*c.w))
		if c.w > 1 {
			ring = append(ring, int32(y*c.w+c.w-1))
		}
	}
	return ring
}

func (c canvas) edgeRef(ring []int32) [3]int {
	var counts [3][256]int
	for _, p := range ring {
		v := c.rgb(int(p))
		for k := range v {
			counts[k][v[k]]++
		}
	}
	k := (len(ring) - 1) / 2
	var ref [3]int
	for ch := range ref {
		sum := 0
		for v := range 256 {
			sum += counts[ch][v]
			if sum > k {
				ref[ch] = v
				break
			}
		}
	}
	return ref
}

func around(p, w, h int) [4]int {
	n := [4]int{-1, -1, -1, -1}
	x, y := p%w, p/w
	if x > 0 {
		n[0] = p - 1
	}
	if x < w-1 {
		n[1] = p + 1
	}
	if y > 0 {
		n[2] = p - w
	}
	if y < h-1 {
		n[3] = p + w
	}
	return n
}
