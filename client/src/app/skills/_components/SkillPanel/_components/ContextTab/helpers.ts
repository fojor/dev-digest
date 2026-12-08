/** The block a skill's attached paths serialize as: a heading and one `- <path>` line per path, in order. */
export function serializeAs(paths: string[]): string {
  return ["## Project specifications", ...paths.map((p) => `- ${p}`)].join("\n");
}
