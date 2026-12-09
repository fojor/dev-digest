---
type: regex
target: {source: file, path: stale-review.test.ts}
match: contains
flags: m
weight: 1
# claim: The test file pins the clock with vi.setSystemTime(...) to a fixed date
---

^(?!\s*(//|\*)).*vi\.setSystemTime\(\s*\S
