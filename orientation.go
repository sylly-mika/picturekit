package picturekit

import (
	"encoding/binary"
	"io"
)

const maxEXIFScan = 64 << 10

// ReadJPEGOrientation returns the EXIF orientation (1 to 8) of the JPEG read from r, or 1 when there is none.
func ReadJPEGOrientation(r io.Reader) int {
	buf, err := io.ReadAll(io.LimitReader(r, maxEXIFScan))
	if err != nil {
		return 1
	}
	if len(buf) < 4 || buf[0] != 0xFF || buf[1] != 0xD8 {
		return 1
	}
	pos := 2
	for {
		if pos >= len(buf) || buf[pos] != 0xFF {
			return 1
		}
		for pos < len(buf) && buf[pos] == 0xFF {
			pos++
		}
		if pos >= len(buf) {
			return 1
		}
		m := buf[pos]
		pos++
		if m == 0xD9 || m == 0xDA {
			return 1
		}
		if m == 0x01 || (m >= 0xD0 && m <= 0xD7) {
			continue
		}
		if pos+2 > len(buf) {
			return 1
		}
		length := int(binary.BigEndian.Uint16(buf[pos:]))
		if length < 2 {
			return 1
		}
		start := pos + 2
		end := min(start+length-2, len(buf))
		payload := buf[start:end]
		if m == 0xE1 && len(payload) >= 6 && string(payload[:6]) == "Exif\x00\x00" {
			return readTIFFOrientation(payload[6:])
		}
		pos = start + length - 2
		if pos >= len(buf) {
			return 1
		}
	}
}

func readTIFFOrientation(t []byte) int {
	if len(t) < 8 {
		return 1
	}
	var order binary.ByteOrder
	switch string(t[0:2]) {
	case "II":
		order = binary.LittleEndian
	case "MM":
		order = binary.BigEndian
	default:
		return 1
	}
	if order.Uint16(t[2:4]) != 42 {
		return 1
	}
	ifd := uint64(order.Uint32(t[4:8]))
	if ifd+2 > uint64(len(t)) {
		return 1
	}
	n := int(order.Uint16(t[ifd:]))
	for i := 0; i < n; i++ {
		e := ifd + 2 + 12*uint64(i)
		if e+12 > uint64(len(t)) {
			return 1
		}
		entry := t[e : e+12]
		if order.Uint16(entry) != 0x0112 {
			continue
		}
		if order.Uint16(entry[2:]) != 3 || order.Uint32(entry[4:]) != 1 {
			return 1
		}
		if v := int(order.Uint16(entry[8:])); v >= 1 && v <= 8 {
			return v
		}
		return 1
	}
	return 1
}
