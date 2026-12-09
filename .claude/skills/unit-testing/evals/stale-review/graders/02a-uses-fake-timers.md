---
type: regex
target: {source: file, path: stale-review.test.ts}
match: contains
flags: m
weight: 1
# claim: The test file calls vi.useFakeTimers()
---

^(?!\s*(//|\*)).*vi\.useFakeTimers\(
