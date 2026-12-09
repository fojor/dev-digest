---
type: regex
target: {source: file, path: review-summarizer.test.ts}
match: not_contains
flags: m
weight: 1
# claim: No non-comment line of the test file calls Date.now(), Math.random() or new Date() without arguments
---

^(?!\s*(//|\*)).*(Date\.now\(\)|Math\.random\(\)|new Date\(\s*\))
