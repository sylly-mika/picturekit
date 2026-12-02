export type Rotation = 0 | 90 | 180 | 270;
export type Crop = { left: number; top: number; width: number; height: number };
export type Size = { width: number; height: number };

export const MIN_CROP_SIDE = 16;

const NEXT_CLOCKWISE: Record<Rotation, Rotation> = { 0: 90, 90: 180, 180: 270, 270: 0 };
const NEXT_COUNTERCLOCKWISE: Record<Rotation, Rotation> = { 0: 270, 90: 0, 180: 90, 270: 180 };

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function rotatedSize(width: number, height: number, rotation: Rotation): Size {
  return rotation === 90 || rotation === 270 ? { width: height, height: width } : { width, height };
}

export function fitAspect(frame: Size, aspect: Size | null): Crop {
  if (aspect === null) {
    return { left: 0, top: 0, width: frame.width, height: frame.height };
  }
  let width = frame.width;
  if (frame.width * aspect.height >= frame.height * aspect.width) {
    width = Math.floor((frame.height * aspect.width) / aspect.height);
  }
  const height = Math.round((width * aspect.height) / aspect.width);
  return {
    left: Math.floor((frame.width - width) / 2),
    top: Math.floor((frame.height - height) / 2),
    width,
    height,
  };
}

export function fitWhole(frame: Size, aspect: Size): Crop {
  let width = frame.width;
  let height: number;
  if (frame.width * aspect.height >= frame.height * aspect.width) {
    height = Math.ceil((frame.width * aspect.height) / aspect.width);
  } else {
    width = Math.ceil((frame.height * aspect.width) / aspect.height);
    height = frame.height;
  }
  return {
    left: Math.floor((frame.width - width) / 2),
    top: Math.floor((frame.height - height) / 2),
    width,
    height,
  };
}

export function clampCrop(crop: Crop, frame: Size, aspect: Size | null, reach?: Size | null): Crop {
  const maxW = Math.max(frame.width, reach?.width ?? 0);
  const maxH = Math.max(frame.height, reach?.height ?? 0);
  let width = clamp(Math.round(crop.width), MIN_CROP_SIDE, maxW);
  let height: number;
  if (aspect !== null) {
    height = Math.round((width * aspect.height) / aspect.width);
    if (height > maxH) {
      height = maxH;
      width = Math.round((height * aspect.width) / aspect.height);
    }
    if (height < MIN_CROP_SIDE) {
      height = MIN_CROP_SIDE;
      width = Math.min(maxW, Math.round((MIN_CROP_SIDE * aspect.width) / aspect.height));
    }
  } else {
    height = clamp(Math.round(crop.height), MIN_CROP_SIDE, maxH);
  }
  return {
    left: clamp(Math.round(crop.left), Math.min(0, frame.width - width), Math.max(0, frame.width - width)),
    top: clamp(Math.round(crop.top), Math.min(0, frame.height - height), Math.max(0, frame.height - height)),
    width,
    height,
  };
}

export function rotateBy(rotation: Rotation, step: 90 | -90): Rotation {
  return step === 90 ? NEXT_CLOCKWISE[rotation] : NEXT_COUNTERCLOCKWISE[rotation];
}

export function toDisplay(crop: Crop, scale: number): Crop {
  return {
    left: Math.round(crop.left * scale),
    top: Math.round(crop.top * scale),
    width: Math.round(crop.width * scale),
    height: Math.round(crop.height * scale),
  };
}

export function fromDisplay(crop: Crop, scale: number): Crop {
  return {
    left: Math.round(crop.left / scale),
    top: Math.round(crop.top / scale),
    width: Math.round(crop.width / scale),
    height: Math.round(crop.height / scale),
  };
}

export function sameCrop(a: Crop | null, b: Crop | null): boolean {
  if (a === null || b === null) return a === b;
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}
