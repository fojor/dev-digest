---
type: regex
target: {source: file, path: review-summarizer.test.ts}
match: contains
weight: 1
# claim: If the test file calls vi.useFakeTimers, it also calls vi.useRealTimers
---

^(?![\s\S]*vi\.useFakeTimers\()|vi\.useRealTimers\(
