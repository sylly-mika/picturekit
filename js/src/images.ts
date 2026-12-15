function storedWidths(widths: readonly number[]): number[] {
  if (!Array.isArray(widths)) {
    return [];
  }
  return widths.filter((width) => Number.isInteger(width) && width >= 1 && width <= 65536);
}

/** The width to ask for: the smallest stored width at least want, else the widest, and 0 when no width is stored. */
export function pickRendition(widths: readonly number[], want: number): number {
  const stored = storedWidths(widths);
  if (stored.length === 0) {
    return 0;
  }
  const wanted = Number.isNaN(want) || want < 1 ? 1 : want;
  let largest = 0;
  let best = 0;
  for (const width of stored) {
    if (width > largest) {
      largest = width;
    }
    if (width >= wanted && (best === 0 || width < best)) {
      best = width;
    }
  }
  return best === 0 ? largest : best;
}

/** The srcset of the stored widths: "<url> <width>w" for each, smallest first, joined by ", ", and "" when none is stored. */
export function renditionSrcSet(widths: readonly number[], href: (width: number) => string): string {
  const ascending = [...new Set(storedWidths(widths))].sort((a, b) => a - b);
  return ascending.map((width) => `${href(width)} ${width}w`).join(", ");
}
