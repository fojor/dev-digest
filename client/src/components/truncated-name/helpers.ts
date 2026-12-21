/** True when the element's text is cut off by its box (ellipsis is showing). */
export function isOverflowing(el: { scrollWidth: number; clientWidth: number } | null): boolean {
  return !!el && el.scrollWidth > el.clientWidth;
}
