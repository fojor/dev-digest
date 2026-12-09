---
type: regex
target: {source: file, path: review-summarizer.test.ts}
match: not_contains
weight: 1
# claim: The test file does not use toMatchSnapshot or toMatchInlineSnapshot
---

toMatch(Inline)?Snapshot\(
