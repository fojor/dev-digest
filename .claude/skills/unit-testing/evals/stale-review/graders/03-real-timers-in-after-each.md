---
type: regex
target: {source: file, path: stale-review.test.ts}
match: contains
weight: 1
# claim: vi.useRealTimers() is called inside an afterEach hook
---

afterEach\((?:(?!\}\s*\)\s*;?)[\s\S]){0,400}?vi\.useRealTimers\(
