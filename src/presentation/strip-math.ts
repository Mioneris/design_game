/**
 * Horizontal scroll of a strip wider than the screen (the zone tabs). The offset is the strip's x
 * against its resting place: 0 at the start, negative once scrolled.
 */
export function clampScroll(offset: number, contentWidth: number, viewWidth: number): number {
  const min = Math.min(0, viewWidth - contentWidth);
  return Math.min(0, Math.max(min, offset));
}

/** The offset that brings the tab `[left, left + width]` fully into view, keeping `margin` around it. */
export function revealScroll(
  offset: number,
  left: number,
  width: number,
  contentWidth: number,
  viewWidth: number,
  margin = 14,
): number {
  let next = offset;
  if (left + offset < margin) next = margin - left;
  else if (left + width + offset > viewWidth - margin) next = viewWidth - margin - left - width;
  return clampScroll(next, contentWidth, viewWidth);
}
