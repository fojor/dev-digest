/** Where the viewer should land when it opens: a file and, optionally, a new-side line. */
export interface DiffFocus {
  path: string;
  /** New-side line number to scroll to and highlight, or null to focus the whole file. */
  line: number | null;
  /** Already-translated note shown when `line` is not part of the rendered diff. */
  lineNote: string;
  /** Offset (px) kept above the scrolled-to element, e.g. a sticky header height. */
  scrollMarginTop: number;
}
