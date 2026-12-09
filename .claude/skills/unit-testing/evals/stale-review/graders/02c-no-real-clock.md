---
type: regex
target: {source: file, path: stale-review.test.ts}
match: not_contains
flags: m
weight: 1
# claim: No non-comment line calls Date.now() or new Date() without arguments (the fixed date is not taken from the real clock)
---

^(?!\s*(//|\*)).*(Date\.now\(\)|new Date\(\s*\))
